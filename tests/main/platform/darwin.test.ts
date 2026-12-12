// macOS has no /proc and tells no session id: what a hung-up terminal leaves is followed from the
// shell's terminal and each process's start time, read with ps; open files come from lsof. The
// commands are stand-ins here, with the lines a macOS 26 runner printed, so Linux's CI runs these.
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { addSink } from '../../../src/core/log'
import { liveOn } from '../../../src/main/agents/claude/remote'
import { heldBy } from '../../../src/main/agents/codex/bind'
import { darwinOver } from '../../../src/main/platform/darwin'
import { linux } from '../../../src/main/platform/linux'
import { argvOf, parseOpenFiles, parseTable } from '../../../src/main/platform/ps'
import { KILL_AFTER_MS, reaping, TERM_AFTER_MS } from '../../../src/main/reap'

const START = 'Mon Dec  7 15:31:37 2026'
// A folder of the cache whose path holds a space, a quote and a dollar, as a person's home may.
const typedFolder = join(process.env.MENKAR_TEST_ROOT ?? '', `it's $HOME's cache`, 'typed')

interface Fake {
  pid: number
  ppid: number
  pgid?: number
  tpgid?: number
  tty?: string
  stat?: string
  start?: string
  comm?: string
  args?: string
}

const line = (p: Fake) =>
  `${String(p.pid).padStart(5)} ${String(p.ppid).padStart(5)} ${String(p.pgid ?? p.pid).padStart(5)} ` +
  `${String(p.tpgid ?? 0).padStart(5)} ${(p.tty ?? '??').padEnd(8)} ${(p.stat ?? 'S').padEnd(4)} ` +
  `${(p.start ?? START).padEnd(28)} ${p.comm ?? 'node'}`

// Always there, as on a real system: an empty reading is a failed one.
const LAUNCHD: Fake = { pid: 1, ppid: 0, comm: '/sbin/launchd' }

let table: Fake[] = []
let sent: string[] = []
let runs: string[] = []
let lsof = ''
let failing = false
let lines: string[] = []
let removeSink = () => {}
let killed: (pid: number, signal: string) => void = () => {}

const system = darwinOver({
  run: async (command, args) => {
    runs.push(command)
    if (failing) throw new Error('ps did not run')
    if (command === '/usr/sbin/lsof') return lsof
    if (args.includes('pid=,args='))
      return table.map((p) => `${p.pid} ${p.args ?? p.comm ?? 'node'}`).join('\n')
    return `${[LAUNCHD, ...table].map(line).join('\n')}\n`
  },
  kill: (pid, signal) => {
    sent.push(`${pid} ${signal}`)
    killed(pid, signal)
  },
  typedFolder: () => typedFolder,
})

