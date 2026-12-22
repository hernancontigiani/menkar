// One project prepared to close while Menkar goes on (decision 1.270), from the project list's icon
// to ready, with stand-in Claude sessions: App with its orchestrator and a worker running, Docs in
// the mode with nothing running, Notes without the mode.
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { quitRenewHeading } from '../src/core/orchestration/quit'
import { QUIT_TEAM } from './fixtures'
import { act, dialog, openQuitTeam, strip } from './quit-team'

const SHOTS = 'test-results/prepare-project'
const { orchestrator: ORCH, worker: WORKER, app: APP, docs: DOCS, notes: NOTES } = QUIT_TEAM
const FRESH_PROMPT = 'carry on from the notes'
const HEADED_PROMPT = `${quitRenewHeading('project')}\n\n${FRESH_PROMPT}`

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, name) })
}

const prepareIcon = (page: Page, project: string) =>
  page.locator(`.project-row[data-project="${project}"] .prepare-button`)
const heading = (page: Page) => strip(page).locator('.quit-heading')
const state = (page: Page) => strip(page).locator('.quit-state')

async function openList(page: Page): Promise<void> {
  await page.locator('#project-button').click()
  await expect(page.locator('.project-row')).toHaveCount(3)
}

async function closeList(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(page.locator('.project-row')).toHaveCount(0)
}

async function prepareApp(page: Page): Promise<void> {
  await openList(page)
  await prepareIcon(page, APP).click()
  await dialog(page).locator('button', { hasText: 'Prepare' }).click()
  await expect(strip(page)).toBeVisible()
}

async function typeIn(page: Page, tab: string, word: string): Promise<void> {
  await page.locator('.tab', { hasText: tab }).click()
  await expect(page.locator('.tab.selected')).toContainText(tab)
  await page.locator('.tab-body:not(.hidden) .xterm').first().click()
  await page.keyboard.type(word)
}

// The process of a stand-in session, from the entry it publishes as Claude Code does.
function pidOf(home: string, session: string): number | undefined {
  const registry = join(home, '.claude', 'sessions')
  const entries = readdirSync(registry).map(
    (name) =>
      JSON.parse(readFileSync(join(registry, name), 'utf8')) as { pid: number; sessionId: string },
  )
  return entries.find((x) => x.sessionId === session)?.pid
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    // ESRCH: it ended.
    return false
  }
}

