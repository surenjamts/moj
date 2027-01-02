import "dotenv/config"
import test from "node:test"
import assert from "node:assert/strict"
import { zipSync, strToU8 } from "fflate"
import { checkers } from "../src/services/checkers"
import { score, standings } from "../src/services/scoring"
import { mapResult, Hosted } from "../src/services/judge0/hosted"
import { importZip } from "../src/validation/import"
import { splitTests } from "../src/services/cms"
import { simulate } from "../src/services/judge0/mock"
import { examples } from "../src/examples"
import { env } from "../src/config"
import { problemSchema, validateGroups } from "../src/validation/problem"
import { publicProblem } from "../src/publicArchive"

test("problem memory defaults to 1024 MB and accepts integer limits from 8 to 1024", () => {
  const problem = publicProblem(examples[0])
  const parse = (memoryMb?: number) => problemSchema.parse({ ...problem, memoryMb }).memoryMb
  assert.equal(problem.memoryMb, 1024)
  assert.equal(parse(), 1024)
  for (const mb of [8, 256, 512, 768, 1024]) assert.equal(parse(mb), mb)
  for (const mb of [7, 512.5, 1025]) assert.throws(() => parse(mb))
})

test("single statement supports free text, optional title and empty unpublished drafts", () => {
  const parse = (body: string, title?: string, published = true) =>
    problemSchema.parse({
      ...publicProblem(examples[0]),
      published,
      statements: [{ lang: "mn", title, body }],
    }).statements[0]
  assert.equal(parse("A complete statement").title, examples[0].id)
  assert.equal(parse("Зөвхөн текст", "Тоглоом").title, "Тоглоом")
  assert.equal(parse("# Шинэ нэр\r\n\r\nТекст", "Тоглоом").title, "Шинэ нэр")
  assert.equal(parse("## Custom section\n\nContents").body, "## Custom section\n\nContents")
  assert.equal(parse("", undefined, false).body, "")
  assert.throws(() => parse(" "))
  assert.throws(() => parse("# Title only"))
})

