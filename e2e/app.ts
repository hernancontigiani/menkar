import { execFile } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  _electron,
  type ElectronApplication,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test'
import type { MenkarApi } from '../src/shared/ipc'
import { ensureDisplay } from './display'
import { catppuccin } from './fixtures'
import { e2ePath, foreignEntries } from './path'
import { dirsEnv, ELECTRON, MAC, refuseOnAPersonsScreen } from './system'

export interface LaunchedApp {
  readonly root: string
  // The environment the app runs with, for a second process that must reach the same instance.
  readonly env: Readonly<Record<string, string>>
  readonly app: ElectronApplication
  readonly window: Page
  close(): Promise<void>
}

// The app runs against a throwaway HOME and XDG set, so a run never reads or writes the
// developer's own directories, and its shell starts without their rc files.
export interface LaunchOptions {
  // Fills the temporary HOME before the app starts (transcripts, a fake agent on the PATH); what
  // it returns is added to the app's environment.
  readonly prepare?: (dirs: {
    readonly root: string
    readonly home: string
  }) =>
    | Readonly<Record<string, string>>
    | undefined
    | Promise<Readonly<Record<string, string>> | undefined>
  // Chromium switches added to the launch, such as a fixed device scale factor.
  readonly args?: readonly string[]
  // Chromium's sandbox on: Playwright otherwise adds --no-sandbox to every launch.
  readonly sandbox?: boolean
}

// Every window the suite opens. Xvfb has no GPU: Chromium tries to start its GPU process with
// hardware GL, which fails, then falls back to software compositing. On a loaded runner all three
// tries failed, no GPU process was left, and the first renderer waited for it for good, its window
// never drawn. With the GPU off it goes to software compositing at once, the same as it ends up.
// macOS has neither X11 nor that GPU; there the run's HOME has no keychain, which Chromium would ask
// the person at the screen about.
export const WINDOW_SWITCHES: readonly string[] = MAC
  ? ['--use-mock-keychain']
  : ['--ozone-platform=x11', '--disable-gpu']

export async function launchApp(options: LaunchOptions = {}): Promise<LaunchedApp> {
  refuseOnAPersonsScreen()
  await bounded(ensureDisplay(), 15_000, "this worker's X server")
  // Resolved: macOS's temporary folder is behind a link, and a program started in a folder answers
  // with the real one.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'menkar-e2e-')))
  const home = join(root, 'home')
  mkdirSync(home)
  // A pane's shell is a login shell on macOS, whose /etc/bashrc sets a prompt of the machine's name
  // and the folder; this gives back bash's own, as Linux's has, so a test reads the same prompt.
  if (MAC) writeFileSync(join(home, '.bash_profile'), "PS1='\\s-\\v\\$ '\n")
  const extraEnv = (await options.prepare?.({ root, home })) ?? {}
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value
  }
  Object.assign(env, {
    HOME: home,
    ...dirsEnv(root),
    SHELL: '/bin/bash',
    PATH: e2ePath(root),
    ...extraEnv,
  })
  const foreign = foreignEntries(env.PATH ?? '', root, resolve('.'))
  if (foreign.length > 0) {
    rmSync(root, { recursive: true, force: true })
    throw new Error(`e2e PATH reaches the machine's own folders: ${foreign.join(', ')}`)
  }
  delete env.ELECTRON_RENDERER_URL
  // On a Wayland desktop Electron would open its window on the developer's screen and ignore
  // xvfb-run's DISPLAY.
  delete env.WAYLAND_DISPLAY
  env.XDG_SESSION_TYPE = 'x11'
  // MENKAR_E2E_EXECUTABLE runs the suite against a packaged build instead of `out/`.
  const executable = process.env.MENKAR_E2E_EXECUTABLE
  const args = [...WINDOW_SWITCHES, ...(options.args ?? [])]
  const sandbox = options.sandbox === true ? { chromiumSandbox: true } : {}
  const launch = () =>
    _electron.launch(
      executable
        ? { executablePath: executable, args, env, ...sandbox }
        : { args: [...args, '.'], env, ...sandbox },
    )
  // ETXTBSY: the kernel refuses to run a binary some process holds open for writing. No test
  // writes Electron's, yet a hosted runner refused it for seconds at the suite's start; Playwright
  // reports that spawn error as ETXTBSY or as "Process failed to launch!". The launch is tried
  // once more after no process holds the binary for writing; who held it goes in the test's
  // annotations.
  const binary = resolve(executable ?? ELECTRON)
  const app = await launch().catch(async (error: unknown) => {
    if (!/ETXTBSY|Process failed to launch/.test(String(error))) throw error
    const seen = new Set<string>()
    for (const until = Date.now() + 15_000; Date.now() < until; ) {
      const now = writersOf(binary)
      for (const writer of now) seen.add(writer)
      if (now.length === 0) break
      await new Promise((done) => setTimeout(done, 200))
    }
    const held = seen.size > 0 ? [...seen].join('; ') : 'no process found holding it'
    test.info().annotations.push({
      type: 'electron busy',
      description: `${String(error)}; writers: ${held}`,
    })
    return launch().catch((again: unknown) => {
      throw new Error(`${String(again)}, after ${String(error)}; writers: ${held}`)
    })
  })
  const stderr = tail(app)
  await recordUncaught(app)
  const window = await app.firstWindow()
  // The first window exists before its script runs: a key or a click sent earlier finds no
  // handler and is lost. The header's Settings button is built just before the key handlers.
  await window
    .waitForSelector('#settings-button', { state: 'attached', timeout: 30_000 })
    .catch(async (error: unknown) => {
      throw new Error(
        `${error instanceof Error ? error.message : String(error)}; ${await responsive(app, stderr)}`,
      )
    })
  return {
    root,
    env,
    app,
    window,
    async close() {
      const thrown = await uncaught(app)
      try {
        await bounded(endSessions(app), 15_000, "ending the app's sessions")
        await bounded(app.close(), 15_000, 'closing the app')
      } catch (error) {
        if (!(error instanceof Late)) throw error
        failed(`${error.message}; ${await responsive(app, stderr)}`)
        ended(app)
        return
      }
      rmSync(root, { recursive: true, force: true })
      if (thrown.length > 0) failed(`the main process threw, uncaught:\n${thrown.join('\n---\n')}`)
    },
  }
}

