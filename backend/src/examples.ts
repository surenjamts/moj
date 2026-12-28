import { readFileSync } from "node:fs"
import { resolve } from "node:path"

type Solver = (a: number[]) => number
export type Example = {
  id: string
  title: string
  en: string
  body: string
  english: string
  input: string
  output: string
  constraints: string
  tag: string
  difficulty: number
  sample: string
  answer: string
  explanation: string
  editorial: string
  cpp: string
  solve: Solver
}
const archive = (name: string) => readFileSync(resolve(__dirname, "../../archive", name), "utf8")
const solvers: Record<string, Solver> = {
  MOJ001: ([a, b]) => a + b,
  MOJ002: ([n, ...a]) => a.reduce((m, x) => Math.max(m, x)) - a.reduce((m, x) => Math.min(m, x)),
  MOJ003: ([n, k, ...a]) => a.sort((a, b) => a - b)[k - 1],
  MOJ004: ([n, ...a]) =>
    a
      .join("")
      .split("0")
      .reduce((m, s) => Math.max(m, s.length), 0),
  MOJ005: ([n]) => {
    if (n < 1 || n > 40) return NaN
    let a = 1,
      b = 1
    for (let i = 1; i < n; i++) [a, b] = [b, a + b]
    return b
  },
  MOJ006: ([n, ...a]) =>
    a
      .sort((a, b) => a - b)
      .slice(1)
      .reduce((m, x, i) => Math.min(m, x - a[i]), Infinity),
}
const data: Omit<Example, "cpp" | "solve">[] = JSON.parse(archive("problems.json"))
export const examples: Example[] = data.map((e) => ({
  ...e,
  cpp: archive(e.id + ".cpp"),
  solve: solvers[e.id],
}))
