import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto"
import { RequestHandler } from "express"
import { User } from "@moj/shared"
import { db, check } from "../db"
import { z } from "zod"
declare global {
  namespace Express {
    interface Request {
      user?: User
      sessionHash?: string
    }
  }
}
export const credentials = z.object({
  handle: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_]{3,30}$/)
    .toLowerCase(),
  password: z.string().min(10).max(128),
})
let hashing = 0
async function derive(pass: string, salt: string) {
  check(hashing < 2, "Login busy, try again shortly", 429)
  hashing++
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(pass, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }, (err, key) =>
        err ? reject(err) : resolve(key),
      ),
    )
  } finally {
    hashing--
  }
}
export async function hash(pass: string) {
  const salt = randomBytes(16).toString("hex")
  return salt + "." + (await derive(pass, salt)).toString("hex")
}
export async function verify(pass: string, stored: string) {
  const [salt, key] = stored.split(".")
  return timingSafeEqual(await derive(pass, salt), Buffer.from(key, "hex"))
}
export const digest = (token: string) => createHash("sha256").update(token).digest("hex")
export const publicUser = { id: true, handle: true, role: true }
export const identify: RequestHandler = async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  if (token) {
    req.sessionHash = digest(token)
    const session = await db.session.findUnique({
      where: { hash: req.sessionHash },
      include: { user: { select: publicUser } },
    })
    if (session && session.expires > new Date()) req.user = session.user
  }
  next()
}
export const authenticated: RequestHandler = (req, res, next) => {
  check(req.user, "Login required", 401)
  next()
}
export const staff: RequestHandler = (req, res, next) => {
  check(req.user && req.user.role !== "STUDENT", "Staff only", 403)
  next()
}
export const admin: RequestHandler = (req, res, next) => {
  check(req.user?.role === "ADMIN", "Admin only", 403)
  next()
}
