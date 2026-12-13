import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type ElectronApplication, expect, type Page, test } from '@playwright/test'
import { en } from '../src/core/i18n/en'
import { es } from '../src/core/i18n/es'
import { PALETTES } from '../src/core/theme'
import { launchApp, savedCursorTab, savedState } from './app'
import { clientWork, prepare } from './fixtures'
import { press } from './keys'
import { MAC } from './system'

// The Settings window's rows applied to the real app (docs/spec/preferences.md PRF-5 to PRF-30),
// with a terminal tab open where a row reaches the terminals. Never on the human's display.

async function openPreferences(
  app: ElectronApplication,
  page: Page,
  section = 'appearance',
): Promise<Page> {
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  const [prefs] = await Promise.all([app.waitForEvent('window'), press(page, 'settings')])
  await prefs.waitForLoadState('domcontentloaded')
  await prefs.locator(`.section-item[data-section="${section}"]`).click()
  await expect(prefs.locator(`main[data-section="${section}"]`)).toBeVisible()
  return prefs
}

const statePath = (root: string) => join(root, 'config', 'menkar', 'state.json')
const saved = (root: string) => savedState(root).settings ?? {}

const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name)

const terminalBackground = (page: Page) =>
  page
    .locator('.xterm-scrollable-element')
    .first()
    .evaluate((n) => getComputedStyle(n).backgroundColor)

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
const bg = (theme: string) => PALETTES[theme]?.bg ?? 'missing'

async function choose(prefs: Page, expander: string, label: string): Promise<void> {
  await prefs.locator(`[data-expander="${expander}"]`).evaluate((n) => n.setAttribute('open', ''))
  await prefs.locator(`[data-expander="${expander}"] label`, { hasText: label }).click()
}

async function withTerminal(
  settings: Record<string, unknown>,
  run: (launched: Awaited<ReturnType<typeof launchApp>>) => Promise<void>,
): Promise<void> {
  const launched = await launchApp({ prepare: (dirs) => savedCursorTab(dirs, settings) })
  try {
    await expect(launched.window.locator('.xterm')).toBeVisible()
    await run(launched)
  } finally {
    await launched.close()
  }
}

test('PRF-7, PRF-5, PRF-6 opening and closing writes no font; a chosen font reaches the terminal; reset brings the default back', async () => {
  test.skip(MAC, 'no Mac has DejaVu: its twin is "PRF-7, PRF-5, PRF-6 on a Mac, with Menlo …"')
  await withTerminal({}, async ({ app, window, root }) => {
    const before = readFileSync(statePath(root))
    const first = await openPreferences(app, window)
    await first.close()
    await window.waitForTimeout(300)
    expect(readFileSync(statePath(root))).toEqual(before)

    const prefs = await openPreferences(app, window, 'appearance')
    const rows = window.locator('.xterm-rows').first()
    await prefs.locator('[data-key="font-family"]').selectOption('DejaVu Sans Mono')
    await prefs.locator('[data-key="font-size"]').fill('14')
    await prefs.locator('[data-key="font-size"]').dispatchEvent('change')
    await expect.poll(() => saved(root).font).toBe('DejaVu Sans Mono 14')
    await expect
      .poll(() => rows.evaluate((n) => getComputedStyle(n).fontFamily))
      .toContain('DejaVu Sans Mono')
    expect(await rows.evaluate((n) => getComputedStyle(n).fontSize)).toMatch(/^18\.66/)

    await prefs.locator('[data-key="font-reset"]').click()
    await expect.poll(() => saved(root).font).toBe('')
    await expect(prefs.locator('[data-key="font-family"]')).toHaveValue('')
    await expect(prefs.locator('[data-key="font-family"] option:checked')).toHaveText(
      'Default monospace',
    )
    await expect
      .poll(() => rows.evaluate((n) => getComputedStyle(n).fontFamily))
      .not.toContain('DejaVu')
  })
})

