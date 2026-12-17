// Plan 51: Prepare and quit (decisions 1.256, 1.258). Stand-in Claude sessions: an orchestrator
// whose statusline file says a 1-hour cache warm for 40 minutes at 212K tokens, a worker under it,
// and a second project whose orchestrator is not running. The last window's close offers Prepare
// and quit; the strip says what each project waits on; the app quits by itself once the
// orchestrator said ready and its turn ended, or with Quit now. On a Mac the quit is asked for as
// Cmd+Q does.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { quitRenewHeading } from '../src/core/orchestration/quit'
import type { MenkarApi } from '../src/shared/ipc'
import { launchApp } from './app'
import { prepare } from './fixtures'
import { MAC } from './system'

type PageGlobals = { menkar: MenkarApi }

const SHOTS = 'test-results/quit-prepare'

const ORCH = 'd1d1d1d1-0000-4000-8000-0000000000a1'
const WORKER = 'd1d1d1d1-0000-4000-8000-0000000000a2'
const OTHER_ORCH = 'd1d1d1d1-0000-4000-8000-0000000000b1'
const PROJECT = 'aaaaaaaaaaa1'
const OTHER = 'bbbbbbbbbbb1'
const FRESH_PROMPT = 'carry on from the notes'
// What the renewed orchestrator is started with while the quit is prepared: Menkar heads the handoff.
const HEADED_PROMPT = `${quitRenewHeading()}\n\n${FRESH_PROMPT}`

function quitTeam(dirs: { readonly root: string; readonly home: string }): Record<string, string> {
  const env = prepare(dirs)
  const cwd = join(dirs.home, 'work', 'app')
  mkdirSync(cwd, { recursive: true })
  const transcripts = join(dirs.home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(transcripts, { recursive: true })
  const reports = join(dirs.root, 'cache', 'menkar', 'sessions')
  mkdirSync(reports, { recursive: true })
  const names: Record<string, string> = {
    [ORCH]: 'orchestrator',
    [WORKER]: 'app-t1',
    [OTHER_ORCH]: 'docs-orch',
  }
  for (const [id, name] of Object.entries(names))
    writeFileSync(
      join(transcripts, `${id}.jsonl`),
      `${[
        { type: 'custom-title', customTitle: name },
        { type: 'user', cwd, message: { content: `work as ${name}` } },
        {
          type: 'assistant',
          message: { role: 'assistant', content: [{ type: 'text', text: 'Ok.' }] },
        },
      ]
        .map((l) => JSON.stringify(l))
        .join('\n')}\n`,
    )
  writeFileSync(
    join(reports, `${ORCH}.json`),
    JSON.stringify({
      session_id: ORCH,
      percentage: 21,
      window: 1_000_000,
      input_tokens: 212_000,
      updated_at: new Date().toISOString(),
      cache_ttl: 3600,
      cache_expires_at: Math.floor(Date.now() / 1000) + 40 * 60,
    }),
  )
  writeFileSync(join(dirs.home, 'notes.md'), 'Notes\n')
  writeFileSync(
    join(dirs.root, 'config', 'menkar', 'projects.json'),
    JSON.stringify({
      version: 1,
      current: PROJECT,
      projects: [
        {
          id: PROJECT,
          name: 'App',
          members: [ORCH, WORKER],
          groups: [],
          parents: { [WORKER]: ORCH },
          orchestration: { on: true, orchestrator: ORCH },
        },
        {
          id: OTHER,
          name: 'Docs',
          members: [OTHER_ORCH],
          groups: [],
          orchestration: { on: true, orchestrator: OTHER_ORCH },
        },
      ],
      windows: [
        {
          current: PROJECT,
          tabs: {
            [PROJECT]: [ORCH, WORKER].map((id) => ({ panes: [id], orientation: 'horizontal' })),
          },
        },
      ],
    }),
  )
  return { ...env, FAKE_CLAUDE_SOCKET: '1', FAKE_CLAUDE_PROMPT_TURN: HEADED_PROMPT }
}

const act = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as PageGlobals).menkar.window.act(a as never), action)

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, name) })
}

