// Decision 1.9 as amended (2026-11-10): closing hangs up, and nothing of the pty may be left after
// it. The agent here ignores SIGHUP, as Claude Code's background backend does when it does not own
// the terminal, so only the reaper's SIGTERM/SIGKILL ends it. Each way a pty is closed is checked:
// close tab, Stop, close a window, quit with the last window, Restart now.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { processState as state } from '../tests/factories/processes'
import {
  CURSOR_SESSION,
  clickToClose,
  holdVersion,
  type LaunchedApp,
  launchApp,
  restartNow,
  savedCursorTab,
} from './app'
import { CLIENT, clientWork } from './fixtures'
import { MAC } from './system'

const AGENT = `
process.stdin.setRawMode(true)
process.stdin.resume()
process.stdin.on('data', () => {})
process.stdin.on('error', () => {})
process.stdout.on('error', () => {})
process.on('SIGHUP', () => {})
require('node:fs').writeFileSync(process.env.AGENT_PID_FILE, String(process.pid))
process.stdout.write('agent-ready\\n')
if (process.argv[2] === 'stop') setTimeout(() => process.kill(process.pid, 'SIGSTOP'), 200)
setInterval(() => { try { process.stdout.write('') } catch {} }, 500)
`

async function launch(
  how: 'run' | 'stop' = 'run',
): Promise<{ launched: LaunchedApp; page: Page; agent: number }> {
  let pidFile = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      const env = savedCursorTab(dirs)
      const script = join(dirs.root, 'bin', 'agent.js')
      pidFile = join(dirs.root, 'agent-pid.txt')
      writeFileSync(script, AGENT)
      writeFileSync(
        join(dirs.root, 'bin', 'cursor-agent'),
        `#!/bin/sh\n[ "$1" = --version ] && exit 0\nAGENT_PID_FILE='${pidFile}' exec '${process.execPath}' '${script}' ${how}\n`,
      )
      return env
    },
  })
  const page = launched.window
  let agent = 0
  await expect
    .poll(
      () => {
        try {
          agent = Number(readFileSync(pidFile, 'utf8'))
        } catch {
          agent = 0
        }
        return agent
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0)
  await expect.poll(() => state(agent)).toBe(how === 'stop' ? 'T' : 'S')
  return { launched, page, agent }
}

const act = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) =>
      (
        globalThis as unknown as { menkar: { window: { act(a: unknown): Promise<unknown> } } }
      ).menkar.window.act(a),
    action,
  )

const firstTab = (page: Page) =>
  page.evaluate(() =>
    (
      globalThis as unknown as {
        menkar: { window: { state(): Promise<{ tabs: { id: string }[] }> } }
      }
    ).menkar.window
      .state()
      .then((s) => s.tabs[0]?.id),
  )

const gone = (agent: number) => expect.poll(() => state(agent), { timeout: 10_000 }).toBeNull()

const exited = (launched: LaunchedApp) =>
  new Promise<void>((resolve) => {
    const child = launched.app.process()
    if (child.exitCode !== null) resolve()
    else child.once('exit', () => resolve())
  })

test('closing the tab ends an agent that ignores SIGHUP', async () => {
  const { launched, page, agent } = await launch()
  try {
    await act(page, { type: 'closeTab', tab: await firstTab(page), force: true })
    await gone(agent)
  } finally {
    await launched.close()
  }
})

test('closing the tab ends an agent that is stopped and ignores SIGHUP', async () => {
  const { launched, page, agent } = await launch('stop')
  try {
    await act(page, { type: 'closeTab', tab: await firstTab(page), force: true })
    await gone(agent)
  } finally {
    await launched.close()
  }
})

test('Stop ends an agent that ignores SIGHUP', async () => {
  const { launched, page, agent } = await launch()
  try {
    await act(page, { type: 'stopSession', session: CURSOR_SESSION })
    await gone(agent)
  } finally {
    await launched.close()
  }
})

