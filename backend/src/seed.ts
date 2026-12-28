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
  const attribution = "MOJ · Жишээ / Original demo"
  for (const e of [...examples].reverse()) {
    if (e.solve(e.sample.split(/\s+/).map(Number)) !== Number(e.answer)) throw Error("Invalid sample")
    if (await db.problem.findUnique({ where: { id: e.id } })) continue
    await locked(async (tx) => {
      const p = await saveProblem(
        tx,
        problemSchema.parse({
          id: e.id,
          published: true,
          demo: true,
          difficulty: e.difficulty,
          timeMs: 1000,
          memoryMb: 256,
          maxScore: 100,
          binary: false,
          checker: "TOKENS",
          tolerance: 0.000001,
          samples: [{ input: e.sample, output: e.answer, explanation: e.explanation }],
          statements: ["mn", "en"].map((lang) => ({
            lang,
            title: lang === "mn" ? e.title : e.en,
            body: lang === "mn" ? e.body : e.english,
            input: e.input,
            output: e.output,
            constraints: e.constraints,
          })),
          tags: [e.tag],
          editorial: e.editorial + "\n\n~~~cpp\n" + e.cpp + "\n~~~",
          source: { attribution, url: "", originalContest: "MOJ · " + (e.id < "MOJ004" ? "I" : "II") },
          groups: [
            { name: "A", points: 30, rule: "ALL", requires: [] },
            { name: "B", points: 70, rule: "PER_TEST", requires: ["A"] },
          ],
        }),
        true,
      )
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
  for (const [index, format] of (["IOI", "ICPC"] as const).entries()) {
    const id = "practice-" + (index + 1)
    const start = new Date(Date.UTC(2025, 10 - index, 15, 2))
    await db.contest.upsert({
      where: { id },
      update: {},
      create: {
        id,
        name: "MOJ Бэлтгэл тэмцээн " + (index ? "II" : "I"),
        demo: true,
        year: "2025-2026",
        round: "practice",
        province: "Цахим",
        district: "",
        grade: "6–12",
        start,
        end: new Date(+start + 7200000),
        duration: 120,
        format,
        attribution,
        url: "",
        documents: [],
        results: "",
        problems: {
          create: examples
            .slice(index * 3, index * 3 + 3)
            .map((e, position) => ({ position, problemId: e.id })),
        },
      },
    })
  }
}
seed()
  .then(() => console.log("MOJ demo archive ready"))
  .finally(() => db.$disconnect())
