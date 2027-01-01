import { lazy, Suspense, useState, useEffect } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { Problem } from "@moj/shared"
import { Play, Send, CodeXml } from "lucide-react"
import { api, archiveOnly, Demo, Field, statement, Status, useApp, useData } from "./core"
import { MD } from "./markdown"
const Editor = lazy(() => import("./editor"))
function Submit({ p }: { p: Problem }) {
  const { user, t, settings } = useApp(),
    [params] = useSearchParams(),
    go = useNavigate()
  const contestId = params.get("contest") || undefined,
    virtual = params.get("virtual") === "true"
  const key = "moj:" + user?.id + ":" + p.id
  const [code, update] = useState(
    () => localStorage.getItem(key) ?? "#include <iostream>\n\nint main() {\n    \n}\n",
  )
  const [language, set] = useState(""),
    [input, type] = useState(p.samples[0]?.input ?? ""),
    [busy, wait] = useState(false),
    [error, fail] = useState("")
  const languages = settings?.languages || []
  const lang = language || languages[0]?.name
  useEffect(() => {
    localStorage.setItem(key, code)
  }, [key, code])
  async function submit(custom: boolean) {
    wait(true)
    fail("")
    try {
      const { id } = await api<{ id: number }>("/submissions", "POST", {
        requestId: crypto.randomUUID(),
        problemId: p.id,
        source: code,
        language: lang,
        contestId,
        virtual,
        customInput: custom ? input : undefined,
      })
      go("/submissions/" + id)
    } catch (e) {
      const message = (e as Error).message
      fail(
        message === "OFFLINE_SOURCE_UNSUPPORTED"
          ? t(
              "Илгээгээгүй. Туршилтын горимд C++ код ажиллахгүй. Жишээ шийдлийг оруулах эсвэл Docker, Judge0 үйлчилгээг тохируулна уу.",
              "Nothing was submitted. Offline mode cannot run your C++. Load a reference solution or configure Docker or Judge0.",
            )
          : message === "OFFLINE_INPUT_UNSUPPORTED"
            ? t(
                "Туршилтын горимд энэ оролтыг боловсруулах боломжгүй. Жишээ оролтыг ашиглана уу.",
                "Offline mode cannot simulate this input. Try the sample input.",
              )
            : message,
      )
    } finally {
      wait(false)
    }
  }
  const reference = p.demo ? p.editorial.split("~~~cpp\n")[1]?.split("~~~")[0] : undefined
  return (
    <section className="panel">
      <div className="heading">
        <h2>
          <CodeXml />
          {t("Код", "Code")}
        </h2>
        <select aria-label="Compiler" value={lang} onChange={(e) => set(e.target.value)}>
          {languages.map((l) => (
            <option key={l.name} value={l.name}>
              {l.name} · {l.compiler}
            </option>
          ))}
        </select>
      </div>
      {settings?.mock && (
        <div className="notice">
          {t(
            "Туршилтын горим. Зөвхөн жишээ шийдэл ба тогтмол утга хэвлэх кодыг дуурайлгана. C++ ажиллахгүй.",
            "Offline mock simulates bundled solutions and literal output fixtures only. C++ is not executed.",
          )}{" "}
          {reference && (
            <button
              className="plain mt-2"
              onClick={() => {
                if (
                  code.trim() &&
                  !confirm(
                    t(
                      "Одоогийн кодыг жишээ шийдлээр солих уу?",
                      "Replace the current draft with the reference solution?",
                    ),
                  )
                )
                  return
                fail("")
                update(reference)
              }}
            >
              {t("Жишээ шийдлийг оруулах", "Load reference solution")}
            </button>
          )}
        </div>
      )}
      <Suspense fallback={<Status />}>
        <Editor code={code} update={update} />
      </Suspense>
      <div className="pad stack">
        <input
          type="file"
          aria-label="C++"
          accept=".cpp,.cc,.cxx,.txt"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f && f.size <= (settings?.maxBytes || 0)) update(await f.text())
            else fail(t("Файл хэт том", "File too large"))
          }}
        />
        <Field label={t("Турших оролт", "Custom input")}>
          <textarea className="font-mono" value={input} onChange={(e) => type(e.target.value)} />
        </Field>
        {error && <Status error={error} />}
        {!lang && (
          <Status
            error={
              settings?.provider === "Docker"
                ? t(
                    "Docker болон шүүгчийн дүрсийг шалгаад хуудсаа шинэчилнэ үү.",
                    "Check Docker and the judge image, then refresh this page.",
                  )
                : t("Хөрвүүлэгч олдсонгүй", "Compiler unavailable")
            }
          />
        )}
        {user ? (
          <div className="split">
            <button disabled={busy || !lang} onClick={() => submit(true)}>
              <Play />
              {t("Турших", "Run")}
            </button>
            <button disabled={busy || !lang} className="primary" onClick={() => submit(false)}>
              <Send />
              {contestId && contestId + " · "}
              {t("Илгээх", "Submit")}
            </button>
          </div>
        ) : (
          <Link className="btn primary" to="/login" state={{ from: location.hash.slice(1) }}>
            {t("Нэвтэрч илгээх", "Log in to submit")}
          </Link>
        )}
      </div>
    </section>
  )
}
export default function ProblemPage() {
  const { id } = useParams(),
    { t, en, user } = useApp(),
    [params] = useSearchParams()
  const { data: p, error } = useData<Problem>("/problems/" + id)
  const [tab, set] = useState(0)
  if (!p) return <Status error={error} />
  const s = statement(p, en)
  const tabs = [
    t("Бодлого", "Statement"),
    ...(!archiveOnly ? [t("Дэд бодлогууд", "Subtasks")] : []),
    ...(p.editorial ? [t("Тайлбар", "Editorial")] : []),
  ]
  return (
    <div className="stack">
      <div className="split">
        <h1>
          {p.id} · {s.title} {p.demo && <Demo />}
        </h1>
        {params.has("contest") && (
          <Link to={"/contests/" + params.get("contest")}>
            {t("Олимпиад руу буцах", "Back to contest")}
          </Link>
        )}
      </div>
      <div className={p.ready ? "columns" : "stack"}>
        <section className="panel">
          <div className="tabs">
            {tabs.map((x, i) => (
              <button key={x} className={tab === i ? "selected" : ""} onClick={() => set(i)}>
                {x}
              </button>
            ))}
          </div>
          <div className="pad stack">
            <div className="actions">
              <b>{p.timeMs} ms</b> · {p.memoryMb} MB · {p.maxScore} {t("оноо", "points")}{" "}
              {!p.ready && (
                <b>
                  {archiveOnly ? t("Архив", "Archive") : t("Архив · Тест байхгүй", "Archive · No tests")}
                </b>
              )}
            </div>
            {tab === 0 ? (
              <>
                <MD text={s.body} />
                {[
                  [t("Оролт", "Input"), s.input],
                  [t("Гаралт", "Output"), s.output],
                  [t("Хязгаарлалт", "Constraints"), s.constraints],
                ].map(([label, text]) => (
                  <div key={label}>
                    <h3 className="mb-2">{label}</h3>
                    <MD text={text} />
                  </div>
                ))}
                {p.samples.map((x, i) => (
                  <div key={i} className="stack">
                    <h3>
                      {t("Жишээ", "Sample")} {i + 1}
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <pre>{x.input}</pre>
                      <pre>{x.output}</pre>
                    </div>
                    <MD text={x.explanation} />
                  </div>
                ))}
                <div className="muted">
                  {p.source.originalContest} ·{" "}
                  {p.source.url ? (
                    <a href={p.source.url}>{p.source.attribution}</a>
                  ) : (
                    p.source.attribution
                  )}
                </div>
                <div>
                  {p.tags.map((x) => (
                    <span className="tag" key={x}>
                      {x}
                    </span>
                  ))}
                </div>
              </>
            ) : tab === 1 && !archiveOnly ? (
              <>
                {p.binary && <b>{t("Бүх тестийг давах шаардлагатай", "Binary scoring")}</b>}
                {!p.groups.length && <Status empty />}
                {p.groups.map((g) => (
                  <div key={g.name} className="split">
                    <b>
                      {g.name} · {g.points}
                    </b>
                    <span>
                      {g.rule} · {g.count} {t("тест", "tests")}{" "}
                      {g.requires.length ? " ← " + g.requires.join(", ") : ""}
                    </span>
                  </div>
                ))}
              </>
            ) : (
              <MD text={p.editorial} />
            )}
          </div>
        </section>
        {p.ready && <Submit key={p.id + user?.id} p={p} />}
      </div>
    </div>
  )
}
