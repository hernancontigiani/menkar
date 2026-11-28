// Every command the release check runs goes through one runner, so a test can record the commands
// instead of running them.
import { spawnSync } from 'node:child_process'

/**
 * @typedef {{
 *   command: string,
 *   args: string[],
 *   input?: string,
 *   env?: Record<string, string | undefined>,
 *   cwd?: string,
 *   timeoutMs?: number,
 * }} Call
 * @typedef {{ status: number, stdout: string, stderr: string }} Result
 * @typedef {(call: Call) => Result} Exec
 */

/** @type {Exec} */
export function exec(call) {
  const ran = spawnSync(call.command, call.args, {
    input: call.input,
    env: call.env ?? process.env,
    cwd: call.cwd,
    timeout: call.timeoutMs,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024,
  })
  if (ran.error !== undefined) {
    // A command that could not start (absent, timed out) reads as a failed one, with why.
    return { status: 127, stdout: ran.stdout ?? '', stderr: `${ran.stderr ?? ''}\n${ran.error}` }
  }
  return { status: ran.status ?? 1, stdout: ran.stdout, stderr: ran.stderr }
}