// An app that did not end when asked would hold its worker for a minute and then take it down, and
// the tests after it with it: it is killed, by its pid, once that is said. The test has failed already.
function ended(app: ElectronApplication): void {
  const child = app.process()
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return
  failed(`the app did not end when its test closed it, so its main process ${child.pid} was killed`)
  try {
    process.kill(child.pid, 'SIGKILL')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error
  }
}

// Fails the test without throwing: an app is closed in a test's `finally`, where a throw takes the
// place of the error that brought the test there, and both must be seen.
function failed(message: string): void {
  expect.soft(false, message).toBe(true)
}

// An exception nothing catches in the main process makes Electron open a modal error box, which
// on Xvfb nobody closes: main's thread waits in it, and main and every window stop answering.
// With a listener of the test's own Electron opens none; the error is kept, and the test fails
// with it when it closes the app.
async function recordUncaught(app: ElectronApplication): Promise<void> {
  await app.evaluate(() => {
    const kept: string[] = []
    ;(globalThis as unknown as { menkarE2eUncaught: string[] }).menkarE2eUncaught = kept
    process.on('uncaughtException', (error: Error) => {
      kept.push(error.stack ?? String(error))
    })
  })
}

// An app already ended, or one that no longer answers, has nothing to read: a hang is named by
// what closes the app next.
async function uncaught(app: ElectronApplication): Promise<readonly string[]> {
  return bounded(
    app.evaluate(
      () => (globalThis as unknown as { menkarE2eUncaught?: string[] }).menkarE2eUncaught ?? [],
    ),
    5_000,
    "reading main's uncaught exceptions",
  ).catch(() => [])
}

// The processes holding `file` open for writing, as "<pid> <command line>": a file descriptor
// whose flags have O_WRONLY or O_RDWR set.
function writersOf(file: string): string[] {
  if (MAC) return []
  const writers: string[] = []
  for (const pid of readdirSync('/proc').filter((entry) => /^\d+$/.test(entry))) {
    try {
      for (const fd of readdirSync(`/proc/${pid}/fd`)) {
        if (readlinkSync(`/proc/${pid}/fd/${fd}`) !== file) continue
        const flags = /^flags:\s+([0-7]+)$/m.exec(readFileSync(`/proc/${pid}/fdinfo/${fd}`, 'utf8'))
        if ((Number.parseInt(flags?.[1] ?? '0', 8) & 3) === 0) continue
        const command = readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ').trim()
        writers.push(`${pid} ${command}`)
      }
    } catch {
      // gone meanwhile, or not ours to read
    }
  }
  return writers
}

class Late extends Error {}

