import "dotenv/config"
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import assert from "node:assert/strict"
import test from "node:test"
import { PrismaClient } from "@prisma/client"
import { zipSync, strToU8 } from "fflate"
import request from "supertest"

test("Docker compiles C++ and scores private uploads in a temporary archive", async (t) => {
  const url = new URL(process.env.DATABASE_URL!)
  const schema = "moj_docker_" + randomUUID().replaceAll("-", "")
  url.searchParams.set("schema", schema)
  Object.assign(process.env, {
    DATABASE_URL: url.toString(),
    NODE_ENV: "test",
    JUDGE_PROVIDER: "docker",
    COOLDOWN_SECONDS: "0",
    DAILY_SUBMISSIONS: "30",
    DAILY_EXECUTIONS: "100",
    JUDGE0_BATCH: "true",
    JUDGE0_AUTH_MODE: "rapidapi",
    JUDGE0_API_KEY: "",
  })
  const control = new PrismaClient()
  t.after(async () => {
    await control.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE')
    await control.$disconnect()
  })
  execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"], {
    stdio: "pipe",
  })
  const { app } = await import("../src/app")
  const { db } = await import("../src/db")
  const { workOnce, claim, usage } = await import("../src/workers/judge")
  const { provider } = await import("../src/services/judge0")
  const { env } = await import("../src/config")
  t.after(() => db.$disconnect())
  const api = request(app)
  const settings = (await api.get("/api/settings").expect(200)).body
  assert.equal(settings.provider, "Docker")
  assert.deepEqual(
    settings.languages.map((l: { name: string }) => l.name),
    ["C++17", "C++20"],
  )
  const account = async (handle: string) => {
    const credentials = { handle, password: randomUUID() }
    await api.post("/api/register").send(credentials).expect(201)
    const login = await api.post("/api/login").send(credentials).expect(200)
    return "Bearer " + login.body.token
  }
  const admin = await account("author")
  const student = await account("student")
  await db.user.update({ where: { handle: "author" }, data: { role: "ADMIN" } })
  const problem = {
    id: "ADD",
    published: false,
    statements: [
      {
        lang: "mn",
        title: "Нийлбэр",
        body: "a+b",
        input: "a b",
        output: "a+b",
        constraints: "1..999999",
      },
    ],
    samples: [],
    tags: [],
    editorial: "",
    source: { attribution: "MOJ test", url: "", originalContest: "" },
    timeMs: 500,
    memoryMb: 64,
    maxScore: 100,
    difficulty: 800,
    checker: "TOKENS",
    tolerance: 0,
    binary: false,
    groups: [{ name: "S1", points: 100, requires: [], rule: "ALL" }],
  }
  const created = await api
    .post("/api/admin/problems")
    .set("Authorization", admin)
    .send(problem)
    .expect(201)
  const path = "/api/admin/groups/" + created.body.groups[0].id + "/tests"
  const zip = zipSync({
    "tests/01.in": strToU8("812334 2\n"),
    "tests/01.out": strToU8("812336\n"),
    "tests/02.in": strToU8("23 19\n"),
    "tests/02.out": strToU8("42\n"),
  })
  await api
    .post(path)
    .set("Authorization", admin)
    .attach("files", Buffer.from(zip), "tests.zip")
    .expect(200)
  const saved = await api
    .put("/api/admin/problems/ADD")
    .set("Authorization", admin)
    .send({ ...created.body, published: true })
    .expect(200)
  assert.equal(saved.body.ready, true)
  assert.equal(saved.body.groups[0].count, 2)
  assert.doesNotMatch((await api.get("/api/problems/ADD")).text, /812334|812336|01\.in/)
  const submit = async (source: string, customInput?: string, language = "C++17") => {
    const row = await api
      .post("/api/submissions")
      .set("Authorization", student)
      .send({ problemId: "ADD", language, source, requestId: randomUUID(), customInput })
      .expect(202)
    return row.body.id as number
  }
  const read = async (id: number) =>
    (
      await api
        .get("/api/submissions/" + id)
        .set("Authorization", student)
        .expect(200)
    ).body
  const solution = "#include <iostream>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b;}"
  await t.test("one compilation, two isolated tests, private results and full credit", async () => {
    assert.ok("compile" in provider)
    const compile = t.mock.method(provider, "compile")
    const id = await submit("static_assert(__cplusplus==201703L);\n" + solution)
    assert.ok(await workOnce())
    assert.equal(compile.mock.callCount(), 1)
    compile.mock.restore()
    const row = await read(id)
    assert.equal(row.verdict, "AC")
    assert.equal(row.mock, false)
    assert.equal(row.result.score, 100)
    assert.ok(row.result.memoryKb > 0)
    assert.equal(await usage(), 2)
    assert.doesNotMatch(JSON.stringify(row), /812334|812336/)
    assert.equal(await db.testCaseResult.count({ where: { resultId: id } }), 2)
  })
  await t.test("custom run in C++20 and recovery of a reserved execution", async () => {
    const id = await submit("static_assert(__cplusplus>=202002L);\n" + solution, "17 25\n", "C++20")
    await claim()
    await db.judgeUsage.create({ data: { submissionId: id, executions: 1, mock: false } })
    await db.judgeJob.update({
      where: { submissionId: id },
      data: { checkpoint: { localReserved: true }, leaseUntil: new Date(0) },
    })
    const before = await usage()
    assert.ok(await workOnce())
    assert.equal(await usage(), before)
    const row = await read(id)
    assert.equal(row.verdict, "EXECUTED")
    assert.equal(row.result.customOutput, "42")
    await api.get("/api/submissions/" + id).expect(403)
  })
  for (const [verdict, source] of [
    ["WA", "int main(){}"],
    ["CE", "int main(){ invalid_cpp }"],
    ["RE", "int main(){return 1;}"],
    ["TLE", "int main(){for(;;){}}"],
    ["OLE", "#include <cstdio>\nint main(){for(;;)std::putchar('x');}"],
    ["MLE", "int main(){auto a=new volatile char[128<<20];for(int i=0;i<(128<<20);i+=4096)a[i]=1;}"],
  ])
    await t.test(verdict, async () => {
      const id = await submit(source, verdict === "WA" ? undefined : "")
      assert.ok(await workOnce())
      const row = await read(id)
      assert.equal(row.verdict, verdict)
      if (verdict === "CE") assert.match(row.result.compilerMessage, /invalid_cpp/)
    })
  await t.test("a 1024 MB problem runs C++ above the previous 512 MB cap", async () => {
    await api
      .put("/api/admin/problems/ADD")
      .set("Authorization", admin)
      .send({ ...saved.body, timeMs: 5000, memoryMb: 1024 })
      .expect(200)
    const id = await submit(
      "int main(){auto p=new volatile char[544<<20];for(int i=0;i<(544<<20);i+=4096)p[i]=1;}",
      "",
    )
    assert.ok(await workOnce())
    const row = await read(id)
    assert.equal(row.verdict, "EXECUTED")
    assert.ok(row.result.memoryKb > 512 * 1024)
  })
  env.DOCKER_JUDGE_IMAGE = "moj-missing-image-" + randomUUID()
  const { Docker } = await import("../src/services/docker")
  await assert.rejects(new Docker().languages(), /unavailable/)
})
