// Where a host stage's commands run. A host stage installs Menkar on the machine it runs on and then
// removes it, so it runs only on a throwaway machine: a GitHub-hosted runner that does not have
// Menkar, or, in local mode, a dev container this script starts and removes. Every host stage is a
// shell script, run as is on the runner and through `docker exec` in the dev container, so both run
// the same commands.
import { chmodSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SH = fileURLToPath(new URL('./sh/', import.meta.url))

export const DEV_IMAGE = 'ubuntu:24.04'
const DEV_USER = 'tester'

/**
 * Throws unless this machine is a GitHub-hosted runner without Menkar installed.
 * @param {{ env: Record<string, string | undefined>, exec: import('./exec.mjs').Exec }} deps
 */
export function assertThrowawayHost({ env, exec }) {
  if (env.GITHUB_ACTIONS !== 'true' || env.RUNNER_ENVIRONMENT !== 'github-hosted')
    throw new Error(
      'release:check: this is not a GitHub-hosted runner; a host stage installs and removes ' +
        'Menkar, so outside one use --local (a dev container)',
    )
  if (exec({ command: 'dpkg', args: ['-s', 'menkar'] }).status === 0)
    throw new Error('release:check: Menkar is already installed here; a host stage would remove it')
}

/** @param {string} name */
const script = (name) => readFileSync(join(SH, `${name}.sh`), 'utf8')

/** The shared helpers, then the stage: one text fed to `bash -s`. */
export const stageScript = (/** @type {string} */ name) => `${script('lib')}\n${script(name)}`

/**
 * @typedef {{ status: number, stdout: string, stderr: string }} Result
 * @typedef {{
 *   run: (stage: string, env?: Record<string, string>) => Result,
 *   work: string,
 *   close: () => void,
 * }} Host
 * @param {{
 *   local: boolean,
 *   packages: string,
 *   env: Record<string, string | undefined>,
 *   exec: import('./exec.mjs').Exec,
 *   recordHost: (host: { stage: string, image: string, digest: string }) => void,
 *   log: (line: string) => void,
 * }} options
 * @returns {Host}
 */
export function openHost({ local, packages, env, exec, recordHost, log }) {
  const work = mkdtempSync(join(tmpdir(), 'menkar-release-check-'))
  // The dev container's user writes here too.
  chmodSync(work, 0o777)
  if (!local) {
    return {
      work,
      run: (stage, extra = {}) =>
        exec({
          command: 'bash',
          args: ['-s'],
          input: stageScript(stage),
          env: {
            ...env,
            ...extra,
            RC_VM: '1',
            RC_SUDO: 'sudo',
            RC_AS_USER: '',
            RC_PACKAGES: resolve(packages),
            RC_WORK: work,
          },
        }),
      close: () => rmSync(work, { recursive: true, force: true }),
    }
  }
  /** @type {string | undefined} */
  let container
  const start = () => {
    exec({ command: 'docker', args: ['pull', '-q', DEV_IMAGE] })
    const started = exec({
      command: 'docker',
      args: [
        'run',
        '-d',
        '--rm',
        // The only setting under which a container's start was sandboxed: user namespaces open,
        // as on a Fedora-like host.
        '--security-opt',
        'seccomp=unconfined',
        '-v',
        `${resolve(packages)}:/rc/packages:ro`,
        '-v',
        `${work}:/rc/work`,
        DEV_IMAGE,
        'sleep',
        'infinity',
      ],
    })
    container = started.stdout.trim()
    if (started.status !== 0 || container === '')
      throw new Error(`release:check: the dev container did not start: ${started.stderr.trim()}`)
    recordHost({ stage: 'dev container', image: DEV_IMAGE, digest: digestOf(exec, DEV_IMAGE) })
    log(`dev container ${container.slice(0, 12)} (${DEV_IMAGE})`)
    return container
  }
  return {
    work,
    run: (stage, extra = {}) => {
      const id = container ?? start()
      const vars = {
        ...extra,
        RC_VM: '0',
        RC_SUDO: '',
        RC_AS_USER: DEV_USER,
        RC_PACKAGES: '/rc/packages',
        RC_WORK: '/rc/work',
        RC_OWNER: owner(),
      }
      return exec({
        command: 'docker',
        args: [
          'exec',
          '-i',
          ...Object.entries(vars).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
          id,
          'bash',
          '-s',
        ],
        input: stageScript(stage),
      })
    },
    close: () => {
      if (container !== undefined) exec({ command: 'docker', args: ['rm', '-f', container] })
      rmSync(work, { recursive: true, force: true })
    },
  }
}

/**
 * @param {import('./exec.mjs').Exec} exec
 * @param {string} image
 */
export function digestOf(exec, image) {
  const inspected = exec({
    command: 'docker',
    args: ['image', 'inspect', '--format', '{{index .RepoDigests 0}}', image],
  })
  return inspected.status === 0 ? inspected.stdout.trim() : 'unknown'
}

/**
 * The checks a stage's script printed, one `RC-CHECK<TAB>id<TAB>status<TAB>detail` line each.
 * @param {string} stdout
 * @returns {{ id: string, status: 'pass' | 'fail' | 'skipped', detail: string }[]}
 */
export function parseChecks(stdout) {
  /** @type {{ id: string, status: 'pass' | 'fail' | 'skipped', detail: string }[]} */
  const checks = []
  for (const line of stdout.split('\n')) {
    const [tag, id, status, ...detail] = line.split('\t')
    if (tag !== 'RC-CHECK' || id === undefined) continue
    if (status !== 'pass' && status !== 'fail' && status !== 'skipped') continue
    checks.push({ id, status, detail: detail.join(' ').trim() })
  }
  return checks
}

/** Who owns what a container's root writes into a folder of ours: us, once its script ends. */
export const owner = () =>
  typeof process.getuid === 'function' && typeof process.getgid === 'function'
    ? `${process.getuid()}:${process.getgid()}`
    : ''
