import { z } from "zod"
import { memoryMb } from "@moj/shared/problem-limits.json"
import { check } from "../db"
export const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/)
export const short = z.string().trim().min(1).max(160)
export const url = z.union([z.url({ protocol: /^https?$/ }), z.literal("")])
// Keep existing split statements readable. New statements only need a single body.
const md = z.string().trim().max(100000).default("")
const heading = /^#[ \t]+([^\r\n]+)(?:\r?\n|$)/
export function statementBody(body: string) {
  return body.replace(heading, "").trimStart()
}
const statement = z.object({
  lang: z.enum(["mn", "en"]),
  title: z.string().trim().max(160).default(""),
  body: z
    .string()
    .trim()
    .max(401000)
    .refine((text) => !text.includes("\0"), "Invalid statement text"),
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
    memoryMb: z.number().int().min(memoryMb.min).max(memoryMb.max).default(memoryMb.default),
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
  .transform((p) => ({
    ...p,
    statements: p.statements.map((s) => ({
      ...s,
      title: heading.exec(s.body)?.[1].trim() || s.title || p.id,
    })),
  }))
  .refine((p) => p.statements.every((s) => s.title.length <= 160), {
    path: ["statements"],
    message: "Keep the title heading within 160 characters",
  })
  .refine((p) => !p.published || p.statements.every((s) => statementBody(s.body)), {
    path: ["statements"],
    message: "Enter the statement before publishing",
  })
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
