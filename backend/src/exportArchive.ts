import { writeFileSync } from "node:fs"
import { examples } from "./examples"
import { publicContests, publicProblem } from "./publicArchive"

// Build the interim Pages catalog strictly from the redistributable archive.
// Do not connect to PostgreSQL or include user content in a static build.
const problems = examples.map((example) => {
  const { difficulty, source, ...problem } = publicProblem(example)
  return { ...problem, ready: false, solved: 0, groups: [] }
})
const contests = publicContests.map(({ attribution, url, ...c }) => ({
  ...c,
  participants: 0,
  entries: [],
  problems: problems.filter((p) => c.problemIds.includes(p.id)),
}))
writeFileSync("../frontend/dist/archive.json", JSON.stringify({ problems, contests }))
