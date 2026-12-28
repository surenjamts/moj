import { useEffect, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { Trophy, Clock3 } from "lucide-react"
import { Contest, Standing } from "@moj/shared"
import { api, archiveOnly, Demo, date, Status, useApp, useData, rounds } from "./core"
import { contestName, ProblemTable } from "./archive"
import { History } from "./accounts"
import { MD } from "./markdown"
function Board({ c, virtual }: { c: Contest; virtual: boolean }) {
  const { t } = useApp()
  const { data, error } = useData<{ frozen: boolean; rows: Standing[] }>(
    "/contests/" + c.id + "/board?virtual=" + virtual,
    6000,
  )
  if (!data) return <Status error={error} />
  return (
    <div className="panel scroll">
      {data.frozen && <div className="notice">{t("Самбар түр царцсан", "Scoreboard frozen")}</div>}
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>{t("Хэрэглэгч", "User")}</th>
            {c.problemIds.map((x) => (
              <th key={x}>{x}</th>
            ))}
            <th>
              {c.format === "IOI" ? t("Оноо", "Score") : t("Бодсон / Торгууль", "Solved / Penalty")}
            </th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, i) => (
            <tr key={row.handle}>
              <td>{i + 1}</td>
              <td>
                <Link to={"/profiles/" + row.handle}>{row.handle}</Link>
              </td>
              {c.problemIds.map((x) => {
                const a = Object.hasOwn(row.cells, x) ? row.cells[x] : null
                return (
                  <td key={x} className={a?.solved ? "good" : ""}>
                    {!a
                      ? "–"
                      : c.format === "IOI"
                        ? a.score
                        : a.solved
                          ? "+" + (a.wrong || "") + " (" + a.minutes + ")"
                          : a.wrong
                            ? "-" + a.wrong
                            : "–"}
                  </td>
                )
              })}
              <td>
                <b>{row.score}</b>
                {c.format === "ICPC" && " / " + row.penalty}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!data.rows.length && <Status empty />}
    </div>
  )
}
export function ContestPage() {
  const { t, en, user } = useApp(),
    { id } = useParams()
  const { data: c, error, reload } = useData<Contest>("/contests/" + id, 15000)
  const [err, fail] = useState(""),
    [choice, set] = useState<boolean>(),
    [now, tick] = useState(Date.now())
  useEffect(() => {
    const interval = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])
  if (!c) return <Status error={error} />
  const start = Date.parse(c.start),
    end = Date.parse(c.end)
  const virtual = now >= end,
    entry = c.entries.find((x) => x.virtual === virtual),
    ready = c.problems.some((p) => p.ready)
  const until =
    virtual && entry
      ? Date.parse(entry.registeredAt) + (c.duration ? c.duration * 60000 : end - start)
      : Math.min(end, c.duration ? start + c.duration * 60000 : end)
  const view = virtual && (choice ?? !!entry)
  const active = entry && now < until && now >= start
  const query = active ? "?contest=" + id + "&virtual=" + virtual : ""
  return (
    <div className="stack">
      <div className="split">
        <h1>
          <Trophy />
          {contestName(c, en)} {c.demo && <Demo />}
        </h1>
        {entry ? (
          <b className="actions">
            <Clock3 />
            {active
              ? Math.ceil((until - now) / 60000) + t(" мин үлдсэн", " min left")
              : now < start
                ? t("Бүртгүүлсэн", "Registered")
                : t("Дууссан", "Finished")}
          </b>
        ) : (
          !archiveOnly &&
          ((!virtual && now < until) || (virtual && ready)) &&
          (user ? (
            <button
              className="primary"
              onClick={async () => {
                try {
                  await api("/contests/" + id + "/register", "POST", { virtual })
                  reload()
                  set(virtual)
                } catch (e) {
                  fail((e as Error).message)
                }
              }}
            >
              {virtual ? t("Виртуалаар оролцох", "Start virtual") : t("Бүртгүүлэх", "Register")}
            </button>
          ) : (
            <Link className="btn primary" to="/login" state={{ from: "/contests/" + id }}>
              {virtual ? t("Виртуалаар оролцох", "Start virtual") : t("Бүртгүүлэх", "Register")}
            </Link>
          ))
        )}
      </div>
      {err && <Status error={err} />}
      <section className="panel pad stack">
        <div className="split">
          <b>
            {c.year} · {en ? c.round : rounds[c.round]} · {c.format}
          </b>
          <span>
            {[c.province, c.district].filter(Boolean).join(", ")} · {c.grade} {t("анги", "grade")}
          </span>
        </div>
        <div>
          {date(c.start)} — {date(c.end)} {c.duration && " · " + c.duration + t(" минут", " min")}
        </div>
        <div className="actions">
          {c.url ? <a href={c.url}>{c.attribution}</a> : c.attribution}
          {c.documents.map((x) => (
            <a key={x.url} href={x.url} download>
              {x.name} ↓
            </a>
          ))}
        </div>
        {c.results && <MD text={c.results} />}
      </section>
      <div className="panel">
        <ProblemTable rows={c.problems} query={query} />
      </div>
      {!archiveOnly && (
        <>
          <div className="split">
            <h2>{t("Онооны самбар", "Scoreboard")}</h2>
            {virtual && (
              <label>
                <input type="checkbox" checked={view} onChange={(e) => set(e.target.checked)} />{" "}
                {t("Виртуал", "Virtual")}
              </label>
            )}
          </div>
          <Board c={c} virtual={view} />
          <History key={String(view)} query={"contestId=" + id + "&virtual=" + view} />
        </>
      )}
    </div>
  )
}
