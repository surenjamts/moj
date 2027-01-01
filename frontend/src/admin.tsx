import { useState, ReactNode } from "react"
import { Link } from "react-router-dom"
import { Settings, Trash2, Plus } from "lucide-react"
import type { Problem, Statement, Group, Contest, User } from "@moj/shared"
import { api, date, Field, rounds, Status, useApp, useData } from "./core"
import { MD } from "./markdown"
type Change = (key: string, value: any) => void
function Input({
  label,
  value,
  set,
  area = false,
  type = "text",
  disabled = false,
}: {
  label: string
  value: string | number
  set: (s: any) => void
  area?: boolean
  type?: string
  disabled?: boolean
}) {
  return (
    <Field label={label}>
      {area ? (
        <textarea aria-label={label} value={value} onChange={(e) => set(e.target.value)} />
      ) : (
        <input
          disabled={disabled}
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
async function readStatement(file: File, lang: Statement["lang"]): Promise<Statement> {
  if (file.size > 1024 * 1024) throw Error()
  const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())
  const [heading, ...lines] = text.trim().replace(/\r\n?/g, "\n").split("\n")
  const title = heading.match(/^#\s+(.+)$/)?.[1].trim()
  const sections = lines
    .join("\n")
    .split(/^##[ \t]+(Оролт|Гаралт|Хязгаарлалт|Input|Output|Constraints)[ \t]*$/gim)
    .map((s) => s.trim())
  const [body, inputHeading, input, outputHeading, output, limitHeading, constraints] = sections
  if (
    !title ||
    title.length > 160 ||
    text.includes("\0") ||
    sections.length !== 7 ||
    !/^(Оролт|Input)$/i.test(inputHeading) ||
    !/^(Гаралт|Output)$/i.test(outputHeading) ||
    !/^(Хязгаарлалт|Constraints)$/i.test(limitHeading) ||
    [body, input, output, constraints].some((s) => !s || s.length > 100000)
  )
    throw Error()
  return { lang, title, body, input, output, constraints }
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
  memoryMb: 256,
  difficulty: 1000,
  tolerance: 1e-6,
  maxScore: 100,
  source: { attribution: "", url: "", originalContest: "" },
  ready: false,
  solved: 0,
}
function ProblemAdmin() {
  const { t, user } = useApp(),
    all = useData<Problem[]>("/admin/problems")
  const [p, set] = useState(fresh),
    [editing, edit] = useState(false),
    [msg, info] = useState(""),
    [err, fail] = useState(""),
    [preview, show] = useState(false),
    [busy, wait] = useState(false)
  const change: Change = (key, value) => {
    set({ ...p, [key]: value })
    info("")
  }
  function select(value?: Problem) {
    set(value ?? fresh)
    edit(!!value)
    info("")
    fail("")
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
    <div className="stack">
      <div className="actions">
        <select
          value={editing ? p.id : ""}
          onChange={(e) => select(all.data?.find((x) => x.id === e.target.value))}
        >
          <option value="">{t("Шинэ бодлого", "New problem")}</option>
          {all.data?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.id} · {x.statements[0].title}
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
      {!editing && (
        <div className="notice">
          {t(
            "Өгүүлбэрээ оруулж, дэд бодлого нэмээд хадгална уу. Дэд бодлого бүрд нууц тестээ оруулсны дараа Нийтлэх гэдгийг сонгоод дахин хадгална уу.",
            "Enter the statement, add a subtask and save the draft. Upload hidden tests in each subtask, then check Publish and save again.",
          )}
        </div>
      )}
      <Block title={t("Тохиргоо", "Configuration")}>
        <div className="formgrid">
          <Input label="ID" disabled={editing} value={p.id} set={(v) => change("id", v)} />
          {(["timeMs", "memoryMb", "difficulty", "maxScore", "tolerance"] as const).map((key, i) => (
            <Input
              key={key}
              label={
                [
                  t("Хугацаа (ms)", "Time (ms)"),
                  t("Санах ой (MB)", "Memory (MB)"),
                  t("Түвшин", "Rating"),
                  t("Оноо", "Points"),
                  t("Нарийвчлал", "Tolerance"),
                ][i]
              }
              type="number"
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
          {(["attribution", "url", "originalContest"] as const).map((k, i) => (
            <Input
              key={k}
              label={[t("Эх сурвалж", "Attribution"), "URL", t("Эх олимпиад", "Original contest")][i]}
              value={p.source[k]}
              set={(v) => change("source", { ...p.source, [k]: v })}
            />
          ))}
        </div>
        <Toggle
          label={t("Зөвхөн бүтэн оноо", "Binary scoring")}
          value={p.binary}
          onChange={(v) => change("binary", v)}
        />
      </Block>
      {p.statements.map((s, i) => (
        <Block
          key={s.lang}
          title={s.lang.toUpperCase() + " · Markdown / KaTeX"}
          remove={
            s.lang === "en"
              ? () =>
                  change(
                    "statements",
                    p.statements.filter((x) => x.lang === "mn"),
                  )
              : undefined
          }
        >
          <div className="split">
            <Field label={t("Markdown файл оруулах", "Import Markdown")}>
              <input
                type="file"
                accept=".md,.markdown"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ""
                  if (!file) return
                  fail("")
                  try {
                    const next = await readStatement(file, s.lang)
                    if (
                      (s.title || s.body || s.input || s.output || s.constraints) &&
                      !confirm(
                        t(
                          "Энэ хэлний өгүүлбэрийг солих уу?",
                          "Replace all statement fields in this language?",
                        ),
                      )
                    )
                      return
                    set((prev) => ({
                      ...prev,
                      statements: prev.statements.map((x) => (x.lang === s.lang ? next : x)),
                    }))
                    info(
                      t(
                        "Файлыг уншлаа. Өөрчлөлтөө хадгална уу.",
                        "Statement imported. Save to keep your changes.",
                      ),
                    )
                  } catch {
                    fail(
                      t(
                        "Загварын дагуу UTF-8 кодчилолтой Markdown файл сонгоно уу (1 MiB хүртэл).",
                        "Use a UTF-8 Markdown file up to 1 MiB with the headings in the template.",
                      ),
                    )
                  }
                }}
              />
            </Field>
            <a className="btn" href={import.meta.env.BASE_URL + "statement." + s.lang + ".md"} download>
              {t("Загвар татах", "Download template")}
            </a>
          </div>
          {(["title", "body", "input", "output", "constraints"] as const).map((k, j) => (
            <div key={k}>
              <Input
                area={j > 0}
                label={
                  [
                    t("Нэр", "Title"),
                    t("Өгүүлбэр", "Statement"),
                    t("Оролт", "Input"),
                    t("Гаралт", "Output"),
                    t("Хязгаарлалт", "Constraints"),
                  ][j]
                }
                value={s[k]}
                set={(v) =>
                  change(
                    "statements",
                    p.statements.map((x, n) => (n === i ? { ...x, [k]: v } : x)),
                  )
                }
              />
              {preview && <MD text={s[k]} />}
            </div>
          ))}
        </Block>
      ))}
      {p.statements.length === 1 && (
        <button onClick={() => change("statements", [...p.statements, blank("en")])}>+ English</button>
      )}
      <Block title={t("Бодолт", "Editorial")}>
        <textarea rows={5} value={p.editorial} onChange={(e) => change("editorial", e.target.value)} />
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
    </div>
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
  attribution: "",
  url: "",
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
          {(["id", "name", "year", "province", "district", "grade", "attribution", "url"] as const).map(
            (k, i) => (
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
                    t("Эх сурвалж", "Source"),
                    "URL",
                  ][i]
                }
                value={c[k]}
                set={(v) => change(k, v)}
              />
            ),
          )}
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
