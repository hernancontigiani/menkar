// The release check's machine half: a folder of packages (never a tag to download, so no token)
// checked, installed on a throwaway host, started, smoked, photographed and removed, with every
// result written to an evidence folder a release-reviewer reads.
//
//   release:check --packages <dir> (--tag vX.Y.Z | --rehearsal <sha> | --local) [--out <dir>] [--only <stage,…>]
//   release:check --repository (--tag vX.Y.Z | --published) [--out <dir>]
//   release:check --bind <evidence-dir> --probes <probes-dir> --sums <SHA256SUMS>
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { bind } from './release-check/bind.mjs'
import { HOST_STAGES, STAGES, settle } from './release-check/checks.mjs'
import { evidenceWriter } from './release-check/evidence.mjs'
import { exec as realExec } from './release-check/exec.mjs'
import { assertThrowawayHost, openHost, parseChecks } from './release-check/host.mjs'
import { indexMarkdown } from './release-check/shots.mjs'
import { STAGE_RUNS } from './release-check/stages.mjs'
import { findPackages } from './release-check/verify.mjs'

const USAGE =
  'usage: release:check --packages <dir> (--tag vX.Y.Z | --rehearsal <sha> | --local) ' +
  '[--out <dir>] [--only <stage,…>]\n' +
  '       release:check --repository (--tag vX.Y.Z | --published) [--out <dir>]\n' +
  '       release:check --bind <evidence-dir> --probes <probes-dir> --sums <SHA256SUMS>'

class UsageError extends Error {}

/**
 * @param {string[]} argv
 * @returns {Record<string, string | true>}
 */
function parseArgs(argv) {
  /** @type {Record<string, string | true>} */
  const options = {}
  const flags = new Set(['--local', '--repository', '--published'])
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i] ?? ''
    if (!name.startsWith('--')) throw new UsageError(`unexpected argument ${name}`)
    if (flags.has(name)) options[name.slice(2)] = true
    else {
      const value = argv[++i]
      if (value === undefined || value.startsWith('--'))
        throw new UsageError(`${name} needs a value`)
      options[name.slice(2)] = value
    }
  }
  return options
}

/** @param {string} value */
const tagOf = (value) => {
  if (!/^v\d+\.\d+\.\d+$/.test(value)) throw new UsageError(`--tag ${value} is not vX.Y.Z`)
  return value
}

/**
 * @typedef {{
 *   exec: import('./release-check/exec.mjs').Exec,
 *   env: Record<string, string | undefined>,
 *   now: () => Date,
 *   log: (line: string) => void,
 * }} Deps
 * @param {string[]} argv
 * @param {Deps} deps
 * @returns {Promise<number>} the exit code
 */