test('PRF-7, PRF-5, PRF-6 on a Mac, with Menlo: a chosen font reaches the terminal; reset brings the default back', async () => {
  test.skip(!MAC, 'a Mac’s own fonts')
  await withTerminal({}, async ({ app, window, root }) => {
    const before = readFileSync(statePath(root))
    const first = await openPreferences(app, window)
    await first.close()
    await window.waitForTimeout(300)
    expect(readFileSync(statePath(root))).toEqual(before)

    const prefs = await openPreferences(app, window, 'appearance')
    const rows = window.locator('.xterm-rows').first()
    await prefs.locator('[data-key="font-family"]').selectOption('Menlo')
    await prefs.locator('[data-key="font-size"]').fill('14')
    await prefs.locator('[data-key="font-size"]').dispatchEvent('change')
    await expect.poll(() => saved(root).font).toBe('Menlo 14')
    await expect.poll(() => rows.evaluate((n) => getComputedStyle(n).fontFamily)).toContain('Menlo')
    expect(await rows.evaluate((n) => getComputedStyle(n).fontSize)).toMatch(/^18\.66/)

    await prefs.locator('[data-key="font-reset"]').click()
    await expect.poll(() => saved(root).font).toBe('')
    await expect(prefs.locator('[data-key="font-family"]')).toHaveValue('')
    await expect(prefs.locator('[data-key="font-family"] option:checked')).toHaveText(
      'Default monospace',
    )
    await expect
      .poll(() => rows.evaluate((n) => getComputedStyle(n).fontFamily))
      .not.toContain('Menlo')
  })
})

test('PRF-9 Dark on a light desktop turns the app and its terminals dark at once (VS Code, which follows the scheme)', async () => {
  await withTerminal({ terminal_theme: 'VS Code' }, async ({ app, window, root }) => {
    await window.emulateMedia({ colorScheme: 'light' })
    await expect.poll(() => cssVar(window, '--bg')).toBe(bg('VS Code Light'))
    const prefs = await openPreferences(app, window)
    await prefs.locator('[data-key="color_scheme"]').selectOption('dark')
    await expect.poll(() => cssVar(window, '--bg')).toBe(bg('VS Code Dark'))
    await expect.poll(() => terminalBackground(window)).toBe(rgb(bg('VS Code Dark')))
    await expect.poll(() => saved(root).color_scheme).toBe('dark')
  })
})

test('PRF-10, PRF-11 Follow system: a desktop switch recolors every window; a named theme stays', async () => {
  await withTerminal(
    { color_scheme: 'system', terminal_theme: 'VS Code' },
    async ({ app, window }) => {
      await window.emulateMedia({ colorScheme: 'dark' })
      const prefs = await openPreferences(app, window)
      await prefs.emulateMedia({ colorScheme: 'dark' })
      await expect.poll(() => terminalBackground(window)).toBe(rgb(bg('VS Code Dark')))
      for (const page of [window, prefs]) {
        await page.emulateMedia({ colorScheme: 'light' })
        await expect.poll(() => cssVar(page, '--bg')).toBe(bg('VS Code Light'))
      }
      await expect.poll(() => terminalBackground(window)).toBe(rgb(bg('VS Code Light')))

      await window.emulateMedia({ colorScheme: 'dark' })
      await choose(prefs, 'terminal_theme', 'Solarized Dark')
      await expect.poll(() => terminalBackground(window)).toBe(rgb(bg('Solarized Dark')))
      await window.emulateMedia({ colorScheme: 'light' })
      await window.waitForTimeout(300)
      expect(await terminalBackground(window)).toBe(rgb(bg('Solarized Dark')))
    },
  )
})

test('PRF-12, PRF-13 Classic: a plain window, no frame labels, neutral or the theme’s terminal colors (decision 1.42); back again', async () => {
  await withTerminal(
    { color_scheme: 'dark', terminal_colors: 'neutral', ui_style: 'tui' },
    async ({ app, window, root }) => {
      const label = window.locator('.frame-label').first()
      await expect(label).toBeVisible()
      const prefs = await openPreferences(app, window)
      await choose(prefs, 'ui_style', 'Classic (Adwaita)')
      await expect.poll(() => saved(root).ui_style).toBe('classic')
      await expect(window.locator('html')).toHaveClass(/\bclassic\b/)
      await expect(label).toBeHidden()
      await expect.poll(() => terminalBackground(window)).toBe('rgb(30, 30, 30)')

      await choose(prefs, 'terminal_theme', 'VS Code')
      await prefs.locator('select[data-key="terminal_colors"]').selectOption('theme')
      await expect.poll(() => terminalBackground(window)).toBe(rgb(bg('VS Code Dark')))
      await expect(window.locator('html')).toHaveClass(/\bclassic\b/)

      await choose(prefs, 'ui_style', 'Terminal workspace')
      await expect.poll(() => saved(root).ui_style).toBe('tui')
      await expect(window.locator('html')).not.toHaveClass(/\bclassic\b/)
      await expect(label).toBeVisible()
      await expect.poll(() => cssVar(window, '--bg')).toBe(bg('VS Code Dark'))
    },
  )
})