async function open() {
  let home = ''
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      home = dirs.home
      root = dirs.root
      return quitTeam(dirs)
    },
  })
  const page = launched.window
  let exited = false
  const exit = new Promise<void>((resolve) =>
    launched.app.process().once('exit', () => {
      exited = true
      resolve()
    }),
  )
  const lines = <T>(name: string): T[] =>
    existsSync(join(home, name))
      ? readFileSync(join(home, name), 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as T)
      : []
  const posts = (id: string) =>
    lines<{ id: string; content: string }>('claude-posts.jsonl')
      .filter((p) => p.id === id)
      .map((p) => p.content)
  // The stand-in appends each launch's argv joined by spaces, and a first prompt keeps its newlines:
  // a launch ends at its team file, the last word of every start in the orchestration mode.
  const argLines = (): string[] =>
    existsSync(join(home, 'claude-args.txt'))
      ? (readFileSync(join(home, 'claude-args.txt'), 'utf8').match(
          /[\s\S]*?--append-system-prompt-file \S+\n/g,
        ) ?? [])
      : []
  const snapshot = () => {
    const file = join(root, 'cache', 'menkar', 'control', 'snapshot', `${PROJECT}.json`)
    return existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as {
          sessions: { id: string; cacheUntil?: number | null; pane: string | null }[]
        })
      : { sessions: [] }
  }
  await expect(page.locator('.tab')).toHaveCount(2)
  // The orchestrator running with its cache read, and the worker running, before any close.
  await expect
    .poll(
      () =>
        snapshot().sessions.filter((s) => s.pane !== null && (s.id !== ORCH || s.cacheUntil))
          .length,
      { timeout: 30_000 },
    )
    .toBe(2)
  return { launched, page, posts, argLines, exit, hasExited: () => exited, home }
}

// What quits the app: on Linux the last window's close; on a Mac only a quit (Cmd+Q, the app's
// own `quit`), since closing its last window leaves the app running.
const askToQuit = (launched: Awaited<ReturnType<typeof open>>['launched']) =>
  MAC
    ? launched.app.evaluate(({ app }) => app.quit())
    : launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())

const dialog = (page: Page) => page.locator('[role="alertdialog"]')
const strip = (page: Page) => page.locator('#quit-strip')
const line = (page: Page, project: string) =>
  strip(page).locator('.quit-line', { hasText: project }).locator('.quit-state')

async function typeIn(page: Page, tab: string, word: string): Promise<void> {
  await page.locator('.tab', { hasText: tab }).click()
  await expect(page.locator('.tab.selected')).toContainText(tab)
  await page.locator('.tab-body:not(.hidden) .xterm').first().click()
  await page.keyboard.type(word)
}

test('the last window: Quit Menkar? with Cancel the default; Prepare posts the orchestrator and shows the strip; QUITREADY then RENEW quits only after the fresh session ends its first turn (screenshots)', async () => {
  test.setTimeout(150_000)
  const { launched, page, posts, argLines, exit, hasExited } = await open()
  try {
    await askToQuit(launched)
    await expect(dialog(page).locator('.heading')).toHaveText('Quit Menkar?')
    await expect(dialog(page).locator('button')).toHaveText([
      'Cancel',
      'Prepare and quit',
      'Quit now',
    ])
    await expect(dialog(page).locator('button', { hasText: 'Cancel' })).toBeFocused()
    await shot(page, 'quit-card.png')
    await dialog(page).locator('button', { hasText: 'Prepare and quit' }).click()

    await expect
      .poll(() => posts(ORCH))
      .toEqual([expect.stringMatching(/^\[Menkar\] Quit: the human wants to quit Menkar\. /)])
    await expect(strip(page)).toBeVisible()
    await expect(strip(page).locator('.quit-heading')).toHaveText('Preparing to quit')
    await expect(line(page, 'App')).toHaveText(/^Waiting for orchestrator · 0 min$/)
    await expect(line(page, 'Docs')).toHaveText('Orchestrator not running')
    await shot(page, 'quit-strip-waiting.png')

    await act(page, { type: 'setPresence', away: true })
    await expect(page.locator('#away-banner')).toBeVisible()
    await shot(page, 'quit-strip-banners.png')
    await act(page, { type: 'setPresence', away: false })

    // A close while preparing: the preparing card; Keep preparing leaves the strip.
    await askToQuit(launched)
    await expect(dialog(page).locator('.heading')).toHaveText('Menkar is preparing to quit')
    await expect(dialog(page).locator('button', { hasText: 'Keep preparing' })).toBeFocused()
    await shot(page, 'quit-card-preparing.png')
    await dialog(page).locator('button', { hasText: 'Keep preparing' }).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(strip(page)).toBeVisible()

    await typeIn(page, 'orchestrator', 'QUITREADY')
    await typeIn(page, 'orchestrator', 'RENEW')
    await expect.poll(() => argLines().length, { timeout: 15_000 }).toBe(3)
    expect(argLines()[2]).toContain(FRESH_PROMPT)
    const prompt = argLines()[2]?.split(' -n orchestrator ')[1] ?? ''
    expect(prompt.slice(0, HEADED_PROMPT.length + 1)).toBe(`${HEADED_PROMPT} `)
    await expect(line(page, 'App')).toHaveText('Renewing orchestrator')
    await shot(page, 'quit-strip-renewing.png')
    // The fresh session takes its first turn four seconds after it starts: no quit before it.
    await page.waitForTimeout(2500)
    expect(hasExited()).toBe(false)
    await exit
  } finally {
    await launched.close().catch(() => undefined)
  }
})

