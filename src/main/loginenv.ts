import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { log } from '../core/log'
import { loginScript, readEnvironment } from '../core/loginenv'

// Runs the user's shell once as a login and interactive shell, as a terminal would, and gives back
// its environment; null when it could not be read in `waitMs`, with the reason in the log. Its input
// is closed, so a startup file that asks for something gets nothing.
export function readLoginEnvironment(
  shell: string,
  waitMs: number,
): Promise<Record<string, string> | null> {
  const marker = `menkar-env-${randomUUID()}`
  return new Promise((resolve) => {
    let output = ''
    let done = false
    const finish = (env: Record<string, string> | null, why?: Record<string, unknown>) => {
      if (done) return
      done = true
      clearTimeout(timer)
      if (env === null) log.warn('the login shell’s environment was not read', { shell, ...why })
      resolve(env)
    }
    // A group of its own, so what its startup files left running goes with it.
    const child = spawn(shell, ['-l', '-i', '-c', loginScript(marker)], {
      stdio: ['ignore', 'pipe', 'ignore'],
      detached: true,
    })
    const timer = setTimeout(() => {
      finish(null, { waitedMs: waitMs })
      if (child.pid !== undefined && child.exitCode === null) {
        try {
          process.kill(-child.pid, 'SIGKILL')
        } catch (error) {
          log.info('the login shell ended as it was given up', { shell, error })
        }
      }
    }, waitMs)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      output += chunk
      const env = readEnvironment(output, marker)
      if (env !== null) finish(env)
    })
    child.on('error', (error) => finish(null, { error }))
    child.on('close', (code, signal) =>
      finish(readEnvironment(output, marker), { exitCode: code, signal }),
    )
  })
}
