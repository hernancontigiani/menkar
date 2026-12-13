import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { descriptor as claude } from '../../src/core/agents/claude/descriptor'
import { descriptor as codex } from '../../src/core/agents/codex/descriptor'
import { descriptor as cursor } from '../../src/core/agents/cursor/descriptor'
import { descriptor as opencode } from '../../src/core/agents/opencode/descriptor'

const DIR = resolve(import.meta.dirname, '../../scripts/real-mac')
const SCRIPTS = readdirSync(DIR).filter((name) => name.endsWith('.sh'))
const NODE_TARBALL = 'node-v22.99.0-darwin-arm64.tar.gz'
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const source = (name: string) => readFileSync(join(DIR, name), 'utf8')

/** Each line's words outside quotes and comments: what runs, not what is printed. */
function commands(text: string): { line: number; code: string }[] {
  return text.split('\n').map((raw, index) => {
    let code = ''
    let quote: string | null = null
    for (const char of raw) {
      if (quote) {
        if (char === quote) quote = null
      } else if (char === "'" || char === '"') {
        quote = char
      } else if (char === '#') {
        break
      } else {
        code += char
      }
    }
    return { line: index + 1, code }
  })
}

/** The lines between `name() {` and the next `}` at the line's start. */
function functionLines(text: string, name: string): Set<number> {
  const lines = text.split('\n')
  const start = lines.indexOf(`${name}() {`)
  const inside = new Set<number>()
  if (start === -1) return inside
  for (let at = start + 1; at < lines.length && lines[at] !== '}'; at++) inside.add(at + 1)
  return inside
}

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'menkar real-mac-'))
  roots.push(root)
  return root
}

function stub(bin: string, name: string, body: string) {
  writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 })
}

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')

/**
 * A Linux stand-in for the rented Mac, up to the clone: uname, sw_vers, df and xcode-select answer
 * as a Mac does, curl serves files from `served/`, and git records that it was reached and stops.
 */
function fakeMac(nodeSum: (real: string) => string) {
  const root = tempRoot()
  const home = join(root, 'home')
  const bin = join(root, 'bin')
  const served = join(root, 'served')
  for (const dir of [home, bin, served, join(home, 'real-mac/dmg')])
    mkdirSync(dir, { recursive: true })

  const dmg = join(home, 'real-mac/dmg/Menkar_1.2.3_arm64.dmg')
  writeFileSync(dmg, 'a disk image')
  writeFileSync(
    join(home, 'real-mac/dmg/SHA256SUMS-macos'),
    `${sha256(dmg)}  Menkar_1.2.3_arm64.dmg\n`,
  )

  const tree = join(root, 'tree/node-v22.99.0-darwin-arm64/bin')
  mkdirSync(tree, { recursive: true })
  writeFileSync(join(tree, 'node'), '#!/bin/bash\necho v22.99.0\n', { mode: 0o755 })
  writeFileSync(join(tree, 'npm'), '#!/bin/bash\necho 10.0.0\n', { mode: 0o755 })
  const tarball = join(served, NODE_TARBALL)
  const tar = spawnSync('tar', [
    '-czf',
    tarball,
    '-C',
    join(root, 'tree'),
    'node-v22.99.0-darwin-arm64',
  ])
  expect(tar.status).toBe(0)
  writeFileSync(
    join(served, 'SHASUMS256.txt'),
    [
      `${'0'.repeat(64)}  node-v22.99.0-linux-x64.tar.xz`,
      `${nodeSum(sha256(tarball))}  ${NODE_TARBALL}`,
    ].join('\n'),
  )

  stub(bin, 'uname', '[ "$1" = -m ] && echo arm64 || echo Darwin')
  stub(bin, 'sw_vers', '[ "$1" = -buildVersion ] && echo 25A1 || echo 26.1')
  stub(bin, 'xcode-select', 'echo /Library/Developer/CommandLineTools')
  stub(bin, 'df', 'echo "Filesystem 1K-blocks Used Available"; echo "disk 1 1 99999999999"')
  stub(
    bin,
    'curl',
    `out=''; while [ $# -gt 0 ]; do [ "$1" = -o ] && out="$2"; url="$1"; shift; done; cp "${served}/\${url##*/}" "$out"`,
  )
  stub(bin, 'git', `echo "$*" > "${root}/git-reached"; exit 1`)
  for (const tool of [
    'awk',
    'cat',
    'cp',
    'cut',
    'date',
    'grep',
    'gzip',
    'head',
    'id',
    'mkdir',
    'rm',
    'shasum',
    'tar',
    'tee',
  ])
    symlinkSync(spawnSync('which', [tool], { encoding: 'utf8' }).stdout.trim(), join(bin, tool))

  const result = spawnSync(
    '/bin/bash',
    [join(DIR, 'prepare.sh'), '--repo', 'https://example.invalid/menkar.git', '--ref', 'main'],
    {
      cwd: root,
      encoding: 'utf8',
      env: { PATH: bin, HOME: home, USER: 'ec2-user' },
    },
  )
  return { result, home, gitReached: existsSync(join(root, 'git-reached')) }
}

