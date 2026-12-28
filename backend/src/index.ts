import { app } from "./app"
import { env, judgeConfigured, mock } from "./config"
import { db } from "./db"
import { runWorker } from "./workers/judge"
const abort = new AbortController()
const server = app.listen(
  env.PORT,
  process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1",
  () => console.log("MOJ API", env.PORT, mock ? "Offline mock" : "Judge0"),
)
const worker = judgeConfigured ? runWorker(abort.signal) : Promise.resolve()
if (!judgeConfigured) console.warn("Judging paused until RapidAPI credentials are configured")
for (const event of ["SIGINT", "SIGTERM"])
  process.once(event, () => {
    abort.abort()
    server.close(async () => {
      await worker
      await db.$disconnect()
    })
  })
