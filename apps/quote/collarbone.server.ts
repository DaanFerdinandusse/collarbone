// The app's server seam: every route file re-exports one handler from here.
import { createWorkspaceApi } from "@collarbone/skeleton/agent"

import app from "./collarbone.config"

export const api = createWorkspaceApi(app)
