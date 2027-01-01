import { Router } from "express"
import { Prisma } from "@prisma/client"
import { z } from "zod"
import { db, locked, check, midnight, HttpError } from "../db"
import { docker, env, mock, providerName } from "../config"
import { authenticated, admin, staff } from "../middleware/auth"
import { id } from "../validation/problem"
import { accessible, available, problemInclude } from "../controllers/problems"
import { eligible, visibleScores } from "../controllers/eligibility"
import { usage } from "../workers/judge"
import { provider } from "../services/judge0"
const payload = z.object({
  requestId: z.uuid(),
  language: z.enum(["C++17", "C++20"]),
  problemId: id,
  source: z
    .string()
    .refine(
      (s) => s.trim() && Buffer.byteLength(s) <= env.MAX_SOURCE_BYTES && !s.includes("\0"),
      "Empty or oversized source",
    ),
  customInput: z
    .string()
    .refine((s) => Buffer.byteLength(s) <= env.MAX_TEST_BYTES && !s.includes("\0"))
    .optional(),
  contestId: id.optional(),
  virtual: z.boolean().default(false),
})
export const submissions = Router()
submissions.get("/settings", async (req, res) => {
  const languages = await provider.languages().catch(() => [])
  res.json({
    languages: languages.map(({ name, compiler }) => ({ name, compiler })),
    provider: providerName,
    mock,
    maxBytes: env.MAX_SOURCE_BYTES,
  })
})
submissions.post("/submissions", authenticated, async (req, res) => {
  const data = payload.parse(req.body)
  const userId = req.user!.id
  const language = (
    await provider.languages().catch(() => {
      throw new HttpError(503, "Compiler unavailable")
    })
  ).find((l) => l.name === data.language)
  check(language, "Unsupported language")
  const submission = await locked(async (tx) => {
    const duplicate = await tx.submission.findUnique({
      where: { userId_requestId: { userId, requestId: data.requestId } },
    })
    if (duplicate) return duplicate
    const unsupported = provider.validate?.(data.source, data.customInput)
    if (unsupported) throw new HttpError(422, unsupported)
    const now = new Date()
    const problem = await tx.problem.findUnique({
      where: { id: data.problemId },
      include: problemInclude,
    })
    check(problem && accessible(problem) && available(problem), "Judging unavailable", 403)
    const active = problem.contests.some((x) => x.contest.start <= now && x.contest.end > now)
    check(!data.virtual || data.contestId, "Select contest")
    if (data.contestId) await eligible(tx, userId, data.contestId, data.problemId, data.virtual, now)
    else check(!active, "Register for the current contest", 403)
    const last = await tx.submission.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } })
    check(!last || +now - +last.createdAt >= env.COOLDOWN_SECONDS * 1000, "Submission cooldown", 429)
    check(
      (await tx.submission.count({ where: { userId, createdAt: { gte: midnight() } } })) <
        env.DAILY_SUBMISSIONS,
      "Daily submission limit",
      429,
    )
    check((await usage(tx)) < env.DAILY_EXECUTIONS, "Daily execution budget exhausted", 429)
    return tx.submission.create({
      data: { ...data, userId, compiler: language.compiler, mock, job: { create: {} } },
    })
  })
  res.status(202).json({ id: submission.id })
})
const base = {
  id: true,
  problemId: true,
  user: { select: { handle: true } },
  contestId: true,
  language: true,
  compiler: true,
  createdAt: true,
  verdict: true,
  virtual: true,
  mock: true,
}
const metrics = { score: true, maxScore: true, timeMs: true, memoryKb: true }
const sid = z.coerce.number().int().positive().max(2147483647)
submissions.get("/submissions", async (req, res) => {
  const q = z
    .object({
      handle: id.optional(),
      contestId: id.optional(),
      problemId: id.optional(),
      before: sid.optional(),
      virtual: z.stringbool().optional(),
    })
    .parse(req.query)
  const rows = await db.submission.findMany({
    where: {
      user: { handle: q.handle },
      contestId: q.contestId,
      problemId: q.problemId,
      virtual: q.virtual,
      id: { lt: q.before },
      OR: [
        { userId: req.user?.id ?? "" },
        { customInput: null, problem: { published: true }, ...visibleScores() },
      ],
    },
    select: { ...base, customInput: true, result: { select: metrics } },
    orderBy: { id: "desc" },
    take: 50,
  })
  res.json(rows.map(({ customInput, ...row }) => ({ ...row, custom: customInput !== null })))
})
submissions.get("/submissions/:id", async (req, res) => {
  const row = await db.submission.findUniqueOrThrow({
    where: { id: sid.parse(req.params.id) },
    select: {
      ...base,
      userId: true,
      customInput: true,
      source: true,
      contest: true,
      problem: { select: { published: true } },
      result: { select: { ...metrics, groups: true, compilerMessage: true, customOutput: true } },
    },
  })
  const { userId, customInput, source, contest, problem, ...safe } = row
  const owner = req.user?.id === userId
  check(
    owner ||
      (req.user?.role === "ADMIN" && customInput === null) ||
      (problem.published &&
        customInput === null &&
        !(contest?.freeze && contest.freeze <= new Date() && contest.end > new Date())),
    "Submission private",
    403,
  )
  if (!owner && safe.result) {
    safe.result.compilerMessage = null
    safe.result.customOutput = null
  }
  res.json({ ...safe, custom: customInput !== null, ...(owner ? { source, customInput } : {}) })
})
submissions.post("/admin/rejudge/:id", admin, async (req, res) => {
  const submissionId = sid.parse(req.params.id)
  await locked(async (tx) => {
    const s = await tx.submission.findUniqueOrThrow({
      where: { id: submissionId },
      include: { job: true, problem: { include: problemInclude } },
    })
    check(
      s.job?.state === "DONE" &&
        (!s.job.leaseUntil || s.job.leaseUntil <= new Date()) &&
        s.mock === mock &&
        s.compiler.startsWith("Docker · ") === docker &&
        available(s.problem),
      "Cannot rejudge this submission",
      409,
    )
    const unsupported = provider.validate?.(s.source, s.customInput)
    if (unsupported) throw new HttpError(422, unsupported)
    check((await usage(tx)) < env.DAILY_EXECUTIONS, "Budget exhausted", 429)
    await tx.submissionResult.deleteMany({ where: { submissionId } })
    await tx.submission.update({
      where: { id: submissionId },
      data: {
        verdict: "PENDING",
        job: {
          update: {
            state: "WAITING",
            reason: null,
            leaseUntil: null,
            checkpoint: {},
            queuedAt: new Date(),
          },
        },
      },
    })
  })
  res.json({ id: submissionId })
})
submissions.get("/admin/queue", staff, async (req, res) => {
  const [used, jobs, counts] = await Promise.all([
    usage(),
    db.judgeJob.findMany({
      orderBy: { queuedAt: "desc" },
      take: 50,
      select: { submissionId: true, state: true, queuedAt: true, reason: true },
    }),
    db.judgeJob.groupBy({ by: ["state"], _count: true }),
  ])
  res.json({
    jobs,
    counts,
    used,
    limit: env.DAILY_EXECUTIONS,
    provider: providerName,
    concurrency: !docker && env.JUDGE0_BATCH ? env.JUDGE0_MAX_CONCURRENT_EXECUTIONS : 1,
    mock,
  })
})
const publicScores = (): Prisma.SubmissionWhereInput => ({
  mock,
  customInput: null,
  problem: { published: true },
  ...visibleScores(),
})
submissions.get("/rankings", async (req, res) => {
  const users = await db.user.findMany({
    select: {
      handle: true,
      submissions: {
        where: { ...publicScores(), verdict: "AC" },
        select: { problemId: true },
        distinct: ["problemId"],
      },
    },
  })
  res.json(
    users
      .map((u) => ({ handle: u.handle, solved: u.submissions.length }))
      .sort((a, b) => b.solved - a.solved || a.handle.localeCompare(b.handle)),
  )
})
submissions.get("/profiles/:handle", async (req, res) => {
  const u = await db.user.findUniqueOrThrow({
    where: { handle: id.parse(req.params.handle) },
    select: {
      handle: true,
      role: true,
      createdAt: true,
      submissions: { where: publicScores(), select: { problemId: true, verdict: true } },
      contests: { include: { contest: { select: { name: true } } } },
    },
  })
  const solved = [...new Set(u.submissions.filter((s) => s.verdict === "AC").map((s) => s.problemId))]
  const attempted = [
    ...new Set(u.submissions.map((s) => s.problemId).filter((id) => !solved.includes(id))),
  ]
  res.json({
    handle: u.handle,
    role: u.role,
    createdAt: u.createdAt,
    solved,
    attempted,
    contests: u.contests.map((c) => ({ id: c.contestId, name: c.contest.name, virtual: c.virtual })),
  })
})
