import { mock } from "../../config"
import { Offline } from "./mock"
import { Hosted } from "./hosted"
import { Provider } from "./provider"
export const provider: Provider = mock ? new Offline() : new Hosted()
