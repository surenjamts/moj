import "dotenv/config"
import { execFileSync } from "node:child_process"
import test from "node:test"
import { createHash, randomUUID } from "node:crypto"
import assert from "node:assert/strict"
import request from "supertest"
import { zipSync, strToU8 } from "fflate"
import { PrismaClient } from "@prisma/client"

test("isolated PostgreSQL workflow through hosted HTTP adapter", async (t) => {
  const url = new URL(process.env.DATABASE_URL!)
  const schema = "moj_test_" + randomUUID().replaceAll("-", "")
  url.searchParams.set("schema", schema)
  Object.assign(process.env, {
    DATABASE_URL: url.toString(),
    NODE_ENV: "test",
    JUDGE_PROVIDER: "judge0",
    CMS_MAPPING_FILE: "",
    JUDGE0_AUTH_MODE: "standard",
    JUDGE0_BASE_URL: "https://judge.invalid",
    JUDGE0_API_KEY: "fixture-token",
    JUDGE0_CPP_LANGUAGE_ID: "85",
    JUDGE0_CPP20_LANGUAGE_ID: "",
    JUDGE0_BATCH: "false",
    COOLDOWN_SECONDS: "0",
    DAILY_SUBMISSIONS: "30",
    DAILY_EXECUTIONS: "100",
  })
  const control = new PrismaClient()
  t.after(async () => {
    await control.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE')
    await control.$disconnect()
  })
  execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"], {
    stdio: "pipe",
  })
  let sent = 0,
    polled = 0,
    throttle = false
  const source = "#include <iostream>\nint main() { std::cout << 42; }"
  const realFetch = global.fetch
  global.fetch = async (target, opt) => {
    assert.equal((opt?.headers as any)["X-Auth-Token"], "fixture-token")
    const path = new URL(String(target)).pathname
    if (path === "/languages") return Response.json([{ id: 85, name: "C++ (test compiler)" }])
    if (path === "/submissions") {
      sent++
      if (throttle) return new Response(null, { status: 429 })
      const body = JSON.parse(String(opt!.body))
      assert.equal(Buffer.from(body.source_code, "base64").toString(), source)
      assert.equal(body.language_id, 85)
      assert.ok(!Object.hasOwn(body, "expected_output"))
      return Response.json({ token: "private-" + sent })
    }
    assert.match(path, /^\/submissions\/private-/)
    polled++
    if (polled === 1)
      return Response.json({ token: "private-1", status: { id: 2, description: "Processing" } })
    return Response.json({
      token: path.split("/").at(-1),
      status: { id: 3, description: "Accepted" },
      time: "0.023",
      memory: 750,
      stdout: "NDIK",
      stderr: "PRIVATE",
    })
  }
  t.after(() => {
    global.fetch = realFetch
  })
  const { app } = await import("../src/app")
  const { db } = await import("../src/db")
  const { env } = await import("../src/config")
  const { workOnce, claim, usage } = await import("../src/workers/judge")
  t.after(() => db.$disconnect())
  const api = request(app)
  const account = async (handle: string, admin = false) => {
    const data = { handle, password: randomUUID() }
    const created = await api.post("/api/register").send(data).expect(201)
    assert.ok(!created.body.password)
    if (admin) await db.user.update({ where: { handle }, data: { role: "ADMIN" } })
    await api
      .post("/api/login")
      .send({ ...data, password: "wrongpassword" })
      .expect(401)
    const login = await api.post("/api/login").send(data).expect(200)
    return "Bearer " + login.body.token
  }
  const admin = await account("staff", true)
  const problem = {
    id: "task",
    published: true,
    statements: [
      { lang: "mn", title: "Жишээ", body: "42", input: "number", output: "42", constraints: "integer" },
    ],
    samples: [],
    tags: ["test"],
    editorial: "solution",
    source: { attribution: "test", url: "", originalContest: "" },
    timeMs: 1000,
    memoryMb: 64,
    maxScore: 100,
    difficulty: 800,
    checker: "TOKENS",
    tolerance: 0,
    binary: false,
    groups: [
      { name: "A", points: 30, requires: [], rule: "ALL" },
      { name: "B", points: 70, requires: ["A"], rule: "PER_TEST" },
    ],
  }
  const post = (path: string, token = admin) => api.post("/api" + path).set("Authorization", token)
  const created = await post("/admin/problems").send(problem).expect(201)
  assert.equal(created.body.ready, false)
  const group = created.body.groups
  const archive = (expected: string) =>
    Buffer.from(zipSync({ "tests/01.in": strToU8("PRIVATE"), "tests/01.out": strToU8(expected) }))
  await post("/admin/groups/" + group[0].id + "/tests")
    .attach("files", archive("42"), "tests.zip")
    .expect(200)
  await post("/admin/groups/" + group[1].id + "/tests")
    .attach("files", Buffer.from("PRIVATE"), "02.in")
    .attach("files", Buffer.from("41"), "02.out")
    .expect(200)
  const edited = await api
    .put("/api/admin/problems/task")
    .set("Authorization", admin)
    .send(created.body)
    .expect(200)
  assert.equal(edited.body.ready, true)
  const student = await account("student")
  await t.test(
    "one CMS upload creates private drafts with exact scores, then safely replaces tests",
    async () => {
      const zip = Buffer.from(
        zipSync(
          Object.fromEntries(
            ["s10_02", "s2_01", "s2_02"].flatMap((name) => [
              ["tests/" + name + ".in", strToU8("PRIVATE INPUT")],
              ["tests/" + name + ".out", strToU8("PRIVATE OUTPUT")],
            ]),
          ),
        ),
      )
      const mapping = [
        {
          code: "new_zip",
          title: "Жишээ",
          seconds: 2,
          cases: 3,
          sha256: createHash("sha256").update(zip).digest("hex"),
          groups: [
            { num: 10, points: 85, tests: ["s10_02"] },
            { num: 2, points: 15, tests: ["s2_01", "s2_02"] },
          ],
        },
      ]
      const upload = (token = admin) => post("/admin/problems/import", token)
      await upload(student).attach("files", zip, "new_zip.zip").expect(403)
      const result = await upload()
        .attach("files", zip, "new_zip.zip")
        .attach("files", Buffer.from(JSON.stringify(mapping)), "mapping.json")
        .expect(200)
      assert.doesNotMatch(result.text, /PRIVATE|s2_02|sha256/)
      const draft = result.body[0].problem
      assert.equal(draft.published, false)
      assert.equal(draft.timeMs, 2000)
      assert.equal(draft.memoryMb, 1024)
      assert.equal(draft.ready, true)
      assert.deepEqual(
        draft.groups.map((g: any) => [g.name, g.points, g.count, g.rule]),
        [
          ["S2", 15, 2, "ALL"],
          ["S10", 85, 1, "ALL"],
        ],
      )
      await api.get("/api/problems/new_zip").expect(404)
      await api
        .put("/api/admin/problems/new_zip")
        .set("Authorization", admin)
        .send({ ...draft, published: true })
        .expect(400)
      await upload().attach("files", zip, "rollback.zip").attach("files", zip, "new_zip.zip").expect(409)
      assert.equal(await db.problem.count({ where: { id: "rollback" } }), 0)
      const broken = Buffer.from(zipSync({ "s2_01.in": strToU8("1") }))
      await api
        .put("/api/admin/problems/new_zip")
        .set("Authorization", admin)
        .send({ ...draft, memoryMb: 768 })
        .expect(200)
      await upload().field("target", "new_zip").attach("files", broken, "bad.zip").expect(400)
      assert.equal(await db.testCase.count({ where: { group: { problemId: "new_zip" } } }), 3)
      const keep = await upload()
        .field("target", "new_zip")
        .attach("files", zip, "update.zip")
        .expect(200)
      assert.equal(keep.body[0].problem.groups[0].points, 15)
      assert.equal(keep.body[0].problem.memoryMb, 768)
      await upload().field("target", "new_zip").attach("files", archive("42"), "update.zip").expect(200)
      assert.equal(await db.testCase.count({ where: { group: { problemId: "new_zip" } } }), 1)
      await api.delete("/api/admin/problems/new_zip").set("Authorization", admin).expect(200)
    },
  )
  const input = { problemId: "task", source, language: "C++17", requestId: randomUUID() }
  await t.test("role authorization and hidden test privacy", async () => {
    await api.post("/api/submissions").send(input).expect(401)
    await post("/admin/problems", student).send(problem).expect(403)
    await api.get("/api/admin/users").set("Authorization", student).expect(403)
    const data = await api.get("/api/problems/task").expect(200)
    assert.doesNotMatch(data.text, /PRIVATE|01\.out/)
  })
  const contest = {
    id: "practice",
    name: "demo",
    year: "2025-2026",
    start: new Date(Date.now() - 60000),
    end: new Date(Date.now() + 600000),
    freeze: null,
    duration: 10,
    round: "practice",
    province: "",
    district: "",
    grade: "all",
    attribution: "demo",
    url: "",
    documents: [],
    results: "",
    format: "IOI",
    problemIds: ["task"],
  }
  await post("/admin/contests").send(contest).expect(200)
  const submit = (data = {}) =>
    post("/submissions", student).send({ ...input, contestId: "practice", ...data })
  await submit().expect(403)
  await post("/contests/practice/register", student).send({ virtual: true }).expect(400)
  await post("/contests/practice/register", student).send({ virtual: false }).expect(201)
  const {
    body: { id },
  } = await submit().expect(202)
  assert.equal((await submit().expect(202)).body.id, id)
  assert.equal(await db.judgeJob.count(), 1)
  await t.test("queue, poll, partial score, privacy, history, live board and rejudge", async () => {
    assert.equal(await workOnce(), true)
    assert.equal(sent, 2)
    assert.equal(polled, 3)
    const result = await api.get("/api/submissions/" + id).expect(200)
    assert.equal(result.body.verdict, "PARTIAL")
    assert.equal(result.body.result.score, 30)
    assert.equal(result.body.result.timeMs, 23)
    assert.doesNotMatch(result.text, /private-|PRIVATE|source|stdout|token/)
    assert.equal((await api.get("/api/submissions").expect(200)).body[0].id, id)
    const board = async () => (await api.get("/api/contests/practice/board").expect(200)).body.rows[0]
    assert.equal((await board()).score, 30)
    await post("/admin/rejudge/" + id, student).expect(403)
    await post("/admin/groups/" + group[1].id + "/tests")
      .attach("files", archive("42"), "tests.zip")
      .expect(200)
    await post("/admin/rejudge/" + id).expect(200)
    await post("/admin/rejudge/" + id).expect(409)
    await workOnce()
    assert.equal((await board()).score, 100)
    assert.equal((await api.get("/api/profiles/student")).body.solved[0], "task")
    await db.contest.update({
      where: { id: "practice" },
      data: { freeze: new Date(+contest.start + 1) },
    })
    assert.equal((await board()).score, 0)
    assert.equal((await api.get("/api/submissions")).body.length, 0)
    assert.equal((await api.get("/api/problems")).body[0].solved, 0)
    assert.equal((await api.get("/api/profiles/student")).body.solved.length, 0)
    await db.contest.update({ where: { id: "practice" }, data: { freeze: null } })
  })
  await t.test("recovery after expired lease polls saved token without re-dispatch", async () => {
    const row = await submit({ customInput: "1", requestId: randomUUID() }).expect(202)
    const job = await claim()
    assert.ok(job)
    assert.equal(await claim(), null)
    await db.judgeJob.update({
      where: { submissionId: job.submissionId },
      data: {
        leaseUntil: new Date(0),
        checkpoint: { tokens: ["private-restart"], deadline: Date.now() + 5000 },
      },
    })
    const before = sent
    await workOnce()
    assert.equal(sent, before)
    await api.get("/api/submissions/" + row.body.id).expect(403)
    const custom = await api
      .get("/api/submissions/" + row.body.id)
      .set("Authorization", student)
      .expect(200)
    assert.equal(custom.body.result.customOutput, "42\n")
    assert.equal(custom.body.verdict, "EXECUTED")
  })
  await t.test("unknown POST outcome and 429 never automatically create more executions", async () => {
    const { body } = await submit({ requestId: randomUUID() }).expect(202)
    await claim()
    await db.judgeJob.update({
      where: { submissionId: body.id },
      data: { leaseUntil: new Date(0), checkpoint: { sending: true } },
    })
    const before = sent
    await workOnce()
    assert.equal(sent, before)
    assert.equal((await api.get("/api/submissions/" + body.id)).body.verdict, "IE")
    throttle = true
    await submit({ requestId: randomUUID() }).expect(202)
    await workOnce()
    await workOnce()
    assert.equal(sent, before + 1)
    throttle = false
    assert.equal(
      await db.judgeJob.count({
        where: { state: "DONE", reason: "PROVIDER_429", leaseUntil: { gt: new Date() } },
      }),
      1,
    )
    await db.judgeJob.updateMany({ where: { state: "DONE" }, data: { leaseUntil: null } })
  })
  await t.test("cooldown, user caps, atomic execution budget and pause", async () => {
    env.COOLDOWN_SECONDS = 60
    await submit({ requestId: randomUUID() }).expect(429)
    env.COOLDOWN_SECONDS = 0
    env.DAILY_SUBMISSIONS = 1
    await submit({ requestId: randomUUID() }).expect(429)
    env.DAILY_SUBMISSIONS = 100
    env.DAILY_EXECUTIONS = (await usage()) + 1
    await submit({ requestId: randomUUID() }).expect(202)
    await workOnce()
    assert.equal(await usage(), env.DAILY_EXECUTIONS)
    assert.equal((await db.judgeJob.findFirst({ where: { state: "ACTIVE" } }))?.reason, "DAILY_BUDGET")
    await submit({ requestId: randomUUID() }).expect(429)
    env.DAILY_EXECUTIONS++
    await db.judgeJob.updateMany({ where: { state: "ACTIVE" }, data: { leaseUntil: new Date(0) } })
    assert.ok(await workOnce())
  })
  await t.test("virtual eligibility, expiry and logout", async () => {
    env.DAILY_EXECUTIONS = 100
    await db.contest.update({ where: { id: "practice" }, data: { end: new Date(Date.now() - 1000) } })
    await submit({ requestId: randomUUID() }).expect(403)
    await post("/contests/practice/register", student).send({ virtual: true }).expect(201)
    await submit({ virtual: true, requestId: randomUUID() }).expect(202)
    await workOnce()
    await db.contestParticipant.updateMany({
      where: { virtual: true },
      data: { registeredAt: new Date(Date.now() - 700000) },
    })
    await submit({ virtual: true, requestId: randomUUID() }).expect(403)
    await post("/logout", student).expect(200)
    await submit({ requestId: randomUUID() }).expect(401)
  })
})
