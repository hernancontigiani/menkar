// Decision 1.27: `menkar` run in a terminal gives it back at once, the app going on in a session of
// its own. Run under a pseudo-terminal, as a person's shell would, never by Playwright's launcher
// (whose pipes are not a terminal, so the app stays attached for every other test).
import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import * as pty from 'node-pty'
import { processAlive as alive } from '../tests/factories/processes'
import { WINDOW_SWITCHES } from './app'
import { ensureDisplay } from './display'
import { e2ePath } from './path'
import { dirsEnv, ELECTRON, MAC } from './system'

const DETACHED = '--menkar-detached'

// What ps prints; nothing for a process that ended.
const ps = (...args: string[]) =>
  spawnSync('/bin/ps', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout

// Chromium rewrites its own command line into one space-joined string, so it is read as text.
const cmdline = (pid: number) => {
  if (MAC) return ps('-ww', '-o', 'args=', '-p', String(pid)).trimEnd()
  try {
    return readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ')
  } catch {
    return ''
  }
}

// The processes of this run, found through /proc and never by a name: those with its temporary
// HOME, Chromium's helpers (the crash handler) that carry its folders on their command line
// instead, those holding a file under it, and the children of any of them. The environment alone
// is not enough: Chromium writes its process title over that memory, after which the detached
// copy's environ reads as zeros, and a scan that comes late (under load) would miss it.
function processesOf(root: string): number[] {
  const parents = new Map<number, number>()
  const found = new Set<number>()
  if (MAC) {
    // With -E each line also has the process's environment.
    for (const line of ps('-axwwE', '-o', 'pid=,ppid=,command=').split('\n')) {
      const row = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)
      if (!row) continue
      parents.set(Number(row[1]), Number(row[2]))
      if (row[3]?.includes(`${root}/`)) found.add(Number(row[1]))
    }
    return withChildren(found, parents)
  }
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue
    const pid = Number(entry)
    try {
      parents.set(
        pid,
        Number(/^PPid:\s+(\d+)$/m.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1]),
      )
      const environ = readFileSync(`/proc/${pid}/environ`, 'utf8')
      if (
        environ.includes(`\0HOME=${root}/`) ||
        cmdline(pid).includes(`${root}/`) ||
        holdsUnder(pid, root)
      )
        found.add(pid)
    } catch {
      // gone, or not ours to read
    }
  }
  return withChildren(found, parents)
}

function withChildren(found: Set<number>, parents: ReadonlyMap<number, number>): number[] {
  for (let grew = true; grew; ) {
    grew = false
    for (const [pid, parent] of parents)
      if (!found.has(pid) && found.has(parent)) {
        found.add(pid)
        grew = true
      }
  }
  return [...found]
}

function holdsUnder(pid: number, root: string): boolean {
  return readdirSync(`/proc/${pid}/fd`).some((fd) => {
    try {
      return readlinkSync(`/proc/${pid}/fd/${fd}`).startsWith(`${root}/`)
    } catch {
      return false // closed meanwhile
    }
  })
}

// Why no detached copy was found, for a run on a machine nobody can watch: whether Chromium's
// sandbox may take a user namespace there, what the first process printed, and how far the copy
// got (the folders it made under the run's root).
function diagnosis(root: string, printed: string): string {
  let userns = 'no AppArmor user-namespace restriction'
  try {
    userns = `kernel.apparmor_restrict_unprivileged_userns=${readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').trim()}`
  } catch {
    // the kernel has no such switch
  }
  const made = readdirSync(root, { recursive: true }).map(String).slice(0, 40)
  return [
    userns,
    `printed: ${JSON.stringify(printed.slice(-2000))}`,
    `under root: ${made.join(', ')}`,
  ].join('\n')
}

