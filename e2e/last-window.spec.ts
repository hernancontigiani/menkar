import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { launchApp } from './app'
import { clientWork } from './fixtures'

const act = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) =>
      (
        globalThis as unknown as { menkar: { window: { act(a: unknown): Promise<unknown> } } }
      ).menkar.window.act(a),
    action,
  )

// The Mac's way, held on Linux too: the app outlives its last window, and the Dock opens one again.
// Linux's own handler would quit, so the test puts one that does nothing in its place.
test('the last window closed, one opened again, a project renamed: the rename is in projects.json', async () => {
  const launched = await launchApp({ prepare: (dirs) => clientWork(dirs) })
  const file = join(launched.root, 'config', 'menkar', 'projects.json')
  const names = () =>
    (JSON.parse(readFileSync(file, 'utf8')) as { projects: { name: string }[] }).projects.map(
      (p) => p.name,
    )
  try {
    await launched.app.evaluate(({ app }) => {
      app.removeAllListeners('window-all-closed')
      // With no listener at all Electron quits by itself.
      app.on('window-all-closed', () => {})
    })
    await launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
    await expect.poll(() => launched.app.windows().length).toBe(0)
    const [page] = await Promise.all([
      launched.app.waitForEvent('window'),
      launched.app.evaluate(({ app }) => {
        app.emit('activate')
      }),
    ])
    await page.waitForSelector('#settings-button', { state: 'attached' })
    await act(page, {
      type: 'renameProject',
      project: 'cccccccccccc',
      name: 'Client work, renamed',
    })
    await expect.poll(names, { timeout: 10_000 }).toContain('Client work, renamed')
    // The window goes first, as the first one went; the app then ends with none open.
    await launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
    await expect.poll(() => launched.app.windows().length).toBe(0)
  } finally {
    await launched.close()
  }
})
