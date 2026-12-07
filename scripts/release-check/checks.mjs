// Every check the release check makes, in one table, and how a run's results become its verdict.
// A check absent from a run's results is a failure: a stage that dies early must not read as a pass.

/** The stages in the order a full run takes them: the containers first, then the host's install. */
export const STAGES = /** @type {const} */ ([
  'verify',
  'depends',
  'rpm',
  'deb',
  'start',
  'sandboxed',
  'smoke',
  'shots',
  'remove',
])

/** The stages that install on the machine they run on. */
export const HOST_STAGES = new Set(['deb', 'start', 'sandboxed', 'smoke', 'shots', 'remove'])

/**
 * `vmOnly`: needs the runner's own kernel (AppArmor, the sysctl), so a dev
 * container reports it skipped.
 * @type {readonly { id: string, stage: string, vmOnly?: true }[]}
 */
export const EXPECTED_CHECKS = [
  { id: 'verify.sha256sums', stage: 'verify' },
  { id: 'verify.versions-agree', stage: 'verify' },
  { id: 'verify.version-matches-tag', stage: 'verify' },

  { id: 'depends.install', stage: 'depends' },
  { id: 'depends.ldd', stage: 'depends' },
  { id: 'depends.version', stage: 'depends' },

  { id: 'rpm.install', stage: 'rpm' },
  { id: 'rpm.version', stage: 'rpm' },
  { id: 'rpm.bin-link', stage: 'rpm' },
  { id: 'rpm.chrome-sandbox-0755', stage: 'rpm' },
  { id: 'rpm.window-shown', stage: 'rpm' },
  { id: 'rpm.no-no-sandbox', stage: 'rpm' },
  { id: 'rpm.remove', stage: 'rpm' },

  { id: 'deb.sysctl', stage: 'deb', vmOnly: true },
  { id: 'deb.install', stage: 'deb' },
  { id: 'deb.desktop-file', stage: 'deb' },
  { id: 'deb.icon', stage: 'deb' },
  { id: 'deb.bin-link', stage: 'deb' },
  { id: 'deb.apparmor-file', stage: 'deb', vmOnly: true },
  { id: 'deb.apparmor-loaded', stage: 'deb', vmOnly: true },
  { id: 'deb.chrome-sandbox-0755', stage: 'deb' },
  { id: 'deb.version', stage: 'deb' },

  { id: 'start.window-shown', stage: 'start' },
  { id: 'start.window-visible', stage: 'start' },
  { id: 'start.no-no-sandbox', stage: 'start' },
  { id: 'start.seccomp', stage: 'start' },
  { id: 'start.screenshot', stage: 'start' },
  { id: 'start.exit', stage: 'start' },

  { id: 'sandboxed.spec', stage: 'sandboxed' },

  { id: 'smoke.suite', stage: 'smoke' },

  { id: 'shots.captured', stage: 'shots' },

  { id: 'remove.uninstall', stage: 'remove' },
  { id: 'remove.files-gone', stage: 'remove' },
  { id: 'remove.apparmor-unloaded', stage: 'remove', vmOnly: true },
  { id: 'remove.user-data-kept', stage: 'remove' },
]

/** The checks of `release:check --repository`: a separate run with its own list. */
export const REPOSITORY_CHECKS = [
  { id: 'repo.deb.key-fingerprint', stage: 'repo' },
  { id: 'repo.deb.apt-update-clean', stage: 'repo' },
  { id: 'repo.deb.install-version', stage: 'repo' },
  { id: 'repo.rpm.install-version', stage: 'repo' },
  { id: 'repo.rpm.key-fingerprint', stage: 'repo' },
]

/**
 * @typedef {'pass' | 'fail' | 'skipped'} Status
 * @typedef {{ id: string, stage: string, status: Status, detail: string }} Check
 * @typedef {{ file: string, sha256: string, version: string }} PackageFile
 * @typedef {{ stage: string, image: string, digest: string }} Host
 * @typedef {{
 *   mode: 'release' | 'rehearsal' | 'local' | 'repository' | 'published',
 *   tag?: string,
 *   rehearsalOf?: string,
 *   docsCommit?: string,
 *   packages: PackageFile[],
 *   hosts: Host[],
 *   runner: { imageOS: string, imageVersion: string },
 *   startedAt: string,
 *   checks: Check[],
 * }} Summary
 */

/**
 * The verdict of a run: every expected check present (a missing one fails, "did not run"); any
 * failure fails; in a release, so does any skip.
 * @param {Summary} summary
 * @param {readonly { id: string, stage: string }[]} [expected]
 * @returns {{ summary: Summary, code: 0 | 1, markdown: string }}
 */
export function settle(summary, expected = expectedFor(summary.mode)) {
  const seen = new Set(summary.checks.map((check) => check.id))
  /** @type {Check[]} */
  const missing = expected
    .filter((check) => !seen.has(check.id))
    .map(({ id, stage }) => ({ id, stage, status: 'fail', detail: 'did not run' }))
  const order = new Map(expected.map((check, index) => [check.id, index]))
  const checks = [...summary.checks, ...missing].sort(
    (a, b) => (order.get(a.id) ?? expected.length) - (order.get(b.id) ?? expected.length),
  )
  const settled = { ...summary, checks }
  const strict = summary.mode !== 'rehearsal' && summary.mode !== 'local'
  const failed = checks.some(
    (check) => check.status === 'fail' || (strict && check.status === 'skipped'),
  )
  return { summary: settled, code: failed ? 1 : 0, markdown: markdown(settled, failed) }
}

/** @param {Summary['mode']} mode */
export const expectedFor = (mode) =>
  mode === 'repository' || mode === 'published' ? REPOSITORY_CHECKS : EXPECTED_CHECKS

/**
 * @param {Summary} summary
 * @param {boolean} failed
 */
function markdown(summary, failed) {
  const what =
    summary.mode === 'release'
      ? `release ${summary.tag}`
      : summary.mode === 'repository'
        ? `the repository install of ${summary.tag}`
        : summary.mode === 'published'
          ? `the documented install of ${summary.tag}, the version already published, not the new packages`
          : summary.mode === 'rehearsal'
            ? `rehearsal of ${summary.rehearsalOf}: not a release result`
            : 'local run: not a release result'
  const lines = [
    `# Release check — ${what}`,
    '',
    `**${failed ? 'FAIL' : 'PASS'}** · started ${summary.startedAt}` +
      (summary.runner.imageOS
        ? ` · runner ${summary.runner.imageOS} ${summary.runner.imageVersion}`
        : ''),
    '',
  ]
  if (summary.docsCommit !== undefined)
    lines.push(`The commands are those of docs/packaging.md at \`${summary.docsCommit}\`.`, '')
  if (summary.packages.length > 0) {
    lines.push('| Package | Version | SHA-256 |', '|---|---|---|')
    for (const pkg of summary.packages)
      lines.push(`| ${pkg.file} | ${pkg.version} | \`${pkg.sha256}\` |`)
    lines.push('')
  }
  if (summary.hosts.length > 0) {
    lines.push('| Stage | Image | Digest |', '|---|---|---|')
    for (const host of summary.hosts)
      lines.push(`| ${host.stage} | ${host.image} | \`${host.digest}\` |`)
    lines.push('')
  }
  lines.push('| Check | Status | Detail |', '|---|---|---|')
  for (const check of summary.checks)
    lines.push(`| ${check.id} | ${check.status} | ${check.detail.replaceAll('|', '\\|')} |`)
  return `${lines.join('\n')}\n`
}
