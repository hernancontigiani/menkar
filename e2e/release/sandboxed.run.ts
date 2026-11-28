// The release check's sandboxed start: the installed binary launched with Chromium's sandbox on
// (Playwright otherwise adds --no-sandbox), proving a pty runs and a second window opens inside it.
// The full suite runs unsandboxed; this file is not part of `npm run ui-check`.
import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import type { MenkarApi } from '../../src/shared/ipc'
import { launchApp, savedCursorTab, terminalText } from '../app'

type PageGlobals = { menkar: MenkarApi }

test('sandboxed: the installed app starts, its terminal runs a command, a second window opens', async () => {
  expect(process.env.MENKAR_E2E_EXECUTABLE, 'this checks an installed build').toBeTruthy()
  const launched = await launchApp({ prepare: savedCursorTab, sandbox: true })
  const { app, window } = launched
  try {
    const flags = await app.evaluate(({ app }) => ({
      noSandbox: app.commandLine.hasSwitch('no-sandbox'),
      argv: process.argv,
    }))
    expect(flags.noSandbox, `main's argv: ${flags.argv.join(' ')}`).toBe(false)
    const renderers = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((win) => win.webContents.getOSProcessId()),
    )
    expect(renderers.length).toBeGreaterThan(0)
    for (const pid of renderers) {
      const cmdline = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0')
      expect(cmdline, `renderer ${pid}`).not.toContain('--no-sandbox')
      expect(readFileSync(`/proc/${pid}/status`, 'utf8'), `renderer ${pid}`).toMatch(
        /^Seccomp:\s*2$/m,
      )
    }

    await expect(window.locator('.xterm')).toBeVisible()
    await expect.poll(() => terminalText(window)).toMatch(/\$\s*$/m)
    await window.locator('.xterm').click()
    await window.keyboard.type('echo sandboxed-$((40+2))-ok')
    await window.keyboard.press('Enter')
    await expect.poll(() => terminalText(window)).toContain('sandboxed-42-ok')

    const opened = app.waitForEvent('window')
    await act(window, { type: 'newWindowWithProject', name: 'Second' })
    const other = await opened
    await other.waitForSelector('#settings-button', { state: 'attached', timeout: 30_000 })
    await expect
      .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length))
      .toBe(2)
  } finally {
    await launched.close()
  }
})

const act = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as PageGlobals).menkar.window.act(a as never), action)
