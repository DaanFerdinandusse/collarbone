// Points an app at your ChatGPT subscription, through the sign-in the Codex CLI keeps on this machine.
//
//   pnpm codex:connect                      # the only app, ~/.codex/auth.json
//   pnpm codex:connect travel               # a named app
//   pnpm codex:connect travel --file <path> # another sign-in file
//
// It writes three lines to apps/<app>/.env.local (git-ignored): AGENT_PROVIDER=codex, the path of
// the sign-in file, and a fresh random key the app encrypts its copy of the tokens with. It copies
// no token and prints none. The running app reads the sign-in file itself, on its next model call.

import { randomBytes } from "node:crypto"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")

function fail(message) {
  console.error(message)
  process.exit(1)
}

const args = process.argv.slice(2)
const fileFlag = args.indexOf("--file")
const fileArg = fileFlag === -1 ? undefined : args[fileFlag + 1]
if (fileFlag !== -1 && !fileArg) fail("--file needs a path.")
const names = fileFlag === -1 ? args : args.filter((_, index) => index !== fileFlag && index !== fileFlag + 1)

const apps = readdirSync(join(root, "apps"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(root, "apps", entry.name, "collarbone.config.ts")))
  .map((entry) => entry.name)
const app = names[0] ?? (apps.length === 1 ? apps[0] : undefined)
if (!app) fail(`Name the app: pnpm codex:connect <${apps.join(" | ")}>`)
if (!apps.includes(app)) fail(`There is no app "${app}". Apps: ${apps.join(", ")}.`)

const home = homedir()
const authFile = resolve(fileArg ?? join(home, ".codex", "auth.json"))
if (!existsSync(authFile)) {
  fail(`${authFile} does not exist. Sign in with the Codex CLI first (codex login), then run this again.`)
}
let tokens
try {
  tokens = JSON.parse(readFileSync(authFile, "utf8")).tokens
} catch {
  fail(`${authFile} is not a JSON file.`)
}
if (typeof tokens?.access_token !== "string" || typeof tokens?.refresh_token !== "string") {
  fail(`${authFile} holds no ChatGPT sign-in. Run codex login and choose "Sign in with ChatGPT" (an API key does not work here).`)
}

const envPath = join(root, "apps", app, ".env.local")
const lines = existsSync(envPath) ? readFileSync(envPath, "utf8").split("\n") : []
const valueOf = (name) => {
  const line = lines.find((entry) => entry.startsWith(`${name}=`))
  return line === undefined ? undefined : line.slice(name.length + 1).trim()
}
const set = (name, value) => {
  const index = lines.findIndex((entry) => entry.startsWith(`${name}=`))
  if (index === -1) {
    if (lines.length > 0 && lines[lines.length - 1] === "") lines.splice(lines.length - 1, 0, `${name}=${value}`)
    else lines.push(`${name}=${value}`)
  } else lines[index] = `${name}=${value}`
}

set("AGENT_PROVIDER", "codex")
set("CODEX_AUTH_FILE", authFile.startsWith(`${home}/`) ? `~/${authFile.slice(home.length + 1)}` : authFile)
// An existing key is kept: the stored copy of the tokens was encrypted with it.
const keptKey = Boolean(valueOf("CODEX_TOKEN_KEY"))
if (!keptKey) set("CODEX_TOKEN_KEY", randomBytes(32).toString("base64"))
writeFileSync(envPath, lines.join("\n").replace(/\n*$/, "\n"))

console.log(`Connected apps/${app} to the ChatGPT sign-in in ${authFile}.`)
console.log(`Wrote AGENT_PROVIDER, CODEX_AUTH_FILE${keptKey ? "" : " and CODEX_TOKEN_KEY"} to apps/${app}/.env.local.`)
const model = valueOf("AGENT_MODEL")
if (model?.startsWith("mock:")) {
  console.log(`AGENT_MODEL is still ${model}, so the app plays the scripted model. Remove that line to use the subscription.`)
} else if (model) {
  console.log(`AGENT_MODEL is ${model}; it must be a model your subscription offers. Remove the line to use the default.`)
}
console.log("Restart the app's dev server. The Codex CLI may ask you to sign in again after the app refreshes the token.")
