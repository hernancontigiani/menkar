// An app opened from macOS's Dock gets none of what the user's shell files export: their login shell
// is run once, and its environment read between two markers (plan 49, 3.3).
import { describe, expect, test } from 'vitest'
import {
  FALLBACK_DIRS,
  readEnvironment,
  takesLoginEnvironment,
  withLoginEnvironment,
} from '../../src/core/loginenv'

const MARK = 'menkar-env-1234'
const env0 = (vars: Record<string, string>) =>
  Object.entries(vars)
    .map(([k, v]) => `${k}=${v}\0`)
    .join('')

describe('the login shell’s output', () => {
  test('only what is between the markers is read: a banner before, a prompt after, are not variables', () => {
    const out = `Last login: today\nPATH=/banner/bin\n${MARK}${env0({ PATH: '/x/bin:/usr/bin', LANG: 'es_AR.UTF-8' })}${MARK}\n$ `
    expect(readEnvironment(out, MARK)).toEqual({ PATH: '/x/bin:/usr/bin', LANG: 'es_AR.UTF-8' })
  })

  test('a value may hold a newline and an equals sign; a line with no name is not a variable', () => {
    const out = `${MARK}A=1\nB=2\0C==x\0=nothing\0${MARK}`
    expect(readEnvironment(out, MARK)).toEqual({ A: '1\nB=2', C: '=x' })
  })

  test('no markers, or one alone: nothing read', () => {
    expect(readEnvironment('PATH=/x', MARK)).toBeNull()
    expect(readEnvironment(`${MARK}PATH=/x\0`, MARK)).toBeNull()
  })
})

describe('the app’s environment with the login shell’s', () => {
  const own = {
    HOME: '/Users/ana',
    TMPDIR: '/var/folders/x/T/',
    PATH: '/usr/bin:/bin',
    MENKAR_LOG: 'info',
    ELECTRON_RUN_AS_NODE: '',
    LANG: 'C',
  }

  test('the shell’s values are added; Menkar’s own win; the shell’s bookkeeping is left out', () => {
    const login = {
      HOME: '/elsewhere',
      TMPDIR: '/tmp/other',
      PATH: '/opt/homebrew/bin:/usr/bin:/bin',
      MENKAR_LOG: 'debug',
      ELECTRON_ENABLE_LOGGING: '1',
      CODEX_HOME: '/Users/ana/.codex-work',
      LANG: 'es_AR.UTF-8',
      PWD: '/Users/ana',
      OLDPWD: '/',
      SHLVL: '2',
      _: '/usr/bin/env',
    }
    expect(withLoginEnvironment(own, login)).toEqual({
      ...own,
      PATH: '/opt/homebrew/bin:/usr/bin:/bin',
      CODEX_HOME: '/Users/ana/.codex-work',
      LANG: 'es_AR.UTF-8',
    })
  })

  test('with no environment read, the usual folders are added to the PATH once', () => {
    const merged = withLoginEnvironment({ ...own, PATH: '/usr/bin:/usr/local/bin' }, null)
    expect(merged.PATH).toBe(
      ['/usr/bin', '/usr/local/bin', '/Users/ana/.local/bin', '/opt/homebrew/bin'].join(':'),
    )
    expect(FALLBACK_DIRS('/Users/ana')).toEqual([
      '/Users/ana/.local/bin',
      '/opt/homebrew/bin',
      '/usr/local/bin',
    ])
  })
})

// A packaged app and one run from the tree alike: only the system, a terminal and the suite decide.
describe('whether the login shell’s environment is taken', () => {
  test.each([
    ['macOS, opened from the Dock or Finder', 'darwin', false, {}, true],
    ['macOS, started from a terminal, which gave it its environment', 'darwin', true, {}, false],
    [
      'macOS, under the e2e suite, whose PATH is its own',
      'darwin',
      false,
      { MENKAR_E2E_ISOLATED: '1' },
      false,
    ],
    ['Linux, whose desktop session gives the environment', 'linux', false, {}, false],
  ] as const)('%s', (_, platform, stdoutIsTTY, env, takes) => {
    expect(takesLoginEnvironment({ platform, stdoutIsTTY, env })).toBe(takes)
  })
})
