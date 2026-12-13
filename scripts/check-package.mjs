// Inspects the built .deb without installing it: the files a user needs (the app and the programs
// in its app.asar, the launcher, the icon), the post-install that links `menkar` and lets Chromium's
// sandbox run, and no update feed. Run after `npm run package`.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packageTargets } from './package.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

/**
 * What each flavour's package is called and where it installs. Every name of the sandbox's differs
 * from the daily Menkar's, so apt never takes one for an upgrade of the other and neither
 * overwrites the other's files.
 * @typedef {{ name: string, app: string, release: string, builderConfig: string }} Names
 * @type {Readonly<Record<'menkar' | 'sandbox', Names>>}
 */
export const FLAVOURS = {
  menkar: {
    name: 'menkar',
    app: '/opt/Menkar',
    release: 'release',
    builderConfig: 'electron-builder.yml',
  },
  sandbox: {
    name: 'menkar-sandbox',
    app: '/opt/Menkar-sandbox',
    release: 'release/sandbox',
    builderConfig: 'electron-builder.sandbox.yml',
  },
}

/** @param {string} text */
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/**
 * @typedef {{ version: string, control: string, files: string[], asar: string[], postinst: string, postrm: string, launcher: string, profile: string, desktop: string }} Package
 * `version` is the app's (package.json); the package's own is it with a revision of its build.
 * `asar` lists app.asar's files, `/out/main/index.js`.
 * @param {Package} pkg `files` are absolute paths inside the package, `/opt/...`
 * @param {'menkar' | 'sandbox'} [flavour]
 * @returns {string[]} what is wrong, empty when the package is right
 */
export function checkPackage(pkg, flavour = 'menkar') {
  const { name: NAME } = FLAVOURS[flavour]
  /** @type {string[]} */
  const problems = []
  const field = (/** @type {string} */ name) =>
    new RegExp(`^\\s*${name}: (.*)$`, 'm').exec(pkg.control)?.[1]?.trim()
  if (field('Package') !== NAME)
    problems.push(`control: Package is ${field('Package')}, not ${NAME}`)
  if (field('Architecture') !== 'amd64') problems.push('control: Architecture is not amd64')
  const depends = (field('Depends') ?? '').split(',').map((d) => d.trim())
  if (!depends.includes('libasound2t64 | libasound2'))
    problems.push(
      'control: Depends lacks libasound2t64 | libasound2 (the app cannot start without it)',
    )
  const revision = new RegExp(`^${pkg.version.replaceAll('.', '\\.')}-${REVISION}$`)
  if (!revision.test(field('Version') ?? ''))
    problems.push(
      `control: Version is ${field('Version')}, not ${pkg.version}-<commits>.g<hash>[.dirty.<time>]`,
    )
  return [...problems, ...checkContents(pkg, flavour)]
}

// What Electron's binary runs from inside app.asar: the app, the commands that print and end (the
// launcher runs them as plain Node), the programs the agents run as plain Node (Claude Code's
// statusline and Menkar's MCP server, Codex's notify, Cursor's hooks), and the thread that reads
// OpenCode's database.
export const PROGRAMS = [
  'index',
  'cli',
  'statusline',
  'mcp-server',
  'codex-notify',
  'cursor-hook',
  'opencode-db',
].map((name) => `/out/main/${name}.js`)

/**
 * The files app.asar holds that the app does not need: anything beyond the build, its dependencies
 * and package.json. A platform's `files` that holds exclusions alone once took the whole repository.
 * @param {string[]} entries absolute inside the archive, `/out/main/index.js`
 * @returns {string[]}
 */
export function asarStrays(entries) {
  return entries.filter(
    (path) =>
      path !== '/package.json' && !path.startsWith('/out/') && !path.startsWith('/node_modules/'),
  )
}

// How many bytes of app.asar are read for its header.
export const ASAR_HEADER_BYTES = 1024 * 1024

/**
 * The files app.asar holds, from its first bytes: a pickle holding the header's size, then a
 * pickle holding the header, a JSON tree of `{ files: { <name>: <entry> } }`.
 * @param {Buffer} bytes
 * @returns {string[]} absolute inside the archive, `/out/main/index.js`
 */
