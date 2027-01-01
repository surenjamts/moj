import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { z } from "zod"
import { env } from "../config"
import { check, HttpError, locked } from "../db"
import { present, problemInclude, saveProblem } from "../controllers/problems"
import { importZip, parseTests } from "../validation/import"
import { id, problemSchema, short } from "../validation/problem"

type Test = ReturnType<typeof parseTests>[number]
type Upload = { originalname: string; buffer: Buffer }
const mappingSchema = z
  .array(
    z.object({
      code: id,
      title: short,
      seconds: z.number().min(0.1).max(20),
      cases: z.number().int().positive().max(500),
      sha256: z.string().regex(/^[a-f0-9]{64}$/i),
      groups: z
        .array(
          z.object({
            num: z.number().int().positive(),
            points: z.number().int().positive(),
            constraints: z.string().max(1000).optional(),
            tests: z.array(z.string().max(80)).min(1).max(500),
          }),
        )
        .min(1)
        .max(500),
    }),
  )
  .max(1000)
type Entry = z.infer<typeof mappingSchema>[number]

function json(value: string) {
  try {
    return JSON.parse(value.replace(/^\uFEFF/, "")) as unknown
  } catch {
    throw new HttpError(400, "Invalid JSON")
  }
}
async function readMapping(file?: Upload) {
  let bytes = file?.buffer
  if (!file && env.CMS_MAPPING_FILE) {
    bytes = await readFile(env.CMS_MAPPING_FILE).catch(() => {
      throw new HttpError(400, "Cannot read CMS_MAPPING_FILE. Check the path or supply mapping.json.")
    })
  }
  if (!bytes) return []
  check(bytes.length <= 1048576, "mapping.json exceeds 1 MiB")
  const data = mappingSchema.safeParse(json(bytes.toString("utf8")))
  check(data.success, "Invalid CMS mapping.json")
  return data.data
}

// The numeric prefix assigns membership. The suffix stays part of the private test name.
export function splitTests(tests: Test[], entry?: Entry) {
  const indexed = tests.map((test) => ({ test, match: /^s(\d+)_(.+)$/i.exec(test.name) }))
  const prefixed = indexed.some((x) => x.match)
  const groups = new Map<number, Test[]>()
  for (const { test, match } of indexed) {
    check(!prefixed || match, "Use s1_01, s2_01, etc. for every test or use plain names throughout")
    const num = match ? Number(match[1]) : 1
    check(Number.isSafeInteger(num) && num > 0, "Subtask numbers must be positive integers")
    if (!groups.has(num)) groups.set(num, [])
    groups.get(num)!.push(test)
  }
  const mismatch = "ZIP groups and mapping.json do not match"
  if (entry) check(entry.cases === tests.length && entry.groups.length === groups.size, mismatch)
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([num, cases]) => {
      const spec = entry?.groups.find((g) => g.num === num)
      if (entry) {
        check(spec && spec.tests.length === cases.length, mismatch)
        const names = new Set(spec.tests)
        check(
          cases.every((test) => names.has(test.name)),
          mismatch,
        )
      }
      return { name: "S" + num, tests: cases, points: spec?.points, constraints: spec?.constraints }
    })
}

export async function importProblems(
  files: Upload[],
  options: { target?: string; draft?: string } = {},
) {
  const target = options.target === undefined ? undefined : id.parse(options.target)
  const draft = options.draft ? z.record(z.string(), z.unknown()).parse(json(options.draft)) : undefined
  const zips = files.filter((f) => /\.zip$/i.test(f.originalname))
  const maps = files.filter((f) => /^mapping\.json$/i.test(f.originalname))
  check(
    zips.length && zips.length <= 8 && maps.length <= 1 && maps.length + zips.length === files.length,
    "Select 1–8 problem ZIPs and optionally one mapping.json",
  )
  check(
    !(target && draft) && ((!target && !draft) || zips.length === 1),
    "Use one ZIP for the current problem",
  )
  check(files.reduce((n, f) => n + f.buffer.length, 0) <= 32 * 1024 * 1024, "Upload exceeds 32 MiB")
  const catalog = await readMapping(maps[0])
  const plans: { problemId: string; groups: ReturnType<typeof splitTests>; entry?: Entry }[] = []
  let total = 0
  for (const file of zips) {
    const code = file.originalname.slice(0, -4)
    const digest = createHash("sha256").update(file.buffer).digest("hex")
    const entry = catalog.find((x) => x.sha256.toLowerCase() === digest)
    check(
      entry || (!maps.length && !catalog.some((x) => x.code === code)),
      "ZIP checksum does not match mapping.json",
    )
    const problemId = target ?? id.parse(draft?.id || entry?.code || code)
    const tests = await importZip(file.buffer)
    total += tests.reduce((n, t) => n + Buffer.byteLength(t.input) + Buffer.byteLength(t.output), 0)
    check(total <= 48 * 1024 * 1024, "Expanded tests exceed 48 MiB per batch")
    const groups = splitTests(tests, entry)
    plans.push({ problemId, groups, entry })
  }
  check(new Set(plans.map((p) => p.problemId)).size === plans.length, "Duplicate problem IDs in upload")
  // Finish all validation before mutating the archive. A failed replacement rolls back every test.
  return locked(async (tx) => {
    const results = []
    for (const { problemId, groups, entry } of plans) {
      const current = await tx.problem.findUnique({ where: { id: problemId }, include: problemInclude })
      if (target) check(current, "Problem not found", 404)
      else check(!current, problemId + " already exists. Select it to replace its tests.", 409)
      const existing = current ? present(current, true) : undefined
      const mappedScore = entry?.groups.reduce((n, g) => n + g.points, 0)
      const maxScore =
        existing?.maxScore ??
        z
          .number()
          .int()
          .positive()
          .parse(draft?.maxScore ?? mappedScore ?? 100)
      check(!entry || maxScore === mappedScore, "Problem points must match mapping.json")
      check(maxScore >= groups.length, "Set at least one point per subtask")
      const keep =
        !entry &&
        existing &&
        existing.groups.length === groups.length &&
        existing.groups.every((g, i) => g.name === groups[i].name)
      const subtasks = groups.map((group, i) => {
        const previous = keep ? existing!.groups[i] : undefined
        return {
          name: group.name,
          rule: previous?.rule ?? "ALL",
          requires: previous?.requires ?? [],
          points:
            group.points ??
            previous?.points ??
            Math.floor(maxScore / groups.length) + (i < maxScore % groups.length ? 1 : 0),
        }
      })
      const title = entry?.title ?? problemId
      const constraints = groups
        .filter((g) => g.constraints)
        .map((g) => "- " + g.name + " · " + g.constraints)
        .join("\n")
      const base = existing ?? {
        timeMs: entry ? Math.round(entry.seconds * 1000) : 1000,
        memoryMb: 256,
        checker: "TOKENS",
        binary: false,
        tolerance: 1e-6,
        samples: [],
        tags: [],
        editorial: "",
        statements: [{ lang: "mn", title, body: "", input: "", output: "", constraints }],
        ...draft,
        published: false,
      }
      const problem = problemSchema.parse({ ...base, id: problemId, maxScore, groups: subtasks })
      const saved = await saveProblem(tx, problem, !current)
      for (const [i, group] of saved.groups.entries()) {
        const tests = groups[i].tests
        await tx.testCase.createMany({ data: tests.map((test) => ({ ...test, groupId: group.id })) })
        group._count.tests = tests.length
      }
      results.push({
        problem: present(saved, true),
        scoring: entry ? "mapping" : keep ? "existing" : "even",
      })
    }
    return results
  })
}
