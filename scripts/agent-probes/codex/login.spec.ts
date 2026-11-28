// D5's guard on the copy of the human's Codex login, on fixtures with no real token: it refuses a
// login Codex could refresh during the run, and a run while an earlier copy is still there.
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { copyCodexLogin, loginRefusal } from './login'

const NOW = new Date('2026-12-01T12:00:00Z')

// A token shaped as a JWT, never a real one: header and signature are placeholders.
const jwt = (payload: Record<string, unknown>) =>
  `e30.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.c2lnbmF0dXJl`

const auth = (minutesLeft: number | null, lastRefresh = '2026-11-30T12:00:00Z') => ({
  OPENAI_API_KEY: null,
  tokens: {
    id_token: jwt({ exp: NOW.getTime() / 1000 + 86_400 }),
    access_token:
      minutesLeft === null
        ? jwt({ sub: 'fixture' })
        : jwt({ exp: NOW.getTime() / 1000 + minutesLeft * 60 }),
    refresh_token: 'fixture-refresh',
    account_id: 'fixture-account',
  },
  last_refresh: lastRefresh,
})

test('an access token 59 minutes from expiry is refused, 61 minutes away is allowed', () => {
  expect(loginRefusal(auth(59), NOW)).toMatch(/expires in 59 minutes/)
  expect(loginRefusal(auth(61), NOW)).toBeNull()
})

test('an access token with no readable expiry is refused, as is a missing one', () => {
  expect(loginRefusal(auth(null), NOW)).toMatch(/no readable expiry/)
  const missing = auth(120)
  missing.tokens.access_token = ''
  expect(loginRefusal(missing, NOW)).toMatch(/no readable expiry/)
  expect(loginRefusal({}, NOW)).toMatch(/no readable expiry/)
})

test('a login last refreshed 9 days ago is refused, even with a fresh access token', () => {
  expect(loginRefusal(auth(120, '2026-11-22T12:00:00Z'), NOW)).toMatch(/9 days ago/)
})

test('the copy: mode 700, refused while an earlier one exists, a rewrite seen, removed', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'menkar-probe-codex-login-test-'))
  try {
    const source = join(scratch, 'auth.json')
    const tmp = join(scratch, 'tmp')
    writeFileSync(source, JSON.stringify(auth(120)))
    mkdirSync(tmp)
    const copy = copyCodexLogin({ source, tmp, now: NOW })
    expect(statSync(copy.home).mode & 0o777).toBe(0o700)
    expect(() => copyCodexLogin({ source, tmp, now: NOW })).toThrow(/earlier copy .* still there/)
    expect(copy.check()).toBe('unchanged')
    writeFileSync(join(copy.home, 'auth.json'), JSON.stringify(auth(600)))
    expect(copy.check()).toBe('refreshed')
    copy.remove()
    expect(readdirSync(tmp)).toEqual([])
    writeFileSync(source, JSON.stringify(auth(30)))
    expect(() => copyCodexLogin({ source, tmp, now: NOW })).toThrow(/expires in 30 minutes/)
    expect(readdirSync(tmp)).toEqual([])
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