export function asarEntries(bytes) {
  if (bytes.length < 16 || bytes.readUInt32LE(0) !== 4) throw new Error('not an asar archive')
  const length = bytes.readUInt32LE(12)
  if (16 + length > bytes.length)
    throw new Error(`the asar header (${length} bytes) is longer than the ${bytes.length} read`)
  /** @type {{ files?: Record<string, unknown> }} */
  const root = JSON.parse(bytes.subarray(16, 16 + length).toString('utf8'))
  /** @type {string[]} */
  const paths = []
  /** @param {{ files?: Record<string, unknown> }} node @param {string} prefix */
  const walk = (node, prefix) => {
    for (const [name, entry] of Object.entries(node.files ?? {})) {
      const path = `${prefix}/${name}`
      const child = /** @type {{ files?: Record<string, unknown> }} */ (entry)
      if (child.files) walk(child, path)
      else paths.push(path)
    }
  }
  walk(root, '')
  return paths
}

// The build revision `package.mjs` hands as the build number: the Debian revision of a .deb, the
// Release of an .rpm.
const REVISION = '\\d+\\.g[0-9a-f]{7,}(\\.dirty\\.\\d{14})?'

/**
 * What a .deb and an .rpm must both hold: the files, the post-install, the profile, the launcher.
 * @param {{ files: string[], asar: string[], postinst: string, postrm: string, launcher: string, profile: string, desktop: string }} pkg
 * @param {'menkar' | 'sandbox'} flavour
 * @returns {string[]}
 */
