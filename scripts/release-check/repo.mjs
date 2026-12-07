// Stage repo: a fresh Ubuntu and a fresh Fedora run the install commands of
// docs/packaging.md's "Installing from the repository", taken from that file's fenced blocks, so
// the doc itself is what is tested and a drifted doc fails. It runs after Publish, on the version
// just uploaded, and before a release, on the version already published. Ubuntu runs the optional key check
// first, as a careful reader would, so the fingerprint the doc names is the one gpg prints. The container only gets what a stock
// image lacks and a terminal would answer (sudo, curl, gpg; yes to every prompt); no command of the
// doc is changed.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { settle } from './checks.mjs'
import { evidenceWriter } from './evidence.mjs'
import { digestOf } from './host.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const DOC = fileURLToPath(new URL('../../docs/packaging.md', import.meta.url))
const SECTION = '## Installing from the repository'

// Cloudsmith re-indexes after an upload: the new version may take minutes to be installable.
export const REPO_RETRY_MS = 15 * 60_000
// A version already published is indexed: the wait only rides out a passing network failure.
export const PUBLISHED_RETRY_MS = 2 * 60_000
const RETRY_EVERY_MS = 60_000

export const IMAGES = { deb: 'ubuntu:24.04', rpm: 'fedora:latest' }

const LATEST = 'https://github.com/hernancontigiani/menkar/releases/latest'

/**
 * The tag of the latest published release, from where GitHub's "latest" page redirects: the API
 * without a token shares its small hourly limit with every job on the runner's address.
 * @param {import('./exec.mjs').Exec} exec
 * @returns {string}
 */
export function latestPublished(exec) {
  const ran = exec({
    command: 'curl',
    args: ['-fsSLI', '--retry', '3', '-o', '/dev/null', '-w', '%{url_effective}', LATEST],
  })
  const tag = /\/releases\/tag\/(v\d+\.\d+\.\d+)$/.exec(ran.stdout.trim())?.[1]
  if (ran.status !== 0 || tag === undefined)
    throw new Error(
      `the latest published release could not be read from ${LATEST}, so its documented install was not tried; the new packages were not tested here`,
    )
  return tag
}

/**
 * The commit whose docs/packaging.md is read, `-dirty` when the tree has changes.
 * @param {import('./exec.mjs').Exec} exec
 */
function docsCommit(exec) {
  const ran = exec({
    command: 'git',
    // No tag is matched, so it always prints the whole hash.
    args: ['-C', ROOT, 'describe', '--always', '--dirty', '--abbrev=40', '--exclude=*'],
  })
  return ran.stdout.trim() || 'unknown'
}

// The section's blocks in order: Debian's install, Fedora's, the key check, then the two single
// files from the latest release, which exist only once a release is out.
const BLOCKS = ['deb', 'rpm', 'keyCheck', 'debFile', 'rpmFile']

/**
 * The section's five blocks, byte for byte, and the fingerprint the doc says `gpg` prints.
 * @param {string} doc
 * @returns {{ deb: string, rpm: string, keyCheck: string, debFile: string, rpmFile: string, fingerprint: string }}
 */
