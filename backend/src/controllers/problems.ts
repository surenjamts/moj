import { Prisma } from "@prisma/client"
import { db, Tx, check } from "../db"
import { ProblemInput, statementBody, validateGroups } from "../validation/problem"
import { visibleScores } from "./eligibility"
import { mock } from "../config"
export const problemInclude = {
  statements: { orderBy: { lang: "desc" } },
  editorial: true,
  tags: true,
  groups: {
    orderBy: { position: "asc" },
    include: {
      _count: { select: { tests: true } },
      requires: { select: { parent: { select: { name: true } } } },
    },
  },
  contests: { select: { contest: { select: { start: true, end: true } } } },
} satisfies Prisma.ProblemInclude
type Full = Prisma.ProblemGetPayload<{ include: typeof problemInclude }>
export const accessible = (p: Full, now = new Date()) =>
  p.published && !p.contests.some((c) => c.contest.start > now)
export const available = (p: Full) => p.groups.length > 0 && p.groups.every((g) => g._count.tests > 0)
export function present(p: Full, editing = false, summary = false) {
  const { contests, groups, tags, editorial, statements, samples, difficulty, ...rest } = p
  return {
    ...rest,
    tags: tags.map((t) => t.name),
    // Keep the original Markdown for editing. The public page already displays the title.
    statements: summary
      ? statements.map(({ title, lang }) => ({ title, lang }))
      : editing
        ? statements
        : statements.map((s) => ({ ...s, body: statementBody(s.body) })),
    samples: summary ? [] : samples,
    editorial:
      summary || (!editing && contests.some((c) => c.contest.end > new Date()))
        ? ""
        : (editorial?.body ?? ""),
    ready: available(p),
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      points: g.points,
      rule: g.rule,
      requires: g.requires.map((x) => x.parent.name),
      count: g._count.tests,
    })),
    solved: 0,
  }
}
export async function mutable(tx: Tx, problemId: string) {
  check(
    !(await tx.judgeJob.findFirst({ where: { submission: { problemId }, state: { not: "DONE" } } })),
    "Wait for judging to finish",
    409,
  )
}
export async function saveProblem(tx: Tx, data: ProblemInput, create = false) {
  validateGroups(data)
  const { id, source, statements, tags, editorial, groups, ...values } = data
  const groupIds = groups.flatMap((g) => (g.id ? [g.id] : []))
  check(
    new Set(groupIds).size === groupIds.length && (!create || !groupIds.length),
    "Invalid subtask IDs",
  )
  await mutable(tx, id)
  const tagsData = [...new Set(tags)].map((name) => ({ where: { name }, create: { name } }))
  const nested = {
    statements: { create: statements },
    source: source ? { create: source } : undefined,
    tags: { connectOrCreate: tagsData },
    editorial: { create: { body: editorial } },
  }
  if (create)
    await tx.problem.create({ data: { id, ...values, difficulty: values.difficulty ?? 0, ...nested } })
  else {
    await tx.problem.update({
      where: { id },
      data: {
        ...values,
        statements: { deleteMany: {}, create: statements },
        tags: { set: [], connectOrCreate: tagsData },
        source: source ? { upsert: { create: source, update: source } } : undefined,
        editorial: { upsert: { create: { body: editorial }, update: { body: editorial } } },
      },
    })
    const keep = groups.flatMap((g) => (g.id ? [g.id] : []))
    await tx.subtask.deleteMany({ where: { problemId: id, id: { notIn: keep } } })
    await tx.subtaskDependency.deleteMany({ where: { child: { problemId: id } } })
    await tx.$executeRaw`UPDATE "Subtask" SET "position"=-1-"position","name"='@temp-'||"id" WHERE "problemId"=${id}`
  }
  const ids = new Map<string, string>()
  for (const [position, g] of groups.entries()) {
    const fields = { position, name: g.name, points: g.points, rule: g.rule }
    const group = g.id
      ? await tx.subtask.update({ where: { id: g.id, problemId: id }, data: fields })
      : await tx.subtask.create({ data: { problemId: id, ...fields } })
    ids.set(g.name, group.id)
    if (g.requires.length)
      await tx.subtaskDependency.createMany({
        data: g.requires.map((n) => ({ childId: group.id, parentId: ids.get(n)! })),
      })
  }
  return tx.problem.findUniqueOrThrow({ where: { id }, include: problemInclude })
}
export async function listProblems(userId?: string, editing = false) {
  const [problems, stats] = await Promise.all([
    db.problem.findMany({
      where: editing ? {} : { published: true },
      include: problemInclude,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
    db.submission.groupBy({
      by: ["problemId", "userId", "verdict"],
      where: {
        customInput: null,
        mock,
        AND: [visibleScores()],
        OR: [{ verdict: "AC" }, ...(userId ? [{ userId }] : [])],
      },
    }),
  ])
  return problems
    .filter((p) => editing || accessible(p))
    .map((p) => {
      const rows = stats.filter((r) => r.problemId === p.id)
      const me = rows.filter((r) => r.userId === userId)
      return {
        ...present(p, editing, !editing),
        solved: rows.filter((r) => r.verdict === "AC").length,
        status: me.some((r) => r.verdict === "AC") ? "AC" : me.length ? "tried" : "",
      }
    })
}
