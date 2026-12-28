import { fromBuffer, Entry } from "yauzl"
import { crc32 } from "node:zlib"
import { check, HttpError } from "../db"
import { env } from "../config"
const bad = () => new HttpError(400, "Invalid, unsafe or oversized test archive")
export function decode(b: Buffer) {
  check(b.length <= env.MAX_TEST_BYTES && !b.includes(0), "Invalid or oversized test")
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b)
  } catch {
    throw bad()
  }
}
export function parseTests(files: Map<string, string>) {
  const tests = []
  for (const [file, input] of files) {
    check(/^[A-Za-z0-9_-]{1,80}\.(in|out)$/.test(file), "Invalid test name")
    const name = file.split(".")[0]
    const output = files.get(name + ".out")
    check(output !== undefined && files.has(name + ".in"), "Missing input/output pair")
    if (file.endsWith(".in")) tests.push({ name, input, output })
  }
  check(tests.length > 0 && tests.length <= 500, "Expected 1–500 tests")
  return tests
}
export function importZip(bytes: Buffer): Promise<ReturnType<typeof parseTests>> {
  return new Promise((resolve, reject) =>
    fromBuffer(
      bytes,
      { lazyEntries: true, strictFileNames: true, validateEntrySizes: true },
      (err, zip) => {
        if (err || !zip || zip.entryCount > 1001) return reject(bad())
        const files = new Map<string, string>()
        let total = 0
        function fail() {
          zip!.close()
          reject(bad())
        }
        zip.on("error", fail)
        zip.on("end", () => {
          try {
            resolve(parseTests(files))
          } catch (e) {
            reject(e)
          }
        })
        zip.on("entry", (entry: Entry) => {
          if (entry.fileName === "tests/" && entry.uncompressedSize === 0) return zip.readEntry()
          const name = entry.fileName.replace(/^tests\//, "")
          total += entry.uncompressedSize
          if (
            !/^[A-Za-z0-9_-]{1,80}\.(in|out)$/.test(name) ||
            files.has(name) ||
            entry.isEncrypted() ||
            ((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000 ||
            entry.uncompressedSize > env.MAX_TEST_BYTES ||
            total > 16 * 1024 * 1024
          )
            return fail()
          zip.openReadStream(entry, (err, stream) => {
            if (err || !stream) return fail()
            const chunks: Buffer[] = []
            let size = 0
            stream
              .on("error", fail)
              .on("data", (chunk: Buffer) => {
                size += chunk.length
                if (size > entry.uncompressedSize) {
                  stream.destroy()
                  fail()
                  return
                }
                chunks.push(chunk)
              })
              .on("end", () => {
                try {
                  const b = Buffer.concat(chunks)
                  if (b.length !== entry.uncompressedSize || crc32(b) !== entry.crc32) return fail()
                  files.set(name, decode(b))
                  zip.readEntry()
                } catch {
                  fail()
                }
              })
          })
        })
        zip.readEntry()
      },
    ),
  )
}
