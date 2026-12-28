import { useEffect, useRef } from "react"
import * as monaco from "monaco-editor/esm/vs/editor/editor.api.js"
import "monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution.js"
import Worker from "monaco-editor/esm/vs/editor/editor.worker.js?worker"
import { useApp } from "./core"
Object.assign(self, { MonacoEnvironment: { getWorker: () => new Worker() } })
export default function Editor({ code, update }: { code: string; update: (s: string) => void }) {
  const host = useRef<HTMLDivElement>(null),
    ref = useRef<monaco.editor.IStandaloneCodeEditor | null>(null),
    { dark } = useApp()
  useEffect(() => {
    const editor = monaco.editor.create(host.current!, {
      value: code,
      language: "cpp",
      automaticLayout: true,
      theme: dark ? "vs-dark" : "vs",
      fontSize: 14,
      padding: { top: 12 },
      minimap: { enabled: false },
      autoIndent: "full",
      tabSize: 4,
      scrollBeyondLastLine: false,
    })
    ref.current = editor
    editor.onDidChangeModelContent(() => update(editor.getValue()))
    return () => {
      editor.getModel()?.dispose()
      editor.dispose()
    }
  }, [])
  useEffect(() => {
    if (ref.current && code !== ref.current.getValue()) ref.current.setValue(code)
  }, [code])
  useEffect(() => monaco.editor.setTheme(dark ? "vs-dark" : "vs"), [dark])
  return <div ref={host} style={{ height: 418 }} />
}
