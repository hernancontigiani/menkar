import { expect, test } from '@playwright/test'
import { launchApp } from './app'
import { clientWork } from './fixtures'

// The page knows full screen apart from maximized: a Mac's header leaves no room for window buttons
// there, since the system hides them.
test('full screen marks the page, and leaving it unmarks it', async () => {
  const launched = await launchApp({ prepare: (dirs) => clientWork(dirs) })
  const marked = () =>
    launched.window.evaluate(() => document.documentElement.classList.contains('full-screen'))
  const setFullScreen = (on: boolean) =>
    launched.app.evaluate(({ BrowserWindow }, on) => {
      BrowserWindow.getAllWindows()[0]?.setFullScreen(on)
    }, on)
  try {
    expect(await marked()).toBe(false)
    await setFullScreen(true)
    await expect.poll(marked).toBe(true)
    await setFullScreen(false)
    await expect.poll(marked).toBe(false)
  } finally {
    await launched.close()
  }
})
