import type { Verdict, Format } from "@prisma/client"
import type { Standing } from "@moj/shared"
type Block = {
  name: string
  points: number
  requires: string[]
  rule: "ALL" | "PER_TEST"
  tests: Verdict[]
}
const round = (x: number) => Math.round(x * 1e6) / 1e6
export function score(blocks: Block[], binary = false) {
  if (!blocks.length || blocks.some((b) => !b.tests.length)) throw Error("Missing tests")
  const passed = new Set<string>()
  const all = blocks.flatMap((b) => b.tests)
  const failure = all.find((v) => v !== "AC")
  const fatal = all.includes("IE") ? "IE" : all.includes("CE") ? "CE" : null
  const groups = blocks.map((b) => {
    const count = b.tests.filter((v) => v === "AC").length
    const enabled = b.requires.every((n) => passed.has(n))
    const full = enabled && count === b.tests.length
    if (full) passed.add(b.name)
    const value = full
      ? b.points
      : enabled && b.rule === "PER_TEST"
        ? (b.points * count) / b.tests.length
        : 0
    return { name: b.name, max: b.points, score: fatal || (binary && failure) ? 0 : round(value) }
  })
  const points = round(groups.reduce((s, g) => s + g.score, 0))
  const verdict: Verdict = fatal ?? (!failure ? "AC" : points > 0 ? "PARTIAL" : failure)
  return { verdict, score: points, groups }
}
type Entry = {
  handle: string
  problemId: string
  score: number
  verdict: Verdict
  minutes: number
  id: number
}
export function standings(format: Format, participants: string[], submissions: Entry[]): Standing[] {
  const board = new Map<string, Standing>(
    participants.map((handle) => [handle, { handle, score: 0, penalty: 0, cells: {} }]),
  )
  for (const s of [...submissions].sort((a, b) => a.id - b.id)) {
    const row = board.get(s.handle)
    if (!row || ["PENDING", "RUNNING", "COMPILING", "IE", "EXECUTED"].includes(s.verdict)) continue
    if (!Object.hasOwn(row.cells, s.problemId))
      Object.defineProperty(row.cells, s.problemId, {
        enumerable: true,
        value: { score: 0, wrong: 0, solved: false, minutes: 0 },
      })
    const cell = row.cells[s.problemId]
    if (format === "IOI") {
      cell.score = Math.max(cell.score, s.score)
      if (s.verdict === "AC") cell.solved = true
    } else if (!cell.solved) {
      if (s.verdict === "AC") {
        cell.solved = true
        cell.minutes = s.minutes
        row.penalty += s.minutes + 20 * cell.wrong
      } else if (s.verdict !== "CE") cell.wrong++
    }
  }
  for (const row of board.values())
    row.score = round(
      Object.values(row.cells).reduce((a, c) => a + (format === "IOI" ? c.score : Number(c.solved)), 0),
    )
  return [...board.values()].sort(
    (a, b) => b.score - a.score || a.penalty - b.penalty || a.handle.localeCompare(b.handle),
  )
}
