import { app } from "./app"
import { env, mock } from "./config"
import { db } from "./db"
import { runWorker } from "./workers/judge"
const abort = new AbortController()
const server = app.listen(
  env.PORT,
  process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1",
  () => console.log("MOJ API", env.PORT, mock ? "Offline mock" : "Judge0"),
)
const worker = runWorker(abort.signal)
for (const event of ["SIGINT", "SIGTERM"])
  process.once(event, () => {
    abort.abort()
    server.close(async () => {
      await worker
      await db.$disconnect()
    })
  })
