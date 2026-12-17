// Task and topic numbers only grow, in decimal (decided 2026-12-16): with 3, 4 and 5 digits each
// place that shows one, or a worker named from one, still shows it whole, beside its title. A
// worker's name that does not fit is cut in the middle, its "-t<N>" whole (decided 2026-12-16).
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page, test } from '@playwright/test'
import type { MenkarApi } from '../src/shared/ipc'
import { launchApp, paneOutput } from './app'
import { prepare } from './fixtures'
import { atMidday } from './midday'

atMidday()

type PageGlobals = { menkar: MenkarApi }

const PROJECT = 'eeeeeeeeeeee'
const ID = {
  orch: 'b0b0b0b0-0000-4000-8000-0000000000b1',
  w399: 'b0b0b0b0-0000-4000-8000-0000000000b2',
  w10000: 'b0b0b0b0-0000-4000-8000-0000000000b3',
  w12345: 'b0b0b0b0-0000-4000-8000-0000000000b4',
  topic: 'b0b0b0b0-0000-4000-8000-0000000000b5',
  wLong: 'b0b0b0b0-0000-4000-8000-0000000000b6',
} as const
const NAMES: Record<keyof typeof ID, string> = {
  orch: 'orchestrator',
  w399: 'acmeco-t399',
  w10000: 'ccai-t10000',
  w12345: 'acme-t12345',
  topic: 'acmeco-topic-12345',
  wLong: 'customer-platform-migration-t12346',
}
const LONG =
  'Move the billing reconciliation job to the new queue and keep the old one draining until empty'

function seed(dirs: { readonly root: string; readonly home: string }): Record<string, string> {
  const env = prepare(dirs)
  const cwd = join(dirs.home, 'work', 'app')
  mkdirSync(cwd, { recursive: true })
  const transcripts = join(dirs.home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(transcripts, { recursive: true })
  for (const key of Object.keys(ID) as (keyof typeof ID)[])
    writeFileSync(
      join(transcripts, `${ID[key]}.jsonl`),
      `${[
        { type: 'custom-title', customTitle: NAMES[key] },
        { type: 'user', cwd, message: { content: `work as ${key}` } },
      ]
        .map((l) => JSON.stringify(l))
        .join('\n')}\n`,
    )
  const config = join(dirs.root, 'config', 'menkar')
  writeFileSync(
    join(config, 'projects.json'),
    JSON.stringify({
      version: 1,
      current: PROJECT,
      projects: [
        {
          id: PROJECT,
          name: 'Acmeco',
          members: Object.values(ID),
          parents: {
            [ID.w399]: ID.orch,
            [ID.w10000]: ID.orch,
            [ID.w12345]: ID.orch,
            [ID.topic]: ID.orch,
            [ID.wLong]: ID.orch,
          },
          orchestrator_open: true,
          done_today_open: true,
          orchestration: {
            on: true,
            orchestrator: ID.orch,
            topic_sessions: { [ID.topic]: 12345 },
          },
        },
      ],
      windows: [
        {
          current: PROJECT,
          tabs: {
            [PROJECT]: [
              { panes: [ID.orch], orientation: 'horizontal' },
              { panes: [ID.w12345], orientation: 'horizontal' },
              { panes: [ID.w10000], orientation: 'horizontal', place: 'background' },
            ],
          },
        },
      ],
    }),
  )
  const at = '2026-11-12T10:00:00.000-03:00'
  const now = new Date(Date.now() - 60_000).toISOString()
  const topic = (number: number, title: string, extra: Record<string, unknown> = {}) => ({
    number,
    title,
    context: `What to do about ${title.toLowerCase()}.`,
    from: ID.orch,
    blocking: false,
    status: 'open',
    created: at,
    updated: at,
    ...extra,
  })
  writeFileSync(
    join(config, 'topics.json'),
    JSON.stringify({
      version: 1,
      projects: {
        [PROJECT]: {
          next: 12350,
          topics: [
            topic(399, 'Release date'),
            topic(1000, LONG, { blocking: true }),
            topic(12345, LONG, { task: 12345 }),
            topic(12346, LONG, { status: 'closed', updated: now }),
          ],
        },
      },
    }),
  )
  const task = (number: number, title: string, extra: Record<string, unknown> = {}) => ({
    number,
    title,
    star: false,
    state: 'in progress',
    steps: ['Read', 'Build', 'Check'],
    step: 2,
    note: 'building',
    created: at,
    updated: at,
    ...extra,
  })
  writeFileSync(
    join(config, 'tasks.json'),
    JSON.stringify({
      version: 1,
      projects: {
        [PROJECT]: {
          next: 12350,
          tasks: [
            task(399, 'Short one', { assignee: ID.w399 }),
            task(1000, LONG, { state: 'waiting', waitingOn: 'ci' }),
            task(10000, LONG, { assignee: ID.w10000 }),
            task(12345, LONG, { assignee: ID.w12345, star: true }),
            task(12347, LONG, { state: 'queued', steps: [], step: 0, note: '' }),
            task(12346, LONG, { assignee: ID.wLong }),
            task(12348, LONG, { assignee: ID.w10000, state: 'done', closed: now }),
          ],
        },
      },
    }),
  )
  return env
}

const files = () => process.env.MENKAR_FILES ?? '/tmp/menkar-shots'

async function shot(page: Page, name: string): Promise<void> {
  const dir = join(files(), 'menkar-t359')
  mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: join(dir, name) })
}

