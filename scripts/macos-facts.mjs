// Prints what a macOS runner answers to the questions the macOS code depends on: ps's and lsof's
// output and time, what a folder's watch reports, the system's sounds, the temporary folder's real
// path, the screen's sizes, and whether a window opens and gets the focus. It only prints: a question that fails is a
// line of the output, and the exit code is always 0. The log is public, so the programs it runs get
// no variable but ENV_KEPT, and ps shows only processes started here.
//
// Usage: node scripts/macos-facts.mjs   (on the hosted macOS runner: it opens a window)
import { execFileSync, spawn } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  watch,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { cpus, tmpdir, totalmem } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ENV_KEPT = ['PATH', 'HOME', 'TMPDIR', 'USER', 'LOGNAME', 'SHELL']

const COLUMNS = ['pid', 'ppid', 'pgid', 'tpgid', 'sess', 'tty', 'stat', 'lstart', 'ucomm', 'comm']

/**
 * The environment for what this script runs: no token a step may hold.
 * @param {Readonly<Record<string, string | undefined>>} env
 * @returns {Record<string, string>}
 */
export function childEnv(env) {
  /** @type {Record<string, string>} */
  const kept = { LC_ALL: 'C', TZ: 'UTC' }
  for (const name of ENV_KEPT) {
    const value = env[name]
    if (value !== undefined) kept[name] = value
  }
  return kept
}

/**
 * Asks each question in turn and prints its answer, or why there is none.
 * @param {readonly (readonly [string, () => string | Promise<string>])[]} questions
 * @param {(line: string) => void} print
 */