// A wait that has no timeout of its own, given one that names it: a test that times out while
// one of these hangs otherwise says nothing of where.
async function bounded<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Late(`${what}: not done after ${ms} ms`)), ms)
  })
  try {
    return await Promise.race([promise, late])
  } finally {
    clearTimeout(timer)
  }
}

// Which side stopped answering, for a hang seen only on a machine nobody watches: the main
// process, and each window's renderer.
async function responsive(app: ElectronApplication, stderr: () => string): Promise<string> {
  const answers = (promise: Promise<unknown>) =>
    bounded(promise, 5_000, 'no answer').then(
      () => 'answers',
      (error: unknown) => `does not answer (${error instanceof Error ? error.message : error})`,
    )
  const main = await answers(app.evaluate(() => 1))
  const windows = await Promise.all(
    app
      .windows()
      .map(
        async (page) =>
          `${page.url()} ${await answers(page.evaluate(() => 1))}, ${await question(page)}`,
      ),
  )
  if (MAC)
    return [
      `main ${main}`,
      ...windows,
      `main's threads: ${await sampled(app.process().pid)}`,
      `main's last stderr lines:\n${stderr()}`,
    ].join('; ')
  return [
    `main ${main}`,
    await processState(app),
    ...windows,
    `main's threads: ${threads(app.process().pid)}`,
    await mainStack(app.process().pid),
    ...(await Promise.all(
      chromiumChildren(app.process().pid).map(
        async ({ pid, type }) =>
          `${type} ${pid}'s threads: ${threads(pid)}; ${await mainStack(pid, type)}`,
      ),
    )),
    `main's last stderr lines:\n${stderr()}`,
  ].join('; ')
}

// macOS's own sampler: where each thread of a process spends a second, without root.
function sampled(pid: number | undefined): Promise<string> {
  if (pid === undefined) return Promise.resolve('no pid')
  return new Promise((done) => {
    execFile(
      '/usr/bin/sample',
      [String(pid), '1', '-mayDie'],
      { timeout: 20_000, maxBuffer: 1 << 24 },
      (error, out) => done(error ? `(sample failed: ${error.message})` : out.slice(0, 6000)),
    )
  })
}

// The question a window waits on, which holds a quit for good when nobody answers it. The failure
// screenshot cannot show it: Playwright takes that one before it asks the app to quit.
function question(page: Page): Promise<string> {
  return bounded(page.locator('.dialog').allInnerTexts(), 5_000, 'reading its dialog').then(
    (texts) =>
      texts.length === 0 ? 'no dialog open' : `asking "${texts.join(' / ').replace(/\s+/g, ' ')}"`,
    (error: unknown) => `its dialog not read (${error instanceof Error ? error.message : error})`,
  )
}

// The last lines the app wrote to its stderr, kept from the launch on.
function tail(app: ElectronApplication, keep = 40): () => string {
  const lines: string[] = []
  let partial = ''
  app.process().stderr?.on('data', (chunk: Buffer) => {
    const parts = (partial + chunk.toString('utf8')).split('\n')
    partial = parts.pop() ?? ''
    lines.push(...parts)
    lines.splice(0, Math.max(0, lines.length - keep))
  })
  return () => [...lines, partial].join('\n')
}

// Each thread of the main process as "name state wchan", the main thread first and the others
// grouped: which kernel wait a stuck thread sleeps in tells a blocked syscall from an idle loop.
function threads(pid: number | undefined): string {
  if (pid === undefined) return 'no pid'
  const read = (path: string) => {
    try {
      return readFileSync(path, 'utf8').trim()
    } catch {
      return '?'
    }
  }
  const counts = new Map<string, number>()
  let first = ''
  let tids: string[]
  try {
    tids = readdirSync(`/proc/${pid}/task`)
  } catch {
    return 'not in /proc'
  }
  for (const tid of tids) {
    const dir = `/proc/${pid}/task/${tid}`
    const state = read(`${dir}/stat`).split(') ')[1]?.split(' ')[0] ?? '?'
    const line = `${read(`${dir}/comm`)} ${state} ${read(`${dir}/wchan`)}`
    if (tid === String(pid)) first = line
    else counts.set(line, (counts.get(line) ?? 0) + 1)
  }
  return [
    `main thread ${first}`,
    ...[...counts].map(([line, n]) => (n > 1 ? `${n}× ${line}` : line)),
  ].join(', ')
}

