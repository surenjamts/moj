import { examples, Example } from "./examples"
import { memoryMb } from "@moj/shared/problem-limits.json"
const attribution = "MOJ · Жишээ / Original demo"
export function publicProblem(e: Example) {
  return {
    id: e.id,
    published: true,
    demo: true,
    difficulty: e.difficulty,
    timeMs: 1000,
    memoryMb: memoryMb.default,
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
  }
}
export const publicContests = (["IOI", "ICPC"] as const).map((format, index) => {
  const id = "practice-" + (index + 1)
  const start = new Date(Date.UTC(2025, 10 - index, 15, 2))

  return {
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

    freeze: null,
    problemIds: examples.slice(index * 3, index * 3 + 3).map((e) => e.id),
  }
})
