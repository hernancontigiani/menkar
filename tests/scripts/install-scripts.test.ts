import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'

const REPO = resolve(import.meta.dirname, '../..')
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

type Script = 'install-local.sh' | 'sandbox-install.sh'

// The PATH holds only these stand-ins and the two tools below: no real sudo, apt or dpkg, and no
// Node, is reachable from the script.
const STAND_INS = {
  sudo: `printf '%s\\n' "$@" > "$CALLS"`,
  'dpkg-deb': `echo "version of $2"`,
  'dpkg-query': 'exit 1',
}
const REAL_TOOLS = ['dirname', 'sed']

/** A checkout with the script, a package.json at `version` and `debs`, the oldest first. */
function checkout(script: Script, version: string, debs: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'menkar install-'))
  roots.push(root)
  copyFileSync(join(REPO, script), join(root, script))
  const manifest = { name: 'menkar', version, volta: { version: '9.9.9' } }
  writeFileSync(join(root, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  for (const [index, deb] of debs.entries()) {
    const path = join(root, 'release', deb)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, '')
    utimesSync(path, 1_700_000_000 + index * 60, 1_700_000_000 + index * 60)
  }
  const bin = join(root, 'bin')
  mkdirSync(bin)
  for (const [name, body] of Object.entries(STAND_INS))
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  for (const tool of REAL_TOOLS) symlinkSync(join('/usr/bin', tool), join(bin, tool))
  return root
}

function run(root: string, script: Script) {
  const calls = join(root, 'sudo-calls')
  const result = spawnSync('/bin/bash', [join(root, script)], {
    cwd: tmpdir(),
    encoding: 'utf8',
    env: { PATH: join(root, 'bin'), CALLS: calls },
  })
  return {
    stderr: result.stderr,
    status: result.status,
    sudo: existsSync(calls) ? readFileSync(calls, 'utf8').trimEnd().split('\n') : null,
  }
}

const installs = (root: string, deb: string) => ['apt', 'install', '-y', join(root, 'release', deb)]

describe('the local install scripts', () => {
  test.each<[Script, string[], string]>([
    [
      'install-local.sh',
      ['menkar_1.2.3_amd64.deb', 'menkar_0.1.0_amd64.deb'],
      'menkar_1.2.3_amd64.deb',
    ],
    [
      'sandbox-install.sh',
      ['sandbox/menkar-sandbox_1.2.3_amd64.deb', 'sandbox/menkar-sandbox_0.1.0_amd64.deb'],
      'sandbox/menkar-sandbox_1.2.3_amd64.deb',
    ],
    [
      'sandbox-install.sh',
      ['menkar-sandbox_1.2.3_amd64.deb', 'sandbox/menkar-sandbox_1.2.3_amd64.deb'],
      'sandbox/menkar-sandbox_1.2.3_amd64.deb',
    ],
    [
      'sandbox-install.sh',
      ['sandbox/menkar-sandbox_1.2.3_amd64.deb', 'menkar-sandbox_1.2.3_amd64.deb'],
      'menkar-sandbox_1.2.3_amd64.deb',
    ],
  ])(
    "%s with %j installs package.json's version, the newest build of it: %s",
    (script, debs, taken) => {
      const root = checkout(script, '1.2.3', debs)
      const { status, sudo } = run(root, script)
      expect(sudo).toEqual(installs(root, taken))
      expect(status).toBe(0)
    },
  )

  test.each<[Script, string[]]>([
    ['install-local.sh', ['menkar_0.1.0_amd64.deb', 'menkar_1.0.0_amd64.deb']],
    [
      'sandbox-install.sh',
      ['menkar-sandbox_0.1.0_amd64.deb', 'sandbox/menkar-sandbox_1.0.0_amd64.deb'],
    ],
  ])("%s installs nothing without package.json's version, and names the others", (script, debs) => {
    const root = checkout(script, '1.2.3', debs)
    const { status, stderr, sudo } = run(root, script)
    expect(sudo).toBeNull()
    expect(status).toBe(1)
    expect(stderr).toContain('1.2.3')
    for (const deb of debs) expect(stderr).toContain(`Not taken: ${join(root, 'release', deb)}`)
  })

  test.each<Script>(['install-local.sh', 'sandbox-install.sh'])(
    '%s says which command builds the package when release/ has none',
    (script) => {
      const root = checkout(script, '1.2.3', [])
      const { status, stderr, sudo } = run(root, script)
      expect(sudo).toBeNull()
      expect(status).toBe(1)
      expect(stderr).toMatch(/run 'npm run package/)
      expect(stderr).not.toContain('Not taken')
    },
  )

  test.each<Script>(['install-local.sh', 'sandbox-install.sh'])(
    '%s stops when package.json has no version it can read',
    (script) => {
      const root = checkout(script, '1.2.3', ['menkar_1.2.3_amd64.deb'])
      writeFileSync(join(root, 'package.json'), '{"name":"menkar","version":"1.2.3"}')
      const { status, stderr, sudo } = run(root, script)
      expect(sudo).toBeNull()
      expect(status).toBe(1)
      expect(stderr).toContain('package.json')
    },
  )

  test.each<Script>(['install-local.sh', 'sandbox-install.sh'])(
    "%s reads the version of this repository's own package.json",
    (script) => {
      const { version } = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'))
      const deb = `${script === 'install-local.sh' ? 'menkar' : 'menkar-sandbox'}_${version}_amd64.deb`
      const root = checkout(script, version, [deb])
      copyFileSync(join(REPO, 'package.json'), join(root, 'package.json'))
      expect(run(root, script).sudo).toEqual(installs(root, deb))
    },
  )
})