export function installBlocks(doc) {
  const start = doc.indexOf(SECTION)
  if (start < 0) throw new Error(`docs/packaging.md has no "${SECTION}"`)
  const rest = doc.slice(start + SECTION.length)
  const next = rest.search(/^## /m)
  const section = next < 0 ? rest : rest.slice(0, next)
  const blocks = [...section.matchAll(/^```sh\n([\s\S]*?)^```$/gm)].map((match) => match[1] ?? '')
  const fingerprint = /must print the fingerprint `([0-9A-F ]+)`/.exec(section)?.[1]
  const [deb, rpm, keyCheck, debFile, rpmFile] = blocks
  if (
    blocks.length !== BLOCKS.length ||
    deb === undefined ||
    rpm === undefined ||
    keyCheck === undefined ||
    debFile === undefined ||
    rpmFile === undefined
  )
    throw new Error(
      `"${SECTION}" has ${blocks.length} sh blocks, not ${BLOCKS.length} (${BLOCKS.join(', ')})`,
    )
  if (fingerprint === undefined) throw new Error(`"${SECTION}" names no fingerprint`)
  return { deb, rpm, keyCheck, debFile, rpmFile, fingerprint }
}

/** What a stock image lacks to run the doc's commands as a person would, and nothing else. */
export const PRELUDE = {
  deb:
    'echo \'APT::Get::Assume-Yes "true";\' > /etc/apt/apt.conf.d/90assume-yes\n' +
    'apt-get update -q >/dev/null && apt-get install -y -q sudo curl gpg >/dev/null\n',
  rpm:
    "printf '[main]\\nassumeyes=1\\n' >> /etc/dnf/dnf.conf\n" +
    'dnf install -y -q sudo curl gnupg2 >/dev/null\n',
}

/** After the doc's block: what was installed, and which key rpm holds. */
const AFTER = {
  // biome-ignore lint/suspicious/noTemplateCurlyInString: dpkg-query's field, not a template
  deb: 'echo "RC-VERSION $(dpkg-query -W -f=\'${Version}\' menkar 2>/dev/null)"\n',
  rpm:
    'echo "RC-VERSION $(rpm -q --qf \'%{VERSION}-%{RELEASE}\' menkar 2>/dev/null)"\n' +
    'echo "RC-KEYS $(rpm -q gpg-pubkey --qf \'%{VERSION} \' 2>/dev/null)"\n',
}

/**
 * The text fed to the container's shell: the prelude, the doc's block unchanged, then the reading.
 * @param {'deb' | 'rpm'} kind
 * @param {string} block
 */
export const containerScript = (kind, block) =>
  `exec 2>&1\n${PRELUDE[kind]}echo RC-DOC-START\n${block}echo RC-DOC-END\n${AFTER[kind]}`

/**
 * The checks one attempt's output shows.
 * @param {'deb' | 'rpm'} kind
 * @param {string} output
 * @param {string} fingerprint as the doc writes it
 * @param {string} tag
 */
export function readAttempt(kind, output, fingerprint, tag) {
  const flat = fingerprint.replaceAll(' ', '')
  const version = /^RC-VERSION (.*)$/m.exec(output)?.[1]?.trim() ?? ''
  const doc = output.slice(output.indexOf('RC-DOC-START'), output.indexOf('RC-DOC-END') + 1)
  const installed = version.startsWith(`${tag.replace(/^v/, '')}-`)
  if (kind === 'deb') {
    const warnings = doc.split('\n').filter((line) => /^(W|E): /.test(line))
    return {
      installed,
      version,
      checks: [
        {
          id: 'repo.deb.key-fingerprint',
          ok: output.replaceAll(' ', '').includes(flat),
          detail: `gpg --show-keys ${output.replaceAll(' ', '').includes(flat) ? 'printed' : 'did not print'} ${fingerprint}`,
        },
        {
          id: 'repo.deb.apt-update-clean',
          ok: warnings.length === 0,
          detail: warnings.join(' / ') || 'no W: or E: line',
        },
      ],
    }
  }
  const keys = (/^RC-KEYS (.*)$/m.exec(output)?.[1] ?? '').trim().split(/\s+/).filter(Boolean)
  // rpm names an imported key by its fingerprint (rpm 6) or by its last 8 hex digits (rpm 4).
  const full = flat.toLowerCase()
  const ok = keys.some((key) => key === full || key === full.slice(-8))
  return {
    installed,
    version,
    checks: [
      {
        id: 'repo.rpm.key-fingerprint',
        ok,
        detail: `rpm's keys: ${keys.join(', ') || 'none'}; the doc's ${fingerprint}`,
      },
    ],
  }
}

/** @param {number} ms */
const sleepFor = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/**
 * @param {{
 *   exec: import('./exec.mjs').Exec,
 *   env: Record<string, string | undefined>,
 *   now: () => Date,
 *   log: (line: string) => void,
 *   tag: string,
 *   out: string,
 *   sleep?: (ms: number) => void,
 *   doc?: string,
 *   published?: boolean,
 * }} deps `published`: the tag is the version already out, checked before another is released
 * @returns {number} the exit code
 */
export function repositoryRun(deps) {
  const sleep = deps.sleep ?? sleepFor
  const published = deps.published === true
  const retryMs = Number(
    deps.env.MENKAR_REPO_RETRY_MS ?? (published ? PUBLISHED_RETRY_MS : REPO_RETRY_MS),
  )
  const { deb, rpm, keyCheck, fingerprint } = installBlocks(deps.doc ?? readFileSync(DOC, 'utf8'))
  const evidence = evidenceWriter(deps.out)
  /** @type {import('./checks.mjs').Summary} */
  const summary = {
    mode: published ? 'published' : 'repository',
    tag: deps.tag,
    docsCommit: docsCommit(deps.exec),
    packages: [],
    hosts: [],
    runner: { imageOS: deps.env.ImageOS ?? '', imageVersion: deps.env.ImageVersion ?? '' },
    startedAt: deps.now().toISOString(),
    checks: [],
  }
  const started = deps.now().getTime()
  for (const [kind, block] of /** @type {const} */ ([
    ['deb', `${keyCheck}${deb}`],
    ['rpm', rpm],
  ])) {
    const image = IMAGES[kind]
    deps.exec({ command: 'docker', args: ['pull', '-q', image] })
    summary.hosts.push({ stage: `repo ${kind}`, image, digest: digestOf(deps.exec, image) })
    for (let attempt = 1; ; attempt++) {
      const ran = deps.exec({
        command: 'docker',
        // The script is saved first, so a command of the doc that reads its input finds none.
        args: [
          'run',
          '--rm',
          '-i',
          image,
          'bash',
          '-c',
          'cat > /tmp/rc.sh && bash /tmp/rc.sh < /dev/null',
        ],
        input: containerScript(kind, block),
      })
      const output = `${ran.stdout}\n${ran.stderr}`
      evidence.write(`logs/repo-${kind}-${attempt}.log`, output)
      const read = readAttempt(kind, output, fingerprint, deps.tag)
      const late = deps.now().getTime() - started >= retryMs
      if (read.installed || late) {
        for (const check of read.checks)
          summary.checks.push({
            id: check.id,
            stage: 'repo',
            status: check.ok ? 'pass' : 'fail',
            detail: check.detail,
          })
        summary.checks.push({
          id: `repo.${kind}.install-version`,
          stage: 'repo',
          status: read.installed ? 'pass' : 'fail',
          detail: read.installed
            ? `${read.version}, attempt ${attempt}`
            : `version not found: ${deps.tag} not installed after ${attempt} attempts in ${Math.round(retryMs / 60_000)} min (installed: '${read.version}')`,
        })
        deps.log(`${read.installed ? '✓' : '✗'} repo.${kind}.install-version ${read.version}`)
        break
      }
      deps.log(`repo ${kind}: ${deps.tag} not installable yet (attempt ${attempt}); retrying`)
      sleep(RETRY_EVERY_MS)
    }
  }
  const settled = settle(summary)
  evidence.write('summary.json', `${JSON.stringify(settled.summary, null, 2)}\n`)
  evidence.write('summary.md', settled.markdown)
  if (published && settled.code !== 0) {
    const failed = settled.summary.checks.filter((check) => check.status !== 'pass')
    const sentence =
      `Installing ${deps.tag}, the version already published, failed with docs/packaging.md's ` +
      `commands (${failed.map((check) => check.id).join(', ')}). The new packages were not tested ` +
      'here: look at Cloudsmith and at those commands, then run this job again.'
    deps.log(
      deps.env.GITHUB_ACTIONS === 'true'
        ? `::error title=The published version does not install::${sentence}`
        : sentence,
    )
  }
  return settled.code
}
