// Decision 1.242: a session started with a first prompt that Menkar closed before it had started
// is started again with that prompt at the next launch, within a day, with a line above its pane;
// after a day its tab is kept, a shell saying where the prompt is.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { _electron, type ElectronApplication, expect, type Page, test } from '@playwright/test'
import type { MenkarApi } from '../src/shared/ipc'
import {
  clickToClose,
  endSessions,
  holdVersion,
  type LaunchedApp,
  launchApp,
  paneOutput,
  WINDOW_SWITCHES,
} from './app'
import { prepare, SESSION } from './fixtures'
import { MAC } from './system'

const CLIENT_WORK = 'aaaaaaaaaaaa'
const DAY_MS = 24 * 60 * 60 * 1000

async function open(): Promise<{ launched: LaunchedApp; page: Page; home: string }> {
  let home = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      home = dirs.home
      const env = prepare(dirs)
      const work = join(dirs.home, 'work')
      writeFileSync(
        join(
          dirs.home,
          '.claude',
          'projects',
          work.replace(/[^A-Za-z0-9]/g, '-'),
          `${SESSION}.jsonl`,
        ),
        `${[
          { type: 'custom-title', customTitle: 'api' },
          { type: 'user', cwd: work, message: { content: 'fix the login bug' } },
        ]
          .map((l) => JSON.stringify(l))
          .join('\n')}\n`,
      )
      writeFileSync(
        join(dirs.root, 'config', 'menkar', 'projects.json'),
        JSON.stringify({
          version: 1,
          current: CLIENT_WORK,
          projects: [
            {
              id: CLIENT_WORK,
              name: 'Client work',
              members: [SESSION],
              groups: [{ name: 'pair', color: '#5ec4b6', members: [SESSION] }],
              orchestration: { on: true, orchestrator: SESSION },
              orchestrator_open: true,
            },
          ],
          windows: [],
        }),
      )
      return env
    },
  })
  const page = launched.window
  await page.locator('.row', { hasText: 'api' }).dblclick()
  await expect(page.locator('.xterm-rows')).toContainText('stand-in claude ready')
  await page.locator('.xterm').click()
  return { launched, page, home }
}

const argLines = (home: string): string[] =>
  existsSync(join(home, 'claude-args.txt'))
    ? readFileSync(join(home, 'claude-args.txt'), 'utf8').trim().split('\n')
    : []

const statePath = (launched: LaunchedApp) => join(launched.root, 'config', 'menkar', 'state.json')

const readState = (launched: LaunchedApp): Record<string, unknown> =>
  existsSync(statePath(launched)) ? JSON.parse(readFileSync(statePath(launched), 'utf8')) : {}

const pendingOf = (launched: LaunchedApp) =>
  (readState(launched).pending_starts ?? {}) as Record<string, { prompt: string; at: number }>

// The orchestrator starts "worker" with a prompt; Menkar closes before the worker's CLI runs.
async function closeBeforeTheWorkerStarted(
  launched: LaunchedApp,
  page: Page,
): Promise<{ worker: string; release: () => void }> {
  const version = holdVersion(launched.root, join(launched.root, 'home'))
  await page.keyboard.type('SPAWN1')
  await expect.poll(version.asked).toBe(true)
  const tabbed = () =>
    page.evaluate(
      async () =>
        (await (globalThis as unknown as { menkar: MenkarApi }).menkar.window.state())?.tabbed,
    )
  await expect.poll(async () => (await tabbed())?.length).toBe(2)
  const worker = (await tabbed())?.find((x) => x !== SESSION) ?? ''
  await expect.poll(() => pendingOf(launched)[worker]?.prompt).toBe('build the thing')
  const child = launched.app.process()
  const done = new Promise<void>((resolve) => child.once('exit', () => resolve()))
  await launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
  await clickToClose(page, page.locator('.dialog button', { hasText: 'Stop and close' }))
  // A Mac's app runs on with no window: it is quit as a Mac quits it, once the window is gone.
  if (MAC) {
    await expect.poll(() => launched.app.windows().length).toBe(0)
    await launched.app.evaluate(({ app }) => app.quit()).catch(() => undefined)
  }
  await done
  version.release()
  return { worker, release: version.release }
}