// The main thread's syscall, kernel stack and native backtrace. They need root under Yama's
// ptrace scope: a hosted runner has a passwordless sudo, a developer's machine says so and goes on.
async function mainStack(pid: number | undefined, who = 'main'): Promise<string> {
  if (pid === undefined) return 'no pid'
  const run = (command: string, args: string[]) =>
    new Promise<string>((done) => {
      execFile(command, args, { timeout: 20_000, maxBuffer: 1 << 20 }, (error, out, err) =>
        done(error ? `(${command} failed: ${String(err || error.message).trim()})` : out.trim()),
      )
    })
  const kernel = await run('sudo', [
    '-n',
    'cat',
    `/proc/${pid}/task/${pid}/syscall`,
    `/proc/${pid}/task/${pid}/stack`,
  ])
  const native = await run('sudo', [
    '-n',
    'gdb',
    '-q',
    '-batch',
    '-nx',
    '-p',
    String(pid),
    '-ex',
    'bt 40',
  ])
  const frames = native
    .split('\n')
    .filter((line) => /^#\d+/.test(line) || line.startsWith('('))
    .join('\n')
  return `${who}'s main thread in the kernel:\n${kernel}\n${who}'s main thread's backtrace:\n${frames}`
}

// The app's Chromium processes (renderers, GPU, utility, zygotes), descendants of main, with the
// type their command line gives: a renderer stuck alone looks, from main, like a window that
// never answers.
function chromiumChildren(root: number | undefined): { pid: number; type: string }[] {
  if (root === undefined) return []
  const parents = new Map<number, number>()
  for (const entry of readdirSync('/proc').filter((e) => /^\d+$/.test(e))) {
    try {
      const ppid = Number(readFileSync(`/proc/${entry}/stat`, 'utf8').split(') ')[1]?.split(' ')[1])
      parents.set(Number(entry), ppid)
    } catch {
      // gone meanwhile
    }
  }
  const under = (pid: number): boolean => {
    for (let p = parents.get(pid); p !== undefined && p > 1; p = parents.get(p))
      if (p === root) return true
    return false
  }
  const found: { pid: number; type: string }[] = []
  for (const pid of parents.keys()) {
    if (!under(pid)) continue
    try {
      const type = /--type=(\S+)/.exec(
        readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' '),
      )
      if (type?.[1]) found.push({ pid, type: type[1] })
    } catch {
      // gone meanwhile
    }
  }
  return found
}

// The main process as the kernel sees it: gone, or its state letter and the CPU it used over one
// second, so a process stuck waiting tells apart from one busy in a loop.
async function processState(app: ElectronApplication): Promise<string> {
  const child = app.process()
  if (child.exitCode !== null || child.signalCode !== null)
    return `main exited (${child.exitCode ?? child.signalCode})`
  const stat = () => {
    try {
      const fields = readFileSync(`/proc/${child.pid}/stat`, 'utf8').split(') ')[1]?.split(' ')
      return { state: fields?.[0] ?? '?', ticks: Number(fields?.[11]) + Number(fields?.[12]) }
    } catch {
      return null
    }
  }
  const first = stat()
  await new Promise((done) => setTimeout(done, 1000))
  const second = stat()
  if (!first || !second) return `main ${child.pid} not in /proc`
  return `main ${child.pid} state ${second.state}, ${second.ticks - first.ticks} CPU ticks in 1 s`
}

// A running agent makes closing the window ask: a test's end closes its tabs first, then stops
// the orchestrator's workers Close all leaves running in the background. Every session with a tab,
// not only those with a pane: a worker still starting gets its pane later, and the quit then asks.
export async function endSessions(app: ElectronApplication): Promise<void> {
  for (const page of app.windows()) {
    await page
      .evaluate(async () => {
        const menkar = (
          globalThis as unknown as {
            menkar?: {
              window: {
                act(a: { type: string; session?: string }): Promise<unknown>
                state(): Promise<{ tabbed: readonly string[] }>
              }
            }
          }
        ).menkar
        if (!menkar) return
        await menkar.window.act({ type: 'closeAllTabs' })
        for (const session of (await menkar.window.state()).tabbed)
          await menkar.window.act({ type: 'stopSession', session })
      })
      .catch(() => undefined)
  }
}

// A start waits for the CLI's version: a stand-in that answers only once told holds it there.
export function holdVersion(root: string, home: string) {
  const claude = join(root, 'bin', 'claude')
  const asked = join(home, 'version-asked')
  const go = join(home, 'version-go')
  renameSync(claude, `${claude}-held`)
  writeFileSync(
    `${claude}.tmp`,
    `#!/bin/sh
if [ "$1" = --version ]; then
  : > "${asked}"
  until [ -e "${go}" ]; do sleep 0.05; done
fi
exec "${claude}-held" "$@"
`,
    { mode: 0o755 },
  )
  renameSync(`${claude}.tmp`, claude)
  return { asked: () => existsSync(asked), release: () => writeFileSync(go, '') }
}