function checkContents(pkg, flavour) {
  const { name: NAME, app: APP } = FLAVOURS[flavour]
  const quoted = { app: literal(APP), name: literal(NAME) }
  /** @type {string[]} */
  const problems = []
  const files = new Set(pkg.files)
  for (const path of [
    `${APP}/${NAME}`,
    `${APP}/bin/${NAME}`,
    `${APP}/chrome-sandbox`,
    `${APP}/resources/app.asar`,
    `${APP}/resources/apparmor-profile`,
    `${APP}/resources/plugin/.claude-plugin/plugin.json`,
    `${APP}/resources/plugin/guide/orchestration-mode.md`,
    `${APP}/resources/plugin/team/common.md`,
    `${APP}/resources/plugin/team/claude.md`,
    `${APP}/resources/plugin/team/codex.md`,
    `${APP}/resources/plugin/team/opencode.md`,
    `${APP}/resources/plugin/team/cursor.md`,
    ...['orchestrator', 'worker', 'distill', 'specialize', 'maintain'].map(
      (skill) => `${APP}/resources/plugin/skills/${skill}/SKILL.md`,
    ),
    `${APP}/resources/app.asar.unpacked/node_modules/node-pty/build/Release/pty.node`,
    `/usr/share/applications/${NAME}.desktop`,
    `/usr/share/icons/hicolor/512x512/apps/${NAME}.png`,
  ]) {
    if (!files.has(path)) problems.push(`missing from the package: ${path}`)
  }
  for (const path of files) {
    if (path.endsWith('/app-update.yml')) problems.push(`an update feed is packaged: ${path}`)
  }
  // Linux loads node-pty's rebuilt build/Release; a binary node-pty prebuilt for another platform
  // never runs here.
  const prebuilds = `${APP}/resources/app.asar.unpacked/node_modules/node-pty/prebuilds/`
  const platforms = new Set(
    [...files]
      .filter((path) => path.startsWith(prebuilds))
      .map((path) => path.slice(prebuilds.length).split('/')[0] ?? '')
      .filter((platform) => !platform.startsWith('linux-')),
  )
  for (const platform of platforms)
    problems.push(
      `node-pty's prebuilt binaries for ${platform} are packaged; Linux runs build/Release`,
    )
  const asar = new Set(pkg.asar)
  for (const path of PROGRAMS) {
    if (!asar.has(path)) problems.push(`missing from app.asar: ${path}`)
  }
  for (const path of asarStrays(pkg.asar))
    problems.push(`app.asar holds a file it should not: ${path}`)

  /** @type {Array<[RegExp, string]>} */
  const postinst = [
    [
      new RegExp(
        `update-alternatives --install '/usr/bin/${quoted.name}' '${quoted.name}' '${quoted.app}/bin/${quoted.name}'`,
      ),
      `links /usr/bin/${NAME} to the launcher ${APP}/bin/${NAME}`,
    ],
    [
      new RegExp(`chmod 0755 '${quoted.app}/chrome-sandbox'`),
      'leaves chrome-sandbox 0755, not setuid',
    ],
    [
      new RegExp(`APPARMOR_PROFILE_SOURCE='${quoted.app}/resources/apparmor-profile'`),
      'names the profile',
    ],
    [
      new RegExp(`APPARMOR_PROFILE_TARGET='/etc/apparmor\\.d/${quoted.name}'`),
      `installs it as /etc/apparmor.d/${NAME}`,
    ],
    [
      /apparmor_parser --replace --write-cache --skip-read-cache "\$APPARMOR_PROFILE_TARGET"/,
      'loads it',
    ],
  ]
  for (const [pattern, what] of postinst) {
    if (!pattern.test(pkg.postinst)) problems.push(`postinst no longer ${what}`)
  }

  // An upgrade removes nothing: rpm runs the old %postun after the new %post.
  /** @type {Array<[RegExp, string]>} */
  const postrm = [
    [/^\s*upgrade\|failed-upgrade\|1\|2\) exit 0 ;;$/m, 'skips an upgrade'],
    [
      new RegExp(
        `update-alternatives --remove '${quoted.name}' '${quoted.app}/bin/${quoted.name}'`,
      ),
      `removes the launcher's alternative`,
    ],
  ]
  for (const [pattern, what] of postrm) {
    if (!pattern.test(pkg.postrm)) problems.push(`postrm no longer ${what}`)
  }

  // The launcher runs the commands that print and end as plain Node, and the binary otherwise.
  /** @type {Array<[RegExp, string]>} */
  const launcher = [
    [/^\s*ELECTRON_RUN_AS_NODE=1$/m, 'sets ELECTRON_RUN_AS_NODE'],
    [/cli="\$app\/resources\/app\.asar\/out\/main\/cli\.js"/, 'runs out/main/cli.js'],
    [/^\s*usage\) node "\$@" ;;$/m, 'runs usage as plain Node'],
    [/^\s*--version\|-v\) node --version ;;$/m, 'runs --version as plain Node'],
    [/^exec "\$binary" "\$@"$/m, 'starts the app otherwise'],
  ]
  for (const [pattern, what] of launcher) {
    if (!pattern.test(pkg.launcher))
      problems.push(`the launcher ${APP}/bin/${NAME} no longer ${what}`)
  }

  if (
    !new RegExp(
      `^profile "${quoted.name}" "${quoted.app}/${quoted.name}" flags=\\(unconfined\\) \\{$`,
      'm',
    ).test(pkg.profile)
  ) {
    problems.push(`apparmor-profile does not cover ${APP}/${NAME}`)
  }
  if (!/^\s*userns,$/m.test(pkg.profile)) problems.push('apparmor-profile does not grant userns')

  if (!new RegExp(`^Exec=${quoted.app}/${quoted.name} %U$`, 'm').test(pkg.desktop)) {
    problems.push(`${NAME}.desktop does not start ${APP}/${NAME} (or passes extra flags)`)
  }
  if (!new RegExp(`^Icon=${quoted.name}$`, 'm').test(pkg.desktop))
    problems.push(`${NAME}.desktop has no ${NAME} icon`)
  return problems
}

/**
 * @typedef {{ version: string, info: string, requires: string[], files: string[], asar: string[], postinst: string, postrm: string, launcher: string, profile: string, desktop: string }} Rpm
 * The .rpm, read with `rpm -qp`: `info` is `--info`, `requires` the lines of `--requires`,
 * `postinst` the `--scripts` output; `files` as for the .deb. Only the daily Menkar has one.
 * @param {Rpm} rpm
 * @returns {string[]} what is wrong, empty when the package is right
 */
