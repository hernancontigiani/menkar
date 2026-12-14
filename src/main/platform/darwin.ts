import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { existsSync, watch } from 'node:fs'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { log } from '../../core/log'
import { appDirs } from '../../core/paths'
import { endSurvivors, heldUntil, send } from '../reap'
import { Followed } from './followed'
import { fontsFromWindow } from './fonts'
import { macMenu } from './menu'
import { argvOf, parseArgs, parseOpenFiles, parseTable, type Row, TABLE, under } from './ps'
import { rereading } from './reread'
import { soundPlayer } from './sound'
import { typedThroughFile } from './typed'
import type { Platform, Process } from './types'

const RUN_TIMEOUT_MS = 5000
const MAX_OUTPUT = 16 * 1024 * 1024
const TRIES = 3

export type Run = (command: string, args: readonly string[]) => Promise<string>

const run: Run = (command, args) =>
  new Promise((resolve, reject) => {
    execFile(
      command,
      [...args],
      { env: { LC_ALL: 'C', TZ: 'UTC' }, timeout: RUN_TIMEOUT_MS, maxBuffer: MAX_OUTPUT },
      (error, stdout) => {
        // Both end with 1 when one of the pids asked for is gone, and print the others.
        if (error && error.code !== 1) reject(error)
        else resolve(stdout)
      },
    )
  })

// Two of the system's own sounds, in every macOS.
const SOUNDS = {
  blocked: '/System/Library/Sounds/Ping.aiff',
  done: '/System/Library/Sounds/Glass.aiff',
} as const

export interface DarwinDeps {
  readonly run: Run
  readonly kill: (pid: number, signal: NodeJS.Signals) => void
  // Where the commands typed through a file are written.
  readonly typedFolder: () => string
  // None in a test that builds the platform for its processes alone.
  readonly startSound?: (file: string) => ChildProcess
}

export function darwinOver(deps: DarwinDeps): Platform {
  let asked: Promise<Row[]> | undefined
  const start = deps.startSound
  const play = start ? soundPlayer({ start, exists: existsSync }) : () => {}

  // Every process. The calls of one turn share a reading, so a window of many tabs costs one; it
  // starts after the call, so it never shows what was true before it.
  const table = (): Promise<Row[]> => {
    asked ??= setImmediate().then(async () => {
      asked = undefined
      for (let tries = 1; ; tries += 1) {
        try {
          const rows = parseTable(await deps.run('/bin/ps', TABLE))
          if (rows.length === 0) throw new Error('ps printed no process')
          return rows
        } catch (error) {
          if (tries === TRIES) throw error
        }
      }
    })
    return asked
  }

  // The processes are recorded before the signal: once the shell ends, nothing ties them to it.
  async function end(shell: number): Promise<void> {
    let followed: Followed
    try {
      followed = new Followed(shell, await table())
    } catch (error) {
      log.warn('the processes of a closed terminal could not be read: only its shell is hung up', {
        shell,
        error,
      })
      send(deps.kill, shell, 'SIGHUP')
      return
    }
    send(deps.kill, shell, 'SIGHUP')
    if (followed.foreground !== null) send(deps.kill, -followed.foreground, 'SIGHUP')
    await endSurvivors(shell, async () => followed.left(await table()), deps.kill)
  }

  return {
    descendants: async (root, levels) => {
      const found = under(await table(), root, levels)
      if (found.length === 0) return []
      const pids = found.map((row) => row.pid).join(',')
      const args = parseArgs(await deps.run('/bin/ps', ['-ww', '-o', 'pid=,args=', '-p', pids]))
      return found.map(
        (row): Process => ({
          pid: row.pid,
          parent: row.parent,
          argv: argvOf(row.command, args.get(row.pid)),
          start: row.start,
        }),
      )
    },
    starts: async (pids) => {
      if (pids.length === 0) return new Map()
      const rows = (await table()).filter((row) => pids.includes(row.pid) && row.state !== 'Z')
      return new Map(rows.map((row) => [row.pid, row.start]))
    },
    openFiles: async (pids) =>
      pids.length === 0
        ? []
        : parseOpenFiles(await deps.run('/usr/sbin/lsof', ['-nP', '-w', '-Fn', '-p', pids.join()])),
    // A login shell, as Terminal opens it: `.zprofile` is where Homebrew puts its PATH.
    shellArgs: ['-l'],
    typed: typedThroughFile(deps.typedFolder),
    hangUp: (shell) => {
      void heldUntil(
        end(shell).catch((error: unknown) =>
          log.error('what a closed terminal left could not be ended', { shell, error }),
        ),
      )
    },
    watch: rereading((folder, { persistent = true }, changed) =>
      watch(folder, { persistent }, (_event, name) => changed(name)),
    ),
    // The system draws its own buttons there, in its own colors, and a window has no call to change
    // them.
    titleBarOverlay: ({ height }) => ({ height }),
    recolorTitleBar: () => {},
    appMovable: true,
    system: 'darwin',
    sounds: SOUNDS,
    playSound: play,
    monospaceFonts: (asking) => fontsFromWindow(asking),
    menu: macMenu,
  }
}

export const darwin: Platform = darwinOver({
  run,
  kill: (pid, signal) => process.kill(pid, signal),
  typedFolder: () => join(appDirs().cache, 'typed'),
  startSound: (file) => spawn('/usr/bin/afplay', [file], { stdio: 'ignore', detached: true }),
})
