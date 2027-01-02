import "dotenv/config"
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { chromium } from "playwright-core"
import express from "express"
import { resolve } from "node:path"
import { once } from "node:events"
import assert from "node:assert/strict"
import { zipSync, strToU8 } from "fflate"

async function main() {
  const url = new URL(process.env.DATABASE_URL!)
  const schema = "moj_browser_" + randomUUID().replaceAll("-", "")
  url.searchParams.set("schema", schema)
  Object.assign(process.env, {
    DATABASE_URL: url.toString(),
    JUDGE_PROVIDER: "mock",
    NODE_ENV: "test",
    COOLDOWN_SECONDS: "0",
    DAILY_EXECUTIONS: "40",
    DAILY_SUBMISSIONS: "10",
  })
  const { db } = await import("../src/db")
  const { app } = await import("../src/app")
  const { runWorker } = await import("../src/workers/judge")
  const { hash } = await import("../src/middleware/auth")
  const stop = new AbortController()

  const server = express()
    .use(express.static(resolve("../frontend/dist")))
    .use(app)
    .listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  assert.ok(address && typeof address !== "string")
  const base = "http://127.0.0.1:" + address.port
  let worker: Promise<void> | undefined
  let browser
  try {
    execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"])
    execFileSync(process.execPath, ["--import", "tsx", "src/seed.ts"])
    const password = randomUUID()
    await db.user.create({ data: { handle: "operator", role: "ADMIN", password: await hash(password) } })
    worker = runWorker(stop.signal)
    browser = await chromium.launch({
      channel: process.env.CHROME_PATH ? undefined : "chrome",
      executablePath: process.env.CHROME_PATH || undefined,
    })
    const page = await browser.newPage()
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    page.setDefaultTimeout(15000)
    await page.goto(base)
    await page.getByLabel("Language").click()
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click()
    const link = (name: string) => page.getByRole("link", { name, exact: true }).first().click()
    await click("English")
    await link("Log in")
    await click("Register an account")
    const signIn = async (handle: string, button: string) => {
      await page.locator("input[name=handle]").fill(handle)
      await page.locator("input[name=password]").fill(password)
      await click(button)
      await page.getByRole("link", { name: handle, exact: true }).first().waitFor()
    }
    await signIn("pupil", "Create account")
    await link("Contests")
    await link("MOJ Practice I")
    await click("Start virtual")
    await page.getByText("min left", { exact: false }).waitFor()
    await link("MOJ001")
    await page.locator(".katex").first().waitFor()
    await page.locator(".monaco-editor").first().waitFor()
    await click("practice-1 · Submit")
    await page.getByText("Nothing was submitted.", { exact: false }).waitFor()
    assert.equal(await db.submission.count(), 0)
    assert.equal(await db.judgeJob.count(), 0)
    assert.equal(await db.judgeUsage.count(), 0)
    page.once("dialog", (dialog) => dialog.accept())
    await click("Load reference solution")
    await click("practice-1 · Submit")
    await page.getByText("100 / 100").waitFor()
    const submission = page.url()
    await link("Contest")
    if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check()
    await page.locator("td.good").first().waitFor()
    await link("Submissions")
    await page.getByText("AC", { exact: true }).first().waitFor()
    await click("Log out")
    await link("Log in")
    await signIn("operator", "Log in")
    await link("Administration")
    await page.getByLabel("CMS ZIP").waitFor({ state: "attached" })
    const memory = page.getByLabel("Memory (MB)", { exact: true })
    assert.equal(await memory.inputValue(), "1024")
    assert.equal(await memory.getAttribute("max"), "1024")
    for (const field of [
      "Rating",
      "Attribution",
      "Original contest",
      "URL",
      "Title",
      "Input",
      "Output",
      "Constraints",
    ])
      assert.equal(await page.getByLabel(field, { exact: true }).count(), 0)
    const editor = page.getByLabel("Statement", { exact: true })
    const selectProblem = page.getByLabel("Select problem")
    await selectProblem.selectOption("MOJ001")
    assert.equal(await page.locator("textarea:visible").count(), 1)
    const original = await editor.inputValue()
    assert.match(original, /## Оролт[\s\S]+## Гаралт[\s\S]+## Хязгаарлалт/)
    await click("English")
    assert.match(await editor.inputValue(), /## Input[\s\S]+## Output[\s\S]+## Constraints/)
    await click("Монгол")
    assert.equal(await editor.inputValue(), original)
    await click("New")
    const testZip = Buffer.from(
      zipSync({
        "s2_01.in": strToU8("2"),
        "s2_01.out": strToU8("4"),
        "s1_01.in": strToU8("1"),
        "s1_01.out": strToU8("2"),
      }),
    )
    await page.getByLabel("CMS ZIP").setInputFiles(
      ["zip_alpha", "zip_beta"].map((id) => ({
        name: id + ".zip",
        mimeType: "application/zip",
        buffer: testZip,
      })),
    )
    await page.getByText("Subtasks and tests saved", { exact: true }).waitFor()
    await page.getByText("S1 · 1 test · 50 pts", { exact: true }).waitFor()
    await click("zip_beta")
    assert.equal(await memory.inputValue(), "1024")
    assert.equal(await page.getByLabel("ID", { exact: true }).inputValue(), "zip_beta")
    assert.equal(await db.problem.count({ where: { id: { startsWith: "zip_" }, published: false } }), 2)
    const plain = "Өгөгдсөн тоог хоёр дахин ихэсгэж хэвлэ."
    await editor.fill(plain)
    await page.getByLabel("Publish", { exact: true }).check()
    await click("Save problem")
    await page.getByText("Saved", { exact: true }).waitFor()
    assert.equal(await editor.inputValue(), plain)
    await page.goto(base + "/#/problems/zip_beta")
    await page.getByText(plain, { exact: true }).waitFor()
    for (const label of ["Input", "Output", "Constraints"])
      assert.equal(await page.getByRole("heading", { name: label, exact: true }).count(), 0)
    await link("Administration")
    await click("New")
    const template = await page.getByRole("link", { name: "Download template" }).getAttribute("href")
    const markdown = await page.request.get(new URL(template!, page.url()).href)
    assert.equal(markdown.status(), 200)
    await page.getByLabel("Import Markdown").setInputFiles({
      name: "statement.mn.md",
      mimeType: "text/markdown",
      buffer: await markdown.body(),
    })
    await page.getByText("Statement imported.", { exact: false }).waitFor()
    assert.match(await editor.inputValue(), /^# Хоёр тооны нийлбэр[\s\S]+10\^9/)
    await page.getByLabel("ID", { exact: true }).fill("browser_fixture")
    assert.equal(await memory.inputValue(), "1024")
    await memory.fill("768")
    const text = "# Жишээ\n\nPrint $42$. <script>throw Error('unsafe')</script>"
    await editor.fill(text)
    await click("Preview")
    await page.locator(".katex").first().waitFor()
    await click("Subtask")
    await click("Save problem")
    await page.getByText("Saved", { exact: true }).waitFor()
    await page.locator('input[accept=".zip,.in,.out"]').setInputFiles([
      { name: "01.in", mimeType: "text/plain", buffer: Buffer.from("1") },
      { name: "01.out", mimeType: "text/plain", buffer: Buffer.from("42") },
    ])
    await page.getByText("Tests saved", { exact: true }).waitFor()
    await page.getByLabel("Publish", { exact: true }).check()
    await click("Save problem")
    await page.getByText("Saved", { exact: true }).waitFor()
    assert.equal(await db.problem.count({ where: { id: "browser_fixture", published: true } }), 1)
    assert.equal(await editor.inputValue(), text)
    const published = await (await page.request.get(base + "/api/problems/browser_fixture")).json()
    assert.equal(published.statements[0].title, "Жишээ")
    assert.equal(published.memoryMb, 768)
    assert.equal(published.statements[0].body, text.split("\n\n")[1])
    page.once("dialog", (dialog) => dialog.accept())
    await click("Delete")
    await page.getByLabel("ID", { exact: true }).isEnabled()
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>(".formgrid input")?.value === "",
    )
    assert.equal(await db.problem.count({ where: { id: "browser_fixture" } }), 0)
    await click("Queue")
    await page.getByText("daily executions", { exact: false }).waitFor()
    await page.goto(submission)
    await click("Rejudge")
    await page.getByText("100 / 100").waitFor()
    for (let n = 0; n < 30 && (await db.judgeUsage.count()) < 10; n++) await page.waitForTimeout(200)
    assert.equal(await db.judgeUsage.count(), 10)
    assert.deepEqual(errors, [])
    console.log(
      "Browser passed: account, virtual contest, Monaco, KaTeX, submission, history, scoreboard, role controls and rejudge.",
    )
  } finally {
    stop.abort()
    server.close()
    await browser?.close()
    await worker
    await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE')
    await db.$disconnect()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
