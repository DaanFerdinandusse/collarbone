#!/usr/bin/env node
// PreToolUse on file-writing tools: blocks (exit 2) any write under skeleton/ unless the person started Kiro
// with COLLARBONE_EDIT_SKELETON=1. Apps are built from blocks and config only.
import { readEvent, toRelative, workspaceRoot } from './lib.mjs'

if (process.env.COLLARBONE_EDIT_SKELETON === '1') process.exit(0)

const event = readEvent()
const root = workspaceRoot(event)
const PATH_KEY = /(^|_)(path|paths|file|files|filepath|file_path|target|destination|dest|source|new_path|old_path)$/i

/** Collects every string under a path-like key in the tool input, at any depth. */
function collectPaths(value, key, out) {
  if (typeof value === 'string') {
    if (key && PATH_KEY.test(key)) out.push(value)
  } else if (Array.isArray(value)) {
    for (const item of value) collectPaths(item, key, out)
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) collectPaths(v, k, out)
  }
  return out
}

const input = event.tool_input ?? {}
const paths = collectPaths(input, null, [])

// Shell tools: catch the obvious ways to write a file under skeleton/ from a command line. The package
// name "@collarbone/skeleton/..." inside a command (an import line in a heredoc) is not a path.
const command = typeof input.command === 'string' ? input.command : ''
const shellWrite = /(>>?|\btee\b|\bsed\s+-i|\bperl\s+-pi|\bmv\b|\bcp\b|\brm\b|\btouch\b|\bmkdir\b|\bgit\s+(checkout|restore|apply)\b)[^|;&]*?(^|[\s'"=/.])(?<!@collarbone\/)skeleton\//
if (command && shellWrite.test(command)) paths.push('skeleton/(shell command)')

const hit = paths.map((p) => toRelative(root, p)).find((rel) => rel === 'skeleton' || rel.startsWith('skeleton/'))
if (!hit) process.exit(0)

process.stderr.write(
  `Blocked: ${hit} is inside skeleton/.\n` +
    'Collarbone apps are built inside apps/<app>/ only: blocks in apps/<app>/blocks/, apps/<app>/collarbone.config.ts, ' +
    'apps/<app>/theme.css, the fonts in apps/<app>/app/layout.tsx and the mock scripts in apps/<app>/mock/. ' +
    'The skeleton stays untouched.\n' +
    'Do not work around this in the app. If the app really needs something the skeleton lacks, stop and tell the ' +
    'person: name the missing extension point and propose the smallest change, with its test. Only the person can ' +
    'allow skeleton edits, by restarting Kiro with COLLARBONE_EDIT_SKELETON=1.\n',
)
process.exit(2)
