// Whether a started Menkar runs inside Chromium's sandbox, judged from each process's
// /proc/<pid>/cmdline and status: no process may carry --no-sandbox, and a renderer's seccomp filter
// must be on (Seccomp: 2), so the sandbox is shown present, not only a flag absent.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * @typedef {{ pid: string, cmdline: string[], status: string }} Proc
 * @param {string} dir holding `<pid>.cmdline` (NUL-separated) and `<pid>.status`
 * @returns {Proc[]}
 */
export function readProcs(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => name.endsWith('.cmdline'))
    .map((name) => {
      const pid = name.slice(0, -'.cmdline'.length)
      const status = join(dir, `${pid}.status`)
      return {
        pid,
        // Chromium's children rewrite their command line as one space-separated string.
        cmdline: readFileSync(join(dir, name), 'utf8').split(/[\0 ]/).filter(Boolean),
        status: existsSync(status) ? readFileSync(status, 'utf8') : '',
      }
    })
}

/** @param {Proc} proc */
const kind = (proc) =>
  proc.cmdline.find((arg) => arg.startsWith('--type='))?.slice('--type='.length) ?? 'main'

/**
 * @param {Proc[]} procs
 * @returns {{ noSandbox: string[], seccomp: string[] }} what is wrong, each naming its process
 */
export function sandboxProblems(procs) {
  const noSandbox = procs
    .filter((proc) => proc.cmdline.includes('--no-sandbox'))
    .map((proc) => `pid ${proc.pid} (${kind(proc)}) runs with --no-sandbox`)
  if (procs.length === 0) noSandbox.push('no Menkar process was recorded')
  const renderers = procs.filter((proc) => kind(proc) === 'renderer')
  const seccomp = renderers
    .filter((proc) => /^Seccomp:\s*(\d+)$/m.exec(proc.status)?.[1] !== '2')
    .map(
      (proc) =>
        `pid ${proc.pid} (renderer) has Seccomp: ${/^Seccomp:\s*(\d+)$/m.exec(proc.status)?.[1] ?? '?'}`,
    )
  if (renderers.length === 0) seccomp.push('no renderer process was recorded')
  return { noSandbox, seccomp }
}
