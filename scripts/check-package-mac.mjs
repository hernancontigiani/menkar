// Inspects the built .dmg on a Mac without installing it: the files a user needs (the app, the
// programs in its app.asar, the plugin, node-pty's helper, the launcher), Apple silicon alone, each
// binary signed and the whole bundle verifying strictly, the version, and no update feed. Run after
// `node scripts/package.mjs --targets dmg`. `--record <folder>` also writes what it read there, as
// tests/data/package/mac/ holds it.
import { execFileSync, spawnSync } from 'node:child_process'
import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASAR_HEADER_BYTES, asarEntries, asarStrays, PROGRAMS } from './check-package.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const RESOURCES = 'Contents/Resources'
const UNPACKED = `${RESOURCES}/app.asar.unpacked/node_modules/node-pty/build/Release`

export const MINIMUM_MACOS = '26.0'

export const REQUIRED = [
  'Contents/MacOS/menkar',
  'Contents/Info.plist',
  `${RESOURCES}/app.asar`,
  `${RESOURCES}/icon.icns`,
  `${RESOURCES}/bin/menkar`,
  `${RESOURCES}/plugin/.claude-plugin/plugin.json`,
  `${RESOURCES}/plugin/guide/orchestration-mode.md`,
  ...['common', 'claude', 'codex', 'opencode', 'cursor'].map(
    (agent) => `${RESOURCES}/plugin/team/${agent}.md`,
  ),
  ...['orchestrator', 'worker', 'distill', 'specialize', 'maintain'].map(
    (skill) => `${RESOURCES}/plugin/skills/${skill}/SKILL.md`,
  ),
  `${UNPACKED}/pty.node`,
  `${UNPACKED}/spawn-helper`,
]

// Run by a person or by node-pty: they must be executable.
const EXECUTABLE = ['Contents/MacOS/menkar', `${RESOURCES}/bin/menkar`, `${UNPACKED}/spawn-helper`]

/**
 * `stat -f '%Sp %z %N%SY'` run in Menkar.app: the mode, the size, the path from `./`, and a link's
 * target after ` -> `.
 * @param {string} text
 * @returns {{ mode: string, path: string }[]}
 */
export function parseFiles(text) {
  return text
    .split('\n')
    .map((line) => /^(\S+) \d+ \.\/(.+?)(?: -> .*)?$/.exec(line))
    .filter((match) => match !== null)
    .map((match) => ({ mode: match[1] ?? '', path: match[2] ?? '' }))
}

/**
 * Each binary as `== <path>`, then `lipo -archs` and `codesign -dv`'s lines; the path is cut at
 * Menkar.app/.
 * @param {string} text
 * @returns {{ path: string, archs: string[], signature: string | null }[]}
 */
export function parseBinaries(text) {
  /** @type {{ path: string, archs: string[], signature: string | null }[]} */
  const binaries = []
  for (const line of text.split('\n')) {
    const start = /^== .*?Menkar\.app\/(.+)$/.exec(line)
    const current = binaries.at(-1)
    if (start) binaries.push({ path: start[1] ?? '', archs: [], signature: null })
    else if (!current) continue
    else if (line.startsWith('Signature=')) current.signature = line.slice('Signature='.length)
    else if (/^[a-z0-9_ ]+$/.test(line) && current.archs.length === 0)
      current.archs = line.trim().split(/\s+/)
  }
  return binaries
}

/**
 * @typedef {{ files: { mode: string, path: string }[], asar: string[], info: Record<string, unknown>,
 *   binaries: { path: string, archs: string[], signature: string | null }[], verify: string,
 *   verified: boolean, launcher: string, version: string, count: number }} MacPackage
 */

/**
 * @param {MacPackage} pkg
 * @returns {string[]} one line per problem
 */
