import express, { ErrorRequestHandler } from "express"
import helmet from "helmet"
import cors from "cors"
import { rateLimit } from "express-rate-limit"
import { Prisma } from "@prisma/client"
import { ZodError } from "zod"
import { MulterError } from "multer"
import { env } from "./config"
import { HttpError } from "./db"
import { identify } from "./middleware/auth"
import { auth } from "./routes/auth"
import { problems } from "./routes/problems"
import { contests } from "./routes/contests"
import { submissions } from "./routes/submissions"
export const app = express()
app.set("trust proxy", env.TRUST_PROXY_HOPS)
app.use(
  helmet(),
  cors({ origin: env.FRONTEND_ORIGIN }),
  rateLimit({ limit: 240, windowMs: 60000, message: { error: "Rate limit" } }),
)
app.get("/health", (_, res) => res.json({ status: "ok" }))
app.use(
  "/api",
  (req, res, next) => {
    if (process.env.NODE_ENV === "production" && !req.secure) {
      res.sendStatus(403)
      return
    }
    res.set("Cache-Control", "no-store")
    next()
  },
  express.json({ limit: "3mb" }),
  identify,
  auth,
  problems,
  contests,
  submissions,
)
app.use((_, res) => res.status(404).json({ error: "Not found" }))
const errors: ErrorRequestHandler = (e, req, res, next) => {
  if (e instanceof HttpError) res.status(e.status).json({ error: e.message })
  else if (e instanceof ZodError)
    res.status(400).json({
      error: e.issues
        .slice(0, 3)
        .map((i) => i.path.join(".") + " " + i.message)
        .join(", "),
    })
  else if (e instanceof MulterError || e.status === 400 || e.status === 413)
    res.status(400).json({ error: "Invalid request or upload size" })
  else if (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    ["P2002", "P2003", "P2025"].includes(e.code)
  )
    res
      .status(e.code === "P2025" ? 404 : 409)
      .json({ error: e.code === "P2025" ? "Not found" : "Duplicate or referenced record" })
  else {
    console.error("API error", e.name, e.code)
    res.status(500).json({ error: "Internal server error" })
  }
}
app.use(errors)