test('from the icon to ready: the question, the post, the strip only where the project is shown, and at ready the background worker stopped, the orchestrator posted nothing more, the app and its tab still there (screenshots)', async () => {
  test.setTimeout(120_000)
  const { launched, page, posts, hasExited, home, snapshot } = await openQuitTeam(HEADED_PROMPT)
  try {
    const worker = pidOf(home, WORKER)
    if (worker === undefined) throw new Error('the worker published no entry')
    await page.locator('.tab', { hasText: 'app-t1' }).locator('.close').click()
    await expect(page.locator('.tab')).toHaveCount(1)
    expect(alive(worker)).toBe(true)

    await openList(page)
    await expect(prepareIcon(page, APP)).toHaveAttribute('title', 'Prepare to close')
    await expect(prepareIcon(page, DOCS)).toHaveCount(0)
    await expect(prepareIcon(page, NOTES)).toHaveCount(0)
    await shot(page, 'row.png')
    await prepareIcon(page, APP).click()
    await expect(dialog(page).locator('.heading')).toHaveText('Prepare App to close?')
    await expect(dialog(page).locator('button')).toHaveText(['Cancel', 'Prepare'])
    await expect(dialog(page).locator('button', { hasText: 'Prepare' })).toBeFocused()
    await shot(page, 'question.png')
    await dialog(page).locator('button', { hasText: 'Prepare' }).click()

    await expect
      .poll(() => posts(ORCH))
      .toEqual([expect.stringMatching(/^\[Menkar\] Quit: the human wants to close this project /)])
    await expect(heading(page)).toHaveText('Preparing App to close')
    await expect(state(page)).toHaveText(/^Waiting for orchestrator · 0 min$/)
    await expect(strip(page).locator('button:visible')).toHaveText(['Cancel'])
    await openList(page)
    await expect(prepareIcon(page, APP)).toHaveAttribute('title', 'Preparing to close')
    await shot(page, 'waiting.png')
    await closeList(page)

    await typeIn(page, 'orchestrator', 'ASK')
    await expect(state(page)).toHaveText('orchestrator is at a permission prompt')
    await shot(page, 'permission.png')
    await typeIn(page, 'orchestrator', 'TURN')
    await expect(state(page)).toHaveText(/^Waiting for orchestrator/, { timeout: 15_000 })

    await act(page, { type: 'switchProject', project: DOCS })
    await expect(page.locator('#project-button .project-name')).toHaveText('Docs')
    await expect(strip(page)).toBeHidden()
    await shot(page, 'another-project.png')
    // The icon of a project under way shows it, where the strip is.
    await openList(page)
    await prepareIcon(page, APP).click()
    await expect(page.locator('#project-button .project-name')).toHaveText('App')
    await expect(dialog(page)).toHaveCount(0)
    await expect(strip(page)).toBeVisible()

    await typeIn(page, 'orchestrator', 'QUITREADY')
    await expect(state(page)).toHaveText('Finishing', { timeout: 15_000 })
    // The stand-in shows no footer while it calls a tool: the turn that called ends here.
    await typeIn(page, 'orchestrator', 'TURN')
    await expect(heading(page)).toHaveText('App is ready to close', { timeout: 20_000 })
    await expect(state(page)).toHaveText('Close its tabs when you want.')
    await expect(strip(page).locator('button:visible')).toHaveText(['Dismiss'])
    await expect(page.locator('.toast', { hasText: 'App is ready to close' })).toBeVisible()
    await expect.poll(() => alive(worker), { timeout: 15_000 }).toBe(false)
    await expect
      .poll(() =>
        snapshot()
          .sessions.filter((x) => x.pane !== null)
          .map((x) => x.id),
      )
      .toEqual([ORCH])
    const cwd = join(home, 'work', 'app').replace(/[^A-Za-z0-9]/g, '-')
    expect(existsSync(join(home, '.claude', 'projects', cwd, `${WORKER}.jsonl`))).toBe(true)
    await openList(page)
    await expect(prepareIcon(page, APP)).toHaveAttribute('title', 'Ready to close')
    await shot(page, 'ready.png')
    await closeList(page)

    await page.waitForTimeout(5000)
    expect(hasExited()).toBe(false)
    await expect(page.locator('.tab', { hasText: 'orchestrator' })).toHaveCount(1)
    await expect(heading(page)).toHaveText('App is ready to close')
    expect(posts(ORCH)).toHaveLength(1)

    await act(page, {
      type: 'renameProject',
      project: APP,
      name: 'App with a name far longer than its row can show',
    })
    await openList(page)
    await expect(prepareIcon(page, APP)).toBeInViewport({ ratio: 1 })
    await shot(page, 'long-name.png')
    await closeList(page)
    await strip(page).locator('#quit-cancel').click()
    await expect(strip(page)).toBeHidden()
    await page.waitForTimeout(1000)
    expect(posts(ORCH)).toHaveLength(1)
  } finally {
    await launched.close().catch(() => undefined)
  }
})

test("Cancel tells the orchestrator; prepared again, its renew is headed with the project's words; Prepare and quit takes over with no cancel post", async () => {
  test.setTimeout(120_000)
  const { launched, page, posts, argLines, exit } = await openQuitTeam(HEADED_PROMPT)
  try {
    await prepareApp(page)
    await expect.poll(() => posts(ORCH).length).toBe(1)
    await strip(page).locator('#quit-cancel').click()
    await expect(strip(page)).toBeHidden()
    await expect
      .poll(() => posts(ORCH).at(-1))
      .toMatch(/^\[Menkar\] Quit: cancelled; the human is going on with this project\. /)

    await prepareApp(page)
    await typeIn(page, 'orchestrator', 'RENEW')
    await expect.poll(() => argLines().length, { timeout: 15_000 }).toBe(3)
    const prompt = argLines()[2]?.split(' -n orchestrator ')[1] ?? ''
    expect(prompt.slice(0, HEADED_PROMPT.length + 1)).toBe(`${HEADED_PROMPT} `)
    await expect(state(page)).toHaveText(/^Waiting for orchestrator/, { timeout: 20_000 })

    // The renewed orchestrator has no cache reading, so the quit has nothing to prepare here and
    // posts nothing either.
    const before = posts(ORCH).length
    await act(page, { type: 'prepareQuit' })
    await expect(heading(page)).toHaveText('Preparing to quit')
    await expect(strip(page).locator('button:visible')).toHaveText(['Cancel', 'Quit now'])
    await openList(page)
    await expect(prepareIcon(page, APP)).toBeDisabled()
    await expect(prepareIcon(page, APP)).toHaveAttribute('title', 'Menkar is preparing to quit')
    await closeList(page)
    expect(posts(ORCH)).toHaveLength(before)
    await exit
  } finally {
    await launched.close().catch(() => undefined)
  }
})