export async function run(argv, deps) {
  const options = parseArgs(argv)
  if (typeof options.bind === 'string') return bindRun(options, deps)
  if (options.repository === true) {
    const { latestPublished, repositoryRun } = await import('./release-check/repo.mjs')
    const published = options.published === true
    if (published === (typeof options.tag === 'string'))
      throw new UsageError('--repository needs one of --tag, --published')
    const tag = typeof options.tag === 'string' ? tagOf(options.tag) : latestPublished(deps.exec)
    const name = published ? 'documented-install' : `repo-${tag}`
    const out = resolve(typeof options.out === 'string' ? options.out : `release-check/${name}`)
    return repositoryRun({ ...deps, tag, out, published })
  }
  if (options.published === true) throw new UsageError('--published goes with --repository')
  const packages = options.packages
  if (typeof packages !== 'string') throw new UsageError('--packages is required')
  const modes = [options.tag, options.rehearsal, options.local].filter((v) => v !== undefined)
  if (modes.length !== 1)
    throw new UsageError('give exactly one of --tag, --rehearsal <sha>, --local')
  /** @type {import('./release-check/checks.mjs').Summary['mode']} */
  const mode =
    typeof options.tag === 'string' ? 'release' : options.local === true ? 'local' : 'rehearsal'
  const tag = typeof options.tag === 'string' ? tagOf(options.tag) : undefined
  const rehearsalOf = typeof options.rehearsal === 'string' ? options.rehearsal : undefined
  const name = tag ?? (rehearsalOf ? `rehearsal-${rehearsalOf.slice(0, 8)}` : 'local')
  const out = resolve(typeof options.out === 'string' ? options.out : join('release-check', name))
  const only =
    typeof options.only === 'string' ? new Set(options.only.split(',').filter(Boolean)) : null
  for (const stage of only ?? [])
    if (!STAGES.includes(/** @type {never} */ (stage))) throw new UsageError(`no stage ${stage}`)
  const stages = STAGES.filter((stage) => only === null || only.has(stage))

  const evidence = evidenceWriter(out)
  /** @type {import('./release-check/checks.mjs').Summary} */
  const summary = {
    mode,
    ...(tag !== undefined ? { tag } : {}),
    ...(rehearsalOf !== undefined ? { rehearsalOf } : {}),
    packages: [],
    hosts: [],
    runner: { imageOS: deps.env.ImageOS ?? '', imageVersion: deps.env.ImageVersion ?? '' },
    startedAt: deps.now().toISOString(),
    checks: [],
  }

  // Before any host stage runs a command: a release or a rehearsal installs only on a hosted runner
  // that does not have Menkar.
  const local = mode === 'local'
  if (!local && stages.some((stage) => HOST_STAGES.has(stage))) assertThrowawayHost(deps)

  const found = findPackages(packages)
  /** @type {import('./release-check/host.mjs').Host | undefined} */
  let host
  /** @type {import('./release-check/stages.mjs').Context} */
  const ctx = {
    ...deps,
    mode,
    tag,
    packages: resolve(packages),
    deb: found.deb,
    rpm: found.rpm,
    out,
    evidence,
    record: (id, status, detail = '') => {
      const stage = id.split('.')[0] ?? ''
      summary.checks.push({ id, stage, status, detail })
      deps.log(`${status === 'pass' ? '✓' : status === 'skipped' ? '-' : '✗'} ${id} ${detail}`)
    },
    recordChecks: (stdout) => {
      for (const check of parseChecks(stdout)) ctx.record(check.id, check.status, check.detail)
    },
    addPackage: (pkg) => summary.packages.push(pkg),
    recordHost: (entry) => summary.hosts.push(entry),
    host: () => {
      if (host === undefined) {
        host = openHost({ local, packages, ...deps, recordHost: ctx.recordHost })
        const setup = host.run('setup')
        if (setup.status !== 0) throw new Error(`the host's setup failed: ${setup.stderr.trim()}`)
      }
      return host
    },
    debVersion: () => {
      if (found.deb === undefined) return ''
      return deps
        .exec({
          command: 'dpkg-deb',
          args: ['-f', join(packages, found.deb), 'Version'],
        })
        .stdout.trim()
    },
  }

  try {
    for (const stage of stages) {
      deps.log(`▶ ${stage}`)
      try {
        await STAGE_RUNS[stage](ctx)
      } catch (error) {
        // A stage that dies leaves its checks unprinted; settle() reads them as "did not run".
        deps.log(`✗ stage ${stage} stopped: ${error instanceof Error ? error.message : error}`)
        evidence.write(
          `logs/${stage}-error.log`,
          `${error instanceof Error ? error.stack : error}\n`,
        )
      }
    }
  } finally {
    if (host !== undefined) {
      copyLogs(host.work, evidence)
      host.close()
    }
  }

  const settled = settle(summary)
  evidence.write('summary.json', `${JSON.stringify(settled.summary, null, 2)}\n`)
  evidence.write('summary.md', settled.markdown)
  evidence.write('index.md', indexMarkdown())
  deps.log(`${settled.code === 0 ? 'PASS' : 'FAIL'}: ${relative(process.cwd(), out)}/summary.md`)
  return settled.code
}

/**
 * The host's logs folder into the evidence's `logs/`, each file through the evidence writer.
 * @param {string} work
 * @param {ReturnType<typeof evidenceWriter>} evidence
 */
function copyLogs(work, evidence) {
  const logs = join(work, 'logs')
  if (!existsSync(logs)) return
  for (const name of readdirSync(logs, { recursive: true })) {
    const path = join(logs, String(name))
    if (statSync(path).isFile()) evidence.copy(path, `logs/${name}`)
  }
}

/**
 * @param {Record<string, string | true>} options
 * @param {Deps} deps
 */
function bindRun(options, deps) {
  const { bind: evidenceDir, probes, sums } = options
  if (typeof evidenceDir !== 'string' || typeof probes !== 'string' || typeof sums !== 'string')
    throw new UsageError('--bind needs --probes and --sums')
  const summary = JSON.parse(readFileSync(join(evidenceDir, 'summary.json'), 'utf8'))
  const probesJson = JSON.parse(readFileSync(join(probes, 'probes.json'), 'utf8'))
  const findings = bind(summary, probesJson, readFileSync(sums, 'utf8'))
  for (const finding of findings)
    deps.log(`${finding.blocking ? 'BLOCKING' : 'finding'}: ${finding.text}`)
  if (findings.length === 0) deps.log('bound: the evidence and the probes are about this draft')
  return findings.some((finding) => finding.blocking) ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  run(process.argv.slice(2), {
    exec: realExec,
    env: process.env,
    now: () => new Date(),
    log: (line) => console.log(line),
  }).then(
    (code) => process.exit(code),
    (error) => {
      if (error instanceof UsageError) {
        console.error(`release:check: ${error.message}\n${USAGE}`)
        process.exit(2)
      }
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    },
  )
}
