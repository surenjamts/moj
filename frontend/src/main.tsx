import { useState, useEffect, lazy, Suspense } from "react"
import { createRoot } from "react-dom/client"
import { HashRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom"
import type { User } from "@moj/shared"
import { Sun, Moon, Globe2, ChevronDown, LogIn, Menu, LogOut, UserRound } from "lucide-react"
import { api, archiveOnly, Context, nav, Settings, Status, useData } from "./core"
import { Home, Problems, Contests } from "./archive"
import { Login, Profile, Rankings, SubmissionPage, History } from "./accounts"
import "@fontsource-variable/inter"
import "./style.css"
const ContestPage = lazy(() => import("./contest").then((m) => ({ default: m.ContestPage })))
const Admin = lazy(() => import("./admin"))
const ProblemPage = lazy(() => import("./problem"))
function App() {
  const [dark, setDark] = useState(localStorage.theme === "dark"),
    [en, setEn] = useState(localStorage.lang === "en")
  const [menu, show] = useState(false),
    [langs, open] = useState(false)
  const me = useData<User | null>(archiveOnly ? "" : "/me"),
    settings = useData<Settings>(archiveOnly ? "" : "/settings")
  const user = me.data || null
  const location = useLocation(),
    go = useNavigate()
  useEffect(() => {
    show(false)
    open(false)
    window.scrollTo(0, 0)
  }, [location.pathname])
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
    document.documentElement.lang = en ? "en" : "mn"
    localStorage.theme = dark ? "dark" : "light"
    localStorage.lang = en ? "en" : "mn"
  }, [en, dark])
  const t = (mn: string, english: string) => (en ? english : mn)
  return (
    <Context.Provider value={{ user, en, dark, settings: settings.data || null, refresh: me.reload }}>
      <header>
        <div className="wrap bar">
          <Link to="/" className="brand">
            <img src={import.meta.env.BASE_URL + "logo.svg"} alt="" />
            MOJ
          </Link>
          <nav className={menu ? "expanded" : ""}>
            {nav
              .slice(0, archiveOnly ? 3 : user && user.role !== "STUDENT" ? 6 : 5)
              .map(([path, m, e]) => (
                <NavLink key={path} to={path}>
                  {t(m, e)}
                </NavLink>
              ))}
          </nav>
          <div className="tools">
            <div className="relative">
              <button className="plain lang" aria-label="Language" onClick={() => open(!langs)}>
                <Globe2 size={17} />
                {en ? "EN" : "MN"}
                <ChevronDown size={14} />
              </button>
              {langs && (
                <div className="dropdown panel">
                  {["Монгол", "English"].map((x, i) => (
                    <button
                      key={x}
                      className="plain"
                      onClick={() => {
                        setEn(!!i)
                        open(false)
                      }}
                    >
                      {x}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button className="plain" aria-label={t("Өнгө", "Theme")} onClick={() => setDark(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </button>
            <i />
            {archiveOnly ? (
              <a className="btn" href="https://github.com/surenjamts/moj">
                GitHub
              </a>
            ) : user ? (
              <>
                <Link className="btn" to={"/profiles/" + user.handle}>
                  <UserRound />
                  {user.handle}
                </Link>
                <button
                  className="plain"
                  title={t("Гарах", "Log out")}
                  onClick={async () => {
                    await api("/logout", "POST").catch(() => {})
                    sessionStorage.removeItem("session")
                    me.reload()
                    go("/")
                  }}
                >
                  <LogOut />
                </button>
              </>
            ) : (
              <Link
                className="btn primary"
                to="/login"
                state={{ from: location.pathname + location.search }}
              >
                <LogIn />
                {t("Нэвтрэх", "Log in")}
              </Link>
            )}
            <button className="plain mobile" aria-label="Menu" onClick={() => show(!menu)}>
              <Menu />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {archiveOnly && (
          <p className="muted mb-4">
            {t(
              "Зөвхөн архив · Нэвтрэх болон код шалгах үйлчилгээ хараахан холбогдоогүй байна.",
              "Archive only · Sign-in and C++ judging are not connected yet.",
            )}
          </p>
        )}
        <Suspense fallback={<Status />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/problems" element={<Problems />} />
            <Route path="/problems/:id" element={<ProblemPage />} />
            <Route path="/contests" element={<Contests />} />
            <Route path="/contests/:id" element={<ContestPage />} />
            {!archiveOnly && (
              <>
                <Route path="/login" element={<Login />} />
                <Route path="/rankings" element={<Rankings />} />
                <Route path="/profiles/:handle" element={<Profile />} />
                <Route path="/submissions" element={<History />} />
                <Route path="/submissions/:id" element={<SubmissionPage />} />
                <Route
                  path="/admin"
                  element={me.data === undefined ? <Status error={me.error} /> : <Admin />}
                />
              </>
            )}
            <Route path="*" element={<Link to="/">404 · {t("Нүүр", "Home")}</Link>} />
          </Routes>
        </Suspense>
      </main>
      <footer className="wrap split">
        <span>© MOJ · Mongolian Olympiad Judge</span>
        <span>
          {settings.data?.mock && t("Туршилтын горим", "Offline mock") + "   ·   "}UTC+8 ·{" "}
          {t("Улаанбаатар", "Ulaanbaatar")}
        </span>
      </footer>
    </Context.Provider>
  )
}
createRoot(document.getElementById("root")!).render(
  <HashRouter>
    <App />
  </HashRouter>,
)