test('PRF-18 Show folder path: the next Add session dialog shows each row its folder', async () => {
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      root = dirs.root
      const env = prepare(dirs)
      const folder = join(dirs.home, 'todo-api')
      mkdirSync(folder)
      const transcripts = join(
        dirs.home,
        '.claude',
        'projects',
        folder.replace(/[^A-Za-z0-9]/g, '-'),
      )
      mkdirSync(transcripts, { recursive: true })
      writeFileSync(
        join(transcripts, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d.jsonl'),
        `${JSON.stringify({ type: 'user', cwd: folder, message: { content: 'loose' } })}\n`,
      )
      return env
    },
  })
  const page = launched.window
  const openAdd = async () => {
    await page.locator('#add-session').click()
    await page.locator('.history-group', { hasText: 'TODO-API' }).click()
    await expect(page.locator('.history-row', { hasText: 'loose' })).toBeVisible()
  }
  try {
    await openAdd()
    await expect(page.locator('.history-row .path')).toHaveCount(0)
    await page.locator(`.add-session button[aria-label="${en['tab.close']}"]`).click()
    await expect(page.locator('.add-session')).toHaveCount(0)
    const prefs = await openPreferences(launched.app, page, 'sessions')
    await prefs.locator('[data-key="show_folder_path"]').check()
    await expect.poll(() => saved(root).show_folder_path).toBe(true)
    await prefs.close()
    await openAdd()
    await expect(page.locator('.history-row', { hasText: 'loose' }).locator('.path')).toHaveText(
      /\/todo-api$/,
    )
  } finally {
    await launched.close()
  }
})

test('PRF-19 the two notification switches are saved off', async () => {
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      root = dirs.root
      return undefined
    },
  })
  try {
    const prefs = await openPreferences(launched.app, launched.window, 'notifications')
    await prefs.locator('[data-key="notify_idle"]').uncheck()
    await prefs.locator('[data-key="notify_sound"]').uncheck()
    await expect.poll(() => saved(root)).toMatchObject({ notify_idle: false, notify_sound: false })
  } finally {
    await launched.close()
  }
})

test('PRF-20 Reopen tabs on start off: saved, and a start with saved tabs opens none', async () => {
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      root = dirs.root
      return savedCursorTab(dirs)
    },
  })
  try {
    await expect(launched.window.locator('.xterm')).toBeVisible()
    const prefs = await openPreferences(launched.app, launched.window, 'sessions')
    await prefs.locator('[data-key="reopen_tabs"]').uncheck()
    await expect.poll(() => saved(root).reopen_tabs).toBe(false)
  } finally {
    await launched.close()
  }
  const again = await launchApp({
    prepare: (dirs) => savedCursorTab(dirs, { reopen_tabs: false }),
  })
  try {
    await expect(again.window.locator('#sidebar')).toBeVisible()
    await again.window.waitForTimeout(500)
    await expect(again.window.locator('.tab')).toHaveCount(0)
    await expect(again.window.locator('.xterm')).toHaveCount(0)
    expect(again.app.windows()).toHaveLength(1)
  } finally {
    await again.close()
  }
})

const ADD_SESSION_EN = en['sidebar.addSession']

const catalogLanguage = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { menkar: { i18n: { catalog(): Promise<{ language: string }> } } }
    ).menkar.i18n
      .catalog()
      .then((c) => c.language),
  )

test('PRF-21, PRF-25 the languages in their own names; Español applies at the next start only', async () => {
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      root = dirs.root
      return undefined
    },
  })
  try {
    const prefs = await openPreferences(launched.app, launched.window, 'language')
    await expect(prefs.locator('[data-expander="language"] label')).toHaveText([
      'System default',
      'English',
      'Español',
    ])
    await choose(prefs, 'language', 'Español')
    await expect.poll(() => saved(root).language).toBe('es')
    await prefs.close()
    expect(await catalogLanguage(launched.window)).toBe('en')
    await expect(launched.window.locator('#add-session')).toContainText(ADD_SESSION_EN)
  } finally {
    await launched.close()
  }
  const next = await launchApp({
    prepare: (dirs) => {
      mkdirSync(join(dirs.root, 'config', 'menkar'), { recursive: true })
      writeFileSync(statePath(dirs.root), JSON.stringify({ settings: { language: 'es' } }))
      return undefined
    },
  })
  try {
    expect(await catalogLanguage(next.window)).toBe('es')
    await expect(next.window.locator('#add-session')).not.toContainText(ADD_SESSION_EN)
  } finally {
    await next.close()
  }
})

