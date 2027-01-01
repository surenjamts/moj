import { Router } from "express"
import { z } from "zod"
import { Prisma } from "@prisma/client"
import { db, locked, check } from "../db"
import { authenticated, staff } from "../middleware/auth"
import { id, short, url } from "../validation/problem"
import { accessible, available, present, problemInclude } from "../controllers/problems"
import { standings } from "../services/scoring"
import { mock } from "../config"
export const contests = Router()
const date = z.iso.datetime().transform((s) => new Date(s))
export const contestSchema = z
  .object({
    id,
    name: short,
    year: z.string().regex(/^\d{4}[-–]\d{4}$/),
    round: z.enum(["school", "district", "province", "capital", "national", "selection", "practice"]),
    province: z.string().max(100),
    district: z.string().max(100),
    grade: short,
    start: date,
    end: date,
    duration: z.number().int().positive().max(525600).nullable(),
    freeze: date.nullable(),
    format: z.enum(["IOI", "ICPC"]),
    attribution: short.optional(),
    url: url.optional(),
    documents: z.array(z.object({ name: short, url: url.refine(Boolean) })).max(50),
    results: z.string().max(100000),
    demo: z.boolean().default(false),
    problemIds: z.array(id).max(100),
  })
  .refine(
    (d) =>
      d.end > d.start &&
      (!d.freeze || (d.freeze >= d.start && d.freeze < d.end)) &&
      new Set(d.problemIds).size === d.problemIds.length,
    "Check dates and unique problem IDs",
  )
contests.post("/admin/contests", staff, async (req, res) => {
  const { problemIds, ...data } = contestSchema.parse(req.body)
  const problems = problemIds.map((problemId, position) => ({ problemId, position }))
  const saved = await locked(async (tx) => {
    const exists = await tx.contest.findUnique({ where: { id: data.id } })
    if (exists && (await tx.submission.count({ where: { contestId: data.id } }))) {
      check(
        +exists.start === +data.start && exists.format === data.format,
        "Cannot change format or start after submissions",
      )
      check(
        !(await tx.submission.count({
          where: { contestId: data.id, problemId: { notIn: problemIds } },
        })),
        "Problem has submissions",
      )
    }
    return tx.contest.upsert({
      where: { id: data.id },
      create: {
        ...data,
        attribution: data.attribution ?? "",
        url: data.url ?? "",
        problems: { create: problems },
      },
      update: { ...data, problems: { deleteMany: {}, create: problems } },
    })
  })
  res.json({ id: saved.id })
})
const include = (userId?: string) =>
  ({
    problems: { orderBy: { position: "asc" }, include: { problem: { include: problemInclude } } },
    _count: { select: { participants: true } },
    participants: { where: { userId: userId ?? "" }, select: { virtual: true, registeredAt: true } },
  }) satisfies Prisma.ContestInclude
async function list(userId?: string, editing = false, contestId?: string) {
  const cs = await db.contest.findMany({
    where: { id: contestId },
    include: include(userId),
    orderBy: { start: "desc" },
  })
  return cs.map(({ problems, _count, participants, attribution, url, ...c }) => {
    const visible = problems.filter((x) => editing || accessible(x.problem))
    return {
      ...c,
      results: editing || c.end <= new Date() ? c.results : "",
      documents: editing || c.start <= new Date() ? c.documents : [],
      problems: visible.map((x) => present(x.problem, false, true)),
      problemIds: visible.map((x) => x.problemId),
      participants: _count.participants,
      entries: participants,
    }
  })
}
contests.get("/admin/contests", staff, async (req, res) => res.json(await list(undefined, true)))
contests.get("/contests", async (req, res) => res.json(await list(req.user?.id)))
contests.get("/contests/:id", async (req, res) => {
  const [contest] = await list(req.user?.id, false, id.parse(req.params.id))
  check(contest, "Contest unavailable", 404)
  res.json(contest)
})
contests.post("/contests/:id/register", authenticated, async (req, res) => {
  const virtual = z.object({ virtual: z.boolean() }).parse(req.body).virtual,
    contestId = id.parse(req.params.id),
    userId = req.user!.id
  const entry = await locked(async (tx) => {
    const c = await tx.contest.findUniqueOrThrow({ where: { id: contestId }, include: include(userId) })
    const now = new Date()
    if (virtual)
      check(
        c.end <= now && c.problems.some((p) => accessible(p.problem) && available(p.problem)),
        "Virtual contest unavailable",
      )
    else
      check(c.end > now && (!c.duration || +c.start + c.duration * 60000 > +now), "Registration closed")
    return tx.contestParticipant.create({ data: { contestId, userId, virtual } })
  })
  res.status(201).json(entry)
})
contests.get("/contests/:id/board", async (req, res) => {
  const contestId = id.parse(req.params.id)
  const virtual = z.stringbool().default(false).parse(req.query.virtual)
  const c = await db.contest.findUniqueOrThrow({
    where: { id: contestId },
    include: { participants: { where: { virtual }, include: { user: { select: { handle: true } } } } },
  })
  const frozen = !virtual && c.freeze && c.freeze <= new Date() && c.end > new Date()
  const rows = await db.submission.findMany({
    where: {
      contestId,
      virtual,
      mock,
      customInput: null,
      createdAt: frozen ? { lt: c.freeze! } : undefined,
    },
    select: {
      id: true,
      userId: true,
      problemId: true,
      createdAt: true,
      verdict: true,
      result: { select: { score: true } },
    },
  })
  const users = new Map(c.participants.map((p) => [p.userId, p]))
  const entries = rows.map((s) => {
    const entry = users.get(s.userId)!
    return {
      ...s,
      score: s.result?.score ?? 0,
      handle: entry.user.handle,
      minutes: Math.floor((+s.createdAt - +(virtual ? entry.registeredAt : c.start)) / 60000),
    }
  })
  res.json({
    frozen: !!frozen,
    rows: standings(
      c.format,
      c.participants.map((p) => p.user.handle),
      entries,
    ),
  })
})