export function checkRpm(rpm) {
  /** @type {string[]} */
  const problems = []
  const field = (/** @type {string} */ name) =>
    new RegExp(`^${name}\\s*: (.*)$`, 'm').exec(rpm.info)?.[1]?.trim()
  if (field('Name') !== 'menkar') problems.push(`rpm: Name is ${field('Name')}, not menkar`)
  if (field('Architecture') !== 'x86_64') problems.push('rpm: Architecture is not x86_64')
  if (field('Version') !== rpm.version)
    problems.push(`rpm: Version is ${field('Version')}, not ${rpm.version}`)
  if (!new RegExp(`^${REVISION}$`).test(field('Release') ?? ''))
    problems.push(`rpm: Release is ${field('Release')}, not <commits>.g<hash>[.dirty.<time>]`)
  if (!rpm.requires.some((line) => /^alsa-lib\b/.test(line.trim())))
    problems.push('rpm: Requires lacks alsa-lib (the app cannot start without it)')
  if (!rpm.files.includes('/opt/Menkar'))
    problems.push("rpm: /opt/Menkar is not the package's, so removing it leaves its folders behind")
  return [...problems, ...checkContents(rpm, 'menkar')]
}

/** @param {string[]} args */
const run = (...args) =>
  execFileSync(args[0] ?? '', args.slice(1), { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })

/**
 * Every path the sandbox installs that the daily Menkar's package also installs: none may be
 * shared, or removing one package would take the other's file with it. Directories both create
 * (`/usr`, `/usr/share/applications`) are not files of either.
 * @param {string[]} sandbox the sandbox package's paths, `dpkg-deb -c`
 * @param {string[]} menkar the daily package's
 * @param {string[]} directories the paths of either that are directories
 * @returns {string[]}
 */
export function sharedPaths(sandbox, menkar, directories) {
  const daily = new Set(menkar)
  const dirs = new Set(directories)
  return sandbox.filter((path) => daily.has(path) && !dirs.has(path))
}

/** @param {string[]} argv */
function flavourArg(argv) {
  const at = argv.indexOf('--flavour')
  if (at === -1) return 'menkar'
  const value = argv[at + 1]
  if (value === 'menkar' || value === 'sandbox') return value
  throw new Error(`--flavour is ${value ?? 'missing its value'}; it is menkar or sandbox`)
}

function main() {
  const argv = process.argv.slice(2)
  const flavour = flavourArg(argv)
  const targets = packageTargets(argv, flavour)
  const { name: NAME, app: APP, release } = FLAVOURS[flavour]
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  let present = []
  try {
    present = readdirSync(join(ROOT, release))
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error
  }
  let failed = false
  for (const target of targets) {
    const name = target === 'deb' ? `${NAME}_${version}_amd64.deb` : `${NAME}-${version}.x86_64.rpm`
    const file = join(ROOT, release, name)
    if (!present.includes(name)) {
      const command = flavour === 'menkar' ? 'package' : 'package:sandbox'
      const flag = target === 'rpm' ? ' -- --targets deb,rpm' : ''
      console.error(
        `✗ package:check: ${release}/${name} not found; run \`npm run ${command}${flag}\` first`,
      )
      failed = true
      continue
    }
    if (target === 'rpm' && !onPath('rpm2cpio')) {
      console.error(
        '✗ package:check: reading the .rpm needs rpm and cpio: sudo apt-get install rpm cpio',
      )
      failed = true
      continue
    }
    const { problems, summary } =
      target === 'deb' ? readDeb(file, version, flavour, NAME, APP) : readRpm(file, version, APP)
    for (const problem of problems) console.error(`✗ package:check: ${problem}`)
    if (problems.length) failed = true
    else
      console.log(
        `package:check: ${release}/${name} — ${summary}, launcher, command and sandbox profile in place`,
      )
  }
  if (failed) process.exit(1)
}

/** @param {string} command */
function onPath(command) {
  return (process.env.PATH ?? '')
    .split(':')
    .some((dir) => dir !== '' && existsSync(join(dir, command)))
}

