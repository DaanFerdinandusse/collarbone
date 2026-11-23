#!/usr/bin/env node
// Stop: runs `pnpm typecheck` and the fast tests (`pnpm test`). On failure it exits 1 with the failures on
// stderr, which makes Kiro keep working. Loop cap: on the third consecutive failing stop in one session it
// exits 0 and says it gave up, so a test that cannot pass cannot burn credits.
import { join } from 'node:path'
import { cacheDir, packageScripts, readEvent, readJson, runScript, treeFingerprint, workspaceRoot, writeJson } from './lib.mjs'

const MAX_FAILURES = Number(process.env.COLLARBONE_STOP_GATE_MAX ?? 3)
const event = readEvent()
const root = workspaceRoot(event)
const dir = cacheDir(root)
const stateFile = join(dir, 'stop-gate.json')
const session = typeof event.session_id === 'string' ? event.session_id : 'unknown'

const fresh = { session, failures: 0, lastGreen: null }
const saved = readJson(stateFile, fresh)
const state = saved.session === session ? saved : { ...fresh, lastGreen: saved.lastGreen ?? null }

const scripts = packageScripts(root)
if (!scripts) {
  console.log('stop gate: no package.json yet; nothing to check')
  process.exit(0)
}

const fingerprint = treeFingerprint(root)
if (fingerprint && fingerprint === state.lastGreen) {
  console.log('stop gate: nothing changed since the last green run')
  process.exit(0)
}

const timeoutMs = Number(process.env.COLLARBONE_STOP_GATE_TIMEOUT_MS ?? 240_000)
const failures = []

if (scripts.typecheck) {
  const res = runScript(root, 'typecheck', timeoutMs)
  if (!res.ok) failures.push(`pnpm typecheck failed (exit ${res.code}):\n${res.tail}`)
}

if (scripts.test) {
  // Reuse the block guard's result when it ran on exactly this working tree.
  const guard = readJson(join(dir, 'fast-tests.json'), null)
  if (guard && fingerprint && guard.fingerprint === fingerprint && (guard.status === 'pass' || guard.status === 'fail')) {
    if (guard.status === 'fail') failures.push(`pnpm test failed (exit ${guard.code}, recorded by the block guard):\n${guard.tail}`)
  } else {
    const res = runScript(root, 'test', timeoutMs)
    if (!res.ok) failures.push(`pnpm test failed (exit ${res.code}):\n${res.tail}`)
  }
}

if (failures.length === 0) {
  writeJson(stateFile, { session, failures: 0, lastGreen: fingerprint })
  console.log('stop gate: typecheck and tests are green')
  process.exit(0)
}

const count = state.failures + 1
if (count >= MAX_FAILURES) {
  writeJson(stateFile, { session, failures: 0, lastGreen: state.lastGreen })
  const msg =
    `stop gate: gave up after ${count} consecutive failing attempts; letting the turn end.\n` +
    'Tell the person exactly which checks still fail and why. Do not weaken or skip a test.\n\n' +
    failures.join('\n\n')
  console.log(msg)
  process.exit(0)
}

writeJson(stateFile, { session, failures: count, lastGreen: state.lastGreen })
process.stderr.write(
  `Collarbone stop gate (attempt ${count} of ${MAX_FAILURES}): the checks fail, so the turn is not done.\n` +
    'Fix the code (never weaken, skip or delete a test), then finish again.\n\n' +
    failures.join('\n\n') +
    '\n',
)
process.exit(1)
