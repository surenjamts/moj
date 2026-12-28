import { defineConfig, loadEnv } from "vite"
import react from "@vitejs/plugin-react"
import tailwind from "@tailwindcss/vite"
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())
  return {
    plugins: [react(), tailwind()],
    base: env.VITE_BASE_PATH || "/",
    server: { strictPort: true, proxy: { "/api": "http://127.0.0.1:4000" } },
    preview: { proxy: { "/api": "http://127.0.0.1:4000" } },
  }
})
