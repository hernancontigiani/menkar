// The `--settings` file on macOS, where Menkar's folders come from the home alone. The folders' rule
// is macOS's here on every system, so Linux's CI holds the file too; only a Mac can run what it
// declares, since the programs are processes of their own and take the rule of where they run.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { shellQuote } from '../../../src/core/command'
import { writeSessionSettings } from '../../../src/core/context/settings'
import { sessionStartsDir, sessionsDir } from '../../../src/core/context/statusline'

vi.mock('../../../src/core/paths', async (original) => {
  const paths = await original<typeof import('../../../src/core/paths')>()
  return { ...paths, appDirs: () => paths.appDirs('darwin') }
})

const home = join(process.env.MENKAR_TEST_ROOT ?? '', 'Users', 'ana')

beforeEach(() => {
  vi.stubEnv('HOME', home)
  vi.stubEnv('MENKAR_DIRS_ROOT', undefined)
  for (const name of ['XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME'])
    vi.stubEnv(name, '/elsewhere')
})
afterEach(() => vi.unstubAllEnvs())

test('its bytes are Linux’s with the inbox under ~/Library/Caches, whatever the XDG names say', async () => {
  const path = await writeSessionSettings(
    "'/opt/Menkar/menkar' '/opt/Menkar/resources/statusline.cjs'",
  )
  expect(path).toBe(join(home, 'Library/Application Support/menkar/claude-settings.json'))
  const linux = readFileSync(join(import.meta.dirname, '../r10/settings.json'), 'utf8')
  const inbox = '/home/demo/.cache/menkar/control/inbox'
  expect(linux.split(inbox)).toHaveLength(2)
  expect(readFileSync(path, 'utf8')).toBe(
    linux.replace(inbox, join(home, 'Library/Caches/menkar/control/inbox')),
  )
})

// An agent may give these programs the home and little else.
test.runIf(process.platform === 'darwin')(
  'the statusline and the hook it declares, run by /bin/sh with the home alone, write where the app reads, from a program under "Application Support"',
  async () => {
    const folder = join(home, 'Library/Application Support/a program')
    cpSync(join(import.meta.dirname, '../../../src/core'), folder, { recursive: true })
    const script = join(folder, 'context/statusline.ts')
    const settings = await writeSessionSettings(
      `${shellQuote(process.execPath)} ${shellQuote(script)}`,
    )
    const { statusLine, hooks } = JSON.parse(readFileSync(settings, 'utf8'))
    const run = (command: string, input: object) =>
      spawnSync('/bin/sh', ['-c', command], {
        input: JSON.stringify(input),
        encoding: 'utf8',
        env: { HOME: home, PATH: '/usr/bin:/bin', XDG_CACHE_HOME: '/elsewhere', MENKAR_PANE: 'p1' },
      })
    const shown = run(statusLine.command, { session_id: 's1', session_name: 'api' })
    expect(shown.stdout, shown.stderr).toContain('api')
    expect(existsSync(join(sessionsDir(), 's1.json'))).toBe(true)
    const clear = hooks.SessionStart.find((h: { matcher: string }) => h.matcher === 'clear')
    expect(run(clear.hooks[0].command, { session_id: 's2', source: 'clear' }).status).toBe(0)
    expect(readdirSync(sessionStartsDir())).toEqual(['s2.json'])
  },
)