test('PRF-29 the sidebar dragged to 420 px is saved after the pause, and a new window opens with it', async () => {
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      root = dirs.root
      return undefined
    },
  })
  const page = launched.window
  try {
    const divider = await page.locator('#divider').boundingBox()
    if (!divider) throw new Error('no divider')
    const y = divider.y + divider.height / 2
    await page.mouse.move(divider.x + divider.width / 2, y)
    await page.mouse.down()
    await page.mouse.move(380, y, { steps: 5 })
    await page.mouse.move(420, y, { steps: 5 })
    await page.mouse.up()
    expect(saved(root).sidebar_width).toBeUndefined()
    await expect.poll(() => saved(root).sidebar_width, { timeout: 3000 }).toBe(420)
    await page.evaluate(() =>
      (
        window as unknown as { menkar: { window: { act(a: unknown): Promise<unknown> } } }
      ).menkar.window.act({ type: 'newWindowWithProject', name: 'Second' }),
    )
    await expect.poll(() => launched.app.windows().length).toBe(2)
    const second = launched.app.windows().find((w) => w !== page)
    if (!second) throw new Error('no second window')
    await expect
      .poll(() => second.locator('#sidebar').evaluate((n) => n.getBoundingClientRect().width))
      .toBe(420)
  } finally {
    await launched.close()
  }
})

test('decision 1.22: "Red from" changes an open window\'s ring at once; a pair with red not above yellow is refused', async () => {
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      root = dirs.root
      return clientWork(dirs, { tabs: [['login']] })
    },
  })
  const { app, window: page } = launched
  try {
    await expect(page.locator('.tab')).toHaveCount(1)
    const pane = await page.evaluate(() =>
      (
        globalThis as unknown as {
          menkar: { window: { state(): Promise<{ tabs: { panes: { sessionId: string }[] }[] }> } }
        }
      ).menkar.window
        .state()
        .then((s) => s.tabs[0]?.panes[0]),
    )
    await app.evaluate(({ BrowserWindow }, sessionId) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send('context:reading', {
        sessionId,
        reading: { percentage: 75, window: 200000, source: 'statusline' },
      })
    }, pane?.sessionId)
    const stroke = () => page.locator('.tab .ring circle').first().getAttribute('stroke')
    await expect.poll(stroke).toBe('rgb(242,191,64)')

    const prefs = await openPreferences(app, page, 'context')
    await expect(prefs.locator('[data-key="ring_warn"]')).toHaveValue('60')
    await expect(prefs.locator('[data-key="ring_full"]')).toHaveValue('80')
    const full = prefs.locator('[data-key="ring_full"]')
    await full.fill('70')
    await full.dispatchEvent('change')
    await expect.poll(() => saved(root).ring_full).toBe(70)
    await expect.poll(stroke).toBe('rgb(235,84,84)')

    const before = readFileSync(statePath(root), 'utf8')
    await full.fill('50')
    await full.dispatchEvent('change')
    await expect(prefs.locator('[data-key="ring-error"]')).toHaveText(
      'Yellow must be below red, both whole numbers from 1 to 100. The previous values are kept.',
    )
    await expect(full).toHaveValue('70')
    await page.waitForTimeout(300)
    expect(readFileSync(statePath(root), 'utf8')).toBe(before)
    expect(await stroke()).toBe('rgb(235,84,84)')
  } finally {
    await launched.close()
  }
})

test('a yellow of 85 saved alone when red was 90 shows as 85 and 90, and either row can be edited, the other staying as shown', async () => {
  await withTerminal({ ring_warn: 85 }, async ({ app, window, root }) => {
    const prefs = await openPreferences(app, window, 'context')
    const warn = prefs.locator('[data-key="ring_warn"]')
    const full = prefs.locator('[data-key="ring_full"]')
    const effective = () =>
      prefs.evaluate(() =>
        (
          globalThis as unknown as {
            menkar: {
              preferences: {
                get(): Promise<{ settings: { ring_warn: number; ring_full: number } }>
              }
            }
          }
        ).menkar.preferences
          .get()
          .then(({ settings }) => [settings.ring_warn, settings.ring_full]),
      )
    await expect(warn).toHaveValue('85')
    await expect(full).toHaveValue('90')
    expect(saved(root).ring_full).toBeUndefined()

    await warn.fill('70')
    await warn.dispatchEvent('change')
    await expect.poll(() => saved(root).ring_warn).toBe(70)
    await expect(full).toHaveValue('90')
    await expect.poll(effective).toEqual([70, 90])
    expect(saved(root)).toMatchObject({ ring_warn: 70, ring_full: 90 })

    await full.fill('95')
    await full.dispatchEvent('change')
    await expect.poll(effective).toEqual([70, 95])
    await expect(warn).toHaveValue('70')
  })
})

