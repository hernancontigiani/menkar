// The user's login shell, run once as the app starts on macOS: what it exports is read, what its
// startup files print is not, and one that never ends does not hold the start.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { readLoginEnvironment } from '../../src/main/loginenv'
import { processAlive } from '../factories/processes'

const root = join(process.env.MENKAR_TEST_ROOT ?? '', 'login-shell')

function shell(name: string, body: string): string {
  mkdirSync(root, { recursive: true })
  const path = join(root, name)
  // As zsh and bash take them: -l -i -c '<script>'.
  writeFileSync(path, `#!/bin/sh\necho "$$" > '${path}.pid'\n${body}\n`)
  chmodSync(path, 0o755)
  return path
}

test('a shell that prints a banner and exports a PATH: the PATH is read, the banner is not', async () => {
  const path = shell(
    'banner',
    'echo "Welcome"\necho PATH=/banner/bin\nexport PATH=/x/bin:/usr/bin:/bin\nexport FROM_ZSHRC=yes\neval "$4"\necho "$ "',
  )
  const env = await readLoginEnvironment(path, 5000)
  expect(env?.PATH).toBe('/x/bin:/usr/bin:/bin')
  expect(env?.FROM_ZSHRC).toBe('yes')
})

test('a shell that never ends: the start goes on at the limit with nothing read, and the shell is ended', async () => {
  const path = shell('stuck', 'sleep 60 &\nwait')
  const started = performance.now()
  expect(await readLoginEnvironment(path, 300)).toBeNull()
  expect(performance.now() - started).toBeLessThan(2000)
  const pid = Number(readFileSync(`${path}.pid`, 'utf8'))
  await vi.waitFor(() => expect(processAlive(pid)).toBe(false), { timeout: 3000 })
})

test('a shell that fails, or is not there: nothing read', async () => {
  expect(await readLoginEnvironment(shell('fails', 'exit 3'), 5000)).toBeNull()
  expect(await readLoginEnvironment(join(root, 'none'), 5000)).toBeNull()
})