describe('the real Mac scripts', () => {
  test('the four scripts are found', () => {
    expect(SCRIPTS.sort()).toEqual(['collect.sh', 'prepare.sh', 'run.sh', 'teardown.sh'])
  })

  test.each(SCRIPTS)('%s runs under bash with set -euo pipefail before any command', (name) => {
    const run = commands(source(name)).filter(({ code }) => code.trim() !== '')
    expect(source(name).startsWith('#!/bin/bash\n')).toBe(true)
    expect(run[0]?.code.trim()).toBe('set -euo pipefail')
  })

  test.each([...SCRIPTS, 'checks.md'])('%s names no host, key or account', (name) => {
    const text = source(name)
    expect(text).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b/)
    expect(text).not.toMatch(/\.pem\b|amazonaws\.com|\/home\/[a-z]|\/Users\/[a-z]/i)
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/)
  })

  test('sudo runs only to turn Screen Sharing on', () => {
    for (const name of SCRIPTS) {
      const allowed =
        name === 'prepare.sh' ? functionLines(source(name), 'screen_sharing') : new Set<number>()
      const sudo = commands(source(name)).filter(({ code }) => /\bsudo\b/.test(code))
      for (const { line } of sudo)
        expect({ name, line, allowed: allowed.has(line) }).toEqual({ name, line, allowed: true })
    }
    expect(functionLines(source('prepare.sh'), 'screen_sharing').size).toBeGreaterThan(0)
  })

  test("prepare.sh pins each agent at its descriptor's validated version", () => {
    const pinned = (name: string) =>
      source('prepare.sh').match(new RegExp(`^${name}=(\\S+)$`, 'm'))?.[1]
    expect({
      claude: pinned('CLAUDE_VERSION'),
      codex: pinned('CODEX_VERSION'),
      opencode: pinned('OPENCODE_VERSION'),
      cursor: pinned('CURSOR_VERSION'),
    }).toEqual({
      claude: claude.versions.validated,
      codex: codex.versions.validated,
      opencode: opencode.versions.validated,
      cursor: cursor.versions.validated,
    })
  })

  test("prepare.sh installs Node whose tarball matches nodejs.org's sum, then goes on to the clone", () => {
    const { result, home, gitReached } = fakeMac((real) => real)
    expect(result.stdout).toContain('node v22.99.0')
    expect(existsSync(join(home, 'real-mac/node/bin/node'))).toBe(true)
    expect(gitReached).toBe(true)
  })

  test('prepare.sh stops at a Node tarball that does not match its sum, with nothing installed', () => {
    const { result, home, gitReached } = fakeMac((real) =>
      real.replace(/^./, (c) => (c === 'a' ? 'b' : 'a')),
    )
    expect(result.status).not.toBe(0)
    expect(existsSync(join(home, 'real-mac/node'))).toBe(false)
    expect(gitReached).toBe(false)
  })

  describe('collect.sh', () => {
    function collect(...args: string[]) {
      const root = tempRoot()
      const bin = join(root, 'bin')
      mkdirSync(bin)
      const calls = join(root, 'calls')
      for (const tool of ['ssh', 'scp']) stub(bin, tool, `echo "${tool} $*" >> "${calls}"`)
      for (const tool of ['dirname', 'sed', 'mkdir', 'find', 'sort', 'cat'])
        symlinkSync(spawnSync('which', [tool], { encoding: 'utf8' }).stdout.trim(), join(bin, tool))
      const key = join(root, 'day-key')
      writeFileSync(key, 'a key')
      chmodSync(key, 0o600)
      const result = spawnSync(
        '/bin/bash',
        [join(DIR, 'collect.sh'), ...args.map((arg) => arg.replace('<key>', key))],
        {
          cwd: root,
          encoding: 'utf8',
          env: { PATH: bin, HOME: root },
        },
      )
      return {
        result,
        key,
        calls: existsSync(calls) ? readFileSync(calls, 'utf8').trimEnd().split('\n') : [],
      }
    }

    test('without a host or a key it reaches no machine and prints its usage', () => {
      for (const args of [
        ['teardown'],
        ['teardown', '--host', 'mac.example'],
        ['teardown', '--key', '<key>'],
      ]) {
        const { result, calls } = collect(...args)
        expect(result.status).toBe(2)
        expect(result.stderr).toContain('Usage: collect.sh send')
        expect(calls).toEqual([])
      }
    })

    test('teardown reaches ec2-user at the host given, with the key given', () => {
      const { result, key, calls } = collect('teardown', '--host', 'mac.example', '--key', '<key>')
      expect(result.status).toBe(0)
      expect(calls).toEqual([
        `ssh -i ${key} -o StrictHostKeyChecking=accept-new -o BatchMode=yes ec2-user@mac.example bash -s`,
      ])
    })
  })
})
