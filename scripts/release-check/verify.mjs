// Stage verify: the packages are the ones SHA256SUMS names, unchanged, and the .deb and the .rpm are
// one version (with --tag, the tag's). It records each file's hash and full Version, which is what
// later binds the evidence to the draft.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fixedCopyProblems, parseSums } from './bind.mjs'

/**
 * The .deb and the .rpm a run checks: the ones SHA256SUMS names when it exists, else the only
 * one of each in the folder.
 * @param {string} dir
 * @returns {{ deb: string | undefined, rpm: string | undefined, sums: boolean }}
 */
export function findPackages(dir) {
  const sumsFile = join(dir, 'SHA256SUMS')
  const names = existsSync(sumsFile)
    ? [...parseSums(readFileSync(sumsFile, 'utf8')).keys()]
    : readdirSync(dir)
  const only = (/** @type {RegExp} */ pattern) => {
    const found = names.filter((name) => pattern.test(name))
    return found.length === 1 ? found[0] : undefined
  }
  return {
    deb: only(/^menkar_.+_amd64\.deb$/),
    rpm: only(/^menkar-.+\.x86_64\.rpm$/),
    sums: existsSync(sumsFile),
  }
}

const RPM_TAG = { version: 1001, release: 1002 }

/**
 * An .rpm's Version-Release, read from its header (no `rpm` needed on the machine).
 * @param {Buffer} bytes
 * @returns {string | undefined}
 */
export function rpmVersion(bytes) {
  const MAGIC = 0x8eade801
  // The lead is 96 bytes; the signature header follows, padded to 8 bytes; then the main header.
  /** @param {number} at */
  const header = (at) => {
    if (bytes.readUInt32BE(at) !== MAGIC) return undefined
    const count = bytes.readUInt32BE(at + 8)
    const size = bytes.readUInt32BE(at + 12)
    const store = at + 16 + count * 16
    return { count, size, store, at }
  }
  const signature = header(96)
  if (signature === undefined) return undefined
  const mainAt = signature.store + signature.size + ((8 - (signature.size % 8)) % 8)
  const main = header(mainAt)
  if (main === undefined) return undefined
  /** @param {number} tag */
  const string = (tag) => {
    for (let i = 0; i < main.count; i++) {
      const entry = main.at + 16 + i * 16
      if (bytes.readUInt32BE(entry) !== tag) continue
      const offset = main.store + bytes.readUInt32BE(entry + 8)
      const end = bytes.indexOf(0, offset)
      return bytes.subarray(offset, end).toString('utf8')
    }
    return undefined
  }
  const version = string(RPM_TAG.version)
  const release = string(RPM_TAG.release)
  return version !== undefined && release !== undefined ? `${version}-${release}` : undefined
}

/** @param {string} file */
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

/**
 * @param {{
 *   packages: string,
 *   tag?: string | undefined,
 *   exec: import('./exec.mjs').Exec,
 *   record: (id: string, status: 'pass' | 'fail' | 'skipped', detail?: string) => void,
 *   addPackage: (pkg: { file: string, sha256: string, version: string }) => void,
 * }} ctx
 */
export function verifyStage(ctx) {
  const { deb, rpm, sums } = findPackages(ctx.packages)
  if (!sums) ctx.record('verify.sha256sums', 'fail', `no SHA256SUMS in ${ctx.packages}`)
  else {
    const checked = ctx.exec({
      command: 'sha256sum',
      args: ['--check', '--strict', 'SHA256SUMS'],
      cwd: ctx.packages,
    })
    // A release's draft attaches the fixed-name copies, so its check requires them.
    const copies = fixedCopyProblems(
      parseSums(readFileSync(join(ctx.packages, 'SHA256SUMS'), 'utf8')),
      ctx.tag !== undefined,
    )
    if (checked.status === 0 && deb !== undefined && rpm !== undefined && copies.length === 0)
      ctx.record('verify.sha256sums', 'pass', `${deb}, ${rpm}`)
    else
      ctx.record(
        'verify.sha256sums',
        'fail',
        deb === undefined || rpm === undefined
          ? 'SHA256SUMS does not name one .deb and one .rpm'
          : checked.status !== 0
            ? `${checked.stdout}${checked.stderr}`.trim()
            : copies.join('; '),
      )
  }
  if (deb === undefined || rpm === undefined) {
    ctx.record('verify.versions-agree', 'fail', 'not one .deb and one .rpm')
    return
  }
  const debVersion = ctx
    .exec({
      command: 'dpkg-deb',
      args: ['-f', join(ctx.packages, deb), 'Version'],
    })
    .stdout.trim()
  const rpmVersionRelease = rpmVersion(readFileSync(join(ctx.packages, rpm))) ?? ''
  ctx.addPackage({ file: deb, sha256: sha256(join(ctx.packages, deb)), version: debVersion })
  ctx.addPackage({ file: rpm, sha256: sha256(join(ctx.packages, rpm)), version: rpmVersionRelease })
  if (debVersion !== '' && debVersion === rpmVersionRelease)
    ctx.record('verify.versions-agree', 'pass', debVersion)
  else
    ctx.record(
      'verify.versions-agree',
      'fail',
      `.deb ${debVersion || '(unread)'}, .rpm ${rpmVersionRelease || '(unread)'}`,
    )
  if (ctx.tag === undefined)
    ctx.record('verify.version-matches-tag', 'skipped', 'no tag: not a release')
  else if (debVersion.startsWith(`${ctx.tag.replace(/^v/, '')}-`))
    ctx.record('verify.version-matches-tag', 'pass', `${ctx.tag} → ${debVersion}`)
  else
    ctx.record(
      'verify.version-matches-tag',
      'fail',
      `${debVersion} is not ${ctx.tag} plus a build revision`,
    )
}
