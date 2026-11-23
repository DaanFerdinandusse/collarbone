#!/usr/bin/env node
// PostFileSave on block and core files: runs the fast tests (`pnpm test`) and writes the result to
// .kiro/.cache/fast-tests.json, where the stop gate reads it. A failing PostFileSave command is not shown to
// the agent, so this hook only records; the stop gate is what makes the agent act on a failure.
import { join } from 'node:path'
import { cacheDir, packageScripts, readEvent, runScript, toRelative, treeFingerprint, workspaceRoot, writeJson } from './lib.mjs'

const event = readEvent()
const root = workspaceRoot(event)
const file = typeof event.file_path === 'string' ? toRelative(root, event.file_path) : null
const resultFile = join(cacheDir(root), 'fast-tests.json')
const scripts = packageScripts(root)

if (!scripts || !scripts.test) {
  writeJson(resultFile, { status: 'skipped', reason: 'no "test" script yet', file, at: new Date().toISOString() })
  console.log('block guard: no "test" script in package.json yet; skipped')
  process.exit(0)
}

const timeoutMs = Number(process.env.COLLARBONE_GUARD_TIMEOUT_MS ?? 240_000)
const res = runScript(root, 'test', timeoutMs)
writeJson(resultFile, {
  status: res.ok ? 'pass' : 'fail',
  file,
  code: res.code,
  fingerprint: treeFingerprint(root),
  at: new Date().toISOString(),
  tail: res.ok ? res.tail.split('\n').slice(-5).join('\n') : res.tail,
})
console.log(`block guard: pnpm test ${res.ok ? 'passed' : `FAILED (exit ${res.code})`} after a change to ${file}`)
process.exit(0)