test('closing a window that is not the last ends its agent, the app running on', async () => {
  const { launched, page, agent } = await launch()
  try {
    await act(page, { type: 'newWindowWithProject', name: 'Other' })
    await expect.poll(() => launched.app.windows().length).toBe(2)
    // The window closes under the call, so its answer never comes.
    void act(page, { type: 'confirmClose' }).catch(() => undefined)
    await expect.poll(() => launched.app.windows().length).toBe(1)
    await gone(agent)
  } finally {
    await launched.close()
  }
})

test('quitting with the last window waits for its agent to be ended, then exits', async () => {
  test.skip(MAC, 'a Mac runs on with no window: its twin is "on a Mac, closing the last window …"')
  const { launched, page, agent } = await launch()
  try {
    const done = exited(launched)
    // The window closes under the call, so its answer never comes.
    void act(page, { type: 'confirmClose' }).catch(() => undefined)
    await done
    // The app is gone; what it hung up must be gone with it, not left to the user's systemd.
    expect(state(agent)).toBeNull()
  } finally {
    await launched.close().catch(() => undefined)
  }
})

test('on a Mac, closing the last window ends its agent and the app runs on with no window', async () => {
  test.skip(!MAC, 'a Mac alone keeps the app with no window')
  const { launched, page, agent } = await launch()
  let ended = false
  launched.app.process().once('exit', () => {
    ended = true
  })
  try {
    // The window closes under the call, so its answer never comes.
    void act(page, { type: 'confirmClose' }).catch(() => undefined)
    await expect.poll(() => launched.app.windows().length).toBe(0)
    await gone(agent)
    await new Promise((done) => setTimeout(done, 1000))
    expect(ended).toBe(false)
  } finally {
    await launched.close()
  }
})

test('Restart now waits for the agent to be ended before the app exits', async () => {
  const { launched, page, agent } = await launch()
  try {
    await launched.app.evaluate(({ app }) => {
      app.relaunch = () => undefined
    })
    const done = exited(launched)
    await restartNow(page)
    await done
    expect(state(agent)).toBeNull()
  } finally {
    await launched.close().catch(() => undefined)
  }
})

const NEXT_TABS = [CLIENT.login, CLIENT.api]

// `login` runs, ignoring SIGHUP, so the quit waits for it; `api` is held before it has a pane.
async function launchWithStart() {
  let ran = ''
  let hungUp = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      const env = clientWork(dirs, { tabs: [['login']] })
      const projects = join(dirs.root, 'config', 'menkar', 'projects.json')
      const saved = JSON.parse(readFileSync(projects, 'utf8'))
      // Only a team's session waits for the CLI's version.
      saved.projects[0].orchestration = { on: true, orchestrator: CLIENT.login }
      saved.projects[0].parents = { [CLIENT.api]: CLIENT.login }
      writeFileSync(projects, JSON.stringify(saved))
      ran = join(dirs.root, 'ran.txt')
      const claude = join(dirs.root, 'bin', 'claude')
      const ignore = join(dirs.root, 'bin', 'ignore-hup.cjs')
      hungUp = join(dirs.root, 'hung-up.txt')
      writeFileSync(
        ignore,
        // Nor does it end with its terminal: only the reaper's SIGTERM ends it.
        `process.on('SIGHUP', () => require('node:fs').writeFileSync('${hungUp}', ''))
process.exit = () => {}
process.on('uncaughtException', () => {})
setInterval(() => {}, 1000)
`,
      )
      renameSync(claude, `${claude}-agent`)
      writeFileSync(
        claude,
        `#!/bin/sh
[ "$1" = --version ] && exec '${claude}-agent' "$@"
echo "$$ $*" >> '${ran}'
NODE_OPTIONS="--require ${ignore}" exec '${claude}-agent' "$@"
`,
        { mode: 0o755 },
      )
      return env
    },
  })
  const page = launched.window
  const starts = () =>
    existsSync(ran)
      ? readFileSync(ran, 'utf8')
          .trim()
          .split('\n')
          .map((line) => ({ pid: Number(line.split(' ')[0]), api: line.includes(CLIENT.api) }))
      : []
  await expect.poll(() => starts().length).toBe(1)
  await expect(page.locator('.xterm-rows')).toContainText('stand-in claude ready')
  const version = holdVersion(launched.root, join(launched.root, 'home'))
  void act(page, { type: 'openSession', session: CLIENT.api }).catch(() => undefined)
  await expect.poll(version.asked).toBe(true)
  return { launched, version, starts, waiting: () => existsSync(hungUp) }
}

