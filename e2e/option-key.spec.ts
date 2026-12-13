import { type ElectronApplication, expect, type Page, test } from '@playwright/test'
import { launchApp, savedState } from './app'
import { MAC } from './system'

const act = (page: Page, action: Record<string, unknown>) =>
  page.evaluate(
    (a) =>
      (
        globalThis as unknown as { menkar: { window: { act(a: unknown): Promise<unknown> } } }
      ).menkar.window.act(a),
    action,
  )

async function terminalSection(page: Page, app: ElectronApplication): Promise<Page> {
  const [settings] = await Promise.all([
    app.waitForEvent('window'),
    act(page, { type: 'openSettings', section: 'terminal' }),
  ])
  await settings.waitForLoadState('domcontentloaded')
  await expect(settings.locator('main[data-section="terminal"]')).toBeVisible()
  return settings
}

test('Settings’ Terminal section has no Option row off a Mac', async () => {
  test.skip(MAC, 'a Mac has the row: its twin is "on a Mac, Use Option as Alt …"')
  const launched = await launchApp()
  try {
    const settings = await terminalSection(launched.window, launched.app)
    await expect(settings.locator('[data-key="scrollback"]')).toBeVisible()
    await expect(settings.locator('[data-key="option_as_alt"]')).toHaveCount(0)
  } finally {
    await launched.close()
  }
})

test('on a Mac, Use Option as Alt is in the Terminal section, off, and saved when turned on', async () => {
  test.skip(!MAC, 'Option is a Mac’s key alone')
  const launched = await launchApp()
  try {
    const settings = await terminalSection(launched.window, launched.app)
    const option = settings.locator('[data-key="option_as_alt"]')
    await expect(option).not.toBeChecked()
    await option.check()
    await expect
      .poll(
        () =>
          (savedState(launched.root).settings as { option_as_alt?: boolean } | undefined)
            ?.option_as_alt,
      )
      .toBe(true)
  } finally {
    await launched.close()
  }
})