function relaunch(launched: LaunchedApp): Promise<ElectronApplication> {
  const executable = process.env.MENKAR_E2E_EXECUTABLE
  return _electron.launch(
    executable
      ? { executablePath: executable, args: [...WINDOW_SWITCHES], env: { ...launched.env } }
      : { args: [...WINDOW_SWITCHES, '.'], env: { ...launched.env } },
  )
}

// The pane is found by its session in the same reading of the state its id comes from: at a start
// a tab that had no pane yet gets one, and two readings would no longer line up.
const workerOutput = async (page: Page, worker: string): Promise<string> => {
  const pane = await page.evaluate(async (session) => {
    const s = await (globalThis as unknown as { menkar: MenkarApi }).menkar.window.state()
    return s?.tabs.flatMap((t) => t.panes).find((p) => p.sessionId === session)?.id
  }, worker)
  return pane ? paneOutput(page, pane) : ''
}

// The worker shown in its project's peek tab, into the project's files folder when the run has one.
async function shot(page: Page, worker: string, name: string): Promise<void> {
  const files = process.env.MENKAR_FILES
  if (!files) return
  await page.locator(`.row[data-session="${worker}"]`).click()
  await expect(page.locator('.xterm-rows:visible')).toContainText('Menkar closed before')
  await page.screenshot({ path: join(files, `menkar-t296-${name}.png`) })
}

test('a worker Menkar closed before it had started is started again with its first prompt', async () => {
  test.setTimeout(90_000)
  const { launched, page, home } = await open()
  let next: ElectronApplication | undefined
  try {
    const { worker } = await closeBeforeTheWorkerStarted(launched, page)
    expect(argLines(home).filter((l) => l.includes(worker))).toEqual([])
    const before = argLines(home).length
    next = await relaunch(launched)
    const again = await next.firstWindow()
    await expect
      .poll(
        () =>
          argLines(home)
            .slice(before)
            .find((l) => l.includes(worker)) ?? '',
        {
          timeout: 20_000,
        },
      )
      .toMatch(new RegExp(`--session-id ${worker} -n worker.*build the thing`))
    await expect
      .poll(() => workerOutput(again, worker), { timeout: 15_000 })
      .toContain('it was started again with its first prompt')
    await expect(again.locator(`.row[data-session="${worker}"] .name`)).toHaveText(/^worker/)
    await shot(again, worker, 'started-again')
  } finally {
    if (next) {
      await endSessions(next)
      await next.close().catch(() => undefined)
    }
    await launched.close().catch(() => undefined)
  }
})

test('after a day it is kept as a row that never started, saying where its prompt is', async () => {
  test.setTimeout(90_000)
  const { launched, page, home } = await open()
  let next: ElectronApplication | undefined
  try {
    const { worker } = await closeBeforeTheWorkerStarted(launched, page)
    const state = readState(launched)
    const pending = pendingOf(launched)
    const entry = pending[worker]
    if (!entry) throw new Error('no pending start was kept')
    const aged = {
      ...state,
      pending_starts: { ...pending, [worker]: { ...entry, at: entry.at - DAY_MS - 60_000 } },
    }
    writeFileSync(`${statePath(launched)}.tmp`, JSON.stringify(aged))
    renameSync(`${statePath(launched)}.tmp`, statePath(launched))
    const before = argLines(home).length
    next = await relaunch(launched)
    const again = await next.firstWindow()
    await expect
      .poll(() => workerOutput(again, worker), { timeout: 20_000 })
      .toContain('its first prompt was not sent')
    const said = await workerOutput(again, worker)
    const file = /It is in (\S+\.md)/.exec(said.replace(/\s*\r?\n\s*/g, ''))?.[1] ?? ''
    expect(readFileSync(file, 'utf8')).toBe('build the thing')
    expect(
      argLines(home)
        .slice(before)
        .filter((l) => l.includes(worker)),
    ).toEqual([])
    await expect(again.locator(`.row[data-session="${worker}"] .name`)).toHaveText(/^worker/)
    await shot(again, worker, 'prompt-lost')
  } finally {
    if (next) {
      await endSessions(next)
      await next.close().catch(() => undefined)
    }
    await launched.close().catch(() => undefined)
  }
})
