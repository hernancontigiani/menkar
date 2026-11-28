// A container stage: its own throwaway container from a stock image, started here and removed when
// its script ends. The image's digest is recorded, so "the image changed" can be told from "the
// package changed".
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { digestOf, owner, stageScript } from './host.mjs'

/**
 * @param {import('./stages.mjs').Context} ctx
 * @param {{ stage: string, image: string, env: Record<string, string> }} options
 */
export function runContainerStage(ctx, { stage, image, env }) {
  ctx.exec({ command: 'docker', args: ['pull', '-q', image] })
  ctx.recordHost({ stage, image, digest: digestOf(ctx.exec, image) })
  const work = mkdtempSync(join(tmpdir(), `menkar-release-check-${stage}-`))
  chmodSync(work, 0o777)
  try {
    const vars = {
      ...env,
      RC_VM: '0',
      RC_SUDO: '',
      RC_AS_USER: 'tester',
      RC_PACKAGES: '/rc/packages',
      RC_WORK: '/rc/work',
      RC_OWNER: owner(),
    }
    const result = ctx.exec({
      command: 'docker',
      args: [
        'run',
        '--rm',
        '-i',
        // Chromium's zygote starts even for --version, and dies under the default seccomp profile;
        // which libraries resolve does not depend on it.
        '--security-opt',
        'seccomp=unconfined',
        '-v',
        `${ctx.packages}:/rc/packages:ro`,
        '-v',
        `${work}:/rc/work`,
        ...Object.entries(vars).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
        image,
        'bash',
        '-s',
      ],
      input: stageScript(stage),
    })
    ctx.evidence.write(`logs/${stage}.log`, `${result.stdout}\n--- stderr\n${result.stderr}`)
    ctx.recordChecks(result.stdout)
    const logs = join(work, 'logs')
    if (existsSync(logs))
      for (const name of readdirSync(logs))
        if (statSync(join(logs, name)).isFile())
          ctx.evidence.copy(join(logs, name), `logs/${stage}/${name}`)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
