import type { Checker } from "@prisma/client"
export type Check = (expected: string, actual: string, tolerance: number) => boolean
const tokens = (s: string) => (s.trim() ? s.trim().split(/\s+/) : [])
const number = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/
function compare(a: string, b: string, t?: number) {
  const expected = tokens(a),
    actual = tokens(b)
  return (
    expected.length === actual.length &&
    expected.every((x, i) => {
      const y = actual[i]
      if (t === undefined || !number.test(x)) return x === y
      const e = Number(x),
        v = Number(y)
      return (
        number.test(y) &&
        Number.isFinite(e) &&
        Number.isFinite(v) &&
        Math.abs(e - v) <= t * Math.max(1, Math.abs(e))
      )
    })
  )
}
export const checkers: Record<Checker, Check> = {
  EXACT: (a, b) => a === b,
  TOKENS: (a, b) => compare(a, b),
  FLOAT: compare,
}