export function checkMac(pkg) {
  /** @type {string[]} */
  const problems = []
  const modes = new Map(pkg.files.map((file) => [file.path, file.mode]))
  for (const path of REQUIRED) if (!modes.has(path)) problems.push(`missing from the .dmg: ${path}`)
  for (const path of EXECUTABLE) {
    const mode = modes.get(path)
    if (mode && !/^-rwx/.test(mode)) problems.push(`not executable: ${path} (${mode})`)
  }
  for (const path of modes.keys())
    if (path.endsWith('/app-update.yml')) problems.push(`an update feed is packaged: ${path}`)
  const asar = new Set(pkg.asar)
  for (const path of PROGRAMS) if (!asar.has(path)) problems.push(`missing from app.asar: ${path}`)
  for (const path of asarStrays(pkg.asar))
    problems.push(`app.asar holds a file it should not: ${path}`)

  const info = pkg.info
  if (info.CFBundleExecutable !== 'menkar')
    problems.push(`Info.plist: CFBundleExecutable is ${info.CFBundleExecutable}, not menkar`)
  if (info.CFBundleShortVersionString !== pkg.version)
    problems.push(
      `Info.plist: the version is ${info.CFBundleShortVersionString}, not ${pkg.version}`,
    )
  if (info.CFBundleVersion !== String(pkg.count))
    problems.push(`Info.plist: the build number is ${info.CFBundleVersion}, not ${pkg.count}`)
  if (info.LSApplicationCategoryType !== 'public.app-category.developer-tools')
    problems.push('Info.plist: the category is not developer tools')
  // Menkar is validated on macOS 26 alone: an older Mac refuses to open it.
  if (info.LSMinimumSystemVersion !== MINIMUM_MACOS)
    problems.push(
      `Info.plist: the oldest macOS it opens on is ${info.LSMinimumSystemVersion}, not ${MINIMUM_MACOS}`,
    )

  const binaries = new Map(pkg.binaries.map((binary) => [binary.path, binary]))
  for (const path of ['Contents/MacOS/menkar', `${UNPACKED}/pty.node`, `${UNPACKED}/spawn-helper`])
    if (!binaries.has(path)) problems.push(`not listed as a binary: ${path}`)
  for (const binary of pkg.binaries) {
    if (binary.archs.join(' ') !== 'arm64')
      problems.push(`not Apple silicon alone: ${binary.path} (${binary.archs.join(' ') || 'none'})`)
    if (!binary.signature) problems.push(`not signed: ${binary.path}`)
  }
  if (!pkg.verified || !/satisfies its Designated Requirement/.test(pkg.verify))
    problems.push('codesign --verify --deep --strict does not pass')

  /** @type {Array<[RegExp, string]>} */
  const launcher = [
    [/^\s*ELECTRON_RUN_AS_NODE=1$/m, 'sets ELECTRON_RUN_AS_NODE'],
    [/^binary="\$contents\/MacOS\/menkar"$/m, 'starts Contents/MacOS/menkar'],
    [/cli="\$contents\/Resources\/app\.asar\/out\/main\/cli\.js"/, 'runs out/main/cli.js'],
    [/^\s*usage\) node "\$@" ;;$/m, 'runs usage as plain Node'],
    [/^\s*--version\|-v\) node --version ;;$/m, 'runs --version as plain Node'],
    [/^exec "\$binary" "\$@"$/m, 'starts the app otherwise'],
  ]
  for (const [pattern, what] of launcher)
    if (!pattern.test(pkg.launcher)) problems.push(`the launcher bin/menkar no longer ${what}`)
  return problems
}

/**
 * @param {string} command
 * @param {string[]} args
 */
const run = (command, args) => execFileSync(command, args, { encoding: 'utf8', cwd: ROOT })

