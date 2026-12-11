// Usage against OpenCode's own numbers, the context ring (the model is defined only in the user's
// configuration) with its tab open, closed and after a restart of Menkar, the version word under
// FORCE_COLOR, and D9's line when a second OpenCode server runs a turn of the session (decision
// 1.205).
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { _electron, type ElectronApplication, expect, type Page, test } from '@playwright/test'
import { clickToClose, endSessions, WINDOW_SWITCHES } from '../../../e2e/app'
import {
  act,
  launch,
  noter,
  OPENCODE,
  RUN,
  sleep,
  startModel,
  state,
  typeIn,
  usageToday,
  versions,
} from './lib'

interface UsageNode {
  readonly label: string
  readonly cost: number
  readonly costExact: boolean
  readonly tokens: { readonly input: number; readonly output: number; readonly cacheRead: number }
  readonly children: readonly UsageNode[]
}

test('usage: cost and tokens equal OpenCode’s, the context ring, the version, D9’s line', async () => {
  const model = await startModel('usage')
  const app = await launch(model)
  const note = noter('usage')
  let other: ReturnType<typeof spawn> | null = null
  let next: ElectronApplication | null = null
  try {
    const work = join(app.home(), 'work')
    await act(app.page, {
      type: 'startNew',
      agent: 'opencode',
      folder: work,
      name: 'probe-usage',
      prompt: 'first',
    })
    await expect(app.page.locator('.xterm-rows:visible')).toContainText('ack', { timeout: 30_000 })
    const id = await app.session()
    // Every step of the stand-in is 1,010 tokens, of a window of 50,000.
    const ring = (page: Page) => page.locator(`.row[data-session="${id}"] .ring`)
    await expect(ring(app.page)).toHaveAttribute('title', /\b2%/, { timeout: 30_000 })
    await typeIn(app.page, 'second')
    await expect
      .poll(
        () =>
          app.sql(`select count(*) from session_message where session_id='${id}' and type='idle'`),
        { timeout: 20_000 },
      )
      .toEqual([[2]])
    await sleep(3000)

    const [row] = app.sql(
      `select cost,tokens_input,tokens_output,tokens_cache_read from session_v2 where id='${id}'`,
    )
    const view = (await usageToday(app.page)) as { totals: { nodes: UsageNode[] } }
    const session = view.totals.nodes[0]?.children.find((c) => c.label === 'probe-usage')
    note(`opencode row ${JSON.stringify(row)}; Menkar ${JSON.stringify(session)}`)
    expect(session?.cost).toBeCloseTo(Number(row?.[0]), 9)
    expect(session?.costExact).toBe(true)
    expect([session?.tokens.input, session?.tokens.output, session?.tokens.cacheRead]).toEqual(
      row?.slice(1),
    )

    // The version word, with the app run under FORCE_COLOR as Playwright runs it.
    const listed = (await versions(app.page)) as { agent: string; installed: string | null }[]
    note(`versions: ${JSON.stringify(listed)}`)
    expect(listed.find((v) => v.agent === 'opencode')?.installed).toMatch(/^\d+\.\d+\.\d+$/)

    // D9: the tab closed, a second server (standing for the human's own) runs a turn of the
    // session, and Menkar reopens it.
    await act(app.page, { type: 'closeTab', tab: (await state(app.page)).tabs[0]?.id, force: true })
    await sleep(3000)
    // A stopped session draws no ring; its figure stays in what main holds, with no server left.
    await expect(ring(app.page)).toHaveCount(0)
    expect((await state(app.page)).readings[id]).toMatchObject({ percentage: 2, window: 50_000 })
    const env = {
      ...process.env,
      HOME: app.home(),
      XDG_CONFIG_HOME: join(app.root(), 'config'),
      XDG_DATA_HOME: join(app.root(), 'data'),
      XDG_CACHE_HOME: join(app.root(), 'cache'),
      XDG_STATE_HOME: join(app.root(), 'state'),
      OPENCODE_PASSWORD: 'otherpass',
    }
    other = spawn(OPENCODE, ['serve', '--stdio', '--port', '0'], {
      env,
      cwd: work,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    const url = await new Promise<string>((resolve) =>
      other?.stdout?.on('data', (d) => {
        const found = /"url":"([^"]+)"/.exec(String(d))
        if (found?.[1]) resolve(found[1])
      }),
    )
    const posted = await fetch(`${url}/api/session/${id}/prompt`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from('opencode:otherpass').toString('base64')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ text: 'SLOW turn in the other server' }),
    })
    expect(posted.status).toBe(200)
    await sleep(2000)
    await act(app.page, { type: 'openSession', session: id })
    await expect(app.page.locator('.xterm-rows:visible')).toContainText('[menkar] warning', {
      timeout: 20_000,
    })
    await app.page.screenshot({ path: join(RUN, 'usage-d9.png') })

    // Menkar restarted: the ring is back with no turn ending.
    other.stdin?.end()
    await sleep(3000)
    const idles = `select count(*) from session_message where session_id='${id}' and type='idle'`
    const ended = app.sql(idles)
    const asked = model.requests().length
    await app.launched.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.close(),
    )
    await clickToClose(app.page, app.page.locator('.dialog button', { hasText: 'Stop and close' }))
    await expect.poll(() => app.launched.app.windows().length).toBe(0)
    await app.launched.app.close()
    next = await _electron.launch({
      executablePath: process.env.MENKAR_E2E_EXECUTABLE ?? '',
      args: [...WINDOW_SWITCHES],
      env: { ...app.launched.env },
    })
    const again = await next.firstWindow()
    const from = Date.now()
    await expect(ring(again)).toHaveAttribute('title', /\b2%/, { timeout: 60_000 })
    note(
      `the ring after the restart: ${await ring(again).getAttribute('title')}, ${Date.now() - from} ms`,
    )
    expect(app.sql(idles)).toEqual(ended)
    expect(model.requests()).toHaveLength(asked)
    await again.screenshot({ path: join(RUN, 'usage-ring-after-restart.png') })
  } finally {
    other?.stdin?.end()
    if (next) {
      await endSessions(next)
      await next.close().catch(() => undefined)
      // A closed app could not remove the throwaway folder the second one still used.
      rmSync(app.root(), { recursive: true, force: true })
    } else await app.launched.close()
    model.process.kill()
  }
})
