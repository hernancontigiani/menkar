// Each stage of the release check, by name. A host stage runs its shell script on the throwaway
// host; a container stage starts its own container; the rest run here.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runContainerStage } from './containers.mjs'
import { sandboxedStage, shotsStage, smokeStage } from './playwright.mjs'
import { readProcs, sandboxProblems } from './sandbox.mjs'
import { verifyStage } from './verify.mjs'

export const DEPENDS_IMAGE = 'ubuntu:24.04'
export const RPM_IMAGE = 'fedora:latest'

/**
 * @typedef {'pass' | 'fail' | 'skipped'} Status
 * @typedef {{
 *   exec: import('./exec.mjs').Exec,
 *   env: Record<string, string | undefined>,
 *   now: () => Date,
 *   log: (line: string) => void,
 *   mode: 'release' | 'rehearsal' | 'local',
 *   tag: string | undefined,
 *   packages: string,
 *   deb: string | undefined,
 *   rpm: string | undefined,
 *   out: string,
 *   evidence: ReturnType<typeof import('./evidence.mjs').evidenceWriter>,
 *   record: (id: string, status: Status, detail?: string) => void,
 *   recordChecks: (stdout: string) => void,
 *   addPackage: (pkg: { file: string, sha256: string, version: string }) => void,
 *   recordHost: (host: { stage: string, image: string, digest: string }) => void,
 *   host: () => import('./host.mjs').Host,
 *   debVersion: () => string,
 * }} Context
 */

/**
 * @param {Context} ctx
 * @param {string} name
 * @param {Record<string, string>} [env]
 */
export function runHostScript(ctx, name, env = {}) {
  const result = ctx.host().run(name, env)
  ctx.evidence.write(`logs/${name}.log`, `${result.stdout}\n--- stderr\n${result.stderr}`)
  ctx.recordChecks(result.stdout)
  return result
}

/** @param {Context} ctx */
const debEnv = (ctx) => ({ RC_DEB: ctx.deb ?? '', RC_VERSION: ctx.debVersion() })

/** @param {Context} ctx */
function startStage(ctx) {
  runHostScript(ctx, 'start')
  const work = ctx.host().work
  const { noSandbox, seccomp } = sandboxProblems(readProcs(join(work, 'procs')))
  ctx.record(
    'start.no-no-sandbox',
    noSandbox.length === 0 ? 'pass' : 'fail',
    noSandbox.join('; ') || 'no process carries --no-sandbox',
  )
  ctx.record(
    'start.seccomp',
    seccomp.length === 0 ? 'pass' : 'fail',
    seccomp.join('; ') || 'every renderer has Seccomp: 2',
  )
  for (const name of ['first-start.png', 'after-sigterm.png']) {
    const shot = join(work, 'shots', name)
    if (existsSync(shot)) ctx.evidence.copy(shot, `shots/${name}`)
  }
}

/** @param {Context} ctx */
function needs(ctx, /** @type {'deb' | 'rpm'} */ which) {
  if (ctx[which] === undefined) throw new Error(`no .${which} in the packages`)
}

/** @type {Record<string, (ctx: Context) => void | Promise<void>>} */
export const STAGE_RUNS = {
  verify: (ctx) => verifyStage(ctx),
  depends: (ctx) => {
    needs(ctx, 'deb')
    runContainerStage(ctx, { stage: 'depends', image: DEPENDS_IMAGE, env: debEnv(ctx) })
  },
  rpm: (ctx) => {
    needs(ctx, 'rpm')
    runContainerStage(ctx, {
      stage: 'rpm',
      image: RPM_IMAGE,
      env: { RC_RPM: ctx.rpm ?? '', RC_VERSION: ctx.debVersion() },
    })
  },
  deb: (ctx) => {
    needs(ctx, 'deb')
    runHostScript(ctx, 'deb', debEnv(ctx))
  },
  start: (ctx) => startStage(ctx),
  sandboxed: (ctx) => sandboxedStage(ctx),
  smoke: (ctx) => smokeStage(ctx),
  shots: (ctx) => shotsStage(ctx),
  remove: (ctx) => {
    runHostScript(ctx, 'remove')
  },
}
