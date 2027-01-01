import { Hosted } from "./services/judge0/hosted"
import { docker, mock } from "./config"
import { provider } from "./services/judge0"
if (mock) throw Error("Configure JUDGE_PROVIDER=docker or judge0 first")
const languages = docker ? provider.languages() : new Hosted().catalog()
languages
  .then((list) => console.table(list))
  .catch(() => {
    console.error(
      docker
        ? "Check Docker and DOCKER_JUDGE_IMAGE."
        : "Could not retrieve the Judge0 language catalog. Check URL, credentials and service status.",
    )
    process.exitCode = 1
  })
