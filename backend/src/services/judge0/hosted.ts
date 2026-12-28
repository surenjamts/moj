import { z } from "zod"
import { env } from "../../config"
import { Provider, Compiler, Execution, Outcome, ProviderFailure } from "./provider"
const encode = (s: string) => Buffer.from(s).toString("base64")
const decode = (s?: string | null) =>
  Buffer.from(s ?? "", "base64")
    .toString("utf8")
    .replaceAll("\0", "�")
const result = z.object({
  token: z.string(),
  status: z.object({ id: z.number(), description: z.string() }),
  stdout: z.string().nullish(),
  compile_output: z.string().nullish(),
  time: z.coerce.number().nonnegative().nullish(),
  memory: z.number().int().nonnegative().nullish(),
})
export function mapResult(r: z.infer<typeof result>): Outcome {
  const id = r.status.id
  const label = r.status.description.toLowerCase()
  const metrics = { timeMs: r.time == null ? undefined : r.time * 1000, memoryKb: r.memory ?? undefined }
  if (label === "compiling") return { verdict: "COMPILING" }
  if (id === 1 || id === 2) return { verdict: id === 1 ? "PENDING" : "RUNNING" }
  if (id === 3) return { ...metrics, verdict: "AC", stdout: decode(r.stdout) }
  if (id === 6) return { verdict: "CE", compilerMessage: decode(r.compile_output).slice(0, 8000) }
  if (label === "memory limit exceeded") return { ...metrics, verdict: "MLE" }
  // SIGXFSZ alone may be a limit on a file other than stdout.
  if (label === "output limit exceeded") return { ...metrics, verdict: "OLE" }
  return {
    ...metrics,
    verdict: id === 4 ? "WA" : id === 5 ? "TLE" : (id >= 7 && id <= 12) || id === 14 ? "RE" : "IE",
  }
}
export class Hosted implements Provider {
  private loading?: Promise<Compiler[]>
  private retryAt = 0
  private cache?: { expires: number; list: Compiler[] }
  constructor(private http: typeof fetch = fetch) {}
  private async call(path: string, payload?: unknown) {
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (env.JUDGE0_AUTH_MODE === "rapidapi") {
      if (!env.JUDGE0_API_KEY) throw new ProviderFailure(503)
      headers["X-RapidAPI-Key"] = env.JUDGE0_API_KEY
      headers["X-RapidAPI-Host"] = env.JUDGE0_RAPIDAPI_HOST
    } else if (env.JUDGE0_API_KEY) headers["X-Auth-Token"] = env.JUDGE0_API_KEY
    const resp = await this.http(env.JUDGE0_BASE_URL.replace(/\/$/, "") + path, {
      method: payload ? "POST" : "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      body: payload ? JSON.stringify(payload) : undefined,
    }).catch(() => {
      throw new ProviderFailure(503)
    })
    if (!resp.ok) throw new ProviderFailure(resp.status)
    return resp.json()
  }
  async languages() {
    if (this.cache && this.cache.expires > Date.now()) return this.cache.list
    if (this.retryAt > Date.now()) throw new ProviderFailure(503)
    this.loading ??= this.discover()
      .catch((e) => {
        this.retryAt = Date.now() + 30000
        throw e
      })
      .finally(() => {
        this.loading = undefined
      })
    return this.loading
  }
  async catalog() {
    return z
      .array(z.object({ id: z.number().int(), name: z.string() }))
      .parse(await this.call("/languages"))
      .filter((x) => /^C\+\+(?:\s|$|17|20)/i.test(x.name))
  }
  private async discover() {
    const langs = await this.catalog()
    // Generic Judge0 entries advertise the compiler version instead of the dialect.
    const gcc = langs
      .flatMap((c) => {
        const major = Number(c.name.match(/^C\+\+ \(GCC (\d+)\./)?.[1])
        return major >= 9 ? [{ language: c, major }] : []
      })
      .sort((a, b) => b.major - a.major)
    const list: Compiler[] = []
    for (const [name, configured] of [
      ["C++17", env.JUDGE0_CPP_LANGUAGE_ID],
      ["C++20", env.JUDGE0_CPP20_LANGUAGE_ID],
    ] as const) {
      const l = configured
        ? langs.find((x) => x.id === Number(configured))
        : (langs.find((x) => x.name.startsWith(name)) ??
          (name === "C++17" ? gcc[0]?.language : undefined))
      if (!l && configured) throw new ProviderFailure(422)
      if (l)
        list.push({
          name: name,
          compiler: l.name,
          id: l.id,
          flag: l.name.startsWith(name) ? undefined : "-std=c++" + name.slice(-2),
        })
    }
    if (!list.length) throw new ProviderFailure(422)
    this.cache = { expires: Date.now() + 300000, list }
    return list
  }
  async submit(items: Execution[]) {
    const bodies = items.map((i) => ({
      language_id: i.language.id,
      compiler_options: i.language.flag,
      source_code: encode(i.source),
      stdin: encode(i.input),
      cpu_time_limit: i.timeMs / 1000,
      wall_time_limit: Math.ceil((i.timeMs / 1000) * 3) + 1,
      memory_limit: i.memoryMb * 1024,
      enable_network: false,
      max_file_size: 1024,
    }))
    const response =
      bodies.length > 1
        ? await this.call("/submissions/batch?base64_encoded=true", { submissions: bodies })
        : [await this.call("/submissions?base64_encoded=true&wait=false", bodies[0])]
    return z
      .array(z.object({ token: z.string().regex(/^[\w-]{1,128}$/) }))
      .length(items.length)
      .parse(response)
      .map((t) => t.token)
  }
  async poll(tokens: string[]) {
    const suffix = "base64_encoded=true&fields=token,stdout,time,memory,compile_output,status"
    const data =
      tokens.length > 1
        ? z
            .object({ submissions: z.array(result) })
            .parse(await this.call("/submissions/batch?tokens=" + tokens.join(",") + "&" + suffix))
            .submissions
        : [result.parse(await this.call("/submissions/" + tokens[0] + "?" + suffix))]
    return tokens.map((t) => mapResult(data.find((r) => r.token === t)!))
  }
}