test('yellow edited with no red saved and red at its default saves no red', async () => {
  await withTerminal({}, async ({ app, window, root }) => {
    const prefs = await openPreferences(app, window, 'context')
    const warn = prefs.locator('[data-key="ring_warn"]')
    await expect(warn).toHaveValue('60')
    await warn.fill('50')
    await warn.dispatchEvent('change')
    await expect.poll(() => saved(root).ring_warn).toBe(50)
    expect(saved(root)).not.toHaveProperty('ring_full')
    await expect(prefs.locator('[data-key="ring_full"]')).toHaveValue('80')
  })
})

// The size alone, with the family left at the default: the case of anyone who never picked a
// family. It must reach the open terminal at once, its rows growing with it.
test('PRF-5 (2026-11-10) the size alone, with the default family, reaches the open terminal at once', async () => {
  await withTerminal({}, async ({ app, window, root }) => {
    const rows = window.locator('.xterm-rows').first()
    const rowHeight = () => rows.evaluate((n) => (n.firstElementChild as HTMLElement).offsetHeight)
    const before = await rowHeight()
    const prefs = await openPreferences(app, window, 'appearance')
    await expect(prefs.locator('[data-key="font-family"]')).toHaveValue('')
    await prefs.locator('[data-key="font-size"]').fill('16')
    await prefs.locator('[data-key="font-size"]').dispatchEvent('change')
    await expect.poll(() => saved(root).font).toMatch(/ 16$/)
    await expect.poll(() => rows.evaluate((n) => getComputedStyle(n).fontSize)).toMatch(/^21\.33/)
    expect(await rowHeight()).toBeGreaterThan(before)
    // The setting reads back as the default family at that size.
    await prefs.close()
    const again = await openPreferences(app, window, 'appearance')
    await expect(again.locator('[data-key="font-family"]')).toHaveValue('')
    await expect(again.locator('[data-key="font-size"]')).toHaveValue('16')
  })
})

test('PRF-5 (2026-11-10) a tab hidden while the size changes shows it, refitted, once it is selected', async () => {
  const launched = await launchApp({
    prepare: (dirs) => clientWork(dirs, { tabs: [['login'], ['api']] }),
  })
  const { app, window } = launched
  try {
    const shownRows = window.locator('.tab-body:not(.hidden) .xterm-rows')
    await expect(window.locator('.tab')).toHaveCount(2)
    await expect(shownRows).toHaveCount(1)
    const prefs = await openPreferences(app, window, 'appearance')
    await prefs.locator('[data-key="font-size"]').fill('16')
    await prefs.locator('[data-key="font-size"]').dispatchEvent('change')
    await expect
      .poll(() => shownRows.evaluate((n) => getComputedStyle(n).fontSize))
      .toMatch(/^21\.33/)
    const shownTab = await window.locator('.tab.selected').getAttribute('data-tab')
    const other = window.locator('.tab:not(.selected)')
    await other.click()
    await expect(window.locator('.tab.selected')).not.toHaveAttribute('data-tab', shownTab ?? '')
    await expect
      .poll(() => shownRows.evaluate((n) => getComputedStyle(n).fontSize))
      .toMatch(/^21\.33/)
    // Refitted to the new cells: as many rows as the new height fits in its pane, not the old count.
    const fit = () =>
      shownRows.evaluate((n) => {
        const height = (n.firstElementChild as HTMLElement).offsetHeight
        const room = (n.closest('.term') as HTMLElement).clientHeight
        const rows = n.children.length
        return rows * height <= room && rows * height > room - 2 * height
      })
    await expect.poll(fit).toBe(true)
  } finally {
    await launched.close()
  }
})

