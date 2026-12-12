import { join } from 'node:path'

// An app opened from macOS's Dock starts with launchd's environment, not with what the user's shell
// files export: their PATH (where Homebrew puts the agents), and the variables that move the agents'
// files, such as CODEX_HOME or XDG_DATA_HOME. Their login shell is run once and its environment
// taken: with the PATH alone Menkar would show other sessions than the user's terminal does.

export const LOGIN_ENV_WAIT_MS = 5000

type Env = Readonly<Record<string, string | undefined>>

// The shell's own bookkeeping, which says nothing about the user.
const DROPPED = new Set(['PWD', 'OLDPWD', 'SHLVL', '_'])
// Menkar's own, which a shell file may not change under it.
const KEPT = (name: string) =>
  name === 'HOME' || name === 'TMPDIR' || name.startsWith('MENKAR_') || name.startsWith('ELECTRON_')

// Where the agents usually are, when no shell could say.
export const FALLBACK_DIRS = (home: string): string[] => [
  join(home, '.local', 'bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
]

// Only an app opened as a Mac app is (the Dock, Finder, the `menkar` command's `open`): one started
// from a terminal has the terminal's environment, and under the e2e suite the PATH is the test's.
export function takesLoginEnvironment(context: {
  readonly platform: string
  readonly stdoutIsTTY: boolean
  readonly env: Env
}): boolean {
  return context.platform === 'darwin' && !context.stdoutIsTTY && !context.env.MENKAR_E2E_ISOLATED
}

// What the shell is told to run: its environment, NUL-separated, between two markers, so whatever
// its startup files print around it is never read as a variable.
export function loginScript(marker: string): string {
  return `printf '%s' '${marker}'; /usr/bin/env -0; printf '%s' '${marker}'`
}

export function readEnvironment(output: string, marker: string): Record<string, string> | null {
  const start = output.indexOf(marker)
  const end = output.indexOf(marker, start + marker.length)
  if (start < 0 || end < 0) return null
  const found: Record<string, string> = {}
  for (const entry of output.slice(start + marker.length, end).split('\0')) {
    const at = entry.indexOf('=')
    if (at > 0) found[entry.slice(0, at)] = entry.slice(at + 1)
  }
  return found
}

// The app's environment with the shell's added; with none read, the usual folders on the PATH.
export function withLoginEnvironment(own: Env, login: Env | null): Record<string, string> {
  const merged: Record<string, string> = {}
  for (const [name, value] of Object.entries(own)) if (value !== undefined) merged[name] = value
  if (login === null) {
    const path = (merged.PATH ?? '').split(':').filter(Boolean)
    for (const dir of FALLBACK_DIRS(merged.HOME ?? '')) if (!path.includes(dir)) path.push(dir)
    merged.PATH = path.join(':')
    return merged
  }
  for (const [name, value] of Object.entries(login))
    if (value !== undefined && !DROPPED.has(name) && !KEPT(name)) merged[name] = value
  return merged
}