// Field 6 of /proc/<pid>/stat, after the parenthesised command name. macOS's ps tells no session: a
// process that leads one has its own group and no terminal.
const sessionOf = (pid: number) => {
  if (!MAC) return Number(readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]?.split(' ')[3])
  const [group, terminal = ''] = ps('-o', 'pgid=,tty=', '-p', String(pid)).trim().split(/\s+/)
  return /^\?+$/.test(terminal) ? Number(group) : 0
}

test('decision 1.27: menkar in a terminal returns within 2 s while the app runs on, detached', async () => {
  test.setTimeout(30_000)
  // Inside xvfb-run only: the app this starts opens a window. `ensureDisplay` asks it on macOS.
  if (!MAC) expect(process.env.MENKAR_E2E_XVFB).toBe('1')
  await ensureDisplay()
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'menkar-detach-')))
  const home = join(root, 'home')
  mkdirSync(home)
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value
  Object.assign(env, {
    HOME: home,
    ...dirsEnv(root),
    SHELL: '/bin/bash',
    PATH: e2ePath(root),
    XDG_SESSION_TYPE: 'x11',
  })
  // What keeps every other run attached would keep this one attached too.
  for (const key of [
    'MENKAR_E2E_XVFB',
    'MENKAR_E2E_ISOLATED',
    'MENKAR_E2E_EXECUTABLE',
    'ELECTRON_RENDERER_URL',
    'ELECTRON_RUN_AS_NODE',
    'WAYLAND_DISPLAY',
  ])
    delete env[key]
  const packaged = process.env.MENKAR_E2E_EXECUTABLE
  // Absolute, as the app starts its detached copy with its own resolved path.
  const executable = resolve(packaged ?? ELECTRON)
  // As every other e2e launch: a copy started from node_modules has no setuid helper and, on Ubuntu
  // 24.04, no user namespace for Chromium's sandbox, so it aborts at its start. The copy is started
  // with this process's own switches.
  const args = packaged
    ? ['--no-sandbox', ...WINDOW_SWITCHES]
    : ['--no-sandbox', ...WINDOW_SWITCHES, '.']
  let started: number[] = []
  try {
    const startedAt = Date.now()
    const terminal = pty.spawn(executable, args, { cwd: process.cwd(), env, cols: 80, rows: 24 })
    let printed = ''
    terminal.onData((data) => {
      printed += data
    })
    // An app still attached never gives the terminal back: -1 after 5 s says so at once.
    const exitCode = await Promise.race([
      new Promise<number>((resolve) => terminal.onExit(({ exitCode: code }) => resolve(code))),
      new Promise<number>((resolve) => setTimeout(() => resolve(-1), 5000)),
    ])
    const took = Date.now() - startedAt
    expect(exitCode).toBe(0)
    expect(took).toBeLessThan(2000)
    let app = 0
    await expect
      .poll(
        () => {
          started = processesOf(root)
          app = started.find((pid) => cmdline(pid).includes(DETACHED)) ?? 0
          return app
        },
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0)
      .catch((error: unknown) => {
        throw new Error(`${String(error)}\n${diagnosis(root, printed)}`)
      })
    expect(cmdline(app).startsWith(`${executable} ${DETACHED} `)).toBe(true)
    // setsid: the app leads a session of its own, so the terminal closing sends it no SIGHUP.
    expect(sessionOf(app)).toBe(app)
    expect(terminal.pid).not.toBe(app)
    // Past Chromium's start: the copy has a renderer for its window.
    await expect
      .poll(() => processesOf(root).some((pid) => cmdline(pid).includes(' --type=renderer ')), {
        timeout: 10_000,
      })
      .toBe(true)
    expect(alive(app)).toBe(true)
  } finally {
    const ours = new Set([...started, ...processesOf(root)])
    for (const pid of ours) {
      try {
        process.kill(pid, 'SIGTERM')
      } catch {
        // already gone
      }
    }
    await expect
      .poll(() => [...ours, ...processesOf(root)].filter(alive), { timeout: 10_000 })
      .toEqual([])
    rmSync(root, { recursive: true, force: true })
  }
})
