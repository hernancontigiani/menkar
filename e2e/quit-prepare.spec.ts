// Plan 51: Prepare and quit (decisions 1.256, 1.258). Stand-in Claude sessions: an orchestrator
// whose statusline file says a 1-hour cache warm for 40 minutes at 212K tokens, a worker under it,
// and a second project whose orchestrator is not running. The last window's close offers Prepare
// and quit; the strip says what each project waits on; the app quits by itself once the
// orchestrator said ready and its turn ended, or with Quit now. On a Mac the quit is asked for as
// Cmd+Q does.
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { quitRenewHeading } from '../src/core/orchestration/quit'
import { QUIT_TEAM } from './fixtures'
import { act, askToQuit, dialog, openQuitTeam, strip } from './quit-team'

const SHOTS = 'test-results/quit-prepare'

const ORCH = QUIT_TEAM.orchestrator
const FRESH_PROMPT = 'carry on from the notes'
// What the renewed orchestrator is started with while the quit is prepared: Menkar heads the handoff.
const HEADED_PROMPT = `${quitRenewHeading()}\n\n${FRESH_PROMPT}`

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, name) })
}

async function open() {
  const team = await openQuitTeam(HEADED_PROMPT)
  const { page } = team
  await expect(page.locator('.tab')).toHaveCount(2)
  return team
}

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
