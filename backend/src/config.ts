import "dotenv/config"
import { z } from "zod"
const integer = (fallback: number, min = 1, max = 1e9) =>
  z.coerce.number().int().min(min).max(max).default(fallback)
export const env = z
  .object({
    DATABASE_URL: z.string().min(1),
    PORT: integer(4000),
    FRONTEND_ORIGIN: z.string().default("http://localhost:5173"),
    JUDGE_PROVIDER: z.enum(["mock", "docker", "judge0"]).default("mock"),
    DOCKER_JUDGE_IMAGE: z
      .string()
      .regex(/^[a-z0-9][a-zA-Z0-9._/:@-]*$/)
      .default("moj-judge:1"),
    JUDGE0_BASE_URL: z.url().default("https://ce.judge0.com"),
    JUDGE0_API_KEY: z.string().default(""),
    JUDGE0_AUTH_MODE: z.enum(["standard", "rapidapi"]).default("standard"),
    JUDGE0_RAPIDAPI_HOST: z.string().default(""),
    JUDGE0_CPP_LANGUAGE_ID: z.string().optional(),
    JUDGE0_CPP20_LANGUAGE_ID: z.string().optional(),
    JUDGE0_MAX_CONCURRENT_EXECUTIONS: integer(2, 1, 20),
    JUDGE0_BATCH: z.stringbool().default(false),
    JUDGE0_TIMEOUT_SECONDS: integer(90, 5, 600),
    DAILY_EXECUTIONS: integer(500, 0),
    DAILY_SUBMISSIONS: integer(40, 0),
    COOLDOWN_SECONDS: integer(5, 0),
    MAX_SOURCE_BYTES: integer(65536, 1, 500000),
    MAX_TEST_BYTES: integer(1048576, 1, 8388608),
    CMS_MAPPING_FILE: z.string().optional(),
    TRUST_PROXY_HOPS: integer(0, 0, 10),
  })
  .parse(process.env)
export const mock = env.JUDGE_PROVIDER === "mock"
export const docker = env.JUDGE_PROVIDER === "docker"
export const providerName = mock ? "Mock" : docker ? "Docker" : "Judge0"
// Keep the archive and accounts available while the operator provisions RapidAPI.
export const judgeConfigured =
  mock || docker || env.JUDGE0_AUTH_MODE !== "rapidapi" || !!env.JUDGE0_API_KEY
if (
  env.JUDGE_PROVIDER === "judge0" &&
  (!env.JUDGE0_BASE_URL.startsWith("https://") ||
    (env.JUDGE0_AUTH_MODE === "rapidapi" && !env.JUDGE0_RAPIDAPI_HOST))
)
  throw Error("Check HTTPS and Judge0 configuration")
if (process.env.NODE_ENV === "production" && (mock || !env.FRONTEND_ORIGIN.startsWith("https://")))
  throw Error("Production requires HTTPS and a real judging provider")