// The node's text is not cut, by its own ellipsis or by its parent's edge.
const cut = (node: Locator) =>
  node.evaluate((n) => {
    const parent = (n.parentElement as Element).getBoundingClientRect()
    return n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > parent.right + 1
  })

// The number's box ends before the title's starts.
const apart = (number: Locator, title: Locator) =>
  Promise.all([number.boundingBox(), title.boundingBox()]).then(
    ([a, b]) => a !== null && b !== null && a.x + a.width <= b.x,
  )

// A worker's name in `place`: its "-t<N>" whole and inside its box; whether the project's part
// before it is cut.
async function workerName(place: Locator, name: string): Promise<{ headCut: boolean }> {
  const tail = /-t\d+$/.exec(name)?.[0] ?? ''
  await expect(place.locator('.cut-tail')).toHaveText(tail)
  expect(await cut(place.locator('.cut-tail')), name).toBe(false)
  expect(
    await place.evaluate((n) => {
      const box = n.getBoundingClientRect()
      const end = (n.querySelector('.cut-tail') as Element).getBoundingClientRect()
      return end.right <= box.right + 1
    }),
    name,
  ).toBe(true)
  // No blank between the cut and the number: the head's text fills its box, its box touches the
  // number's.
  await expect
    .poll(() =>
      place.evaluate((n) => {
        const head = n.querySelector('.cut-head') as HTMLElement
        const tail = (n.querySelector('.cut-tail') as Element).getBoundingClientRect()
        return (
          head.scrollWidth <= head.clientWidth &&
          tail.left - head.getBoundingClientRect().right < 0.5
        )
      }),
    )
    .toBe(true)
  return {
    headCut: await place.locator('.cut-head').evaluate((n) => (n.textContent ?? '').endsWith('…')),
  }
}

// The whole name, or its project's part cut to a prefix and "…" with "-t<N>" after it.
const shownAs = (name: string, shown: string): boolean => {
  const [, head = '', tail = ''] = /^(.*?)(…?-t\d+)$/.exec(shown) ?? []
  const whole = /^(.+)(-t\d+)$/.exec(name)
  if (!whole) return false
  if (tail.startsWith('…')) return whole[1]?.startsWith(head) === true && tail.slice(1) === whole[2]
  return shown === name
}

const WORKERS = ['w399', 'w10000', 'w12345', 'wLong'] as const

const paneOf = (page: Page, session: string) =>
  page.evaluate(async (id) => {
    const s = await (globalThis as unknown as PageGlobals).menkar.window.state()
    return s?.tabs.flatMap((tab) => tab.panes).find((p) => p.sessionId === id)?.id ?? ''
  }, session)

