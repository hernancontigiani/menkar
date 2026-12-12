// Opened from macOS's Dock, the app gets no PATH from the user's shell files: it reads their login
// shell's environment as it starts (plan 49, block 3). Here the app's own PATH holds no agent, and only
// the test shell's startup file puts the stand-in `claude` on it.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchApp } from './app'
import { prepare } from './fixtures'
import { e2ePath } from './path'
import { MAC } from './system'

for (const read of [true, false]) {
  test(`with the login shell's environment ${read ? 'read' : 'not read'}, Claude Code is ${read ? '' : 'not '}found from its startup file`, async () => {
    test.skip(!MAC, "Linux's desktop session gives the environment: no login shell is read there")
    const launched = await launchApp({
      prepare: (dirs) => {
        prepare(dirs)
        // A login bash reads /etc/profile, then this: the stand-in's folder only here.
        writeFileSync(
          join(dirs.home, '.bash_profile'),
          `export PATH='${e2ePath(dirs.root, join(dirs.root, 'bin'))}'\n`,
        )
        // The suite's own variable keeps the step from every other app; this one takes it.
        return { PATH: '/usr/bin:/bin', ...(read ? { MENKAR_E2E_ISOLATED: '' } : {}) }
      },
    })
    const page = launched.window
    try {
      const row = page.locator('.row', { hasText: 'fix the login bug' })
      if (!read) {
        await page.locator('#add-session').click()
        await expect(page.locator('.add-session .status-page .heading')).toHaveText(
          'No sessions found',
        )
        return
      }
      await row.dblclick()
      await expect(page.locator('.xterm-rows')).toContainText('stand-in claude ready')
    } finally {
      await launched.close()
    }
  })
}
