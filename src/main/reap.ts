import { readdirSync, readFileSync } from 'node:fs'
import { log } from '../core/log'

// After a pty is hung up, nothing of it may be left: an agent that ignores SIGHUP (Claude Code's
// background backend does, when it does not own the terminal) outlives its shell, and one stopped
// before its shell died stays stopped for good, reparented, and still registered as a session.
// So every process still in the pty's session after TERM_AFTER_MS gets SIGCONT and SIGTERM, and
// whatever is left KILL_AFTER_MS later gets SIGKILL. Nothing is typed. Which processes those are is
// each system's to tell: on Linux, here, the ones whose session is the shell's pid in /proc.

export const TERM_AFTER_MS = 3000
export const KILL_AFTER_MS = 2000
const POLL_MS = 100

export interface Proc {
  readonly pid: number
  readonly state: string
  readonly sid: number
  // The terminal's foreground process group.
  readonly tpgid: number
}

// /proc/<pid>/stat after the command name, which may hold spaces and parentheses: state ppid
// pgrp session tty_nr tpgid …
export function parseStat(pid: number, stat: string): Proc | null {
  const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ')
  const sid = Number(fields[3])
  const tpgid = Number(fields[5])
  if (!fields[0] || !Number.isInteger(sid) || !Number.isInteger(tpgid)) return null
  return { pid, state: fields[0], sid, tpgid }
}

function readProc(pid: number): Proc | null {
  try {
    return parseStat(pid, readFileSync(`/proc/${pid}/stat`, 'utf8'))
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ESRCH' || code === 'EACCES') return null // gone, or not ours
    throw error
  }
}

export function processes(): Proc[] {
  let entries: string[]
  try {
    entries = readdirSync('/proc')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [] // no /proc: not Linux
    throw error
  }
  const found: Proc[] = []
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue
    const proc = readProc(Number(entry))
    if (proc) found.push(proc)
  }
  return found
}

// The foreground process group of the shell's terminal (the agent), when it is not the shell's.
export function foregroundGroup(shellPid: number): number | null {
  const proc = readProc(shellPid)
  return proc && proc.tpgid > 0 && proc.tpgid !== shellPid ? proc.tpgid : null
}

export interface ReapDeps {
  readonly list: () => readonly Proc[]
  readonly kill: (pid: number, signal: NodeJS.Signals) => void
}

const realDeps: ReapDeps = {
  list: processes,
  kill: (pid, signal) => process.kill(pid, signal),
}

const pending = new Set<Promise<void>>()

// To a process, or to a process group as a negative number. One that ended meanwhile is no error,
// and one of another user's (a `sudo` left running) is logged and left.
export function send(kill: ReapDeps['kill'], target: number, signal: NodeJS.Signals): void {
  try {
    kill(target, signal)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EPERM') log.warn('a process could not be signalled', { pid: target, signal })
    else if (code !== 'ESRCH') throw error
  }
}

// SIGHUP to a process, or to a process group as a negative number.
export function hup(target: number): void {
  send(realDeps.kill, target, 'SIGHUP')
}

// Work a quit waits for, from the call itself.
export function heldUntil(done: Promise<void>): Promise<void> {
  pending.add(done)
  void done.then(() => pending.delete(done))
  return done
}

export interface Survivor {
  readonly pid: number
  readonly state: string
}

// Resolves once nothing is left, or once SIGKILL has gone to what was left. `left` is asked again
// before each signal, so none goes to a process that ended meanwhile.
export function endSurvivors(
  session: number,
  left: () => readonly Survivor[] | Promise<readonly Survivor[]>,
  kill: ReapDeps['kill'] = realDeps.kill,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let waited = 0
    let termed = false
    const act = (survivors: readonly Survivor[]) => {
      if (survivors.length === 0) return resolve()
      if (!termed && waited >= TERM_AFTER_MS) {
        termed = true
        for (const p of survivors) {
          log.warn('a process outlived its terminal’s hang-up: SIGCONT and SIGTERM', {
            pid: p.pid,
            session,
            state: p.state,
            signal: 'SIGTERM',
          })
          send(kill, p.pid, 'SIGCONT')
          send(kill, p.pid, 'SIGTERM')
        }
      } else if (waited >= TERM_AFTER_MS + KILL_AFTER_MS) {
        for (const p of survivors) {
          log.warn('a process outlived SIGTERM after its terminal’s hang-up: SIGKILL', {
            pid: p.pid,
            session,
            state: p.state,
            signal: 'SIGKILL',
          })
          send(kill, p.pid, 'SIGKILL')
        }
        return resolve()
      }
      waited += POLL_MS
      setTimeout(tick, POLL_MS)
    }
    const tick = () => {
      const survivors = left()
      if (survivors instanceof Promise) survivors.then(act).catch(reject)
      else act(survivors)
    }
    setTimeout(tick, POLL_MS)
  })
}

export function reapSession(sid: number, deps: ReapDeps = realDeps): Promise<void> {
  const left = () => deps.list().filter((p) => p.sid === sid && p.state !== 'Z')
  return heldUntil(endSurvivors(sid, left, deps.kill))
}

export function reaping(): boolean {
  return pending.size > 0
}

export async function allReaped(): Promise<void> {
  await Promise.all([...pending])
}
