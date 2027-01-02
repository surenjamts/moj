import { useState, ReactNode } from "react"
import { Link } from "react-router-dom"
import { Settings, Trash2, Plus, FileArchive, Upload } from "lucide-react"
import type { Problem, Statement, Group, Contest, User } from "@moj/shared"
import { memoryMb } from "@moj/shared/problem-limits.json"
import { api, date, Field, rounds, Status, useApp, useData } from "./core"
import { MD } from "./markdown"
type Change = (key: string, value: any) => void
function Input({
  label,
  value,
  set,
  area = false,
  type = "text",
  min,
  max,
  disabled = false,
}: {
  label: string
  value: string | number
  set: (s: any) => void
  area?: boolean
  type?: string
  min?: number
  max?: number
  disabled?: boolean
}) {
  return (
    <Field label={label}>
      {area ? (
        <textarea aria-label={label} value={value} onChange={(e) => set(e.target.value)} />
      ) : (
        <input
          disabled={disabled}
          min={min}
          max={max}
          value={value}
          type={type}
          onChange={(e) => set(type === "number" ? Number(e.target.value) : e.target.value)}
        />
      )}
    </Field>
  )
}
function Toggle({
  label,
  value,
  onChange,
}: {
  label: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  )
}
function Block({
  title,
  children,
  remove,
}: {
  title: string
  children: ReactNode
  remove?: () => void
}) {
  return (
    <section className="panel pad stack">
      <div className="split">
        <h2>{title}</h2>
        {remove && (
          <button className="bad" type="button" aria-label="Remove" onClick={remove}>
            <Trash2 />
          </button>
        )}
      </div>
      {children}
    </section>
  )
}
function blank(lang: "mn" | "en"): Statement {
  return { lang, title: "", body: "", input: "", output: "", constraints: "" }
}
// Render legacy fields together until the author edits the document.
function statementText(s: Statement) {
  if (!s.input && !s.output && !s.constraints) return s.body
  const mn = s.lang === "mn"
  return [
    s.title && "# " + s.title,
    s.body,
    s.input && (mn ? "## Оролт" : "## Input") + "\n\n" + s.input,
    s.output && (mn ? "## Гаралт" : "## Output") + "\n\n" + s.output,
    s.constraints && (mn ? "## Хязгаарлалт" : "## Constraints") + "\n\n" + s.constraints,
  ]
    .filter(Boolean)
    .join("\n\n")
}
async function readStatement(file: File) {
  if (file.size > 1024 * 1024) throw Error()
  const text = new TextDecoder("utf-8", { fatal: true })
    .decode(await file.arrayBuffer())
    .replace(/\r\n?/g, "\n")
  if (!text.trim() || text.length > 401000 || text.includes("\0")) throw Error()
  return text
}
const fresh: Problem = {
  id: "",
  demo: false,
  published: false,
  statements: [blank("mn")],
  samples: [],
  editorial: "",
  tags: [],
  checker: "TOKENS",
  binary: false,
  groups: [],
  timeMs: 1000,
  memoryMb: memoryMb.default,
  tolerance: 1e-6,
  maxScore: 100,
  ready: false,
  solved: 0,
}
type Imported = { problem: Problem; scoring: "mapping" | "existing" | "even" }
function ProblemAdmin() {
  const { t, user } = useApp(),
    all = useData<Problem[]>("/admin/problems")
  const [p, set] = useState(fresh),
    [lang, setLang] = useState<Statement["lang"]>("mn"),
    [batch, setBatch] = useState<Imported[]>([]),
    [importing, setImporting] = useState(false),
    [editing, edit] = useState(false),
    [msg, info] = useState(""),
    [err, fail] = useState(""),
    [preview, show] = useState(false),
    [busy, wait] = useState(false)
  const batchGroups = batch.flatMap(({ problem }) => problem.groups)
  const current = p.statements.find((s) => s.lang === lang) ?? p.statements[0]
  const documentText = statementText(current)
  const hasEnglish = p.statements.some((s) => s.lang === "en")
  const totalTests = batchGroups.reduce((n, g) => n + g.count, 0)
  const selectedImport = batch.find(({ problem }) => problem.id === p.id)
  const testCount = (n: number) => n + " " + t("тест", n === 1 ? "test" : "tests")
  const change: Change = (key, value) => {
    set({ ...p, [key]: value })
    info("")
  }
  function select(value?: Problem) {
    setLang("mn")
    setBatch([])
    set(value ?? fresh)
    edit(!!value)
    info("")
    fail("")
  }
  function updateStatement(body: string) {
    change(
      "statements",
      p.statements.map((s) =>
        s.lang === current.lang ? { ...blank(s.lang), title: s.title, body } : s,
      ),
    )
  }
  async function importZips(files: File[]) {
    if (!files.length || busy) return
    const zips = files.filter((f) => /\.zip$/i.test(f.name))
    const draft = !editing && p !== fresh
    if ((editing || draft) && zips.length !== 1) {
      fail(
        t(
          "Нэг бодлогод нэг ZIP сонгоно уу. Олон бодлого оруулах бол Шинэ товчийг дарна уу.",
          "Choose one ZIP for this problem. To import several drafts, start with New.",
        ),
      )
      return
    }
    if (
      (editing || p.groups.length) &&
      !confirm(
        t(
          `${p.id} бодлогын бүх дэд бодлого, нууц тестийг одоо солих уу?`,
          `Replace all subtasks and hidden tests for ${p.id || "this draft"} now?`,
        ),
      )
    )
      return
    const body = new FormData()
    for (const file of files) body.append("files", file)
    if (editing) body.append("target", p.id)
    else if (draft) {
      const changes = Object.fromEntries(
        Object.entries(p).filter(([k, v]) => v !== fresh[k as keyof Problem]),
      )
      body.append(
        "draft",
        JSON.stringify({ ...changes, tags: p.tags.map((s) => s.trim()).filter(Boolean) }),
      )
    }
    wait(true)
    setImporting(true)
    fail("")
    info("")
    setBatch([])
    try {
      const imported = await api<Imported[]>("/admin/problems/import", "POST", body)
      const first = imported[0].problem
      if (editing) set({ ...p, groups: first.groups, ready: first.ready })
      else select(first)
      setBatch(imported)
      all.reload()
      info(t("Дэд бодлого, тестүүдийг хадгаллаа", "Subtasks and tests saved"))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
      setImporting(false)
    }
  }
  function group(i: number, values: Partial<Group>) {
    const old = p.groups[i].name
    change(
      "groups",
      p.groups.map((g, j) =>
        i === j
          ? { ...g, ...values }
          : values.name !== undefined && j > i
            ? { ...g, requires: g.requires.map((x) => (x === old ? values.name! : x)) }
            : g,
      ),
    )
  }
  async function save(remove = false) {
    wait(true)
    fail("")
    info("")
    try {
      const url = "/admin/problems" + (editing ? "/" + p.id : "")
      if (remove) {
        if (!confirm(t("Устгах уу?", "Delete problem?"))) return
        await api(url, "DELETE")
        select()
      } else {
        if (
          editing &&
          all.data
            ?.find((x) => x.id === p.id)
            ?.groups.some((g) => g.count && !p.groups.some((x) => x.id === g.id)) &&
          !confirm(
            t("Устгасан дэд бодлогын тестүүд устах болно.", "Delete removed groups and their tests?"),
          )
        )
          return
        const data = await api<Problem>(url, editing ? "PUT" : "POST", {
          ...p,
          tags: p.tags.map((x) => x.trim()).filter(Boolean),
        })
        select(data)
        info(t("Хадгаллаа", "Saved"))
      }
      all.reload()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function upload(i: number, files: FileList | null) {
    if (!files?.length) return
    if (
      files.length === 1 &&
      p.groups[i].count &&
      !confirm(t("Бүх тестийг солих уу?", "Replace all tests in this group?"))
    )
      return
    const body = new FormData()
    for (const file of files) body.append("files", file)
    wait(true)
    fail("")
    try {
      const url = "/admin/groups/" + p.groups[i].id + "/tests"
      await api(url, "POST", body)
      const data = await api<Problem[]>("/admin/problems")
      group(i, {
        count: data.find((x) => x.id === p.id)!.groups.find((g) => g.id === p.groups[i].id)!.count,
      })
      all.reload()
      info(t("Тест хадгаллаа", "Tests saved"))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <fieldset className="stack" disabled={busy}>
      <div className="actions">
        <select
          aria-label={t("Бодлого сонгох", "Select problem")}
          value={editing ? p.id : ""}
          onChange={(e) => select(all.data?.find((x) => x.id === e.target.value))}
        >
          <option value="">{t("Шинэ бодлого", "New problem")}</option>
          {all.data?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.id} · {x.statements[0].title}
              {!x.published && " · " + t("Ноорог", "Draft")}
            </option>
          ))}
        </select>
        <button onClick={() => select()}>
          <Plus />
          {t("Шинэ", "New")}
        </button>
        <Toggle
          label={t("Нийтлэх", "Publish")}
          value={p.published}
          onChange={(v) => change("published", v)}
        />
        <Toggle label={t("Жишээ", "Demo")} value={p.demo} onChange={(v) => change("demo", v)} />
        <button onClick={() => show(!preview)}>{t("Урьдчилан харах", "Preview")}</button>
      </div>
      {all.error && <Status error={all.error} />}
      <section className="panel pad stack cms-import">
        <div className="split">
          <div>
            <h2>
              <FileArchive />
              {t("ZIP файлаас дэд бодлого үүсгэх", "Create subtasks from ZIP")}
            </h2>
            <p className="muted">
              {editing
                ? t(
                    "Нэг ZIP файл энэ бодлогын бүх дэд бодлого, тестийг солино.",
                    "One ZIP replaces every subtask and test for this problem.",
                  )
                : t(
                    "Нэг дор 8 хүртэл ZIP сонгоно уу. ZIP бүрээр нэг ноорог үүснэ.",
                    "Select up to 8 problem ZIPs at once. Each ZIP creates a private draft.",
                  )}
            </p>
          </div>
          <label className="btn primary archive-picker">
            <Upload />
            {importing
              ? t("Оруулж байна…", "Importing…")
              : editing
                ? t("ZIP файлаар солих", "Replace from ZIP")
                : t("ZIP сонгох", "Import ZIPs")}
            <input
              className="sr-only"
              type="file"
              aria-label="CMS ZIP"
              accept=".zip,.json"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                e.target.value = ""
                void importZips(files)
              }}
            />
          </label>
        </div>
        <small className="muted">
          {t(
            "s1_01.in + s1_01.out → S1 · s2_01.in + s2_01.out → S2. Оноог mapping.json файлаас автоматаар авна.",
            "s1_01.in + s1_01.out → S1 · s2_01.in + s2_01.out → S2. MOJ uses matching points from mapping.json when available.",
          )}
        </small>
        {batch.length > 0 && (
          <div className="stack" role="status">
            <strong className="good">
              {t("Амжилттай орууллаа", "Imported")} · {batch.length}{" "}
              {t("бодлого", batch.length === 1 ? "problem" : "problems")} · {batchGroups.length}{" "}
              {t("дэд бодлого", batchGroups.length === 1 ? "subtask" : "subtasks")} ·{" "}
              {testCount(totalTests)}
            </strong>
            {batch.length > 1 && (
              <div className="actions">
                {batch.map(({ problem: x }) => (
                  <button
                    key={x.id}
                    disabled={p.id === x.id}
                    onClick={() => {
                      if (
                        p !== selectedImport?.problem &&
                        p !== all.data?.find((r) => r.id === p.id) &&
                        !confirm(t("Хадгалаагүй өөрчлөлтийг орхих уу?", "Discard unsaved changes?"))
                      )
                        return
                      const match = all.data?.find((r) => r.id === x.id)
                      setLang("mn")
                      set(match ?? x)
                      fail("")
                      info("")
                    }}
                  >
                    {x.id}
                  </button>
                ))}
              </div>
            )}
            {selectedImport?.scoring === "mapping" && (
              <small>{t("Оноог mapping.json файлаас авлаа.", "Points loaded from mapping.json.")}</small>
            )}
            {selectedImport?.scoring === "even" && p.groups.length > 1 && (
              <span>
                {t(
                  "Оноог тэнцүү хуваалаа. Нийтлэхээс өмнө шалгана уу.",
                  "Points were split evenly for unmapped groups. Review before publishing.",
                )}
              </span>
            )}
          </div>
        )}
        {!!p.groups.length && (
          <div className="actions">
            {p.groups.map((g, i) => (
              <span key={g.id ?? i} className="tag">
                {g.name} · {testCount(g.count)} · {g.points} {t("оноо", g.points === 1 ? "pt" : "pts")}
              </span>
            ))}
          </div>
        )}
        {editing && !p.published && (
          <small>
            {t(
              "Ноорог · Өгүүлбэрээ гүйцээж, оноог шалгаад Нийтлэх гэдгийг сонгон хадгална уу.",
              "Draft · Complete the statement, review points, then check Publish and save.",
            )}
          </small>
        )}
      </section>
      <Block title={t("Тохиргоо", "Configuration")}>
        <div className="formgrid">
          <Input label="ID" disabled={editing} value={p.id} set={(v) => change("id", v)} />
          {(["timeMs", "memoryMb", "maxScore", "tolerance"] as const).map((key, i) => (
            <Input
              key={key}
              label={
                [
                  t("Хугацаа (ms)", "Time (ms)"),
                  t("Санах ой (MB)", "Memory (MB)"),
                  t("Оноо", "Points"),
                  t("Нарийвчлал", "Tolerance"),
                ][i]
              }
              type="number"
              min={key === "memoryMb" ? memoryMb.min : undefined}
              max={key === "memoryMb" ? memoryMb.max : undefined}
              value={p[key]}
              set={(v) => change(key, v)}
            />
          ))}
          <Field label={t("Шалгагч", "Checker")}>
            <select value={p.checker} onChange={(e) => change("checker", e.target.value)}>
              {["TOKENS", "EXACT", "FLOAT"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Input
            label={t("Сэдвүүд (,)", "Tags (,)")}
            value={p.tags.join(",")}
            set={(v) => change("tags", v.split(","))}
          />
        </div>
        <Toggle
          label={t("Зөвхөн бүтэн оноо", "Binary scoring")}
          value={p.binary}
          onChange={(v) => change("binary", v)}
        />
      </Block>
      <section className="panel pad stack statement-editor">
        <div className="split">
          <h2>
            <label htmlFor="statement-body">{t("Бодлогын нөхцөл", "Statement")}</label>
          </h2>
          <div className="actions">
            {hasEnglish && (
              <button
                type="button"
                aria-pressed={current.lang === "mn"}
                className={current.lang === "mn" ? "primary" : ""}
                onClick={() => setLang("mn")}
              >
                Монгол
              </button>
            )}
            <button
              type="button"
              aria-pressed={current.lang === "en"}
              className={current.lang === "en" ? "primary" : ""}
              onClick={() => {
                if (!hasEnglish) change("statements", [...p.statements, blank("en")])
                setLang("en")
              }}
            >
              {hasEnglish ? "English" : "+ English"}
            </button>
            {current.lang === "en" && (
              <button
                type="button"
                className="bad"
                aria-label={t("Орчуулга устгах", "Remove translation")}
                onClick={() => {
                  if (
                    documentText &&
                    !confirm(t("Англи орчуулгыг устгах уу?", "Remove the English translation?"))
                  )
                    return
                  change(
                    "statements",
                    p.statements.filter((s) => s.lang === "mn"),
                  )
                  setLang("mn")
                }}
              >
                <Trash2 />
              </button>
            )}
          </div>
        </div>
        <textarea
          id="statement-body"
          key={current.lang}
          aria-describedby="statement-help"
          rows={14}
          placeholder={t(
            "Бодлогын нөхцөлөө бүтнээр нь энд оруулна уу.",
            "Paste the complete problem statement here.",
          )}
          value={documentText}
          onChange={(e) => updateStatement(e.target.value)}
        />
        <div className="split">
          <small className="muted" id="statement-help">
            {t(
              "Энгийн текст эсвэл Markdown, KaTeX. Нэрийг өөрчлөх бол эхний мөрөнд # Нэр гэж бичнэ үү.",
              "Plain text or Markdown with KaTeX. An optional # Title on the first line sets the problem name.",
            )}
          </small>
          <div className="actions">
            <label className="btn archive-picker">
              <Upload /> {t("Файл оруулах", "Import Markdown")}
              <input
                className="sr-only"
                type="file"
                accept=".md,.markdown,.txt"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ""
                  if (!file) return
                  fail("")
                  wait(true)
                  try {
                    const text = await readStatement(file)
                    if (
                      documentText &&
                      !confirm(t("Одоогийн нөхцөлийг солих уу?", "Replace this statement?"))
                    )
                      return
                    updateStatement(text)
                    info(
                      t(
                        "Файлыг уншлаа. Өөрчлөлтөө хадгална уу.",
                        "Statement imported. Save to keep your changes.",
                      ),
                    )
                  } catch {
                    fail(
                      t(
                        "UTF-8 кодчилолтой текст эсвэл Markdown файл сонгоно уу (1 MiB хүртэл).",
                        "Choose a nonempty UTF-8 text or Markdown file up to 1 MiB.",
                      ),
                    )
                  } finally {
                    wait(false)
                  }
                }}
              />
            </label>
            <a
              className="btn"
              href={import.meta.env.BASE_URL + "statement." + current.lang + ".md"}
              download
            >
              {t("Загвар татах", "Download template")}
            </a>
          </div>
        </div>
        {preview && <MD text={documentText} />}
      </section>
      <details className="panel pad">
        <summary className="cursor-pointer">
          {t("Нэмэлт жишээ ба бодолт", "Optional samples and editorial")}
        </summary>
        <div className="stack mt-4">
          <Block title={t("Бодолт", "Editorial")}>
            <textarea
              rows={5}
              value={p.editorial}
              onChange={(e) => change("editorial", e.target.value)}
            />
            {preview && <MD text={p.editorial} />}
          </Block>
          {p.samples.map((sample, i) => (
            <Block
              key={i}
              title={t("Жишээ", "Sample") + " " + (i + 1)}
              remove={() =>
                change(
                  "samples",
                  p.samples.filter((_, j) => i !== j),
                )
              }
            >
              <div className="formgrid">
                {(["input", "output", "explanation"] as const).map((k, j) => (
                  <Input
                    area
                    key={k}
                    label={[t("Оролт", "Input"), t("Гаралт", "Output"), t("Тайлбар", "Explanation")][j]}
                    value={sample[k]}
                    set={(v) =>
                      change(
                        "samples",
                        p.samples.map((x, n) => (i === n ? { ...x, [k]: v } : x)),
                      )
                    }
                  />
                ))}
              </div>
            </Block>
          ))}
          <button
            onClick={() => change("samples", [...p.samples, { input: "", output: "", explanation: "" }])}
          >
            <Plus />
            {t("Жишээ", "Sample")}
          </button>
        </div>
      </details>
      {p.groups.map((g, i) => (
        <Block
          key={g.id ?? i}
          title={t("Дэд бодлого", "Subtask") + " " + (i + 1)}
          remove={() =>
            change(
              "groups",
              p.groups
                .filter((_, j) => i !== j)
                .map((x) => ({ ...x, requires: x.requires.filter((n) => n !== g.name) })),
            )
          }
        >
          <div className="formgrid">
            <Input label={t("Нэр", "Name")} value={g.name} set={(v) => group(i, { name: v })} />
            <Input
              label={t("Оноо", "Points")}
              type="number"
              value={g.points}
              set={(v) => group(i, { points: v })}
            />
            <Field label={t("Дүрэм", "Rule")}>
              <select
                value={g.rule}
                onChange={(e) => group(i, { rule: e.target.value as Group["rule"] })}
              >
                <option>ALL</option>
                <option>PER_TEST</option>
              </select>
            </Field>
          </div>
          {i > 0 && (
            <div className="actions">
              {t("Хамаарал", "Requires")}{" "}
              {p.groups.slice(0, i).map((x) => (
                <Toggle
                  key={x.name}
                  label={x.name}
                  value={g.requires.includes(x.name)}
                  onChange={(v) =>
                    group(i, {
                      requires: v ? [...g.requires, x.name] : g.requires.filter((n) => n !== x.name),
                    })
                  }
                />
              ))}
            </div>
          )}
          {g.id ? (
            <Field
              label={
                g.count +
                t(
                  " тест · 01.in, 01.out хосыг хамт сонгоно уу. ZIP файл энэ дэд бодлогын бүх тестийг солино.",
                  " tests · Select 01.in and 01.out together. A ZIP replaces all tests in this subtask.",
                )
              }
            >
              <input
                type="file"
                multiple
                accept=".zip,.in,.out"
                disabled={busy}
                onChange={(e) => {
                  upload(i, e.target.files)
                  e.target.value = ""
                }}
              />
            </Field>
          ) : (
            <small>{t("Тест оруулахын өмнө хадгална уу.", "Save before uploading tests.")}</small>
          )}
        </Block>
      ))}
      <button
        onClick={() =>
          change("groups", [
            ...p.groups,
            {
              name: "S" + (p.groups.length + 1),
              points: p.maxScore - p.groups.reduce((s, x) => s + x.points, 0),
              rule: "ALL",
              requires: [],
              count: 0,
            },
          ])
        }
      >
        <Plus />
        {t("Дэд бодлого", "Subtask")}
      </button>
      <div className="panel pad stack sticky bottom-1">
        {err && <Status error={err} />}
        <div className="actions">
          <button disabled={busy} className="primary" onClick={() => save()}>
            {t("Хадгалах", "Save problem")}
          </button>
          {editing && user?.role === "ADMIN" && (
            <button className="bad" onClick={() => save(true)}>
              {t("Устгах", "Delete")}
            </button>
          )}
          <span className="good">{msg}</span>
        </div>
      </div>
    </fieldset>
  )
}
const empty = {
  id: "",
  name: "",
  year: "",
  round: "practice",
  province: "",
  district: "",
  grade: "",
  start: "",
  end: "",
  duration: 120,
  freeze: null,
  format: "IOI",
  documents: [],
  results: "",
  demo: false,
  problemIds: [],
  problems: [],
  participants: 0,
  entries: [],
} as Contest
function ContestAdmin() {
  const { t, en } = useApp(),
    all = useData<Contest[]>("/admin/contests"),
    problems = useData<Problem[]>("/admin/problems")
  const [c, set] = useState(empty),
    [err, fail] = useState(""),
    [saved, done] = useState(false)
  const change: Change = (k, v) => {
    set({ ...c, [k]: v })
    done(false)
  }
  const exists = all.data?.some((x) => x.id === c.id)
  return (
    <div className="stack">
      <select
        value={exists ? c.id : ""}
        onChange={(e) => {
          set(all.data?.find((x) => x.id === e.target.value) ?? empty)
          done(false)
        }}
      >
        <option value="">{t("Шинэ олимпиад", "New contest")}</option>
        {all.data?.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <Block title={t("Олимпиад", "Contest")}>
        <div className="formgrid">
          {(["id", "name", "year", "province", "district", "grade"] as const).map((k, i) => (
            <Input
              key={k}
              label={
                [
                  "ID",
                  t("Нэр", "Name"),
                  t("Хичээлийн жил", "Year") + " (2025-2026)",
                  t("Хот / Аймаг", "Province"),
                  t("Дүүрэг", "District"),
                  t("Анги", "Grade"),
                ][i]
              }
              value={c[k]}
              set={(v) => change(k, v)}
            />
          ))}
          <Field label={t("Төрөл", "Round")}>
            <select value={c.round} onChange={(e) => change("round", e.target.value)}>
              {Object.keys(rounds).map((k) => (
                <option key={k} value={k}>
                  {en ? k : rounds[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Хэлбэр", "Scoring")}>
            <select value={c.format} onChange={(e) => change("format", e.target.value)}>
              <option>IOI</option>
              <option>ICPC</option>
            </select>
          </Field>
          {(["start", "end", "freeze"] as const).map((k, i) => (
            <Input
              type="datetime-local"
              key={k}
              label={
                [t("Эхлэх", "Start"), t("Дуусах", "End"), t("Самбар царцах", "Freeze")][i] + " (UTC+8)"
              }
              value={c[k] ? date(c[k]!).replace(" ", "T") : ""}
              set={(v) => change(k, v ? new Date(v + "+08:00").toISOString() : null)}
            />
          ))}
          <Input
            label={t("Хугацаа (мин)", "Minutes")}
            type="number"
            value={c.duration ?? ""}
            set={(v) => change("duration", v || null)}
          />
        </div>
        <Toggle label={t("Жишээ", "Demo")} value={c.demo} onChange={(v) => change("demo", v)} />
        <Input
          area
          label={t("Нийтлэх эрхтэй дүн (Markdown)", "Authorized historical results (Markdown)")}
          value={c.results}
          set={(v) => change("results", v)}
        />
        {c.documents.map((doc, i) => (
          <div className="actions" key={i}>
            {(["name", "url"] as const).map((k) => (
              <Input
                key={k}
                label={k}
                value={doc[k]}
                set={(v) =>
                  change(
                    "documents",
                    c.documents.map((d, j) => (i === j ? { ...d, [k]: v } : d)),
                  )
                }
              />
            ))}
            <button
              onClick={() =>
                change(
                  "documents",
                  c.documents.filter((_, j) => j !== i),
                )
              }
            >
              <Trash2 />
            </button>
          </div>
        ))}
        <button onClick={() => change("documents", [...c.documents, { name: "", url: "" }])}>
          <Plus />
          {t("Зөвшөөрөлтэй баримт бичиг", "Authorized document URL")}
        </button>
      </Block>
      <Block title={t("Бодлогууд", "Problems")}>
        <div className="formgrid">
          {problems.data?.map((p) => (
            <Toggle
              key={p.id}
              label={p.id + " · " + p.statements[0].title}
              value={c.problemIds.includes(p.id)}
              onChange={(v) =>
                change(
                  "problemIds",
                  v ? [...c.problemIds, p.id] : c.problemIds.filter((id) => id !== p.id),
                )
              }
            />
          ))}
        </div>
      </Block>
      {err && <Status error={err} />}
      <button
        className="primary"
        onClick={async () => {
          try {
            if (exists && !confirm(t("Олимпиадыг шинэчлэх үү?", "Update existing contest?"))) return
            fail("")
            await api("/admin/contests", "POST", c)
            done(true)
            all.reload()
          } catch (e) {
            fail((e as Error).message)
          }
        }}
      >
        {saved ? t("Хадгаллаа", "Saved") : t("Хадгалах", "Save contest")}
      </button>
    </div>
  )
}
function Users() {
  const { data, reload, error } = useData<User[]>("/admin/users"),
    { user, t } = useApp()
  const [err, fail] = useState("")
  return (
    <div className="panel">
      {(err || error) && <Status error={err || error} />}
      <table>
        <thead>
          <tr>
            <th>{t("Хэрэглэгч", "User")}</th>
            <th>{t("Эрх", "Role")}</th>
          </tr>
        </thead>
        <tbody>
          {data?.map((u) => (
            <tr key={u.id}>
              <td>{u.handle}</td>
              <td>
                <select
                  disabled={u.id === user?.id}
                  value={u.role}
                  onChange={async (e) => {
                    try {
                      fail("")
                      await api("/admin/users/" + u.id, "PATCH", { role: e.target.value })
                      reload()
                    } catch (e) {
                      fail((e as Error).message)
                    }
                  }}
                >
                  <option>STUDENT</option>
                  <option>MODERATOR</option>
                  <option>ADMIN</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function Queue() {
  const { t } = useApp()
  const { data: q, error } = useData<{
    provider: string
    limit: number
    concurrency: number
    used: number
    counts: { state: string; _count: number }[]
    jobs: { state: string; submissionId: number; queuedAt: string; reason: string }[]
  }>("/admin/queue", 5000)
  if (!q) return <Status error={error} />
  return (
    <div className="panel scroll">
      <div className="pad stack">
        <h2>
          {q.provider} · {q.used} / {q.limit} {t("өдрийн гүйцэтгэл", "daily executions")}
        </h2>
        <progress className="w-full" value={q.used} max={q.limit || 1} />
        <div className="actions">
          {q.counts.map((c) => (
            <span className="tag" key={c.state}>
              {c.state} {c._count}
            </span>
          ))}{" "}
          {t("Зэрэг ажиллах", "Concurrency")} {q.concurrency}
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>{t("Хугацаа", "Queued")}</th>
            <th>{t("Төлөв", "State")}</th>
          </tr>
        </thead>
        <tbody>
          {q.jobs.map((j) => (
            <tr key={j.submissionId}>
              <td>
                <Link to={"/submissions/" + j.submissionId}>#{j.submissionId}</Link>
              </td>
              <td>{date(j.queuedAt)}</td>
              <td>
                {j.state} {j.reason}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export default function Admin() {
  const { t, user } = useApp(),
    [tab, set] = useState(0)
  if (!user)
    return (
      <section className="panel pad stack">
        <h1>{t("Удирдлага", "Administration")}</h1>
        <p>
          {t(
            "Бодлого оруулахын тулд админ эсвэл модератор эрхээр нэвтэрнэ үү.",
            "Sign in as an administrator or moderator to upload problems.",
          )}
        </p>
        <div>
          <Link className="btn primary" to="/login" state={{ from: "/admin" }}>
            {t("Нэвтрэх", "Log in")}
          </Link>
        </div>
      </section>
    )
  if (user.role === "STUDENT") return <Status error="403" />
  const tabs = [
    t("Бодлогууд", "Problems"),
    t("Олимпиадууд", "Contests"),
    t("Дараалал", "Queue"),
    ...(user.role === "ADMIN" ? [t("Хэрэглэгчид", "Users")] : []),
  ]
  return (
    <div className="stack">
      <div className="split">
        <h1>
          <Settings />
          {t("Удирдлага", "Administration")}
        </h1>
        <div className="actions">
          {tabs.map((x, i) => (
            <button className={tab === i ? "primary" : ""} key={x} onClick={() => set(i)}>
              {x}
            </button>
          ))}
        </div>
      </div>
      {[<ProblemAdmin />, <ContestAdmin />, <Queue />, <Users />][tab]}
    </div>
  )
}
