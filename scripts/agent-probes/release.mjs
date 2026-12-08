// The release check's agents' half: the agent probes on the release's own .deb, each from an export of
// the tag (never the shared tree's HEAD), each in its own throwaway homes. It never installs. Every
// release's set needs no login and runs on GitHub; a run that spends the human's plan needs the login
// on their own machine, and their approval.
// Only the files each probe declares as its results reach the release folder.
//
//   release:probes <tag> [--packages <dir> [--ref <ref>]] [--out <dir>]
//   release:probes <tag> --cursor --approved-by-human
//   release:probes <tag> --real-model codex --approved-by-human
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { evidenceWriter } from '../release-check/evidence.mjs'
import { exec as realExec } from '../release-check/exec.mjs'

const REPO = fileURLToPath(new URL('../..', import.meta.url))

/**
 * The probes each run takes. `results`: the lib that exports RESULT_FILES, relative to the tree.
 * @typedef {{
 *   agent: string,
 *   id: string,
 *   version: string[],
 *   command: (exe: string) => { command: string, args: string[] },
 *   results: string,
 *   run: string,
 * }} Probe
 */

/** @param {string} script */
const claudeProbe = (script) => ({
  agent: 'claude',
  id: script,
  version: ['claude', '--version'],
  command: () => ({
    command: 'node',
    args: ['--experimental-strip-types', `scripts/agent-probes/claude/${script}.mjs`],
  }),
  results: 'scripts/agent-probes/claude/lib.mjs',
  run: `menkar-probe-claude-${script}-`,
})

/**
 * @param {string} agent
 * @param {string[]} specs
 * @returns {Probe}
 */
const specProbe = (agent, specs) => ({
  agent,
  id: specs.join('+'),
  version: [agent === 'cursor' ? 'cursor-agent' : agent, '--version'],
  command: (exe) => ({
    command: 'xvfb-run',
    args: [
      '-a',
      'env',
      'MENKAR_E2E_XVFB=1',
      `MENKAR_E2E_EXECUTABLE=${exe}`,
      'npx',
      'playwright',
      'test',
      '-c',
      `scripts/agent-probes/${agent}/playwright.config.ts`,
      ...specs,
    ],
  }),
  results: `scripts/agent-probes/${agent}/lib.ts`,
  run: `menkar-probe-${agent}-`,
})

/** The every-release set: Menkar's side of each agent, on stand-ins, no login. */
export const EVERY_RELEASE = [
  claudeProbe('permission'),
  claudeProbe('prompt-hook'),
  specProbe('opencode', ['alone', 'worker', 'usage']),
  specProbe('codex', ['worker', 'orchestrator']),
]

/** Runs that spend the human's own plan: each asked for, per run. */
export const PAID = {
  cursor: {
    probe: specProbe('cursor', ['worker']),
    plan: "the human's own Cursor plan (its requests are real ones)",
  },
  'real-model codex': {
    probe: specProbe('codex', ['real-model']),
    plan: "the human's own OpenAI account, through a copy of their Codex login",
  },
}

class UsageError extends Error {}

/**
 * Exit 2 before any agent starts unless the run was approved. The flag stops an accident; the
 * approval itself is the human's, relayed by the orchestrator.
 * @param {string[]} argv
 * @returns {string | null} the refusal, or null
 */
export function paidRefusal(argv) {
  const which = argv.includes('--cursor')
    ? 'cursor'
    : argv[argv.indexOf('--real-model') + 1] === 'codex' && argv.includes('--real-model')
      ? 'real-model codex'
      : null
  if (which === null || argv.includes('--approved-by-human')) return null
  const { probe, plan } = PAID[which]
  return (
    `release:probes: the ${probe.agent} probe "${probe.id}" spends ${plan}. ` +
    'Run it only after the orchestrator relays the human’s approval of this very run, and then ' +
    'add --approved-by-human.'
  )
}

