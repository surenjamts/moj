import { Router } from "express"
import multer from "multer"
import { staff, admin } from "../middleware/auth"
import { db, check, locked } from "../db"
import { id, problemSchema } from "../validation/problem"
import {
  accessible,
  listProblems,
  mutable,
  present,
  problemInclude,
  saveProblem,
} from "../controllers/problems"
import { importZip, parseTests, decode } from "../validation/import"
import { importProblems } from "../services/cms"
export const problems = Router()
problems.get("/problems", async (req, res) => res.json(await listProblems(req.user?.id)))
problems.get("/problems/:id", async (req, res) => {
  const p = await db.problem.findUnique({
    where: { id: id.parse(req.params.id) },
    include: problemInclude,
  })
  check(p && accessible(p), "Problem unavailable", 404)
  res.json(present(p))
})
problems.get("/admin/problems", staff, async (req, res) => res.json(await listProblems(undefined, true)))
const archives = multer({
  storage: multer.memoryStorage(),
  limits: { files: 9, fileSize: 8388608, fields: 2, fieldSize: 3 * 1024 * 1024 },
})
problems.post("/admin/problems/import", staff, archives.array("files", 9), async (req, res) => {
  const files = req.files as Express.Multer.File[] | undefined
  check(files?.length, "Select a problem ZIP")
  res.json(await importProblems(files, { target: req.body.target, draft: req.body.draft }))
})
problems.post("/admin/problems", staff, async (req, res) =>
  res
    .status(201)
    .json(present(await locked((tx) => saveProblem(tx, problemSchema.parse(req.body), true)), true)),
)
problems.put("/admin/problems/:id", staff, async (req, res) => {
  const data = problemSchema.parse(req.body)
  check(data.id === req.params.id, "Problem ID mismatch")
  res.json(present(await locked((tx) => saveProblem(tx, data)), true))
})
problems.delete("/admin/problems/:id", admin, async (req, res) => {
  const problemId = id.parse(req.params.id)
  await locked(async (tx) => {
    await mutable(tx, problemId)
    await tx.problem.delete({ where: { id: problemId } })
  })
  res.json({ ok: true })
})
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 2, fileSize: 8388608, fields: 0 },
})
problems.post("/admin/groups/:id/tests", staff, upload.array("files", 2), async (req, res) => {
  const groupId = id.parse(req.params.id)
  const files = req.files as Express.Multer.File[]
  check(files?.length, "Select a ZIP or input/output pair")
  const tests =
    files.length === 1
      ? await importZip(files[0].buffer)
      : parseTests(new Map(files.map((f) => [f.originalname, decode(f.buffer)])))
  await locked(async (tx) => {
    const group = await tx.subtask.findUniqueOrThrow({ where: { id: groupId } })
    await mutable(tx, group.problemId)
    if (files.length === 1) await tx.testCase.deleteMany({ where: { groupId } })
    else await tx.testCase.deleteMany({ where: { groupId, name: tests[0].name } })
    await tx.testCase.createMany({ data: tests.map((t) => ({ ...t, groupId })) })
  })
  res.json({ count: tests.length })
})
