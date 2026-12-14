import { execFile, spawn } from 'node:child_process'
import { existsSync, watch } from 'node:fs'
import { readdir, readFile, readlink } from 'node:fs/promises'
import { SOUNDS } from '../../core/agentstate/notify'
import { procStartOf } from '../../core/remote/live'
import { foregroundGroup, hup, parseStat, reapSession } from '../reap'
import { soundPlayer } from './sound'
import type { Platform, Process } from './types'

async function children(pid: number): Promise<number[]> {
  let tasks: string[]
  try {
    tasks = await readdir(`/proc/${pid}/task`)
  } catch {
    return [] // the process is gone
  }
  const found: number[] = []
  for (const task of tasks) {
    const text = await readFile(`/proc/${pid}/task/${task}/children`, 'utf8').catch(() => '')
    for (const child of text.trim().split(/\s+/)) if (/^\d+$/.test(child)) found.push(Number(child))
  }
  return found
}

async function processOf(pid: number, parent: number): Promise<Process> {
  const raw = await readFile(`/proc/${pid}/cmdline`, 'utf8').catch(() => '')
  const stat = await readFile(`/proc/${pid}/stat`, 'utf8').catch(() => '')
  return { pid, parent, argv: raw.split('\0').filter(Boolean), start: procStartOf(stat) }
}

async function descendants(root: number, levels: number): Promise<readonly Process[]> {
  const found: Process[] = []
  let level = [root]
  for (let depth = 0; depth < levels && level.length > 0; depth += 1) {
    const next: number[] = []
    for (const pid of level) {
      for (const child of await children(pid)) {
        found.push(await processOf(child, pid))
        next.push(child)
      }
    }
    level = next
  }
  return found
}

async function starts(pids: readonly number[]): Promise<ReadonlyMap<number, string>> {
  const found = new Map<number, string>()
  for (const pid of pids) {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8').catch(() => '')
    const start = procStartOf(stat)
    if (start !== null && parseStat(pid, stat)?.state !== 'Z') found.set(pid, start)
  }
  return found
}

async function openFilesOf(pid: number): Promise<string[]> {
  let fds: string[]
  try {
    fds = await readdir(`/proc/${pid}/fd`)
  } catch {
    return [] // gone, or not ours to read
  }
  const links = await Promise.all(
    fds.map((fd) => readlink(`/proc/${pid}/fd/${fd}`).catch(() => '')),
  )
  return links.filter(Boolean)
}

export const linux: Platform = {
  descendants,
  starts,
  openFiles: async (pids) => {
    const files: string[] = []
    for (const pid of pids) files.push(...(await openFilesOf(pid)))
    return files
  },
  shellArgs: [],
  typed: (command) => command,
  hangUp: (shell) => {
    const agent = foregroundGroup(shell)
    for (const target of agent === null ? [shell] : [shell, -agent]) hup(target)
    void reapSession(shell)
  },
  watch: (folder, { persistent = true }, changed) =>
    watch(folder, { persistent }, (_event, name) => changed(name)),
  titleBarOverlay: (bar) => ({ ...bar }),
  recolorTitleBar: (window, bar) => window.setTitleBarOverlay({ ...bar }),
  // None: its bar sat between the frame and the header, and its accelerators (reload, DevTools,
  // close the window, quit) fired over the terminal's keys.
  menu: () => null,
  appMovable: false,
  system: 'linux',
  sounds: SOUNDS,
  playSound: soundPlayer({
    start: (file) => spawn('paplay', [file], { stdio: 'ignore', detached: true }),
    exists: existsSync,
  }),
  monospaceFonts: () =>
    new Promise((resolve, reject) => {
      execFile('fc-list', [':spacing=mono', 'family'], { timeout: 5000 }, (error, stdout) =>
        error ? reject(error) : resolve(stdout),
      )
    }),
}
