// Builds the .deb (and with `--targets deb,rpm` the .rpm; on a Mac the .dmg) with a revision of
// its own, so `apt install` of a newer build of the same version is an upgrade rather than "0
// upgraded": the package is <version>-<revision>. The file name keeps only the app's version. Run
// after `electron-vite build`.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

/**
 * The revision: the commit count, which only grows on this linear history, then the short hash to
 * name the commit, then for a tree with changes not committed `dirty` and the UTC time. dpkg
 * orders 12.gabc before 12.gabc.dirty.<time> before 13.g…, so every build sorts after the one
 * before it with no state kept anywhere. No `-`: electron-builder turns it into `_`.
 * @param {{ count: number, hash: string, dirty: boolean, now: Date }} tree
 * @returns {string}
 */
export function debianRevision({ count, hash, dirty, now }) {
  const base = `${count}.g${hash}`
  if (!dirty) return base
  const stamp = now.toISOString().replace(/\D/g, '').slice(0, 14)
  return `${base}.dirty.${stamp}`
}

/**
 * The package's full version as dpkg and rpm show it, carried into the app's package.json so that
 * `menkar --version` prints it.
 * @param {string} version
 * @param {string} revision
 * @returns {string}
 */
export function packageVersion(version, revision) {
  return `${version}-${revision}`
}

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()

/**
 * The flavour to package: the one the app's code in out/ was built as (`built`, which
 * electron.vite.config.ts writes to out/main/flavor.txt), and `--flavour` when given only as a
 * check of it. A package whose code is the other flavour's would install under one name and write
 * into the other's directories.
 * @param {string[]} argv
 * @param {string | null} built
 * @returns {'menkar' | 'sandbox'}
 */
export function packageFlavour(argv, built) {
  if (built !== 'menkar' && built !== 'sandbox')
    throw new Error('out/ holds no built flavour; run `electron-vite build` first')
  const at = argv.indexOf('--flavour')
  if (at === -1) return built
  const asked = argv[at + 1]
  if (asked !== 'menkar' && asked !== 'sandbox')
    throw new Error(`--flavour is ${asked ?? 'missing its value'}; it is menkar or sandbox`)
  if (asked !== built)
    throw new Error(
      `--flavour ${asked}, but out/ was built as ${built}: build with MENKAR_FLAVOR_BUILD=${asked}`,
    )
  return asked
}

/**
 * The package formats to build, from `--targets deb,rpm`: on Linux `deb` alone when absent, so a
 * local build needs no `rpmbuild`; on a Mac the `.dmg`, which only a Mac builds, and by itself. The
 * sandbox is never released, so it builds the `.deb` alone.
 * @param {string[]} argv
 * @param {'menkar' | 'sandbox'} flavour
 * @param {string} [system] `process.platform`, which the build passes; absent, Linux
 * @returns {Array<'deb' | 'rpm' | 'dmg'>}
 */
export function packageTargets(argv, flavour, system) {
  const mac = system === 'darwin'
  const at = argv.indexOf('--targets')
  /** @type {Array<'deb' | 'rpm' | 'dmg'>} */
  const targets = []
  if (at === -1) targets.push(mac ? 'dmg' : 'deb')
  else {
    const value = argv[at + 1]
    if (!value || value.startsWith('--'))
      throw new Error('--targets is missing its value; it is deb, rpm, deb,rpm or dmg')
    for (const target of value.split(',')) {
      if (target !== 'deb' && target !== 'rpm' && target !== 'dmg')
        throw new Error(
          `--targets names ${target || 'an empty target'}; the targets are deb, rpm and dmg`,
        )
      if (!targets.includes(target)) targets.push(target)
    }
  }
  if (flavour === 'sandbox' && targets.some((target) => target !== 'deb'))
    throw new Error('the sandbox is packaged as a .deb only; ask for --targets deb')
  if (targets.includes('dmg') && !mac)
    throw new Error(
      'the .dmg is built on a Mac: electron-builder signs and packs it with its tools',
    )
  if (mac && targets.some((target) => target !== 'dmg'))
    throw new Error('a Mac builds the .dmg alone; the .deb and the .rpm are built on Linux')
  return targets
}

/** The electron-builder config each flavour builds with. */
export const BUILDER_CONFIG = {
  menkar: 'electron-builder.yml',
  sandbox: 'electron-builder.sandbox.yml',
}

function main() {
  let built = null
  try {
    built = readFileSync(join(ROOT, 'out', 'main', 'flavor.txt'), 'utf8').trim()
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error
  }
  const flavour = packageFlavour(process.argv.slice(2), built)
  const targets = packageTargets(process.argv.slice(2), flavour, process.platform)
  const count = Number(git('rev-list', '--count', 'HEAD'))
  const revision = debianRevision({
    count,
    hash: git('rev-parse', '--short=8', 'HEAD'),
    dirty: git('status', '--porcelain') !== '',
    now: new Date(),
  })
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  console.log(`package: ${flavour} (${targets.join(', ')}), revision ${revision}`)
  // A Mac bundle's build number (CFBundleVersion) is numbers and dots only: the commit count, which
  // only grows. electron-builder would make it the version and the build number joined.
  const platform = targets.includes('dmg')
    ? ['--mac', 'dmg', '--arm64', `-c.mac.bundleVersion=${count}`]
    : ['--linux', ...targets, '--x64', `-c.buildNumber=${revision}`]
  execFileSync(
    'npx',
    [
      'electron-builder',
      ...platform,
      '--config',
      BUILDER_CONFIG[flavour],
      `-c.extraMetadata.packageVersion=${packageVersion(version, revision)}`,
    ],
    { cwd: ROOT, stdio: 'inherit' },
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
