import { useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  BookOpen,
  Trophy,
  ChevronRight,
  CheckCircle2,
  Search,
  Clock3,
  Files,
  ChartNoAxesColumn,
  CodeXml,
  ArrowUpDown,
  Archive,
  UsersRound,
  CalendarDays,
} from "lucide-react"
import { Contest, Problem } from "@moj/shared"
import { archiveOnly, useApp, useData, Status, date, statement, Choice, Demo, rounds } from "./core"
const tags: Record<string, string> = {
  Математик: "Math",
  Массив: "Arrays",
  Эрэмбэлэлт: "Sorting",
  Хэрэгжүүлэлт: "Implementation",
  "Динамик програмчлал": "Dynamic programming",
}
function Difficulty({ n }: { n: number }) {
  const level = n <= 900 ? 1 : n <= 1200 ? 2 : n <= 1600 ? 3 : 4
  return (
    <span className={"difficulty d" + level}>
      <span>
        {[1, 2, 3, 4].map((i) => (
          <i key={i} style={{ height: i * 3 + 2, opacity: i <= level ? 1 : 0.22 }} />
        ))}
      </span>
      {n || "–"}
    </span>
  )
}
export function ProblemTable({
  rows,
  home = false,
  query = "",
}: {
  rows: Problem[]
  home?: boolean
  query?: string
}) {
  const { t, en } = useApp()
  const [sort, order] = useState(""),
    [dir, set] = useState(1)
  const sortBy = (key: string, label: string) => (
    <button
      className="plain sort"
      onClick={() => {
        order(key)
        set(sort === key ? -dir : 1)
      }}
    >
      {label}
      {!home && <ArrowUpDown size={13} />}
    </button>
  )
  const field = (p: Problem) =>
    sort === "name"
      ? statement(p, en).title
      : sort === "id"
        ? p.id
        : p[sort as "difficulty" | "solved" | "maxScore"]
  if (!rows.length) return <Status empty />
  return (
    <div className="scroll">
      <table className="problems">
        <thead>
          <tr>
            <th>{sortBy("id", "ID")}</th>
            <th>{sortBy("name", t("Бодлогын нэр", "Problem"))}</th>
            <th className="optional">{t("Сэдэв", "Topic")}</th>
            <th>{sortBy("difficulty", t("Түвшин", "Rating"))}</th>
            {!home && !archiveOnly && (
              <>
                <th>{sortBy("solved", t("Бодсон", "Solved"))}</th>
                <th>{t("Төлөв", "Status")}</th>
              </>
            )}
            <th>{sortBy("maxScore", t("Оноо", "Points"))}</th>
          </tr>
        </thead>
        <tbody>
          {[...rows]
            .sort((a, b) =>
              !sort
                ? 0
                : dir * String(field(a)).localeCompare(String(field(b)), "mn", { numeric: true }),
            )
            .map((p) => {
              const url = "/problems/" + p.id + query
              return (
                <tr key={p.id}>
                  <td>
                    <Link to={url} className="pid">
                      {p.id}
                    </Link>
                  </td>
                  <td>
                    <Link className="title" to={url}>
                      {statement(p, en).title}
                    </Link>{" "}
                    {p.status === "AC" && <CheckCircle2 className="inline text-emerald-600" size={15} />}{" "}
                    {!home && p.demo && <Demo />}
                    {home && !p.ready && <Archive size={15} className="inline" />}
                  </td>
                  <td className="optional">
                    {p.tags.map((tag) => (
                      <span className="tag" key={tag}>
                        {en ? tags[tag] || tag : tag}
                      </span>
                    ))}
                  </td>
                  <td>
                    <Difficulty n={p.difficulty} />
                  </td>
                  {!home && !archiveOnly && (
                    <>
                      <td>{p.solved}</td>
                      <td>
                        {p.ready ? (
                          <span className="good">{t("Бэлэн", "Ready")}</span>
                        ) : (
                          t("Архив", "Archive")
                        )}
                      </td>
                    </>
                  )}
                  <td>{p.maxScore}</td>
                </tr>
              )
            })}
        </tbody>
      </table>
    </div>
  )
}
export const contestName = (c: Contest, en: boolean) =>
  en && c.demo && c.id.startsWith("practice-") ? c.name.replace("Бэлтгэл тэмцээн", "Practice") : c.name
