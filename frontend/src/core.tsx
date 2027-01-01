import { createContext, useContext, useState, useEffect, ReactNode } from "react"
import type { User, Language, Problem, Contest } from "@moj/shared"
export const archiveOnly = import.meta.env.VITE_ARCHIVE_ONLY === "true" && !import.meta.env.VITE_API_URL
let catalog: Promise<{ problems: Problem[]; contests: Contest[] }> | undefined
async function readPublicArchive(path: string) {
  catalog ??= fetch(import.meta.env.BASE_URL + "archive.json").then(async (r) => {
    if (!r.ok) throw Error("Archive unavailable")
    return r.json()
  })
  const { problems, contests } = await catalog
  if (path === "/problems") return problems
  if (path === "/contests") return contests
  const result = [...problems, ...contests].find(
    (x) => path === ("statements" in x ? "/problems/" : "/contests/") + x.id,
  )
  if (!result) throw Error("404")
  return result
}
export type Settings = { languages: Language[]; provider: string; mock: boolean; maxBytes: number }
export const Context = createContext({
  en: false,
  dark: false,
  user: null as User | null,
  settings: null as Settings | null,
  refresh: () => {},
})
export function useApp() {
  const data = useContext(Context)
  return { ...data, t: (mn: string, en: string) => (data.en ? en : mn) }
}
export async function api<T = unknown>(path: string, method = "GET", data?: unknown): Promise<T> {
  if (archiveOnly) {
    if (method !== "GET") throw Error("Archive only")
    return (await readPublicArchive(path)) as T
  }
  const token = sessionStorage.getItem("session")
  const isForm = data instanceof FormData
  const resp = await fetch((import.meta.env.VITE_API_URL || "/api") + path, {
    method,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(!isForm && data ? { "Content-Type": "application/json" } : {}),
    },
    body: isForm ? data : JSON.stringify(data),
  })
  const json = await resp.json().catch(() => null)
  if (!resp.ok || (!json && path !== "/me"))
    throw Error(json?.error || "API холболтын алдаа / API unavailable")
  return json
}
export function useData<T>(path: string, interval = 0) {
  const [result, set] = useState<{ data?: T; error?: string; path: string }>({ path })
  const [v, reload] = useState(0)
  const { user } = useContext(Context)
  useEffect(() => {
    if (!path) return
    let disposed = false,
      timer: number
    async function load() {
      try {
        const data = await api<T>(path)
        if (!disposed) set({ data, path })
      } catch (e) {
        if (!disposed) set({ error: (e as Error).message, path })
      }
      if (!disposed && interval && !archiveOnly) timer = window.setTimeout(load, interval)
    }
    load()
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [path, v, interval, user?.id])
  return { ...(result.path === path ? result : {}), reload: () => reload((x) => x + 1) }
}
export function Status({ error, empty }: { error?: string; empty?: boolean }) {
  const { t } = useApp()
  return (
    <div role="status" className={error ? "notice error" : "notice"}>
      {error ||
        (empty ? t("Одоогоор мэдээлэл алга", "Nothing here yet") : t("Уншиж байна…", "Loading…"))}
    </div>
  )
}
export const date = (s: string, time = true) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ulaanbaatar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(new Date(s))
export function statement(p: Problem, en: boolean) {
  return p.statements.find((s) => s.lang === (en ? "en" : "mn")) || p.statements[0]
}
export const rounds: Record<string, string> = {
  school: "Сургуулийн олимпиад",
  district: "Дүүргийн олимпиад",
  province: "Аймгийн олимпиад",
  capital: "Нийслэлийн олимпиад",
  national: "Улсын олимпиад",
  selection: "Сонгон шалгаруулалт",
  practice: "Бэлтгэл тэмцээн",
}
export function Demo() {
  const { t } = useApp()
  return <span className="badge">{t("Жишээ", "Demo")}</span>
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}
export function Choice({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: string
  items: string[]
  onChange: (s: string) => void
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{label}</option>
      {[...new Set(items)].filter(Boolean).map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  )
}
export const nav = [
  ["/", "Нүүр", "Home"],
  ["/problems", "Бодлогууд", "Problems"],
  ["/contests", "Олимпиадууд", "Contests"],
  ["/submissions", "Илгээлтүүд", "Submissions"],
  ["/rankings", "Эрэмбэ", "Rankings"],
  ["/admin", "Удирдлага", "Administration"],
]