test('3-, 4- and 5-digit task and topic numbers and a worker named from one show whole, apart from their titles, in each place (screenshots)', async () => {
  const launched = await launchApp({ prepare: seed })
  const page = launched.window
  try {
    await expect(page.locator('.tab')).toHaveCount(2)

    // The sidebar: Awaiting you, the team's rows with their task lines, Done today.
    const topics = page.locator('.topic-row')
    await expect(topics).toHaveCount(3)
    for (const n of [399, 1000, 12345]) {
      const row = page.locator(`.topic-row[data-topic="${n}"]`)
      await expect(row.locator('.topic-number')).toHaveText(String(n))
      expect(await cut(row.locator('.topic-number'))).toBe(false)
      expect(await apart(row.locator('.topic-number'), row.locator('.topic-title'))).toBe(true)
    }
    await page.locator('.earlier-row').click()
    for (const key of WORKERS) {
      const name = page.locator(`.row[data-session="${ID[key]}"] .name`)
      expect(
        shownAs(NAMES[key], (await name.locator('.cut-name').textContent()) ?? ''),
        NAMES[key],
      ).toBe(true)
      expect((await workerName(name, NAMES[key])).headCut, NAMES[key]).toBe(key === 'wLong')
    }
    await expect(page.locator(`.row[data-session="${ID.topic}"] .team-topic`)).toContainText(
      'Item 12345 · ',
    )
    for (const kind of await page.locator('.done-row .done-kind').all())
      expect(await cut(kind)).toBe(false)
    await expect(page.locator('.done-row .done-kind')).toHaveText(['item 12346', 'task 12348'])
    await shot(page, 'sidebar.png')

    // The Board: the number before each card's title.
    for (const card of await page
      .locator('.board-card[data-task], .board-card[data-topic]')
      .all()) {
      const n = (await card.getAttribute('data-task')) ?? (await card.getAttribute('data-topic'))
      await expect(card.locator('.card-title')).toContainText(`${n} `)
    }
    // In a column narrowed by its scrollbar, a short project's 5-digit worker still whole; a long
    // project's cut in the middle.
    const column = page.locator('.board-column[data-column="in-progress"]')
    expect(
      await column.locator('.board-cards').evaluate((n) => n.scrollHeight > n.clientHeight),
    ).toBe(true)
    await shot(page, 'board.png')
    for (const key of WORKERS) {
      const tail = /-t\d+$/.exec(NAMES[key])?.[0] ?? ''
      const assignee = column.locator('.card-assignee', {
        has: page.locator('.cut-tail', { hasText: new RegExp(`^${tail}$`) }),
      })
      expect(shownAs(NAMES[key], (await assignee.textContent()) ?? ''), NAMES[key]).toBe(true)
      expect((await workerName(assignee, NAMES[key])).headCut, NAMES[key]).toBe(key === 'wLong')
      await assignee.scrollIntoViewIfNeeded()
      const box = await column.boundingBox()
      if (box)
        await page.screenshot({
          path: join(files(), 'menkar-t359', `card-${NAMES[key]}.png`),
          clip: box,
        })
    }
    const side = await page.locator('#sidebar').boundingBox()
    if (side)
      await page.screenshot({
        path: join(files(), 'menkar-t359', 'sidebar-rows.png'),
        clip: { ...side, height: Math.min(side.height, 560) },
      })

    // The tab strip: the worker's tab title whole; a new topic's toast.
    await expect(page.locator('.tab .title')).toHaveText(['orchestrator', 'acme-t12345'])
    expect(await cut(page.locator('.tab .title').last())).toBe(false)
    await expect.poll(() => paneOf(page, ID.orch)).not.toBe('')
    const orch = await paneOf(page, ID.orch)
    await expect
      .poll(() => paneOutput(page, orch), { timeout: 15_000 })
      .toContain('stand-in claude ready')
    await page.evaluate(
      ([id, text]) => (globalThis as unknown as PageGlobals).menkar.panes.input(id, text),
      [orch, 'TOPIC'] as const,
    )
    await expect(page.locator('.toast')).toContainText('Item 12350: Pick a port', {
      timeout: 15_000,
    })
    await shot(page, 'toast.png')

    // The peek tab: a background worker's row clicked.
    await page.locator(`.row[data-session="${ID.w10000}"]`).click()
    const peek = page.locator('.tab.peek .title')
    await expect(peek).toHaveText('ccai-t10000')
    expect(await cut(peek)).toBe(false)
    await shot(page, 'peek.png')
  } finally {
    await launched.close()
  }
})
