import { credentials, hash } from "./middleware/auth"
import { db } from "./db"
async function main() {
  const { handle, password } = credentials.parse({
    handle: process.env.ADMIN_HANDLE,
    password: process.env.ADMIN_PASSWORD,
  })
  const data = { password: await hash(password), role: "ADMIN" as const }
  await db.$transaction([
    db.user.upsert({ where: { handle }, create: { handle, ...data }, update: data }),
    db.session.deleteMany({ where: { user: { handle } } }),
  ])
  console.log("Admin ready:", handle)
}
main().finally(() => db.$disconnect())