test('plan 50, D10: the maximum context wanted, in K tokens, fills the open ring against it; out of range is refused; empty is none', async () => {
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      root = dirs.root
      return clientWork(dirs, { tabs: [['login']] })
    },
  })
  const { app, window: page } = launched
  try {
    await expect(page.locator('.tab')).toHaveCount(1)
    const pane = await page.evaluate(() =>
      (
        globalThis as unknown as {
          menkar: { window: { state(): Promise<{ tabs: { panes: { sessionId: string }[] }[] }> } }
        }
      ).menkar.window
        .state()
        .then((s) => s.tabs[0]?.panes[0]),
    )
    // 248K tokens on a 1M window, where Claude Code says 25%.
    await app.evaluate(({ BrowserWindow }, sessionId) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send('context:reading', {
        sessionId,
        reading: { percentage: 25, window: 1_000_000, source: 'statusline', tokens: 248_000 },
      })
    }, pane?.sessionId)
    const ring = page.locator('.tab .ring').first()
    const stroke = () => ring.locator('circle').first().getAttribute('stroke')
    await expect.poll(stroke).toBe('rgb(102,191,115)')
    await expect(ring).toHaveAttribute('title', '25% of 1M')

    const prefs = await openPreferences(app, page, 'context')
    const field = prefs.locator('[data-key="context_max"]')
    await expect(field).toHaveValue('')
    await expect(prefs.locator('.row-title').first()).toHaveText(en['prefs.contextMax'])
    await field.fill('400')
    await field.dispatchEvent('change')
    await expect.poll(() => saved(root).context_max).toBe(400_000)
    await expect.poll(stroke).toBe('rgb(242,191,64)')
    await expect(ring).toHaveAttribute(
      'title',
      '62% of 400k (your maximum) · the model compacts at 1M',
    )

    const before = readFileSync(statePath(root), 'utf8')
    await field.fill('50')
    await field.dispatchEvent('change')
    await expect(prefs.locator('[data-key="context-max-error"]')).toHaveText(
      en['prefs.contextMaxInvalid'],
    )
    await expect(field).toHaveValue('400')
    await page.waitForTimeout(300)
    expect(readFileSync(statePath(root), 'utf8')).toBe(before)

    await field.fill('')
    await field.dispatchEvent('change')
    await expect.poll(() => saved(root).context_max).toBe(0)
    await expect(prefs.locator('[data-key="context-max-error"]')).toBeHidden()
    await expect.poll(stroke).toBe('rgb(102,191,115)')
    await expect(ring).toHaveAttribute('title', '25% of 1M')
  } finally {
    await launched.close()
  }
})

// Plan 50, block 7 (D7): the floor of the cache line, in K tokens, last in the Context group; 0 is
// never, out of range is refused. Each language saves a screenshot of the row for the human.
test.describe('plan 50, D7: the cache line floor', () => {
  for (const [language, catalog] of [
    ['en', en],
    ['es', es],
  ] as const)
    test(`the floor's row in ${language}: 150 by default, saved in tokens, 0 never, 49 refused`, async () => {
      let root = ''
      const launched = await launchApp({
        prepare: (dirs) => {
          root = dirs.root
          mkdirSync(join(dirs.root, 'config', 'menkar'), { recursive: true })
          writeFileSync(statePath(dirs.root), JSON.stringify({ settings: { language } }))
          return undefined
        },
      })
      try {
        const prefs = await openPreferences(launched.app, launched.window, 'context')
        const field = prefs.locator('[data-key="nudge_floor"]')
        await expect(field).toHaveValue('150')
        const titles = prefs.locator('.row-title')
        await expect(titles.last()).toHaveText(catalog['prefs.nudgeFloor'] ?? 'missing')
        await expect(prefs.locator('[data-key="nudge-floor-error"]')).toBeHidden()
        await expect(
          prefs.getByText(catalog['prefs.nudgeFloorSubtitle'] ?? 'missing'),
        ).toBeVisible()
        await prefs.setViewportSize({ width: 860, height: 640 })
        await prefs.screenshot({ path: `test-results/preferences/nudge-floor-${language}.png` })

        await field.fill('300')
        await field.dispatchEvent('change')
        await expect.poll(() => saved(root).nudge_floor).toBe(300_000)
        await field.fill('0')
        await field.dispatchEvent('change')
        await expect.poll(() => saved(root).nudge_floor).toBe(0)

        const before = readFileSync(statePath(root), 'utf8')
        await field.fill('49')
        await field.dispatchEvent('change')
        await expect(prefs.locator('[data-key="nudge-floor-error"]')).toHaveText(
          catalog['prefs.nudgeFloorInvalid'] ?? 'missing',
        )
        await expect(field).toHaveValue('0')
        await prefs.waitForTimeout(300)
        expect(readFileSync(statePath(root), 'utf8')).toBe(before)
      } finally {
        await launched.close()
      }
    })
})
