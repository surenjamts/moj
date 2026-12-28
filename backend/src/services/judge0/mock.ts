import { Provider, Execution, Outcome } from "./provider"
import { examples } from "../../examples"
function fixture(source: string) {
  const normalized = source.trim().replaceAll("\r", "")
  const example = examples.find((e) => e.cpp.trim().replaceAll("\r", "") === normalized)
  if (example) return { example }
  const literal = normalized.match(
    /^#include\s*<iostream>\s*int\s+main\s*\(\s*\)\s*\{\s*std::cout\s*<<\s*("(?:[^"\\\x00-\x1f]|\\["\\nt])*"|-?(?:0|[1-9]\d*))\s*;\s*\}$/,
  )
  if (!literal) return null
  const value = JSON.parse(literal[1])
  if (typeof value === "number" && !Number.isSafeInteger(value)) return null
  return { stdout: String(value) }
}
// No C++ interpretation. Only reproduce the bundled fixtures and literal output programs.
export function simulate(source: string, input: string): Outcome {
  const match = fixture(source)
  const example = match?.example
  if (example) {
    const data = input.trim().split(/\s+/).map(Number)
    if (!data.every(Number.isSafeInteger) || data.length > 200000) return { verdict: "IE" }
    if (example.id === "MOJ002" && data.length < 2) return { verdict: "IE" }
    const answer = example.solve(data)
    return Number.isFinite(answer) ? { verdict: "AC", stdout: String(answer) + "\n" } : { verdict: "IE" }
  }
  if (match?.stdout !== undefined) return { verdict: "AC", stdout: match.stdout }
  return {
    verdict: "IE",
    compilerMessage:
      "Offline mock supports only the bundled reference solutions and simple literal output fixtures.",
  }
}
export class Offline implements Provider {
  validate(source: string, customInput?: string | null) {
    if (!fixture(source)) return "OFFLINE_SOURCE_UNSUPPORTED"
    if (customInput != null && simulate(source, customInput).verdict === "IE")
      return "OFFLINE_INPUT_UNSUPPORTED"
  }
  async languages() {
    return [{ name: "C++17", id: 0, compiler: "Offline mock" }]
  }
  async submit(items: Execution[]) {
    return items.map((i) => Buffer.from(JSON.stringify(simulate(i.source, i.input))).toString("base64"))
  }
  async poll(tokens: string[]): Promise<Outcome[]> {
    return tokens.map((t) => JSON.parse(Buffer.from(t, "base64").toString()))
  }
}
