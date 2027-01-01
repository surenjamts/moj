import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { z } from "zod"
import { env } from "../config"
import type { Compiler, LocalProvider, Program } from "./judge0/provider"

const binaryLimit = 16 * 1024 * 1024
const outputLimit = 1024 * 1024
const metadata = z.object({
  status: z.enum(["OK", "RE", "TLE", "OLE"]),
  ms: z.number().int().nonnegative(),
  kb: z.number().int().nonnegative(),
})
const text = (data: Buffer) => data.toString("utf8").replaceAll("\0", "�")

// No shell, host mounts or submission data in the command line. Keep Docker stderr private.
function cli(args: string[], input = Buffer.alloc(0) as Buffer, timeout = 5000, limit = 8192) {
  return new Promise<{ code: number | null; output: Buffer }>((resolve, reject) => {
    const proc = spawn("docker", args, { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] })
    const parts: Buffer[] = []
    let size = 0
    const abort = () => {
      proc.kill()
      reject(Error("Docker command exceeded limits"))
    }
    const timer = setTimeout(abort, timeout)
    proc.once("error", reject)
    proc.once("close", (code) => {
      clearTimeout(timer)
      resolve({ code, output: Buffer.concat(parts) })
    })
    proc.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) abort()
      else parts.push(chunk)
    })
    proc.stdin.on("error", () => {}) // Docker may reject the request before consuming stdin.
    proc.stdin.end(input)
  })
}

const isolation = [
  "--pull=never",
  "--network=none",
  "--ipc=none",
  "--read-only",
  "--cap-drop=ALL",
  "--security-opt=no-new-privileges",
  "--user=10001:10001",
  "--log-driver=none",
  "--cpus=1",
  "--ulimit=nofile=128:128",
  "--ulimit=core=0:0",
  "--ulimit=fsize=16777216:16777216",
  "--label=moj.judge=1",
]
async function imageId() {
  const r = await cli(["image", "inspect", "-f", "{{.Id}}", env.DOCKER_JUDGE_IMAGE])
  const id = r.output.toString().trim()
  if (r.code !== 0 || !/^sha256:[a-f0-9]{64}$/.test(id)) throw Error("Docker image unavailable")
  return id
}

// Compatible with the cms-practice runner. A run receives a framed executable and ONE input.
async function container(
  image: string,
  std: string,
  payload: Buffer,
  test?: { timeMs: number; memoryMb: number },
) {
  const name = "moj-" + randomUUID()
  const ms = test?.timeMs ?? 15000
  const cap = test ? outputLimit : 65536
  // Space for the supervisor and tmpfs in addition to the program's RSS limit.
  const memory = (test ? test.memoryMb + 24 : 768) + "m"
  const work = "/work:rw,exec,nodev,nosuid,uid=10001,gid=10001,mode=0700,size=" + (test ? 32 : 128) + "m"
  try {
    const { code, output } = await cli(
      [
        "run",
        "-i",
        "--name",
        name,
        ...isolation,
        "--pids-limit=" + (test ? 16 : 64),
        "--memory=" + memory,
        "--memory-swap=" + memory,
        "--tmpfs",
        work,
        image,
        test ? "run" : "compile",
        String(ms),
        String(cap),
        std,
        "-O2",
      ],
      payload,
      ms + 10000,
      (test ? cap : binaryLimit) + 1024,
    )
    // A killed process alone is not evidence of memory exhaustion.
    const state = await cli(["inspect", "--type=container", "-f", "{{.State.OOMKilled}}", name])
    if (state.code !== 0) throw Error("Docker status unavailable")
    if (state.output.toString().trim() === "true")
      return { status: "MLE" as const, ms: undefined, kb: undefined, data: Buffer.alloc(0) }
    const split = output.indexOf(10)
    if (code !== 0 || split < 0 || split > 1024) throw Error("Invalid Docker result")
    const meta = metadata.parse(JSON.parse(output.subarray(0, split).toString()))
    const data = output.subarray(split + 1)
    if (test && meta.kb > test.memoryMb * 1024) return { ...meta, status: "MLE" as const, data }
    return { ...meta, data }
  } finally {
    const removed = await cli(["rm", "-f", name])
    if (removed.code !== 0) throw Error("Could not remove judge container")
  }
}

export class Docker implements LocalProvider {
  private catalog?: Promise<{ image: string; list: Compiler[] }>
  private expires = 0
  private async discover() {
    const image = await imageId()
    const version = await cli(
      [
        "run",
        "--rm",
        ...isolation,
        "--pids-limit=8",
        "--memory=64m",
        "--entrypoint=g++",
        image,
        "-dumpfullversion",
      ],
      undefined,
      10000,
    )
    const gcc = version.output.toString().trim()
    if (version.code !== 0 || !/^\d+(\.\d+){1,2}$/.test(gcc) || parseInt(gcc) < 10)
      throw Error("Compatible GCC unavailable")
    const compiler = "Docker · GCC " + gcc
    const list: Compiler[] = [
      { id: 17, name: "C++17", compiler },
      { id: 20, name: "C++20", compiler },
    ]
    return { image, list }
  }
  async languages() {
    if (!this.catalog || this.expires < Date.now()) {
      this.expires = Date.now() + 30000
      this.catalog = this.discover().catch((error) => {
        this.expires = Date.now() + 3000
        throw error
      })
    }
    return (await this.catalog).list
  }
  async compile(source: string, language: Compiler) {
    await this.languages()
    const { image, list } = await this.catalog!
    if (!list.some((l) => l.name === language.name && l.compiler === language.compiler))
      throw Error("Compiler changed")
    const std = language.name === "C++20" ? "c++20" : "c++17"
    const compiled = await container(image, std, Buffer.from(source), undefined)
    if (compiled.status !== "OK")
      return {
        verdict: "CE" as const,
        compilerMessage: text(compiled.data).slice(0, 8000) || "Compilation " + compiled.status,
      }
    if (!compiled.data.length || compiled.data.length > binaryLimit)
      throw Error("Invalid executable size")
    const header = Buffer.alloc(4)
    header.writeUInt32BE(compiled.data.length)
    const run: Program = async (test) => {
      const payload = Buffer.concat([header, compiled.data, Buffer.from(test.input)])
      const result = await container(image, std, payload, test)
      const stats = { timeMs: result.ms, memoryKb: result.kb }
      if (result.status !== "OK") return { ...stats, verdict: result.status }
      return { ...stats, verdict: "AC", stdout: text(result.data) }
    }
    return run
  }
}