/**
 * @typedef {{
 *   exec: import('../release-check/exec.mjs').Exec,
 *   env: Record<string, string | undefined>,
 *   log: (line: string) => void,
 * }} Deps
 * @param {string[]} argv
 * @param {Deps} deps
 * @returns {Promise<number>}
 */
export async function run(argv, deps) {
  const refusal = paidRefusal(argv)
  if (refusal !== null) {
    deps.log(refusal)
    return 2
  }
  const tag = argv[0]
  if (tag === undefined || !/^v\d+\.\d+\.\d+$/.test(tag))
    throw new UsageError('give the tag, vX.Y.Z')
  const option = (/** @type {string} */ name) => {
    const at = argv.indexOf(name)
    return at < 0 ? undefined : argv[at + 1]
  }
  const packagesDir = option('--packages')
  const paid = argv.includes('--cursor')
    ? PAID.cursor
    : argv.includes('--real-model')
      ? PAID['real-model codex']
      : undefined
  const probes = paid === undefined ? EVERY_RELEASE : [paid.probe]

  // Under /tmp itself, short: Electron's single-instance socket fails on a long path. Every probe's
  // TMPDIR is inside it, so a copied login an app left behind goes with it in the finally.
  const tmp = mkdtempSync('/tmp/menkar-release-probes-')
  try {
    // 1. The tag's own tree, with its dependencies.
    const tree = join(tmp, 'tree')
    mkdirSync(tree)
    const ref = packagesDir !== undefined ? (option('--ref') ?? 'HEAD') : tag
    must(
      deps.exec({
        command: 'bash',
        args: ['-c', 'git -C "$1" archive "$2" | tar -x -C "$3"', 'export', REPO, ref, tree],
      }),
      `git archive ${ref}`,
    )
    must(
      deps.exec({ command: 'npm', args: ['ci', '--no-audit', '--no-fund'], cwd: tree }),
      'npm ci',
    )

    // 2. The draft's .deb, checked against its SHA256SUMS, extracted.
    const pkgs = packagesDir !== undefined ? resolve(packagesDir) : join(tmp, 'pkgs')
    if (packagesDir === undefined)
      must(
        deps.exec({
          command: 'gh',
          args: [
            'release',
            'download',
            tag,
            '--repo',
            deps.env.MENKAR_RELEASE_REPO ?? 'hernancontigiani/menkar',
            '--pattern',
            'menkar_*_amd64.deb',
            '--pattern',
            'SHA256SUMS',
            '--dir',
            pkgs,
          ],
        }),
        `gh release download ${tag}`,
      )
    const deb = readdirSync(pkgs).find((name) => /^menkar_.+_amd64\.deb$/.test(name))
    if (deb === undefined) throw new Error(`no menkar .deb in ${pkgs}`)
    must(
      deps.exec({
        command: 'sha256sum',
        args: ['--check', '--strict', '--ignore-missing', 'SHA256SUMS'],
        cwd: pkgs,
      }),
      'sha256sum --check',
    )
    const sha256 = createHash('sha256')
      .update(readFileSync(join(pkgs, deb)))
      .digest('hex')
    const version = deps
      .exec({ command: 'dpkg-deb', args: ['-f', join(pkgs, deb), 'Version'] })
      .stdout.trim()
    const extracted = join(tmp, 'pkg')
    must(
      deps.exec({ command: 'dpkg-deb', args: ['-x', join(pkgs, deb), extracted] }),
      'dpkg-deb -x',
    )
    const exe = join(extracted, 'opt', 'Menkar', 'menkar')

    // 3. Each probe, its agent's version beside its result.
    const out = resolve(
      option('--out') ??
        join(deps.env.MENKAR_FILES ?? REPO, `release-${tag}-${sha256.slice(0, 8)}`, 'probes'),
    )
    const evidence = evidenceWriter(out, [
      'probes.json',
      'claude/',
      'opencode/',
      'codex/',
      'cursor/',
    ])
    const runs = join(tmp, 'runs')
    mkdirSync(runs)
    /** @type {{ agent: string, version: string, id: string, status: string }[]} */
    const results = []
    for (const probe of probes) {
      const agentVersion = deps
        .exec({ command: probe.version[0] ?? '', args: probe.version.slice(1) })
        .stdout.trim()
      if (
        probe.agent === 'codex' &&
        !existsSync(join(tree, 'scripts/agent-probes/codex/playwright.config.ts'))
      ) {
        results.push({
          agent: probe.agent,
          version: agentVersion,
          id: probe.id,
          status: 'not ported',
        })
        deps.log(`- ${probe.agent} ${probe.id}: not in this tag's tree`)
        continue
      }
      const own = mkdtempSync(join(runs, `${probe.agent}-`))
      /** @type {Record<string, string>} */
      const extra = {}
      /** @type {{ home: string, check(): string, remove(): void } | undefined} */
      let login
      if (probe.id === 'real-model') {
        const { copyCodexLogin } = await import(
          pathToFileURL(join(tree, 'scripts/agent-probes/codex/login.ts')).href
        )
        login = copyCodexLogin()
        extra.CODEX_HOME = login?.home ?? ''
      }
      let ran
      try {
        const { command, args } = probe.command(exe)
        ran = deps.exec({
          command,
          args,
          cwd: tree,
          env: { ...deps.env, ...extra, MENKAR_PROBE_ROOT: own, TMPDIR: probeTmp(tmp), CI: '1' },
        })
      } finally {
        if (login !== undefined) {
          if (login.check() === 'refreshed')
            deps.log(
              "Codex refreshed its login during the run: the human's own Codex is now logged out. " +
                'They need to run `codex login`.',
            )
          login.remove()
        }
      }
      const status = ran.status === 0 ? 'pass' : 'fail'
      results.push({ agent: probe.agent, version: agentVersion, id: probe.id, status })
      deps.log(`${status === 'pass' ? '✓' : '✗'} ${probe.agent} ${probe.id} (${agentVersion})`)
      evidence.write(`${probe.agent}/${probe.id}.log`, `${ran.stdout}\n--- stderr\n${ran.stderr}`)
      const declared = await resultFiles(join(tree, probe.results))
      for (const folder of readdirSync(own))
        for (const name of declared) {
          const path = join(own, folder, name)
          if (existsSync(path)) evidence.copy(path, `${probe.agent}/${folder}/${basename(name)}`)
        }
    }
    evidence.write(
      'probes.json',
      `${JSON.stringify({ tag, deb: { file: deb, sha256, version }, probes: results }, null, 2)}\n`,
    )
    deps.log(`probes: ${out}`)
    return results.some((result) => result.status === 'fail') ? 1 : 0
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

/** @param {string} tmp */
function probeTmp(tmp) {
  const dir = join(tmp, 't')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** @param {string} lib */
async function resultFiles(lib) {
  // A .ts lib is read for its list rather than imported: importing it starts its harness.
  const text = readFileSync(lib, 'utf8')
  const list = /export const RESULT_FILES[^=]*=\s*\[([\s\S]*?)\]/.exec(text)?.[1]
  if (list === undefined) throw new Error(`${lib} declares no RESULT_FILES`)
  return [...list.matchAll(/'([^']+)'/g)].map((match) => match[1] ?? '')
}

/**
 * @param {{ status: number, stdout: string, stderr: string }} result
 * @param {string} what
 */
function must(result, what) {
  if (result.status !== 0) throw new Error(`${what} failed: ${result.stderr.trim().slice(-2000)}`)
  return result
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  run(process.argv.slice(2), {
    exec: realExec,
    env: process.env,
    log: (line) => console.log(line),
  }).then(
    (code) => process.exit(code),
    (error) => {
      console.error(`release:probes: ${error instanceof Error ? error.message : error}`)
      process.exit(error instanceof UsageError ? 2 : 1)
    },
  )
}
