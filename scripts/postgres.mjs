import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { resolve } from "node:path"
const platform = process.platform === "win32" ? "windows" : process.platform
const dir = resolve(".local/data")
const run = (program, args) =>
  execFileSync(
    resolve(
      "node_modules/@embedded-postgres/" +
        platform +
        "-" +
        process.arch +
        "/native/bin/" +
        program +
        (platform === "windows" ? ".exe" : ""),
    ),
    args,
    { stdio: "inherit", windowsHide: true },
  )
mkdirSync(".local", { recursive: true })
if (process.argv[2] === "stop") {
  run("pg_ctl", ["-D", dir, "-m", "fast", "stop"])
} else {
  if (!existsSync(dir + "/PG_VERSION")) {
    if (existsSync("backend/.env"))
      throw Error(
        "backend/.env exists. For an external database use npm run db:migrate and npm run db:seed.",
      )
    const pass = randomBytes(24).toString("hex")
    writeFileSync(".local/init", pass, { mode: 0o600 })
    try {
      run("initdb", [
        "-D",
        dir,
        "-U",
        "moj",
        "-E",
        "UTF8",
        "--locale=C",
        "-A",
        "scram-sha-256",
        "--pwfile=" + resolve(".local/init"),
      ])
    } finally {
      unlinkSync(".local/init")
    }
    writeFileSync(
      "backend/.env",
      "DATABASE_URL=postgresql://moj:" + pass + "@127.0.0.1:55432/postgres\nJUDGE_PROVIDER=mock\n",
      { mode: 0o600, flag: "wx" },
    )
  }
  let up = false
  try {
    run("pg_ctl", ["-D", dir, "status"])
    up = true
  } catch {}
  if (!up)
    run("pg_ctl", [
      "-D",
      dir,
      "-l",
      resolve(".local/postgres.log"),
      "-o",
      "-h 127.0.0.1 -p 55432",
      "-w",
      "start",
    ])
}
