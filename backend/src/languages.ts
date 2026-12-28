import { Hosted } from "./services/judge0/hosted"
import { mock } from "./config"
if (mock) throw Error("Configure JUDGE_PROVIDER=judge0 first")
new Hosted()
  .catalog()
  .then((list) => console.table(list))
  .catch(() => {
    console.error(
      "Could not retrieve the Judge0 language catalog. Check URL, credentials and service status.",
    )
    process.exitCode = 1
  })
