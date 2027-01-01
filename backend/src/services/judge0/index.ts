import { docker, mock } from "../../config"
import { Docker } from "../docker"
import { Offline } from "./mock"
import { Hosted } from "./hosted"
import { LocalProvider, Provider } from "./provider"
export const provider: Provider | LocalProvider = mock
  ? new Offline()
  : docker
    ? new Docker()
    : new Hosted()
