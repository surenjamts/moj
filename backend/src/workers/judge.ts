import { randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { Prisma, Verdict } from "@prisma/client"
import { db, locked, midnight, Tx } from "../db"
import { docker, env, mock } from "../config"
import { provider } from "../services/judge0"
import { LocalProvider, Outcome, Program, Provider, ProviderFailure } from "../services/judge0/provider"
import { score } from "../services/scoring"
import { checkers } from "../services/checkers"

type Progress = {
  results?: Outcome[]
  sending?: boolean
  tokens?: string[]
  deadline?: number
  localReserved?: boolean
}
const lease = () => new Date(Date.now() + (docker ? 75000 : 45000))
// A provider change must never forward a queued local submission to a remote server.
const localCompiler = { startsWith: "Docker · " }
const submission = { mock, compiler: docker ? localCompiler : { not: localCompiler } }
const json = (data: unknown) => JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue
export async function usage(tx: Tx = db) {
  return (
    (
      await tx.judgeUsage.aggregate({
        _sum: { executions: true },
        where: { createdAt: { gte: midnight() }, mock },
      })
    )._sum.executions ?? 0
  )
}
export async function claim() {
  return locked(async (tx) => {
    const active = await tx.judgeJob.findFirst({ where: { state: "ACTIVE", submission } })
    if (active && active.leaseUntil! > new Date()) return null
    const job =
      active ??
      (await tx.judgeJob.findFirst({
        where: { state: "WAITING", submission },
        orderBy: [{ queuedAt: "asc" }, { submissionId: "asc" }],
      }))
    if (!job) return null
    if (
      !active &&
      (await tx.judgeJob.findFirst({
        where: { state: "DONE", leaseUntil: { gt: new Date() }, submission: { mock } },
      }))
    )
      return null
    return tx.judgeJob.update({
      where: { submissionId: job.submissionId },
      data: { state: "ACTIVE", leaseUntil: lease(), owner: randomUUID(), reason: null },
    })
  })
}
const peak = (values: (number | undefined)[]) =>
  values.reduce<number | undefined>(
    (a, x) => (x === undefined ? a : a === undefined ? x : Math.max(a, x)),
    undefined,
  )
const inflight = (v: Verdict) => v === "COMPILING" || v === "PENDING" || v === "RUNNING"
export async function workOnce(adapter: Provider | LocalProvider = provider) {
  const job = await claim()
  if (!job) return false
  const { submissionId, owner } = job
  const where = { submissionId, owner }
  const state = job.checkpoint as Progress
  const uncertainOnArrival = !!state.sending
  const save = async () =>
    db.judgeJob.update({ where, data: { checkpoint: json(state), leaseUntil: lease() } })
  const status = async (verdict: Verdict) =>
    db.$transaction([
      db.judgeJob.update({ where, data: { leaseUntil: lease() } }),
      db.submission.update({ where: { id: submissionId }, data: { verdict } }),
    ])
  const pause = async (reason: string, ms: number) => {
    await db.judgeJob.update({ where, data: { reason, leaseUntil: new Date(Date.now() + ms) } })
    return false
  }
  try {
    const sub = await db.submission.findUniqueOrThrow({
      where: { id: submissionId },
      include: {
        problem: {
          include: {
            groups: {
              orderBy: { position: "asc" },
              include: { requires: { include: { parent: true } }, _count: { select: { tests: true } } },
            },
          },
        },
      },
    })
    if (sub.mock !== mock || state.sending) throw Error("Ambiguous dispatch")
    const p = sub.problem
    const custom = sub.customInput !== null
    const total = custom ? 1 : p.groups.reduce((n, g) => n + g._count.tests, 0)
    if (!total) throw Error("No tests")
    const results = (state.results ??= [])
    const batch = !docker && env.JUDGE0_BATCH ? env.JUDGE0_MAX_CONCURRENT_EXECUTIONS : 1
    let program: Program | undefined
    while (results.length < total && !results.some((r) => r.verdict === "CE")) {
      const offset = results.length
      // Bound memory to the current batch, regardless of archive size.
      const tests = custom
        ? [{ input: sub.customInput!, output: "" }]
        : await db.testCase.findMany({
            where: { group: { problemId: p.id } },
            select: { input: true, output: true },
            orderBy: [{ group: { position: "asc" } }, { name: "asc" }],
            skip: offset,
            take: state.tokens?.length ?? batch,
          })
      const record = async (responses: Outcome[]) => {
        for (const [i, r] of responses.entries()) {
          if (r.verdict === "IE") throw Error("Provider error")
          if (r.verdict === "AC")
            r.verdict = custom
              ? "EXECUTED"
              : checkers[p.checker](tests[i].output, r.stdout ?? "", p.tolerance)
                ? "AC"
                : "WA"
          if (!custom) delete r.stdout
          results.push(r)
        }
        delete state.tokens
        delete state.deadline
        delete state.localReserved
        await save()
      }
      if (!state.tokens) {
        const language = program
          ? undefined
          : (await adapter.languages()).find(
              (l) => l.name === sub.language && l.compiler === sub.compiler,
            )
        if (!program && !language) throw Error("Compiler unavailable")
        const count = state.localReserved
          ? 1
          : await locked(async (tx) => {
              const remaining = env.DAILY_EXECUTIONS - (await usage(tx))
              if (remaining <= 0) return 0
              const executions = Math.min(remaining, tests.length)
              if ("compile" in adapter) state.localReserved = true
              else state.sending = true
              await tx.judgeJob.update({ where, data: { checkpoint: json(state), leaseUntil: lease() } })
              await tx.judgeUsage.create({ data: { submissionId, executions, mock } })
              return executions
            })
        if (!count) return pause("DAILY_BUDGET", 30000)
        if ("compile" in adapter) {
          // Only the reservation and checked outcomes survive restart. Recompile on recovery.
          if (!program) {
            await status("COMPILING")
            const compiled = await adapter.compile(sub.source, language!)
            if (typeof compiled !== "function") {
              await record([compiled])
              break
            }
            program = compiled
            await status("RUNNING")
          }
          await record([
            await program({ input: tests[0].input, timeMs: p.timeMs, memoryMb: p.memoryMb }),
          ])
          continue
        }
        state.tokens = await adapter.submit(
          tests.slice(0, count).map((t) => ({
            input: t.input,
            source: sub.source,
            language: language!,
            timeMs: p.timeMs,
            memoryMb: p.memoryMb,
          })),
        )
        state.deadline = Date.now() + env.JUDGE0_TIMEOUT_SECONDS * 1000
        state.sending = false
        await save()
      }
      if ("compile" in adapter) throw Error("Unexpected hosted checkpoint")
      let wait = 300
      for (;;) {
        if (Date.now() > state.deadline!) throw Error("Poll timeout")
        let responses: Outcome[] = []
        try {
          responses = await adapter.poll(state.tokens!)
        } catch (e) {
          if (e instanceof ProviderFailure && e.status < 500 && e.status !== 429) throw e
        }
        if (responses.length === state.tokens!.length && !responses.some((r) => inflight(r.verdict))) {
          await record(responses)
          break
        }
        const v = responses.some((r) => r.verdict === "COMPILING")
          ? "COMPILING"
          : responses.some((r) => r.verdict === "RUNNING")
            ? "RUNNING"
            : "PENDING"
        await status(v)
        await sleep(wait)
        wait = Math.min(wait * 2, 5000)
      }
      if (results.some((r) => r.verdict === "CE")) break
    }
    let cursor = 0
    const final =
      custom || results.some((r) => r.verdict === "CE")
        ? { verdict: custom ? results[0].verdict : ("CE" as const), score: 0, groups: [] }
        : score(
            p.groups.map((g) => ({
              name: g.name,
              points: g.points,
              rule: g.rule,
              requires: g.requires.map((x) => x.parent.name),
              tests: Array.from({ length: g._count.tests }, () => results[cursor++].verdict),
            })),
            p.binary,
          )
    await db.$transaction([
      db.judgeJob.update({
        where,
        data: { state: "DONE", owner: null, leaseUntil: null, checkpoint: {} },
      }),
      db.submission.update({
        where: { id: submissionId },
        data: {
          verdict: final.verdict,
          result: {
            create: {
              score: final.score,
              maxScore: custom ? 0 : p.maxScore,
              groups: final.groups,
              timeMs: peak(results.map((r) => r.timeMs)),
              memoryKb: peak(results.map((r) => r.memoryKb)),
              compilerMessage: results.find((r) => r.compilerMessage)?.compilerMessage,
              customOutput: custom ? results[0].stdout : undefined,
              tests: {
                create: results.map(({ timeMs, memoryKb, verdict }, position) => ({
                  position,
                  timeMs,
                  memoryKb,
                  verdict,
                })),
              },
            },
          },
        },
      }),
    ])
    return true
  } catch (error) {
    const reason =
      error instanceof ProviderFailure
        ? "PROVIDER_" + error.status
        : state.sending
          ? "DISPATCH_UNCERTAIN"
          : docker
            ? "DOCKER_ERROR"
            : "PROVIDER_ERROR"
    await db.$transaction([
      db.judgeJob.update({
        where,
        data: {
          state: "DONE",
          reason,
          owner: null,
          leaseUntil:
            error instanceof ProviderFailure || (state.sending && !uncertainOnArrival)
              ? new Date(Date.now() + 60000)
              : null,
          checkpoint: {},
        },
      }),
      db.submission.update({ where: { id: submissionId }, data: { verdict: "IE" } }),
    ])
    return false
  }
}
export async function runWorker(signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      if (await workOnce()) continue
    } catch {
      console.error("Worker unavailable. Waiting for lease recovery.")
    }
    await sleep(1000, undefined, { signal }).catch(() => {})
  }
}