test('Cancel ends the preparation, tells the orchestrator, and a later quit_ready is refused; a window that is not the last closes as before; Quit now on the strip quits', async () => {
  test.setTimeout(120_000)
  const { launched, page, posts, exit, hasExited } = await open()
  try {
    // A second window, not the last: its close offers nothing new.
    await act(page, { type: 'newWindowWithProject', name: 'Scratch' })
    await expect.poll(() => launched.app.windows().length).toBe(2)
    await launched.app.evaluate(({ BrowserWindow }) => {
      const newest = [...BrowserWindow.getAllWindows()].sort((a, b) => b.id - a.id)[0]
      newest?.close()
    })
    await expect.poll(() => launched.app.windows().length).toBe(1)
    await expect(dialog(page)).toHaveCount(0)

    await askToQuit(launched)
    await dialog(page).locator('button', { hasText: 'Prepare and quit' }).click()
    await expect(strip(page)).toBeVisible()
    await strip(page).locator('#quit-cancel').click()
    await expect(strip(page)).toBeHidden()
    await expect
      .poll(() => posts(ORCH).at(-1))
      .toMatch(/^\[Menkar\] Quit: cancelled; the human is staying\. /)
    await typeIn(page, 'orchestrator', 'QUITREADY')
    await expect
      .poll(
        async () =>
          (await page.locator('.tab-body:not(.hidden) .xterm-rows').first().textContent()) ?? '',
        {
          timeout: 15_000,
        },
      )
      .toContain('TOOL quit_ready: Menkar is not preparing to quit')
    await page.waitForTimeout(4000)
    expect(hasExited()).toBe(false)

    await askToQuit(launched)
    await dialog(page).locator('button', { hasText: 'Prepare and quit' }).click()
    await expect(strip(page)).toBeVisible()
    await strip(page).locator('#quit-now').click()
    await exit
  } finally {
    await launched.close().catch(() => undefined)
  }
})

test('an edit made while preparing is asked about before the auto-quit, in one question for every window', async () => {
  test.setTimeout(120_000)
  const { launched, page, exit, hasExited, home } = await open()
  try {
    await askToQuit(launched)
    await dialog(page).locator('button', { hasText: 'Prepare and quit' }).click()
    await expect(strip(page)).toBeVisible()
    await act(page, { type: 'openFilePath', path: join(home, 'notes.md') })
    await expect(page.locator('.tab.selected')).toContainText('notes.md')
    await page.locator('.cm-content').click()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.type('more')
    await expect(page.locator('.tab.selected .unsaved-dot')).toHaveCount(1)

    await typeIn(page, 'orchestrator', 'QUITREADY')
    await expect(dialog(page).locator('.heading')).toHaveText('Save changes to notes.md?', {
      timeout: 20_000,
    })
    await expect(strip(page).locator('.quit-heading')).toHaveText(
      'Ready to quit: unsaved edits in notes.md',
    )
    await shot(page, 'quit-strip-unsaved.png')
    await dialog(page).locator('button', { hasText: 'Cancel' }).click()
    await page.waitForTimeout(5000)
    expect(hasExited()).toBe(false)
    await expect(strip(page)).toBeVisible()

    await strip(page).locator('#quit-now').click()
    await expect(dialog(page).locator('.heading')).toHaveText('Save changes to notes.md?')
    await dialog(page).locator('button', { hasText: 'Discard' }).click()
    await exit
    expect(readFileSync(join(home, 'notes.md'), 'utf8')).toBe('Notes\n')
  } finally {
    await launched.close().catch(() => undefined)
  }
})
