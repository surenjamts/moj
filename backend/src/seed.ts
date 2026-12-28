import { publicProblem, publicContests } from "./publicArchive"
import { randomInt } from "node:crypto"
import { db, locked } from "./db"
import { examples, Example } from "./examples"
import { saveProblem } from "./controllers/problems"
import { problemSchema } from "./validation/problem"
function fixture(e: Example, n: number) {
  const r = (max: number) => randomInt(max)
  const a = Array.from({ length: n }, () => r(200) + 1)
  const data =
    e.id === "MOJ001"
      ? [r(n * 1000), -r(n * 1000)]
      : e.id === "MOJ003"
        ? [n, r(n) + 1, ...a]
        : e.id === "MOJ004"
          ? [n, ...a.map((x) => x % 2)]
          : e.id === "MOJ005"
            ? [n]
            : [n, ...a]
  const value = e.solve(data)
  if (!Number.isSafeInteger(value)) throw Error("Invalid generated test")
  return { input: data.join(" ") + "\n", output: value + "\n", name: "case" + n }
}
export async function seed() {
  for (const e of [...examples].reverse()) {
    if (e.solve(e.sample.split(/\s+/).map(Number)) !== Number(e.answer)) throw Error("Invalid sample")
    if (await db.problem.findUnique({ where: { id: e.id } })) continue
    await locked(async (tx) => {
      const p = await saveProblem(tx, problemSchema.parse(publicProblem(e)), true)
      for (const g of p.groups) {
        await tx.testCase.createMany({
          data: (g.name === "A" ? [2, 3] : [13, 24, 37]).map((n) => ({
            groupId: g.id,
            ...fixture(e, n),
          })),
        })
      }
    })
  }

  for (const { problemIds, ...data } of publicContests) {
    await db.contest.upsert({
      where: { id: data.id },
      update: {},
      create: {
        ...data,
        problems: { create: problemIds.map((problemId, position) => ({ problemId, position })) },
      },
    })
  }
}
seed()
  .then(() => console.log("MOJ demo archive ready"))
  .finally(() => db.$disconnect())
