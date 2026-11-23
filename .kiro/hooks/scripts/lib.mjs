// Shared helpers for the Collarbone hook scripts. Node built-ins only (no jq, no packages).
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

/** Reads the hook event JSON from stdin. Returns {} when stdin is empty or not JSON. */
export function readEvent() {
  let raw = ''
  try {
    raw = readFileSync(0, 'utf8')
  } catch {
    return {}
  }
  try {
    return raw.trim() ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

/** The workspace root: the event's cwd, else the process cwd (Kiro runs hooks in the project root). */
export function workspaceRoot(event) {
  return typeof event.cwd === 'string' && event.cwd ? event.cwd : process.cwd()
}

/** Workspace-relative POSIX path for an absolute or relative path. */
export function toRelative(root, p) {
  return relative(root, resolve(root, p)).split('\\').join('/')
}

export function cacheDir(root) {
  const dir = join(root, '.kiro', '.cache')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

export function writeJson(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
}

/** The root package.json scripts, or null when the code does not exist yet. */
export function packageScripts(root) {
  const pkg = readJson(join(root, 'package.json'), null)
  return pkg && typeof pkg === 'object' ? (pkg.scripts ?? {}) : null
}

/** Runs `pnpm -s <script>` and returns { ok, code, tail }. */
export function runScript(root, script, timeoutMs) {
  const res = spawnSync('pnpm', ['-s', script], {
    cwd: root,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: { ...process.env, CI: '1', FORCE_COLOR: '0' },
    maxBuffer: 64 * 1024 * 1024,
  })
  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`
  const timedOut = res.error && res.error.code === 'ETIMEDOUT'
  const code = timedOut ? 124 : (res.status ?? 1)
  const lines = out.trimEnd().split('\n')
  const tail = lines.slice(-60).join('\n') + (timedOut ? `\n[timed out after ${timeoutMs / 1000} s]` : '')
  return { ok: code === 0, code, tail }
}

/**
 * A fingerprint of the working tree (tracked diff plus untracked files), so a gate can skip work when
 * nothing changed since its last green run. Returns null outside a git repository.
 */
export function treeFingerprint(root) {
  const git = (args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  const status = git(['status', '--porcelain=v1', '-uall', '--', '.', ':(exclude).kiro/.cache'])
  if (status.status !== 0) return null
  const diff = git(['diff', 'HEAD', '--', '.', ':(exclude).kiro/.cache'])
  const unstagedOnly = diff.status === 0 ? diff.stdout : git(['diff', '--', '.']).stdout
  const hash = createHash('sha1').update(status.stdout).update(unstagedOnly ?? '')
  for (const line of status.stdout.split('\n')) {
    if (line.startsWith('?? ')) {
      const file = join(root, line.slice(3))
      if (existsSync(file)) {
        try {
          hash.update(readFileSync(file))
        } catch {
          // a directory or unreadable file: its name is already in the status text
        }
      }
    }
  }
  return hash.digest('hex')
}
