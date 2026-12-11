import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, readlinkSync } from 'node:fs'

// The processes of the machine a test runs on, Linux's from /proc and macOS's from ps and lsof.

const MAC = process.platform === 'darwin'

const errno = (error: unknown) => (error as NodeJS.ErrnoException).code

// ps and lsof end with 1 when they find nothing to print; any other failure is one.
function run(command: string, args: readonly string[]): string {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch (error) {
    const { status, stdout } = error as { status?: unknown; stdout?: unknown }
    if (status === 1) return String(stdout ?? '')
    throw error
  }
}

// A process's state letter, as ps shows it (S asleep, T stopped…); null once it ended, also while it
// waits for its parent to notice.
export function processState(pid: number): string | null {
  let state: string
  if (MAC) state = run('/bin/ps', ['-o', 'stat=', '-p', String(pid)]).trim()
  else {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
      state = stat.slice(stat.lastIndexOf(')') + 2)
    } catch (error) {
      if (errno(error) === 'ENOENT' || errno(error) === 'ESRCH') return null
      throw error
    }
  }
  const letter = state[0]
  return letter === undefined || letter === 'Z' ? null : letter
}

export const processAlive = (pid: number): boolean => processState(pid) !== null

export function workingFolder(pid: number): string {
  if (!MAC) return readlinkSync(`/proc/${pid}/cwd`)
  const line = run('/usr/sbin/lsof', ['-a', '-d', 'cwd', '-p', String(pid), '-Fn'])
    .split('\n')
    .find((text) => text.startsWith('n'))
  return line?.slice(1) ?? ''
}

export interface TableRow {
  readonly pid: number
  readonly ppid: number
  // On macOS the command line split at its spaces: ps keeps no mark between arguments.
  readonly argv: readonly string[]
}

export function processTable(): TableRow[] {
  if (MAC)
    return run('/bin/ps', ['-axww', '-o', 'pid=,ppid=,args='])
      .split('\n')
      .flatMap((line) => {
        const found = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)
        return found
          ? [{ pid: Number(found[1]), ppid: Number(found[2]), argv: (found[3] ?? '').split(' ') }]
          : []
      })
  const rows: TableRow[] = []
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue
    try {
      // The command name sits in parentheses and may hold spaces: the fields follow the last one.
      const stat = readFileSync(`/proc/${name}/stat`, 'utf8')
      const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1])
      const argv = readFileSync(`/proc/${name}/cmdline`, 'utf8').split('\0').filter(Boolean)
      rows.push({ pid: Number(name), ppid, argv })
    } catch {
      // a process that ended while listed
    }
  }
  return rows
}
