import { z } from "zod"
import { check } from "../db"
export const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/)
export const short = z.string().trim().min(1).max(160)
export const url = z.union([z.url({ protocol: /^https?$/ }), z.literal("")])
// ZIP imports create private drafts before an author has supplied the statement.
const md = z.string().trim().max(100000)
const statement = z.object({
  lang: z.enum(["mn", "en"]),
  title: short,
  body: md,
  input: md,
  output: md,
  constraints: md,
})
const point = z.number().int().positive().max(100000)
export const problemSchema = z
  .object({
    id,
    published: z.boolean(),
    demo: z.boolean().default(false),
    difficulty: z.number().int().min(0).max(5000).optional(),
    timeMs: z.number().int().min(100).max(20000),
    memoryMb: z.number().int().min(8).max(512),
    maxScore: point,
    binary: z.boolean(),
    checker: z.enum(["TOKENS", "FLOAT", "EXACT"]),
    tolerance: z.number().min(0).max(1),
    samples: z
      .array(
        z.object({
          input: z.string().max(65536),
          output: z.string().max(65536),
          explanation: z.string().max(5000),
        }),
      )
      .max(30),
    statements: z
      .array(statement)
      .min(1)
      .max(2)
      .refine(
        (v) => v.some((x) => x.lang === "mn") && new Set(v.map((x) => x.lang)).size === v.length,
        "Unique statements including Mongolian required",
      ),
    tags: z.array(short).max(30),
    editorial: z.string().max(100000),
    source: z.object({ attribution: short, url, originalContest: z.string().max(250) }).optional(),
    groups: z.array(
      z.object({
        id: id.optional(),
        name: short,
        rule: z.enum(["ALL", "PER_TEST"]),
        points: point,
        requires: z.array(short),
      }),
    ),
  })
  .refine(
    (p) => !p.published || p.statements.every((s) => s.body && s.input && s.output && s.constraints),
    {
      path: ["statements"],
      message: "Complete the statement, input, output and constraints before publishing",
    },
  )
export type ProblemInput = z.infer<typeof problemSchema>
export function validateGroups({ groups, maxScore }: ProblemInput) {
  const names = new Set<string>()
  for (const g of groups) {
    check(!names.has(g.name), "Duplicate subtask name")
    check(
      new Set(g.requires).size === g.requires.length && g.requires.every((n) => names.has(n)),
      "Dependencies must be unique earlier subtasks",
    )
    names.add(g.name)
  }
  check(
    !groups.length || groups.reduce((s, g) => s + g.points, 0) === maxScore,
    "Subtask points must add up to the maximum",
  )
}
