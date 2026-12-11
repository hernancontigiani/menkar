import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// Whether a process still runs: one that ended and waits for its parent to notice is gone.
export function processAlive(pid: number): boolean {
  if (process.platform === 'darwin') {
    try {
      const state = execFileSync('/bin/ps', ['-o', 'stat=', '-p', String(pid)], {
        encoding: 'utf8',
      }).trim()
      return state !== '' && !state.startsWith('Z')
    } catch (error) {
      // ps ends with 1 when no process has the pid.
      if ((error as { status?: unknown }).status === 1) return false
      throw error
    }
  }
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    return stat.slice(stat.lastIndexOf(')') + 2)[0] !== 'Z'
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ESRCH') return false
    throw error
  }
}
