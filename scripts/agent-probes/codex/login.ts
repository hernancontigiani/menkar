// The copy of the human's Codex login for the real-model run, with the conditions that keep Codex
// from refreshing it during the run. A refresh would log the human's own Codex out: its refresh
// tokens are single-use, so the human's auth.json would keep one the server has already seen used.
// Codex refreshes 5 minutes before the access token's `exp`, or, when that cannot be read, once
// `last_refresh` is 8 days old (codex-rs rust-v0.169.0, login/src/auth/manager.rs).
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

export const MIN_VALID_MINUTES = 60
const LAST_REFRESH_MAX_DAYS = 8
const PREFIX = 'menkar-codex-login-'

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined
}

// A JWT's `exp`, in seconds, read with no network; null when the token is not a JWT with one.
function expiry(token: unknown): number | null {
  if (typeof token !== 'string') return null
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const exp = field(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')), 'exp')
    return typeof exp === 'number' && Number.isFinite(exp) ? exp : null
  } catch {
    return null
  }
}

// Why this auth.json must not be copied for a run starting at `now`, or null when it may be.
export function loginRefusal(auth: unknown, now: Date): string | null {
  const exp = expiry(field(field(auth, 'tokens'), 'access_token'))
  if (exp === null) return 'its access token has no readable expiry'
  const minutes = (exp * 1000 - now.getTime()) / 60_000
  if (minutes < MIN_VALID_MINUTES) {
    return `its access token expires in ${Math.floor(minutes)} minutes; at least ${MIN_VALID_MINUTES} are needed, so use Codex once and try again`
  }
  const last = field(auth, 'last_refresh')
  if (typeof last === 'string') {
    const days = (now.getTime() - Date.parse(last)) / 86_400_000
    if (!Number.isFinite(days)) return 'its last_refresh is not a date'
    if (days > LAST_REFRESH_MAX_DAYS) {
      return `it was last refreshed ${Math.floor(days)} days ago; Codex refreshes after ${LAST_REFRESH_MAX_DAYS}`
    }
  }
  return null
}

export interface LoginCopy {
  // The throwaway CODEX_HOME holding the copy.
  readonly home: string
  // Whether Codex rewrote the copy, which means it refreshed the login.
  check(): 'unchanged' | 'refreshed'
  remove(): void
}

const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')

// Copies auth.json into a fresh mode-700 folder under the temporary folder. Throws, with the
// reason, while an earlier copy is still there or when the login is too close to a refresh.
export function copyCodexLogin(
  options: { source?: string; tmp?: string; now?: Date } = {},
): LoginCopy {
  const source = options.source ?? join(homedir(), '.codex', 'auth.json')
  const tmp = options.tmp ?? tmpdir()
  const earlier = readdirSync(tmp).filter((name) => name.startsWith(PREFIX))
  if (earlier.length > 0) {
    throw new Error(
      `an earlier copy of the Codex login is still there: ${earlier.map((n) => join(tmp, n)).join(', ')}; delete it first`,
    )
  }
  const refusal = loginRefusal(JSON.parse(readFileSync(source, 'utf8')), options.now ?? new Date())
  if (refusal) throw new Error(`the Codex login is not copied: ${refusal}`)
  const home = mkdtempSync(join(tmp, PREFIX))
  chmodSync(home, 0o700)
  const copy = join(home, 'auth.json')
  copyFileSync(source, copy)
  chmodSync(copy, 0o600)
  const before = sha256(copy)
  return {
    home,
    check: () => (sha256(copy) === before ? 'unchanged' : 'refreshed'),
    remove: () => rmSync(home, { recursive: true, force: true }),
  }
}