beforeEach(() => {
  table = []
  sent = []
  runs = []
  lsof = ''
  failing = false
  killed = () => {}
  lines = []
  removeSink = addSink((text) => lines.push(text))
})
afterEach(() => {
  removeSink()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('ps', () => {
  test('a runner’s lines: the day keeps its two spaces, a command its path, no terminal reads as none', () => {
    const text = [
      ' 6225  6223  1006     0 ??       S<   Mon Dec  7 15:31:37 2026     node',
      ' 6227  6225  1006     0 ??       S<   Mon Dec  7 15:31:37 2026     /Users/ana/My Tools/claude',
      ' 6300  6227  6300  6301 ttys003  Ss+  Thu Dec 17 05:01:02 2026     -zsh',
      'ps: a line that is not a process',
    ].join('\n')
    expect(parseTable(text)).toEqual([
      {
        pid: 6225,
        parent: 6223,
        group: 1006,
        foreground: 0,
        tty: null,
        state: 'S',
        start: 'Mon Dec  7 15:31:37 2026',
        command: 'node',
      },
      {
        pid: 6227,
        parent: 6225,
        group: 1006,
        foreground: 0,
        tty: null,
        state: 'S',
        start: 'Mon Dec  7 15:31:37 2026',
        command: '/Users/ana/My Tools/claude',
      },
      {
        pid: 6300,
        parent: 6227,
        group: 6300,
        foreground: 6301,
        tty: 'ttys003',
        state: 'S',
        start: 'Thu Dec 17 05:01:02 2026',
        command: '-zsh',
      },
    ])
  })

  test('the program is the command whole, spaces and all, and the words after it its arguments', () => {
    expect(argvOf('/My Disk/claude', '/My Disk/claude --resume x')).toEqual([
      '/My Disk/claude',
      '--resume',
      'x',
    ])
    expect(argvOf('node', 'node /opt/tools/claude')).toEqual(['node', '/opt/tools/claude'])
    expect(argvOf('claude', undefined)).toEqual(['claude'])
  })
})

describe('what a hung-up terminal leaves', () => {
  // A shell on ttys003, its agent in the foreground, and the agent's own child.
  const shell = (): Fake[] => [
    { pid: 40, ppid: 9, tpgid: 41, tty: 'ttys003', comm: '-zsh' },
    { pid: 41, ppid: 40, pgid: 41, tpgid: 41, tty: 'ttys003', comm: 'claude' },
    { pid: 42, ppid: 41, pgid: 41, tpgid: 41, tty: 'ttys003' },
  ]
  const orphaned = (p: Fake): Fake => ({ ...p, ppid: 1, tpgid: 0, tty: '??' })
  const flush = () => vi.advanceTimersByTimeAsync(50)
  beforeEach(() => {
    vi.useFakeTimers()
  })
  // A reaper that stopped on an error would pass for one that found nothing left.
  afterEach(() => expect(lines.filter((l) => l.includes('ERROR'))).toEqual([]))

  test('it is held from the call itself; the shell and its foreground group get SIGHUP, and nothing more when they end', async () => {
    table = shell()
    system.hangUp(40)
    expect(reaping()).toBe(true)
    expect(sent).toEqual([])
    await flush()
    expect(sent).toEqual(['40 SIGHUP', '-41 SIGHUP'])
    table = []
    await vi.advanceTimersByTimeAsync(TERM_AFTER_MS + KILL_AFTER_MS + 1000)
    expect(sent).toHaveLength(2)
    expect(reaping()).toBe(false)
  })

  test('who outlives it, its terminal lost, gets SIGCONT and SIGTERM after the first grace and SIGKILL after the second', async () => {
    table = shell()
    system.hangUp(40)
    await flush()
    const [, agent, child] = shell()
    if (!agent || !child) throw new Error('no agent')
    table = [orphaned({ ...agent, stat: 'T' }), orphaned(child)]
    await vi.advanceTimersByTimeAsync(TERM_AFTER_MS - 200)
    expect(sent).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(600)
    expect(sent.slice(2)).toEqual(['41 SIGCONT', '41 SIGTERM', '42 SIGCONT', '42 SIGTERM'])
    await vi.advanceTimersByTimeAsync(KILL_AFTER_MS + 400)
    expect(sent.slice(6)).toEqual(['41 SIGKILL', '42 SIGKILL'])
    expect(reaping()).toBe(false)
    expect(lines.filter((l) => l.includes('outlived'))).toHaveLength(4)
  })

  test('a pid reused by another process is left alone: the same pid with another start time gets no signal', async () => {
    table = shell()
    system.hangUp(40)
    await flush()
    table = [{ pid: 41, ppid: 1, start: 'Mon Dec  7 15:31:38 2026' }]
    await vi.advanceTimersByTimeAsync(TERM_AFTER_MS + KILL_AFTER_MS + 1000)
    expect(sent).toHaveLength(2)
  })

  test('a process that left the terminal’s session is left alone, its children too: a daemon other tabs use', async () => {
    const daemon: Fake[] = [
      { pid: 50, ppid: 41, pgid: 50 },
      { pid: 51, ppid: 50, pgid: 50 },
    ]
    table = [...shell(), ...daemon]
    system.hangUp(40)
    await flush()
    const agent = shell()[1]
    if (!agent) throw new Error('no agent')
    table = [orphaned(agent), ...daemon]
    await vi.advanceTimersByTimeAsync(TERM_AFTER_MS + KILL_AFTER_MS + 1000)
    expect(sent.filter((s) => /^5[01] /.test(s))).toEqual([])
    expect(sent).toContain('41 SIGKILL')
  })

  test('a process whose parent died before, still on the terminal, is ended; another tab’s is not', async () => {
    const orphan: Fake = { pid: 60, ppid: 1, pgid: 60, tty: 'ttys003' }
    const other: Fake = { pid: 70, ppid: 9, pgid: 70, tty: 'ttys004' }
    table = [...shell(), orphan, other]
    system.hangUp(40)
    await flush()
    // The other tab's terminal is now the closed one's: a name is taken again once it is free.
    table = [orphaned(orphan), { ...other, tty: 'ttys003' }]
    await vi.advanceTimersByTimeAsync(TERM_AFTER_MS + KILL_AFTER_MS + 1000)
    expect(sent.slice(2)).toEqual(['60 SIGCONT', '60 SIGTERM', '60 SIGKILL'])
  })

  test('a child born after the hang-up joins when it is in its parent’s group; a detached one does not', async () => {
    table = shell()
    system.hangUp(40)
    await flush()
    const agent = shell()[1]
    if (!agent) throw new Error('no agent')
    table = [
      orphaned(agent),
      { pid: 80, ppid: 41, pgid: 41 },
      { pid: 81, ppid: 41, pgid: 81 },
      { pid: 82, ppid: 80, pgid: 41, stat: 'Z' },
    ]
    await vi.advanceTimersByTimeAsync(TERM_AFTER_MS + 600)
    expect(sent.slice(2)).toEqual(['41 SIGCONT', '41 SIGTERM', '80 SIGCONT', '80 SIGTERM'])
    table = []
    await vi.advanceTimersByTimeAsync(1000)
  })

  test('a foreground group none of the terminal’s processes is in gets no signal', async () => {
    table = [{ pid: 40, ppid: 9, tpgid: 999, tty: 'ttys003' }]
    system.hangUp(40)
    await flush()
    expect(sent).toEqual(['40 SIGHUP'])
    table = []
    await vi.advanceTimersByTimeAsync(1000)
  })

  test('with no reading of the processes the shell alone is hung up, it is logged, and a quit goes on', async () => {
    failing = true
    system.hangUp(40)
    await flush()
    expect(sent).toEqual(['40 SIGHUP'])
    expect(reaping()).toBe(false)
    expect(lines.some((l) => l.includes('could not be read'))).toBe(true)
  })

  test('a process it may not signal is logged and the others still get theirs', async () => {
    table = shell()
    system.hangUp(40)
    await flush()
    const [, agent, child] = shell()
    if (!agent || !child) throw new Error('no agent')
    table = [orphaned(agent), orphaned(child)]
    killed = (pid) => {
      if (pid === 41) throw Object.assign(new Error('not permitted'), { code: 'EPERM' })
    }
    await vi.advanceTimersByTimeAsync(TERM_AFTER_MS + KILL_AFTER_MS + 1000)
    expect(sent).toContain('42 SIGKILL')
    expect(reaping()).toBe(false)
  })

  test('a window’s tabs hung up together share one reading', async () => {
    table = [...shell(), { pid: 43, ppid: 9, tty: 'ttys004' }]
    system.hangUp(40)
    system.hangUp(43)
    await flush()
    expect(sent).toContain('43 SIGHUP')
    expect(runs).toHaveLength(1)
    table = []
    await vi.advanceTimersByTimeAsync(1000)
  })
})

describe('what an agent runs and holds open', () => {
  const root = join(process.env.MENKAR_TEST_ROOT ?? '', 'platform-darwin')
  const SESSION = '5c1e7a2b-0f3d-4e6a-8b9c-1d2e3f4a5b6c'

  test('the Remote Control phone compares the start as text: the same reads on, one second apart unknown', async () => {
    const home = join(root, 'home')
    vi.stubEnv('HOME', home)
    const registry = join(home, '.claude', 'sessions')
    mkdirSync(registry, { recursive: true })
    writeFileSync(
      join(registry, '41.json'),
      JSON.stringify({
        pid: 41,
        sessionId: SESSION,
        procStart: 'Mon Dec  7 13:04:05 2026',
        bridgeSessionId: 'session_01Abc',
      }),
    )
    const pane = { shellPid: () => 40, sessionId: () => SESSION }
    const running = (start: string): Fake[] => [
      { pid: 40, ppid: 9, comm: '-zsh' },
      { pid: 41, ppid: 40, start, comm: '/Users/ana/.local/bin/claude' },
    ]
    table = running('Mon Dec  7 13:04:05 2026')
    expect(await liveOn(system, pane)).toBe('on')
    table = running('Mon Dec  7 13:04:06 2026')
    expect(await liveOn(system, pane)).toBe('unknown')
  })

  test('a script an interpreter runs is found by its arguments', async () => {
    table = [
      { pid: 40, ppid: 9, comm: '-zsh' },
      { pid: 41, ppid: 40, comm: 'node', args: 'node /opt/tools/claude --resume x' },
    ]
    expect(await system.descendants(40, 3)).toEqual([
      {
        pid: 41,
        parent: 40,
        argv: ['node', '/opt/tools/claude', '--resume', 'x'],
        start: START,
      },
    ])
  })

  test('the starts of pids are those their parent’s reading gives, from one ps; one that ended, a zombie included, has none', async () => {
    table = [
      { pid: 41, ppid: 40, start: 'Mon Dec  7 13:04:05 2026' },
      { pid: 42, ppid: 40, stat: 'Z' },
      { pid: 43, ppid: 40 },
    ]
    const [found] = await system.descendants(40, 1)
    runs = []
    const starts = await system.starts([41, 42, 99])
    expect(runs).toEqual(['/bin/ps'])
    expect([...starts]).toEqual([[41, found?.start]])
    expect(found?.start).toBe('Mon Dec  7 13:04:05 2026')
    runs = []
    expect((await system.starts([])).size).toBe(0)
    expect(runs).toEqual([])
    failing = true
    await expect(system.starts([41])).rejects.toThrow('ps did not run')
  })

  test('Codex’s rollout is found through a link: lsof answers with the resolved path', async () => {
    const real = join(root, 'real-codex')
    mkdirSync(join(real, 'sessions'), { recursive: true })
    const linked = join(root, 'codex')
    symlinkSync(real, linked)
    vi.stubEnv('CODEX_HOME', linked)
    table = [
      { pid: 40, ppid: 9, comm: '-zsh' },
      { pid: 41, ppid: 40, comm: 'codex' },
    ]
    lsof = `p41\nfcwd\nn/Users/ana\nf12\nn${real}/sessions/2026/12/07/rollout-2026-12-07T10-00-00-${SESSION}.jsonl\n`
    expect(await heldBy(system, 40)).toBe(SESSION)
  })

  test('lsof’s escaped bytes are the path’s characters', () => {
    expect(parseOpenFiles('p1\nf3\nn/Users/jos\\xc3\\xa9/a b\nf4\nn->0x1234\n')).toEqual([
      '/Users/josé/a b',
    ])
  })

  test('no process, no lsof', async () => {
    expect(await system.openFiles([])).toEqual([])
    expect(runs).toEqual([])
  })
})

test('the window buttons are the system’s: no color is sent', () => {
  const bar = { color: '#111111', symbolColor: '#eeeeee', height: 40 }
  expect(system.titleBarOverlay(bar)).toEqual({ height: 40 })
  // Electron's window has no such method there: reaching for it would throw.
  expect(() => system.recolorTitleBar({} as never, bar)).not.toThrow()
})

// The terminal holds at most 1,024 bytes in one line until the shell reads it raw: a start is typed
// as a short line that runs the command from a file.
describe('what a pane’s shell is typed', () => {
  const shells = ['/bin/bash', '/bin/sh', '/bin/zsh'].filter((shell) => existsSync(shell))
  const LONG = `printf '%s|' "it's" '$HOME' ${'x'.repeat(4000)} && echo ran\n`

  test.each(shells)('%s runs a 4 KB command through its file, which it removes before', (shell) => {
    const line = system.typed(LONG)
    expect(line.length).toBeLessThan(300)
    expect(line.endsWith('\n')).toBe(true)
    const file = readdirSync(typedFolder).map((name) => join(typedFolder, name))[0] ?? ''
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(readFileSync(file, 'utf8').endsWith(LONG)).toBe(true)
    const ran = spawnSync(shell, ['-c', line], { encoding: 'utf8' })
    expect(ran.stdout).toBe(`it's|$HOME|${'x'.repeat(4000)}|ran\n`)
    expect(readdirSync(typedFolder)).toEqual([])
  })

  test('the files a crash left are removed at the first start; the others are each pane’s own', () => {
    const left = join(typedFolder, 'left-by-a-crash.sh')
    mkdirSync(typedFolder, { recursive: true })
    writeFileSync(left, 'echo old\n')
    const typed = darwinOver({
      run: async () => '',
      kill: () => {},
      typedFolder: () => typedFolder,
    }).typed
    typed('echo one\n')
    expect(existsSync(left)).toBe(false)
    typed('echo two\n')
    expect(readdirSync(typedFolder)).toHaveLength(2)
    rmSync(typedFolder, { recursive: true, force: true })
  })

  test('on Linux the command itself is typed', () => {
    expect(linux.typed(LONG)).toBe(LONG)
  })

  test('the shell is a login shell on macOS, as Terminal opens it, and as it was on Linux', () => {
    expect(system.shellArgs).toEqual(['-l'])
    expect(linux.shellArgs).toEqual([])
  })
})
