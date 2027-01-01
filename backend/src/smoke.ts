import { setTimeout as sleep } from "node:timers/promises"
import { env } from "./config"
import { Hosted } from "./services/judge0/hosted"
import { ProviderFailure } from "./services/judge0/provider"

// Opt-in live test. No user code, private inputs, database writes or retries of POST.
async function checkHostedCompiler() {
  if (env.JUDGE_PROVIDER !== "judge0") throw Error("Select the hosted provider first")
  const service = new Hosted()
  const language = (await service.languages()).find((l) => l.name === "C++17")
  if (!language) throw Error("C++17 unavailable")
  console.log("Checking", language.compiler, "catalog ID", language.id)
  const [token] = await service.submit([
    {
      language,
      timeMs: 1000,
      memoryMb: 128,
      input: "17 25\n",
      source:
        "#include <iostream>\nstatic_assert(__cplusplus >= 201703L);\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b;}",
    },
  ])
  const deadline = Date.now() + env.JUDGE0_TIMEOUT_SECONDS * 1000
  for (let delay = 400; Date.now() < deadline; delay = Math.min(5000, delay * 2)) {
    await sleep(delay)
    const [r] = await service.poll([token])
    if (["PENDING", "RUNNING", "COMPILING"].includes(r.verdict)) continue
    if (r.verdict !== "AC" || r.stdout?.trim() !== "42") throw Error("Execution failed")
    console.log("C++17 verified. Expected output 42 received.")
    return
  }
  throw Error("Timeout")
}
checkHostedCompiler().catch((error) => {
  console.error(
    error instanceof ProviderFailure
      ? "Judge0 HTTP " + error.status
      : "The hosted compiler did not pass the sample.",
  )
  process.exitCode = 1
})