function More({ to }: { to: string }) {
  const { t } = useApp()
  return (
    <Link className="more" to={to}>
      {t("Бүгдийг харах", "View all")}
      <ArrowRight size={15} />
    </Link>
  )
}
export function Home() {
  const { t, en } = useApp()
  const p = useData<Problem[]>("/problems"),
    c = useData<Contest[]>("/contests"),
    r = useData<unknown[]>(archiveOnly ? "" : "/rankings")
  const stats = [
    [BookOpen, t("Бодлого", "Problems"), p.data?.length],
    [Trophy, t("Олимпиад", "Contests"), c.data?.length],
    archiveOnly
      ? ([CodeXml, t("Бодолт", "Solutions"), p.data?.filter((x) => x.editorial).length] as const)
      : ([UsersRound, t("Хэрэглэгч", "Users"), r.data?.length] as const),
  ] as const
  return (
    <>
      <section className="hero">
        <div>
          <h1>
            {t("Монголын олимпиадын", "Mongolian Olympiad")}
            <br />
            {t("бодлогын сан", "Problem Archive")}
          </h1>
          <p>
            {t(
              "Мэдээлэл зүйн олимпиадын бодлого бодож, ур чадвараа хөгжүүлээрэй.",
              "Practice informatics olympiad problems and sharpen your skills.",
            )}
          </p>
          <div className="actions">
            <Link className="primary btn" to="/problems">
              <CodeXml />
              {archiveOnly ? t("Бодлого үзэх", "Browse problems") : t("Бодлого бодох", "Solve problems")}
            </Link>
            <Link className="btn" to="/contests">
              <Trophy />
              {t("Олимпиадууд", "Contests")}
            </Link>
          </div>
        </div>
      </section>
      <div className="home-grid">
        <section className="panel">
          <div className="heading">
            <h2>
              <Files />
              {t("Сүүлд нэмэгдсэн бодлогууд", "Latest problems")}
            </h2>
            <More to="/problems" />
          </div>
          {p.data ? <ProblemTable rows={p.data.slice(0, 6)} home /> : <Status error={p.error} />}
          {p.data?.slice(0, 6).some((x) => x.demo) && (
            <div className="footnote">
              <span className="dot" />
              {p.data.slice(0, 6).every((x) => x.demo)
                ? t("MOJ-ийн жишээ бодлогууд", "Original MOJ demonstration problems")
                : t("Жишээ бодлогууд орсон", "Includes demonstration problems")}
            </div>
          )}
        </section>
        <aside className="stack">
          <section className="panel">
            <div className="heading">
              <h2>
                <Trophy />
                {t("Олимпиадууд", "Contests")}
              </h2>
              <More to="/contests" />
            </div>
            {c.data?.length ? (
              c.data.slice(0, 2).map((x) => {
                const d = date(x.start, false)
                return (
                  <Link to={"/contests/" + x.id} className="event" key={x.id}>
                    <div className="calendar">
                      <b>{d.slice(8)}</b>
                      <small>
                        {en
                          ? new Date(x.start).toLocaleDateString("en", {
                              month: "short",
                              timeZone: "Asia/Ulaanbaatar",
                            })
                          : Number(d.slice(5, 7)) + " сар"}
                      </small>
                    </div>
                    <div>
                      <strong>{contestName(x, en)}</strong>
                      <div className="meta">
                        {x.format}
                        <span>·</span>
                        <Clock3 size={13} />
                        {x.duration ? x.duration + t(" мин", " min") : "—"}
                        {x.demo && <Demo />}
                      </div>
                    </div>
                    <ChevronRight size={18} />
                  </Link>
                )
              })
            ) : (
              <Status empty={!!c.data} error={c.error} />
            )}
          </section>
          <section className="panel stats">
            <div className="heading">
              <h2>
                <ChartNoAxesColumn />
                {t("Сангийн статистик", "Archive statistics")}
              </h2>
            </div>
            <div className="numbers">
              {stats.map(([Icon, label, n]) => (
                <div key={label}>
                  <Icon />
                  <b>{n ?? "–"}</b>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </>
  )
}
export function Problems() {
  const { en, t } = useApp()
  const rows = useData<Problem[]>("/problems")
  const [q, search] = useState(""),
    [tag, choose] = useState(""),
    [mode, set] = useState(""),
    [difficulty, level] = useState("")
  const ready = t("Шалгах боломжтой", "Judge-ready"),
    archive = t("Зөвхөн архив", "Archive only")
  return (
    <>
      <h1>
        <BookOpen />
        {t("Бодлогууд", "Problems")}
      </h1>
      <div className="filters">
        <label className="search">
          <Search />
          <input
            placeholder={t("ID, нэрээр хайх…", "Search ID or title…")}
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <Choice
          label={t("Бүх сэдэв", "All topics")}
          items={rows.data?.flatMap((x) => x.tags.map((y) => (en ? tags[y] || y : y))) || []}
          value={tag}
          onChange={choose}
        />
        <Choice
          label={t("Түвшин", "Rating")}
          items={["≤ 1000", "1001–1500", "1501+"]}
          value={difficulty}
          onChange={level}
        />
        {!archiveOnly && (
          <Choice
            label={t("Бүх төлөв", "All states")}
            items={[ready, archive]}
            value={mode}
            onChange={set}
          />
        )}
      </div>
      <section className="panel">
        {rows.data ? (
          <ProblemTable
            rows={rows.data.filter(
              (x) =>
                (!q ||
                  [x.id, ...x.statements.map((s) => s.title)]
                    .join(" ")
                    .toLowerCase()
                    .includes(q.toLowerCase())) &&
                (!tag || x.tags.some((y) => (en ? tags[y] || y : y) === tag)) &&
                (!mode || x.ready === (mode === ready)) &&
                (!difficulty ||
                  (x.difficulty <= 1000 ? "≤ 1000" : x.difficulty <= 1500 ? "1001–1500" : "1501+") ===
                    difficulty),
            )}
          />
        ) : (
          <Status error={rows.error} />
        )}
      </section>
    </>
  )
}
export function Contests() {
  const { t, en } = useApp(),
    rows = useData<Contest[]>("/contests")
  const [values, set] = useState<Record<string, string>>({})
  const fields = {
    year: t("Хичээлийн жил", "Year"),
    round: t("Төрөл", "Round"),
    province: t("Аймаг / Хот", "Province"),
    district: t("Дүүрэг", "District"),
    grade: t("Анги", "Grade"),
  }
  const keys = Object.keys(fields) as (keyof typeof fields)[]
  const get = (x: Contest, k: keyof typeof fields) => (k === "round" && !en ? rounds[x[k]] : x[k])
  const list = rows.data?.filter((x) => keys.every((k) => !values[k] || values[k] === get(x, k)))
  return (
    <>
      <h1>
        <Trophy />
        {t("Олимпиадууд", "Contests")}
      </h1>
      <div className="filters">
        {keys.map((k) => (
          <Choice
            key={k}
            label={fields[k]}
            items={rows.data?.map((x) => get(x, k)) || []}
            value={values[k] || ""}
            onChange={(v) => set({ ...values, [k]: v })}
          />
        ))}
      </div>
      <div className="panel scroll">
        {list?.length ? (
          <table>
            <thead>
              <tr>
                <th>{t("Олимпиад", "Contest")}</th>
                {keys.map((k) => (
                  <th key={k}>{fields[k]}</th>
                ))}
                <th>
                  <CalendarDays size={17} />
                </th>
                <th>{t("Хэлбэр", "Format")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.id}>
                  <td>
                    <Link to={"/contests/" + x.id}>{contestName(x, en)}</Link> {x.demo && <Demo />}
                  </td>
                  {keys.map((k) => (
                    <td key={k}>{get(x, k) || "–"}</td>
                  ))}
                  <td>{date(x.start, false)}</td>
                  <td>{x.format}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Status error={rows.error} empty={!!list} />
        )}
      </div>
    </>
  )
}