test("exact checker preserves whitespace; tokens accept CRLF and reject extras", () => {
  assert.ok(checkers.EXACT("л\n", "л\n", 0))
  assert.ok(!checkers.EXACT("1", "1\n", 0))
  assert.ok(checkers.TOKENS("1 2\n3", "  1\t2\r\n3 ", 0))
  assert.ok(!checkers.TOKENS("1 2", "1 2 0", 0))
  assert.ok(checkers.TOKENS("", " \r\n", 0))
})
test("float absolute and relative tolerance, labels and malformed numbers", () => {
  assert.ok(checkers.FLOAT("X 0 1e5", "X -0.0000001 100000.05", 1e-6))
  for (const x of ["NaN", "0x1", "1e999", "1zzz", "", "1.01"]) assert.ok(!checkers.FLOAT("1", x, 1e-4))
})
test("IOI full, partial, dependency chains and binary", () => {
  const a = { name: "a", points: 20, requires: [], rule: "ALL" as const, tests: ["AC" as const] }
  const b = {
    name: "b",
    points: 30,
    requires: ["a"],
    rule: "PER_TEST" as const,
    tests: ["AC" as const, "WA" as const, "AC" as const],
  }
  const c = { ...a, name: "c", points: 50, requires: ["b"] }
  assert.equal(score([a, b, c]).score, 40)
  assert.equal(score([a, b, c]).verdict, "PARTIAL")
  assert.equal(score([a, b, c], true).score, 0)
  assert.equal(score([a, { ...b, rule: "ALL" }, c]).score, 20)
  assert.equal(score([a, { ...b, tests: ["AC"] }, c]).score, 100)
  assert.equal(score([{ ...a, tests: ["TLE"] }, b, c]).verdict, "TLE")
  assert.equal(score([a, { ...b, tests: ["IE"] }]).score, 0)
  assert.throws(() => validateGroups({ groups: [c, b, a], maxScore: 100 } as any))
  assert.throws(() => score([]))
})
test("standings retain best IOI score and first ICPC solve, exclude CE and IE", () => {
  const rows = (["WA", "CE", "IE", "PARTIAL", "AC", "WA", "AC"] as const).map((verdict, i) => ({
    id: i,
    handle: "c",
    problemId: "a",
    verdict,
    minutes: i * 5,
    score: [0, 0, 0, 50, 100, 0, 100][i],
  }))
  assert.equal(standings("IOI", ["c"], rows.slice(0, 6))[0].score, 100)
  const icpc = standings("ICPC", ["c", "b"], rows.reverse())
  assert.equal(icpc[0].score, 1)
  assert.equal(icpc[0].penalty, 60)
  assert.equal(icpc[1].score, 0)
})
test("ZIP verifies pairs, nested paths, sizes, CRC, encoding and bad archives", async () => {
  const b = strToU8("1")
  const zip = (names: string[]) =>
    Buffer.from(zipSync(Object.fromEntries(names.map((k) => [k, b])), { level: 0 }))
  const valid = zip(["tests/01.in", "tests/01.out"])
  assert.deepEqual(await importZip(valid), [{ name: "01", input: "1", output: "1" }])
  for (const names of [
    ["01.in"],
    ["01.out"],
    ["../1.in", "1.out"],
    ["a/b.in", "a/b.out"],
    ["1.in", "tests/1.in", "1.out"],
    ["1.txt"],
  ])
    await assert.rejects(importZip(zip(names)))
  await assert.rejects(importZip(Buffer.from("bad data")))
  const corrupt = Buffer.from(valid)
  corrupt[corrupt.indexOf("tests/01.in") + 11] ^= 1
  await assert.rejects(importZip(corrupt))
  for (const bad of [new Uint8Array(env.MAX_TEST_BYTES + 1), new Uint8Array([255]), new Uint8Array([0])])
    await assert.rejects(importZip(Buffer.from(zipSync({ "a.in": bad, "a.out": b }))))
})
test("CMS grouping uses numeric prefixes with single-group fallback and rejects partial mappings", () => {
  const tests = (...names: string[]) => names.map((name) => ({ name, input: "", output: "" }))
  assert.deepEqual(
    splitTests(tests("s10_a", "S01_01", "s2_b", "s1_02")).map((g) => [g.name, g.tests.length]),
    [
      ["S1", 2],
      ["S2", 1],
      ["S10", 1],
    ],
  )
  assert.equal(splitTests(tests("01", "02"))[0].tests.length, 2)
  assert.throws(() => splitTests(tests("s1_01", "02")))
  assert.throws(() => splitTests(tests("s0_01")))
  assert.throws(() =>
    splitTests(tests("s1_01"), {
      code: "a",
      title: "a",
      cases: 1,
      seconds: 1,
      sha256: "",
      groups: [{ num: 1, points: 100, tests: ["s1_02"] }],
    }),
  )
})
test("Judge0 maps reported statuses and never estimates memory exhaustion", () => {
  for (const [id, v] of [
    "",
    "PENDING",
    "RUNNING",
    "AC",
    "WA",
    "TLE",
    "CE",
    "RE",
    "RE",
    "RE",
    "RE",
    "RE",
    "RE",
    "IE",
    "RE",
  ].entries()) {
    if (id) assert.equal(mapResult({ token: "x", status: { id, description: "" } }).verdict, v)
  }
  assert.equal(
    mapResult({ token: "x", status: { id: 8, description: "Output limit exceeded" } }).verdict,
    "OLE",
  )
  assert.equal(
    mapResult({ token: "x", status: { id: 9, description: "Memory limit exceeded" } }).verdict,
    "MLE",
  )
  assert.equal(
    mapResult({ token: "x", status: { id: 2, description: "Compiling" } }).verdict,
    "COMPILING",
  )
  assert.equal(
    mapResult({ token: "x", status: { id: 6, description: "" }, compile_output: "YWJj" })
      .compilerMessage,
    "abc",
  )
})
test("RapidAPI batch, base64, compiler discovery, ordered results and rejected IDs", async () => {
  const old = { ...env }
  Object.assign(env, {
    JUDGE0_AUTH_MODE: "rapidapi",
    JUDGE0_RAPIDAPI_HOST: "example.org",
    JUDGE0_API_KEY: "fixture",
    JUDGE0_CPP_LANGUAGE_ID: "71",
    JUDGE0_CPP20_LANGUAGE_ID: "",
  })
  try {
    const http: typeof fetch = async (url, opt) => {
      assert.equal((opt!.headers as any)["X-RapidAPI-Key"], "fixture")
      if (String(url).endsWith("/languages"))
        return Response.json([
          { id: 71, name: "C++ (GCC)" },
          { id: 72, name: "C++20 (GCC)" },
          { id: 1, name: "C" },
        ])
      assert.ok(String(url).includes("/batch?"))
      if (opt?.body) {
        const { submissions } = JSON.parse(String(opt.body))
        assert.equal(submissions.length, 2)
        assert.equal(submissions[0].source_code, "YWJj")
        assert.equal(submissions[0].stdin, "eA==")
        assert.equal(submissions[0].compiler_options, "-std=c++17")
        assert.equal(submissions[0].enable_network, false)
        return Response.json([{ token: "a" }, { token: "b" }])
      }
      return Response.json({
        submissions: ["b", "a"].map((token) => ({
          token,
          status: { id: 3, description: "Accepted" },
          stdout: Buffer.from(token).toString("base64"),
        })),
      })
    }
    const adapter = new Hosted(http)
    const languages = await adapter.languages()
    assert.equal(languages.length, 2)
    const item = { source: "abc", input: "x", language: languages[0], timeMs: 1000, memoryMb: 64 }
    const tokens = await adapter.submit([item, item])
    assert.deepEqual(
      (await adapter.poll(tokens)).map((x) => x.stdout),
      ["a", "b"],
    )
    env.JUDGE0_CPP_LANGUAGE_ID = "1"
    await assert.rejects(new Hosted(http).languages())
  } finally {
    Object.assign(env, old)
  }
})
test("generic GCC discovery uses the advertised ID and never sends a missing RapidAPI credential", async () => {
  const old = { ...env }
  try {
    let calls = 0
    const request = async () => {
      calls++
      return Response.json([
        { id: 33, name: "C++ (GCC 8.1.0)" },
        { id: 112, name: "C++ (GCC 13.2.0)" },
        { id: 3, name: "C++ (GCC 11.1.0)" },
      ])
    }
    Object.assign(env, {
      JUDGE0_CPP_LANGUAGE_ID: "",
      JUDGE0_CPP20_LANGUAGE_ID: "",
      JUDGE0_AUTH_MODE: "rapidapi",
      JUDGE0_API_KEY: "",
    })
    await assert.rejects(new Hosted(request).languages())
    assert.equal(calls, 0)
    env.JUDGE0_API_KEY = "fixture"
    assert.deepEqual(await new Hosted(request).languages(), [
      { name: "C++17", compiler: "C++ (GCC 13.2.0)", id: 112, flag: "-std=c++17" },
    ])
  } finally {
    Object.assign(env, old)
  }
})
test("each original demo has a validated sample and an independent boundary example", () => {
  const checks = [
    ["-1000000000 0", -1000000000],
    ["1 7", 0],
    ["4 3 3 4 4 4", 4],
    ["4 0 0 0 0", 0],
    ["40", 165580141],
    ["3 1 9 1", 0],
  ] as const
  examples.forEach((x, i) => {
    assert.equal(simulate(x.cpp, x.sample).stdout, x.answer + "\n")
    assert.equal(simulate(x.cpp, checks[i][0]).stdout, checks[i][1] + "\n")
  })
  assert.equal(simulate("unrecognized", "").verdict, "IE")
})
