// Ties the evidence to the draft it is meant to judge: the packages the release check installed, the
// .deb the probes ran and the draft's SHA256SUMS must be the same bytes. Anything else is evidence
// about some other build, and blocks.

/**
 * @param {string} text a SHA256SUMS file
 * @returns {Map<string, string>} file name → SHA-256
 */
export function parseSums(text) {
  const sums = new Map()
  for (const line of text.split('\n')) {
    const match = /^([0-9a-f]{64}) [ *](.+)$/.exec(line.trim())
    if (match?.[1] !== undefined && match[2] !== undefined) sums.set(match[2], match[1])
  }
  return sums
}

/**
 * @typedef {{ blocking: boolean, text: string }} Finding
 * @typedef {{ file: string, sha256: string, version: string }} PackageFile
 * @param {{ mode: string, tag?: string, packages: PackageFile[] }} summary
 * @param {{ tag: string, deb: PackageFile }} probes
 * @param {string} sumsText the draft's SHA256SUMS, downloaded when binding
 * @returns {Finding[]}
 */
export function bind(summary, probes, sumsText) {
  const sums = parseSums(sumsText)
  /** @type {Finding[]} */
  const findings = []
  const block = (/** @type {string} */ text) =>
    findings.push({ blocking: true, text: `the evidence is not about this draft: ${text}` })
  if (summary.mode !== 'release')
    block(`summary.json is a ${summary.mode} result (a rehearsal or local run), not a release's`)
  if (summary.tag !== undefined && summary.tag !== probes.tag)
    block(`summary.json is about ${summary.tag}, probes.json about ${probes.tag}`)
  for (const [file, sha256] of sums) {
    const checked = summary.packages.find((pkg) => pkg.file === file)
    if (checked === undefined) block(`summary.json does not list ${file}`)
    else if (checked.sha256 !== sha256)
      block(`${file} is ${checked.sha256} in summary.json and ${sha256} in SHA256SUMS`)
  }
  for (const pkg of summary.packages)
    if (!sums.has(pkg.file)) block(`${pkg.file} in summary.json is not in SHA256SUMS`)
  const deb = sums.get(probes.deb.file)
  if (deb === undefined) block(`${probes.deb.file} in probes.json is not in SHA256SUMS`)
  else if (deb !== probes.deb.sha256)
    block(`${probes.deb.file} is ${probes.deb.sha256} in probes.json and ${deb} in SHA256SUMS`)
  return findings
}