/**
 * @param {string} deb
 * @param {string} version
 * @param {'menkar' | 'sandbox'} flavour
 * @param {string} NAME
 * @param {string} APP
 */
function readDeb(deb, version, flavour, NAME, APP) {
  const fileFromData = (/** @type {string} */ path) =>
    execFileSync('sh', ['-c', `dpkg-deb --fsys-tarfile "$1" | tar -xO ".${path}"`, 'sh', deb], {
      encoding: 'utf8',
    })
  // Only the header is read, so `head` closes the pipe and dpkg-deb reports a broken pipe; a
  // header that did not arrive shows as the programs missing from app.asar.
  const asarHead = execFileSync(
    'sh',
    [
      '-c',
      `dpkg-deb --fsys-tarfile "$1" 2>/dev/null | tar -xO ".$2" 2>/dev/null | head -c ${ASAR_HEADER_BYTES}`,
      'sh',
      deb,
      `${APP}/resources/app.asar`,
    ],
    { maxBuffer: 2 * ASAR_HEADER_BYTES },
  )
  const pkg = {
    version,
    control: run('dpkg-deb', '-I', deb),
    files: listed(run('dpkg-deb', '-c', deb), 5),
    asar: asarEntries(asarHead),
    postinst: run('dpkg-deb', '-I', deb, 'postinst'),
    postrm: run('dpkg-deb', '-I', deb, 'postrm'),
    launcher: fileFromData(`${APP}/bin/${NAME}`),
    profile: fileFromData(`${APP}/resources/apparmor-profile`),
    desktop: fileFromData(`/usr/share/applications/${NAME}.desktop`),
  }
  const shown = /^\s*Version: (.*)$/m.exec(pkg.control)?.[1]
  return {
    problems: checkPackage(pkg, flavour),
    summary: `version ${shown}, ${pkg.files.length} entries`,
  }
}

/**
 * @param {string} file
 * @param {string} version
 * @param {string} APP
 */
function readRpm(file, version, APP) {
  const fileFromData = (/** @type {string} */ path) =>
    execFileSync(
      'sh',
      ['-c', `rpm2cpio "$1" | cpio --quiet -i --to-stdout ".${path}"`, 'sh', file],
      {
        encoding: 'utf8',
      },
    )
  const asarHead = execFileSync(
    'sh',
    [
      '-c',
      `rpm2cpio "$1" 2>/dev/null | cpio --quiet -i --to-stdout ".$2" 2>/dev/null | head -c ${ASAR_HEADER_BYTES}`,
      'sh',
      file,
      `${APP}/resources/app.asar`,
    ],
    { maxBuffer: 2 * ASAR_HEADER_BYTES },
  )
  // `--scripts` prints the post-install and the post-remove together.
  const scripts = run('rpm', '-qp', '--scripts', file)
  const rpm = {
    version,
    info: run('rpm', '-qp', '--info', file),
    asar: asarEntries(asarHead),
    requires: run('rpm', '-qp', '--requires', file).split('\n').filter(Boolean),
    files: listed(
      execFileSync('sh', ['-c', 'rpm2cpio "$1" | cpio --quiet -t', 'sh', file], {
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
      }),
      0,
    ),
    postinst: scripts,
    postrm: scripts,
    launcher: fileFromData(`${APP}/bin/menkar`),
    profile: fileFromData(`${APP}/resources/apparmor-profile`),
    desktop: fileFromData('/usr/share/applications/menkar.desktop'),
  }
  const field = (/** @type {string} */ name) =>
    new RegExp(`^${name}\\s*: (.*)$`, 'm').exec(rpm.info)?.[1]?.trim()
  return {
    problems: checkRpm(rpm),
    summary: `version ${field('Version')}-${field('Release')}, ${rpm.files.length} entries`,
  }
}

/**
 * Absolute paths from a listing: `dpkg-deb -c` (the path is its sixth column) or `cpio -t` (the
 * whole line), each `./opt/...` or `./opt/.../`.
 * @param {string} text
 * @param {number} column
 */
function listed(text, column) {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(/\s+/).slice(column).join(' ').replace(/^\./, '').replace(/\/$/, ''))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
