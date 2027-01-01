import { useState } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router-dom"
import { ChartColumn, Send, UserRound, RotateCw } from "lucide-react"
import { Submission, User } from "@moj/shared"
import { api, useApp, useData, Field, Status, date } from "./core"
export function Login() {
  const { t, refresh } = useApp(),
    go = useNavigate(),
    location = useLocation()
  const [create, set] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("")
  return (
    <form
      className="panel stack auth"
      onSubmit={async (e) => {
        e.preventDefault()
        wait(true)
        fail("")
        const data = Object.fromEntries(new FormData(e.currentTarget))
        try {
          if (create) await api("/register", "POST", data)
          const { token } = await api<{ token: string }>("/login", "POST", data)
          sessionStorage.setItem("session", token)
          refresh()
          go(location.state?.from || "/", { replace: true })
        } catch (e) {
          fail((e as Error).message)
        } finally {
          wait(false)
        }
      }}
    >
      <h1>
        <UserRound />
        {create ? t("Бүртгүүлэх", "Register") : t("Нэвтрэх", "Log in")}
      </h1>
      <Field label={t("Хэрэглэгчийн нэр", "Handle")}>
        <input name="handle" pattern="[A-Za-z0-9_]{3,30}" autoComplete="username" required />
      </Field>
      <Field label={t("Нууц үг", "Password")}>
        <input
          name="password"
          type="password"
          autoComplete={create ? "new-password" : "current-password"}
          minLength={10}
          maxLength={128}
          required
        />
      </Field>
      {create && (
        <small>
          {t(
            "Нэрэнд 3–30 латин үсэг, тоо, _ хэрэглэнэ. Нууц үг 10-аас дээш тэмдэгттэй байна.",
            "Use 3–30 letters (a–z), digits or underscores and a password of at least 10 characters.",
          )}
        </small>
      )}
      {error && <Status error={error} />}
      <button disabled={busy} className="primary">
        {create ? t("Бүртгэл үүсгэх", "Create account") : t("Нэвтрэх", "Log in")}
      </button>
      <button
        type="button"
        className="plain"
        onClick={() => {
          set(!create)
          fail("")
        }}
      >
        {create ? t("Нэвтрэх", "Log in") : t("Шинээр бүртгүүлэх", "Register an account")}
      </button>
    </form>
  )
}
export function Rankings() {
  const { t } = useApp(),
    rows = useData<{ handle: string; solved: number }[]>("/rankings", 15000)
  return (
    <>
      <h1>
        <ChartColumn />
        {t("Эрэмбэ", "Rankings")}
      </h1>
      <div className="panel">
        {rows.data?.length ? (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{t("Хэрэглэгч", "User")}</th>
                <th>{t("Бодсон бодлого", "Solved")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.data.map((r, i) => (
                <tr key={r.handle}>
                  <td>{i + 1}</td>
                  <td>
                    <Link to={"/profiles/" + r.handle}>{r.handle}</Link>
                  </td>
                  <td>{r.solved}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Status error={rows.error} empty={!!rows.data} />
        )}
      </div>
    </>
  )
}
export function Profile() {
  const { handle } = useParams(),
    { t } = useApp()
  const { data: u, error } = useData<
    User & {
      createdAt: string
      attempted: string[]
      solved: string[]
      contests: { name: string; id: string; virtual: boolean }[]
    }
  >("/profiles/" + handle)
  if (!u) return <Status error={error} />
  return (
    <div className="stack">
      <div className="split">
        <h1>
          <UserRound />
          {u.handle}
        </h1>
        <span>
          {u.role} · {date(u.createdAt, false)}
        </span>
      </div>
      <div className="panel pad stack">
        {[u.solved, u.attempted].map((list, i) => (
          <div key={i} className="actions">
            <h3>
              {i ? t("Оролдсон", "Attempted") : t("Бодсон", "Solved")} ({list.length})
            </h3>
            {list.map((x) => (
              <Link key={x} to={"/problems/" + x}>
                {x}
              </Link>
            ))}
          </div>
        ))}
        <div className="actions">
          <h3>
            {t("Олимпиадууд", "Participation")} ({u.contests.length})
          </h3>
          {u.contests.map((c) => (
            <Link key={c.id + String(c.virtual)} to={"/contests/" + c.id}>
              {c.name} {c.virtual && "· Virtual"}
            </Link>
          ))}
        </div>
      </div>
      <History query={"handle=" + u.handle} />
    </div>
  )
}
const labels: Record<string, string> = {
  PENDING: "Pending",
  RUNNING: "Running",
  COMPILING: "Compiling",
  PARTIAL: "Partial score",
  EXECUTED: "Executed",
  AC: "Accepted",
  WA: "Wrong answer",
  CE: "Compilation error",
  RE: "Runtime error",
  TLE: "Time limit exceeded",
  MLE: "Memory limit exceeded",
  OLE: "Output limit exceeded",
  IE: "Internal error",
}
function Verdict({ s }: { s: Submission }) {
  return (
    <span className={"verdict " + s.verdict} title={labels[s.verdict]}>
      {s.verdict}
    </span>
  )
}
export function History({ query = "" }: { query?: string }) {
  const { t, user } = useApp()
  const [pages, page] = useState<number[]>([]),
    [mine, set] = useState(false)
  const { data, error } = useData<Submission[]>(
    "/submissions?" +
      query +
      (pages.length ? "&before=" + pages.at(-1) : "") +
      (mine && user ? "&handle=" + user.handle : ""),
    6000,
  )
  return (
    <div className="stack">
      <div className="split">
        <h1>
          <Send />
          {t("Илгээлтүүд", "Submissions")}
        </h1>
        {user && !query && (
          <label>
            <input
              type="checkbox"
              checked={mine}
              onChange={() => {
                page([])
                set(!mine)
              }}
            />{" "}
            {t("Зөвхөн минийх", "Mine only")}
          </label>
        )}
      </div>
      <div className="panel scroll">
        {data?.length ? (
          <table>
            <thead>
              <tr>
                {[
                  "ID",
                  t("Огноо", "Date"),
                  t("Хэрэглэгч", "User"),
                  t("Бодлого", "Problem"),
                  t("Хэл", "Language"),
                  t("Хариу", "Verdict"),
                  t("Оноо", "Score"),
                  "ms",
                  "KB",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link to={"/submissions/" + s.id}>#{s.id}</Link> {s.mock && <small>Mock</small>}
                  </td>
                  <td>{date(s.createdAt)}</td>
                  <td>
                    <Link to={"/profiles/" + s.user.handle}>{s.user.handle}</Link>
                  </td>
                  <td>
                    <Link to={"/problems/" + s.problemId}>{s.problemId}</Link>{" "}
                    {s.custom && t("Туршилт", "Run")}
                  </td>
                  <td>{s.language}</td>
                  <td>
                    <Verdict s={s} />
                  </td>
                  <td>{s.custom ? "–" : (s.result?.score ?? "–")}</td>
                  <td>{s.result?.timeMs ?? "–"}</td>
                  <td>{s.result?.memoryKb ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Status empty={!!data} error={error} />
        )}
      </div>
      <div className="actions">
        {pages.length > 0 && (
          <button onClick={() => page(pages.slice(0, -1))}>← {t("Өмнөх", "Previous")}</button>
        )}
        {data?.length === 50 && (
          <button onClick={() => page([...pages, data[49].id])}>{t("Дараах", "Next")} →</button>
        )}
      </div>
    </div>
  )
}
export function SubmissionPage() {
  const { id } = useParams(),
    { t, user, settings } = useApp(),
    go = useNavigate()
  const [err, fail] = useState("")
  const [sending, setSending] = useState(false)
  const { data: s, error, reload } = useData<Submission>("/submissions/" + id, 3000)
  if (!s) return <Status error={error} />
  const r = s.result
  return (
    <div className="stack">
      <div className="split">
        <h1>
          {s.custom ? t("Туршилт", "Custom run") : t("Илгээлт", "Submission")} #{id} <Verdict s={s} />
        </h1>
        <div className="actions">
          {s.contestId && <Link to={"/contests/" + s.contestId}>{t("Олимпиад", "Contest")}</Link>}
          <Link
            className="btn"
            to={
              "/problems/" +
              s.problemId +
              (s.contestId ? "?contest=" + s.contestId + "&virtual=" + s.virtual : "")
            }
          >
            {s.problemId}
          </Link>
          {s.mock && s.source && !s.contestId && settings?.provider === "Docker" && (
            <button
              className="primary"
              disabled={sending || !settings.languages.length}
              onClick={async () => {
                setSending(true)
                fail("")
                try {
                  const next = await api<{ id: number }>("/submissions", "POST", {
                    requestId: crypto.randomUUID(),
                    problemId: s.problemId,
                    language: s.language,
                    source: s.source,
                    customInput: s.custom ? s.customInput : undefined,
                  })
                  go("/submissions/" + next.id)
                } catch (e) {
                  fail((e as Error).message)
                } finally {
                  setSending(false)
                }
              }}
            >
              <Send /> {t("Docker ашиглан дахин илгээх", "Resubmit with Docker")}
            </button>
          )}
          {user?.role === "ADMIN" &&
            settings?.languages.some((l) => l.name === s.language && l.compiler === s.compiler) &&
            !["RUNNING", "COMPILING", "PENDING"].includes(s.verdict) && (
              <button
                onClick={async () => {
                  try {
                    fail("")
                    await api("/admin/rejudge/" + id, "POST")
                    reload()
                  } catch (e) {
                    fail((e as Error).message)
                  }
                }}
              >
                <RotateCw />
                {t("Дахин шалгах", "Rejudge")}
              </button>
            )}
        </div>
      </div>
      {err && <Status error={err} />}
      <section className="panel pad stack">
        <div className="split">
          <strong>
            {s.mock && "Offline mock · "}
            {labels[s.verdict]}
          </strong>
          <span>
            {s.user.handle} · {date(s.createdAt)} · {s.language} · {s.compiler}
          </span>
        </div>
        {s.verdict === "IE" && (
          <div className="notice">
            {s.mock
              ? t(
                  "Энэ илгээлтийг C++ хөрвүүлэгчээр шалгаагүй. Туршилтын горим зөвхөн жишээ шийдэл ба тогтмол гаралтыг дэмждэг.",
                  "This submission was never compiled. Offline mode only supports bundled solutions and literal output fixtures.",
                )
              : t("Шалгах үйлчилгээнд алдаа гарлаа.", "Provider error. Contact an administrator.")}
          </div>
        )}
        {r && (
          <>
            <div className="actions">
              {!s.custom && (
                <h2>
                  {r.score} / {r.maxScore}
                </h2>
              )}{" "}
              {r.timeMs ?? "–"} ms · {r.memoryKb ?? "–"} KB
            </div>
            {r.groups.map((g) => (
              <div className="split" key={g.name}>
                <span>{g.name}</span>
                <b>
                  {g.score} / {g.max}
                </b>
              </div>
            ))}
            {r.compilerMessage && <pre>{r.compilerMessage}</pre>}
            {s.custom && (
              <>
                <h3>{t("Оролт", "Input")}</h3>
                <pre>{s.customInput}</pre>
                <h3>{t("Гаралт", "Output")}</h3>
                <pre>{r.customOutput}</pre>
              </>
            )}
          </>
        )}
      </section>
      {s.source && (
        <section className="panel pad stack">
          <h2>{t("Эх код", "Source code")}</h2>
          <pre>{s.source}</pre>
        </section>
      )}
    </div>
  )
}