// A click whose effect is closing its window: the window can be gone before Playwright's click
// returns, which it reports as a failure of the click. A click on a page that closed has landed.
export async function clickToClose(page: Page, target: Locator): Promise<void> {
  await target.click().catch((error: unknown) => {
    if (!page.isClosed()) throw error
  })
}

// Restart now, asked without its answer: the app can be gone before the call returns, as above.
export async function restartNow(page: Page): Promise<void> {
  await page
    .evaluate(
      () => void (globalThis as unknown as { menkar: MenkarApi }).menkar.preferences.restart(),
    )
    .catch((error: unknown) => {
      if (!page.isClosed()) throw error
    })
}

export async function terminalText(window: Page): Promise<string> {
  const rows = await window.locator('.xterm-rows > div').allTextContents()
  return rows.join('\n')
}

// What a pane's agent has written so far, as the main process holds it. The rows of a tab not
// shown are no proof of an agent's output: xterm does not draw a terminal whose element is hidden,
// so a tab hidden before its first frame keeps blank rows long after its agent printed.
export function paneOutput(window: Page, pane: string): Promise<string> {
  return window.evaluate(
    async (id) =>
      (await (globalThis as unknown as { menkar: MenkarApi }).menkar.panes.attach(id)).buffer,
    pane,
  )
}

// Every agent pane's output, in the order of the window's tabs and their panes.
export async function panesOutput(window: Page): Promise<string[]> {
  const panes = await window.evaluate(async () => {
    const s = await (globalThis as unknown as { menkar: MenkarApi }).menkar.window.state()
    return s?.tabs.flatMap((tab) => tab.panes.map((p) => p.id)) ?? []
  })
  return Promise.all(panes.map((pane) => paneOutput(window, pane)))
}

// A start that reopens one saved tab: a Cursor session whose stand-in `cursor-agent` replaces
// itself with a plain bash, so the tab shows a shell prompt. Never the real agent. Cursor, because
// its command carries no `--settings` and so writes nothing into the config directory.
export const CURSOR_SESSION = 'c0ffee01'

export function savedCursorTab(
  dirs: { readonly root: string; readonly home: string },
  settings: Readonly<Record<string, unknown>> = {},
  // The session's folder, made if missing; HOME unless given.
  cwd: string = dirs.home,
): Record<string, string> {
  mkdirSync(cwd, { recursive: true })
  const bin = join(dirs.root, 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'cursor-agent'), '#!/bin/sh\nexec /bin/bash --norc --noprofile -i\n')
  chmodSync(join(bin, 'cursor-agent'), 0o755)
  const folder = cwd.slice(1).replace(/[^A-Za-z0-9]/g, '-')
  const transcripts = join(
    dirs.home,
    '.cursor',
    'projects',
    folder,
    'agent-transcripts',
    CURSOR_SESSION,
  )
  mkdirSync(transcripts, { recursive: true })
  writeFileSync(
    join(transcripts, `${CURSOR_SESSION}.jsonl`),
    `${JSON.stringify({ role: 'user', message: { content: [{ type: 'text', text: '<user_query>hello</user_query>' }] } })}\n`,
  )
  const config = join(dirs.root, 'config', 'menkar')
  mkdirSync(config, { recursive: true })
  const project = 'aaaaaaaaaaaa'
  writeFileSync(
    join(config, 'projects.json'),
    JSON.stringify({
      version: 1,
      current: project,
      projects: [{ id: project, name: 'Default', members: [CURSOR_SESSION], groups: [] }],
      windows: [
        {
          current: project,
          tabs: { [project]: [{ panes: [CURSOR_SESSION], orientation: 'horizontal' }] },
        },
      ],
    }),
  )
  writeFileSync(
    join(config, 'state.json'),
    JSON.stringify({
      settings: {
        terminal_theme: catppuccin(settings.color_scheme),
        terminal_colors: 'theme',
        ui_style: 'tui',
        ...settings,
      },
    }),
  )
  return { PATH: e2ePath(dirs.root, bin) }
}

// What the app saved in its state.json: nothing until something is saved, so a fresh start has none.
export function savedState(root: string) {
  const file = join(root, 'config', 'menkar', 'state.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
}