const savedTabs = (launched: LaunchedApp): string[] =>
  JSON.parse(
    readFileSync(join(launched.root, 'config', 'menkar', 'projects.json'), 'utf8'),
  ).windows.flatMap((w: { tabs: Record<string, { panes: string[] }[]> }) =>
    Object.values(w.tabs).flatMap((tabs) => tabs.flatMap((tab) => tab.panes)),
  )

for (const [how, leave] of [
  [
    'the last window closes',
    async ({ app, window }: LaunchedApp) => {
      const main = await app.browserWindow(window)
      await main.evaluate((w) => w.close())
      await expect(window.locator('.dialog .heading')).toHaveText('Stop 1 running session(s)?')
      await clickToClose(window, window.locator('.dialog button', { hasText: 'Stop and close' }))
    },
  ],
  [
    'Restart now quits',
    async ({ app, window }: LaunchedApp) => {
      await app.evaluate(({ app }) => {
        app.relaunch = () => undefined
      })
      await restartNow(window)
    },
  ],
] as const)
  test(`a session still starting when ${how} never runs, and its tab is kept for the next start`, async () => {
    test.skip(
      MAC && how === 'the last window closes',
      'a Mac runs on with no window: its twin is "on a Mac, a session still starting when the last window closes …"',
    )
    const { launched, version, starts, waiting } = await launchWithStart()
    try {
      const done = exited(launched)
      await leave(launched)
      // The quit now waits for `login` to be ended.
      await expect.poll(waiting).toBe(true)
      version.release()
      await done
      // Nothing may outlive the app either.
      expect(starts().filter((s) => state(s.pid) !== null)).toEqual([])
      expect(starts().filter((s) => s.api)).toEqual([])
      expect(savedTabs(launched)).toEqual(NEXT_TABS)
    } finally {
      version.release()
      // One this test found alive has no app left to end it.
      for (const { pid } of starts()) if (state(pid) !== null) process.kill(pid, 'SIGKILL')
      await launched.close().catch(() => undefined)
    }
  })

test('on a Mac, a session still starting when the last window closes never runs, its tab is kept, and the app runs on', async () => {
  test.skip(!MAC, 'a Mac alone keeps the app with no window')
  const { launched, version, starts, waiting } = await launchWithStart()
  let ended = false
  launched.app.process().once('exit', () => {
    ended = true
  })
  try {
    const { app, window } = launched
    const main = await app.browserWindow(window)
    await main.evaluate((w) => w.close())
    await expect(window.locator('.dialog .heading')).toHaveText('Stop 1 running session(s)?')
    await clickToClose(window, window.locator('.dialog button', { hasText: 'Stop and close' }))
    await expect.poll(waiting).toBe(true)
    version.release()
    await expect.poll(() => app.windows().length).toBe(0)
    await expect
      .poll(() => starts().filter((s) => state(s.pid) !== null), { timeout: 10_000 })
      .toEqual([])
    await new Promise((done) => setTimeout(done, 1000))
    expect(starts().filter((s) => s.api)).toEqual([])
    expect(savedTabs(launched)).toEqual(NEXT_TABS)
    expect(ended).toBe(false)
  } finally {
    version.release()
    for (const { pid } of starts()) if (state(pid) !== null) process.kill(pid, 'SIGKILL')
    await launched.close().catch(() => undefined)
  }
})
