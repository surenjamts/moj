import { Router } from "express"
import { randomBytes } from "node:crypto"
import { rateLimit } from "express-rate-limit"
import { z } from "zod"
import { admin, authenticated, credentials, digest, hash, publicUser, verify } from "../middleware/auth"
import { db, check, locked } from "../db"
export const auth = Router()
const limit = rateLimit({ limit: 12, windowMs: 60000, message: { error: "Too many login attempts" } })
auth.post("/register", limit, async (req, res) => {
  const { handle, password } = credentials.parse(req.body)
  res
    .status(201)
    .json(await db.user.create({ data: { handle, password: await hash(password) }, select: publicUser }))
})
auth.post("/login", limit, async (req, res) => {
  const { handle, password } = credentials.parse(req.body)
  const user = await db.user.findUnique({ where: { handle } })
  const ok = await verify(password, user?.password ?? "0." + "0".repeat(128))
  check(user && ok, "Invalid handle or password", 401)
  const token = randomBytes(32).toString("hex")
  await db.session.deleteMany({ where: { expires: { lte: new Date() } } })
  await db.session.create({
    data: { hash: digest(token), expires: new Date(Date.now() + 7 * 86400000), userId: user.id },
  })
  res.json({ token, user: { id: user.id, handle: user.handle, role: user.role } })
})
auth.post("/logout", authenticated, async (req, res) => {
  await db.session.deleteMany({ where: { hash: req.sessionHash } })
  res.json({ ok: true })
})
auth.get("/me", (req, res) => res.json(req.user ?? null))
auth.get("/admin/users", admin, async (req, res) =>
  res.json(await db.user.findMany({ select: publicUser, orderBy: { handle: "asc" } })),
)
auth.patch("/admin/users/:id", admin, async (req, res) => {
  const { role } = z.object({ role: z.enum(["STUDENT", "MODERATOR", "ADMIN"]) }).parse(req.body)
  const id = z.string().max(40).parse(req.params.id)
  check(id !== req.user!.id, "Cannot change your own role")
  res.json(
    await locked(async (tx) => {
      await tx.session.deleteMany({ where: { userId: id } })
      return tx.user.update({ where: { id }, data: { role }, select: publicUser })
    }),
  )
})