export async function report(questions, print) {
  for (const [title, ask] of questions) {
    print(`\n## ${title}`)
    try {
      print(await ask())
    } catch (error) {
      print(`no answer: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

/**
 * The times of several runs, in milliseconds.
 * @param {readonly number[]} times
 */
export function timesLine(times) {
  const sorted = [...times].sort((a, b) => a - b)
  const ms = (/** @type {number | undefined} */ value) => `${Math.round(value ?? 0)} ms`
  const middle = sorted[Math.floor(sorted.length / 2)]
  return `${times.length} runs: fastest ${ms(sorted[0])}, middle ${ms(middle)}, slowest ${ms(sorted.at(-1))}`
}

/**
 * @param {string} command
 * @param {readonly string[]} args
 */
function run(command, args) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    env: childEnv(process.env),
    timeout: 20_000,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trimEnd()
}

/** @param {() => unknown} action */
function timed(action) {
  const times = []
  for (let n = 0; n < 10; n += 1) {
    const start = performance.now()
    action()
    times.push(performance.now() - start)
  }
  return timesLine(times)
}

const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms))

/**
 * @param {string} root
 * @param {import('node:child_process').ChildProcess[]} started
 * @returns {[string, () => string | Promise<string>][]}
 */
function questions(root, started) {
  const start = (/** @type {string} */ command, /** @type {string[]} */ args) => {
    const child = spawn(command, args, { env: childEnv(process.env), stdio: 'ignore' })
    child.on('error', (error) => console.log(`${command} did not start: ${error.message}`))
    started.push(child)
    return child
  }
  const rows = (/** @type {number[]} */ pids, columns = COLUMNS) =>
    run('/bin/ps', ['-ww', '-o', columns.join(','), '-p', pids.join(',')])
  const holder = join(root, 'held.txt')
  const holdOpen = `require('fs').openSync(${JSON.stringify(holder)}, 'a'); setTimeout(() => {}, 120000)`
  return [
    [
      'The machine',
      () =>
        [
          run('/usr/bin/sw_vers', []),
          `${process.arch}, ${cpus().length} CPU (${cpus()[0]?.model}), ${Math.round(totalmem() / 2 ** 20)} MB`,
          `Node ${process.version}`,
        ].join('\n'),
    ],
    [
      'ps: a process, and the same program through a link named "other-name"',
      async () => {
        const link = join(root, 'other-name')
        symlinkSync(process.execPath, link)
        const direct = start(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'])
        const linked = start(link, ['-e', 'setTimeout(() => {}, 120000)'])
        await wait(1500)
        const pids = [process.pid, direct.pid ?? 0, linked.pid ?? 0]
        return [
          `pids: this script ${pids[0]}, direct ${pids[1]}, through the link ${pids[2]}`,
          `now, in UTC: ${run('/bin/date', [])}`,
          rows(pids),
          rows(pids, ['pid', 'args']),
        ].join('\n')
      },
    ],
    [
      'ps: a zsh in a terminal of its own, its foreground job and a detached child, before and after the shell ends',
      () => terminal(rows),
    ],
    [
      'The time ps takes for every process',
      () => {
        const all = ['-axwwo', COLUMNS.map((name) => `${name}=`).join(',')]
        const count = run('/bin/ps', all).split('\n').length
        return `${count} processes; ${timed(() => run('/bin/ps', all))}`
      },
    ],
    [
      'lsof: a file held open in the temporary folder, and the time it takes',
      async () => {
        const held = [0, 1, 2, 3].map(() => start(process.execPath, ['-e', holdOpen]).pid ?? 0)
        await wait(1500)
        const one = ['-nP', '-Fn', '-p', String(held[0])]
        const four = ['-nP', '-Fn', '-p', held.join(',')]
        return [
          `opened as ${holder}`,
          ...run('/usr/sbin/lsof', one)
            .split('\n')
            .filter((line) => line.endsWith('held.txt')),
          `one process: ${timed(() => run('/usr/sbin/lsof', one))}`,
          `four processes: ${timed(() => run('/usr/sbin/lsof', four))}`,
        ].join('\n')
      },
    ],
    [
      'fs.watch: a file renamed into a folder and deleted there',
      async () =>
        [
          `folder made just before the watch: ${await watched(join(root, 'new'), 0)}`,
          `folder made 3 s before it: ${await watched(join(root, 'settled'), 3000)}`,
        ].join('\n'),
    ],
    ['fs.watch: a change made right after the watch starts', () => lostChanges(join(root, 'lost'))],
    ['/System/Library/Sounds', () => readdirSync('/System/Library/Sounds').sort().join(' ')],
    [
      'The temporary folder',
      () => [tmpdir(), '/tmp'].map((folder) => `${folder} is ${realpathSync(folder)}`).join('\n'),
    ],
    ['The screen’s sizes, and whether a larger one can be set', () => screenSizes(root)],
    ['An Electron window: does it open and get the focus', () => electronWindow(root, started)],
  ]
}

// The foreground job: it outlives a hang-up, and starts a child in its own group and one that leaves
// the terminal's session.
const JOB = `
process.on('SIGHUP', () => {})
const { spawn } = require('child_process')
const idle = ['-e', 'setTimeout(() => {}, 60000)']
const start = (detached) => spawn(process.execPath, idle, { detached, stdio: 'ignore' }).pid
console.log('job=' + process.pid + ' child=' + start(false) + ' detached=' + start(true) + ' .')
setTimeout(() => {}, 60000)
`

/**
 * A real terminal, as the app has it: node-pty, not a pipe.
 * @param {(pids: number[]) => string} rows
 */
async function terminal(rows) {
  const { spawn: spawnPty } = createRequire(import.meta.url)('node-pty')
  const pty = spawnPty('/bin/zsh', ['-f', '-i'], { env: childEnv(process.env), cols: 200 })
  /** @type {number[]} */
  let pids = [pty.pid]
  try {
    let output = ''
    pty.onData((/** @type {string} */ data) => {
      output += data
    })
    await wait(1000)
    const prompt = rows(pids)
    pty.write(`'${process.execPath}' -e "$(cat <<'JOB'\n${JOB.trim()}\nJOB\n)"\r`)
    for (let n = 0; n < 50 && !/job=\d+ child=\d+ detached=\d+ \./.test(output); n += 1)
      await wait(200)
    const found = /job=(\d+) child=(\d+) detached=(\d+) \./.exec(output)
    if (!found) throw new Error(`the job did not start; the terminal ends: ${output.slice(-500)}`)
    pids = [pty.pid, ...found.slice(1).map(Number)]
    const running = rows(pids)
    process.kill(pty.pid, 'SIGHUP')
    await wait(1500)
    return [
      `pids: shell ${pids[0]}, foreground job ${pids[1]}, its child ${pids[2]}, detached ${pids[3]}`,
      `the shell at its prompt:\n${prompt}`,
      `with the job running:\n${running}`,
      `1.5 s after the shell's SIGHUP:\n${rows(pids)}`,
    ].join('\n')
  } finally {
    for (const pid of pids) {
      try {
        process.kill(pid, 'SIGKILL')
      } catch {
        // It ended already.
      }
    }
  }
}

/**
 * How many changes reach a watch when they are made `delay` ms after it starts.
 * @param {string} root
 */
async function lostChanges(root) {
  mkdirSync(root)
  const lines = []
  for (const delay of [0, 50, 200, 500]) {
    let seen = 0
    for (let n = 0; n < 10; n += 1) {
      const folder = join(root, `${delay}-${n}`)
      mkdirSync(folder)
      await wait(50)
      let told = false
      const watcher = watch(folder, (_type, name) => {
        told ||= name === 'a'
      })
      if (delay > 0) await wait(delay)
      writeFileSync(join(folder, 'a'), '')
      await wait(600)
      watcher.close()
      if (told) seen += 1
    }
    lines.push(`${delay} ms after it starts: ${seen} of 10 seen`)
  }
  return lines.join('\n')
}

// CoreGraphics, through the compiler the runner has: the modes, then the largest up to 1920 wide,
// for this login session only.
const SCREEN = `
import CoreGraphics
let id = CGMainDisplayID()
let size = { () -> String in "\\(CGDisplayPixelsWide(id)) x \\(CGDisplayPixelsHigh(id))" }
let modes = (CGDisplayCopyAllDisplayModes(id, nil) as? [CGDisplayMode]) ?? []
print("now \\(size()); modes:", modes.map { "\\($0.width)x\\($0.height)" }.joined(separator: " "))
if let best = modes.filter({ $0.width <= 1920 }).max(by: { $0.width * $0.height < $1.width * $1.height }) {
  var config: CGDisplayConfigRef?
  CGBeginDisplayConfiguration(&config)
  CGConfigureDisplayWithDisplayMode(config, id, best, nil)
  let result = CGCompleteDisplayConfiguration(config, .forSession)
  print("asked for \\(best.width)x\\(best.height): error \\(result.rawValue), now \\(size())")
}
`

/** @param {string} root */
function screenSizes(root) {
  const file = join(root, 'screen.swift')
  writeFileSync(file, SCREEN)
  return execFileSync('/usr/bin/swift', [file], {
    encoding: 'utf8',
    env: childEnv(process.env),
    timeout: 120_000,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trimEnd()
}

/**
 * The events a watch of `folder` gives, each as its type and the name it carries.
 * @param {string} folder
 * @param {number} settleMs
 */
async function watched(folder, settleMs) {
  mkdirSync(folder)
  await wait(settleMs)
  /** @type {string[]} */
  const events = []
  const watcher = watch(folder, (type, name) => events.push(`${type} ${name}`))
  watcher.on('error', (error) => events.push(`error ${error.message}`))
  await wait(500)
  writeFileSync(`${folder}.tmp`, '{}')
  renameSync(`${folder}.tmp`, join(folder, 'request.json'))
  await wait(1000)
  rmSync(join(folder, 'request.json'))
  await wait(1000)
  watcher.close()
  return events.length > 0 ? events.join(', ') : 'no event'
}

// Run by Electron. It answers on stdout, one JSON line.
const WINDOW_MAIN = `
const { app, BrowserWindow, screen } = require('electron')
app.setPath('userData', require('node:path').join(__dirname, 'profile'))
const events = []
app.on('browser-window-focus', () => events.push('focus'))
app.on('browser-window-blur', () => events.push('blur'))
app.whenReady().then(async () => {
  const window = new BrowserWindow({ width: 800, height: 600 })
  window.on('show', () => events.push('show'))
  await window.loadURL('data:text/html,<title>facts</title><input autofocus>')
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const look = async () => ({
    visible: window.isVisible(),
    focused: window.isFocused(),
    pageHasFocus: await window.webContents.executeJavaScript('document.hasFocus()'),
  })
  await wait(3000)
  const opened = await look()
  app.focus({ steal: true })
  window.focus()
  await wait(2000)
  const asked = await look()
  const { size, workArea, scaleFactor } = screen.getPrimaryDisplay()
  const answer = { opened, afterAskingForFocus: asked, events, size, workArea, scaleFactor }
  process.stdout.write('FACTS ' + JSON.stringify(answer) + '\\n', () => app.exit(0))
})
`

/**
 * @param {string} root
 * @param {import('node:child_process').ChildProcess[]} started
 * @returns {Promise<string>}
 */
function electronWindow(root, started) {
  const folder = join(root, 'window')
  mkdirSync(folder)
  writeFileSync(join(folder, 'package.json'), '{"name":"facts","main":"main.cjs"}\n')
  writeFileSync(join(folder, 'main.cjs'), WINDOW_MAIN)
  const binary = /** @type {string} */ (createRequire(import.meta.url)('electron'))
  return new Promise((done) => {
    const child = spawn(binary, [folder], {
      env: childEnv(process.env),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    started.push(child)
    let out = ''
    let err = ''
    child.stdout.on('data', (data) => {
      out += data
    })
    child.stderr.on('data', (data) => {
      err += data
    })
    const timer = setTimeout(() => child.kill('SIGKILL'), 45_000)
    child.on('error', (error) => done(`Electron did not start: ${error.message}`))
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      const line = out.split('\n').find((each) => each.startsWith('FACTS '))
      done(
        line?.slice('FACTS '.length) ??
          `no answer (exit ${code}, signal ${signal}); its stderr ends:\n${err.slice(-2000)}`,
      )
    })
  })
}

async function main() {
  // Elsewhere the window would open on a person's own screen.
  if (process.platform !== 'darwin' || process.env.GITHUB_ACTIONS !== 'true') {
    console.log('macos-facts: only for the hosted macOS runner; nothing asked')
    return
  }
  /** @type {import('node:child_process').ChildProcess[]} */
  const started = []
  const root = mkdtempSync(join(tmpdir(), 'menkar-facts-'))
  await report(questions(root, started), (line) => console.log(line))
  for (const child of started) child.kill('SIGKILL')
  rmSync(root, { recursive: true, force: true })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .catch((error) => console.log(`macos-facts stopped: ${error}`))
    .finally(() => process.exit(0))
}