function main() {
  if (process.platform !== 'darwin') {
    console.error(
      'check-package-mac: the .dmg is read on a Mac, which mounts it and verifies its signature',
    )
    process.exit(1)
  }
  const at = process.argv.indexOf('--record')
  const record = at === -1 ? null : resolve(process.argv[at + 1] ?? '')
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  const count = Number(run('git', ['rev-list', '--count', 'HEAD']).trim())
  const release = join(ROOT, 'release')
  const dmg = readdirSync(release).find((name) => name === `Menkar_${version}_arm64.dmg`)
  if (!dmg) {
    console.error(`check-package-mac: no Menkar_${version}_arm64.dmg in release/`)
    process.exit(1)
  }
  const mount = mkdtempSync(join(tmpdir(), 'menkar-dmg-'))
  run('hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, join(release, dmg)])
  try {
    const app = join(mount, 'Menkar.app')
    const raw = {
      'files.txt': execFileSync('find', ['.', '-exec', 'stat', '-f', '%Sp %z %N%SY', '{}', ';'], {
        cwd: app,
        encoding: 'utf8',
      }),
      'asar.txt': `${asarOf(join(app, RESOURCES, 'app.asar')).join('\n')}\n`,
      'info-plist.txt': run('plutil', [
        '-convert',
        'json',
        '-o',
        '-',
        join(app, 'Contents/Info.plist'),
      ]),
      'binaries.txt': binariesOf(app),
      'codesign-verify.txt': '',
    }
    const verify = spawnSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], {
      encoding: 'utf8',
    })
    raw['codesign-verify.txt'] = `${verify.stdout}${verify.stderr}exit ${verify.status}\n`
    if (record) {
      mkdirSync(record, { recursive: true })
      for (const [name, text] of Object.entries(raw)) writeFileSync(join(record, name), text)
    }
    const problems = checkMac({
      files: parseFiles(raw['files.txt']),
      asar: raw['asar.txt'].split('\n').filter(Boolean),
      info: JSON.parse(raw['info-plist.txt']),
      binaries: parseBinaries(raw['binaries.txt']),
      verify: raw['codesign-verify.txt'],
      verified: verify.status === 0,
      launcher: readFileSync(join(app, RESOURCES, 'bin', 'menkar'), 'utf8'),
      version,
      count,
    })
    if (problems.length > 0) {
      for (const problem of problems) console.error(`check-package-mac: ${problem}`)
      if (verify.status !== 0)
        console.error(raw['codesign-verify.txt'].trim().split('\n').slice(-4).join('\n'))
      process.exitCode = 1
      return
    }
    console.log(
      `check-package-mac: ${dmg} — ${version} (${count}), ${parseFiles(raw['files.txt']).length} entries, arm64, signed ad hoc, verified`,
    )
  } finally {
    run('hdiutil', ['detach', mount])
    rmSync(mount, { recursive: true, force: true })
  }
}

// The files app.asar holds, read from its header as the .deb's check reads them.
/** @param {string} file */
function asarOf(file) {
  const bytes = Buffer.alloc(ASAR_HEADER_BYTES)
  const fd = openSync(file, 'r')
  try {
    return asarEntries(bytes.subarray(0, readSync(fd, bytes, 0, bytes.length, 0)))
  } finally {
    closeSync(fd)
  }
}

// Every Mach-O file in the bundle: its architectures and its signature.
/** @param {string} app */
function binariesOf(app) {
  const files = execFileSync('find', [app, '-type', 'f'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
  const lines = []
  for (const file of files) {
    const kind = spawnSync('file', ['-b', file], { encoding: 'utf8' }).stdout
    if (!kind.startsWith('Mach-O')) continue
    lines.push(`== ${file}`)
    lines.push(spawnSync('lipo', ['-archs', file], { encoding: 'utf8' }).stdout.trim())
    const signed = spawnSync('codesign', ['-dv', file], { encoding: 'utf8' })
    for (const line of `${signed.stdout}${signed.stderr}`.split('\n'))
      if (/^(Identifier|Signature|CodeDirectory)/.test(line)) lines.push(line)
  }
  return `${lines.join('\n')}\n`
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
