// A Codex worker of a Claude orchestrator (the e2e Claude stand-in), the real `codex` against the
// stand-in model: the team block and Menkar's tools in its first request, its task_review waking
// the orchestrator once, last_reply, send_message both ways through `codex queue`, a team update
// waking nobody, one name per thread, no plugin sync from Menkar's own calls, and the context
// and usage readings.
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import {
  act,
  callAsClaude,
  deferredList,
  developerInstructions,
  directTools,
  launch,
  noter,
  type Record_,
  RUN,
  sleep,
  startModel,
  state,
  usageToday,
  userMessages,
  userTexts,
} from './lib'

const WORKER = 'client-work-t1'
const ORCHESTRATOR = 'fix the login bug'
const TIME = String.raw`\(\d\d:\d\d:\d\d\)`
const QUIET_MS = 6000
// Every reply reports this many tokens. Codex's /status showed "64% left (100K used / 258K)" for
// it on gpt-6.1-sol (codex-cli 0.169.0), so Menkar's reading is 36% used.
const TOKENS = 100_000
const USED = 36
const WINDOW = 258_400

const script = {
  usageTotal: TOKENS,
  rules: [
    {
      match: 'build the thing',
      steps: [
        {
          call: {
            namespace: 'mcp__menkar',
            name: 'task_steps',
            arguments: { number: 1, steps: ['build', 'check', 'report'] },
          },
        },
        {
          call: {
            namespace: 'mcp__menkar',
            name: 'task_review',
            arguments: { number: 1, note: 'ready' },
          },
        },
        { text: 'Built it and set task 1 to review.' },
      ],
    },
    {
      match: 'look at a.txt',
      steps: [
        {
          call: {
            namespace: 'mcp__menkar',
            name: 'send_message',
            arguments: { name: ORCHESTRATOR, text: 'done, see a.txt' },
          },
        },
        { text: 'Answered the orchestrator.' },
      ],
    },
  ],
  default: 'Noted.',
}

interface UsageNode {
  readonly label: string
  readonly tokens: { readonly input: number; readonly output: number; readonly cacheRead: number }
  readonly children: readonly UsageNode[]
}

const find = (nodes: readonly UsageNode[], label: string): UsageNode | undefined => {
  for (const node of nodes) {
    if (node.label === label) return node
    const inner = find(node.children, label)
    if (inner) return inner
  }
  return undefined
}

test('worker: team block, direct tools, task_review wakes once, last_reply, send_message both ways, a quiet team update, one name, no plugin sync, context and usage', async () => {
  const model = await startModel('worker', script)
  const app = await launch(model, { orchestration: true })
  const note = noter('worker')
  try {
    await app.page.locator('.row').first().dblclick()
    await expect(app.page.locator('.xterm-rows')).toContainText('stand-in claude ready')
    expect(await callAsClaude(app.home(), 'task_add', { title: 'build the thing' })).toContain(
      'Task 1 added.',
    )
    expect(
      await callAsClaude(app.home(), 'start_session', {
        agent: 'codex',
        task: 1,
        prompt: 'build the thing',
      }),
    ).toContain(`Started "${WORKER}" for task 1`)

    // The worker's thread: the rollout whose first user message is its prompt.
    const threadOf = () =>
      [...app.rollouts()].find(([, r]) => userMessages(r)[0] === 'build the thing')?.[0] ?? ''
    await expect.poll(threadOf, { timeout: 30_000 }).not.toBe('')
    const thread = threadOf()
    const records = (): Record_[] => app.rollouts().get(thread) ?? []
    note(`worker thread ${thread}`)

    // (a) Its first request: the team block as Menkar passed it, Menkar's tools direct.
    await expect
      .poll(() => model.requests().some((r) => userTexts(r).at(-1) === 'build the thing'), {
        timeout: 20_000,
      })
      .toBe(true)
    const first = model.requests().find((r) => userTexts(r).at(-1) === 'build the thing')
    if (!first) throw new Error('no first request')
    const start = app.calls().find((c) => c.at(-1) === 'build the thing') ?? []
    const passed = start.find((a) => a.startsWith('developer_instructions='))
    expect(passed, 'Menkar passed -c developer_instructions').toBeDefined()
    const block = JSON.parse(passed?.slice('developer_instructions='.length) ?? '""')
    expect(block).toContain(`You are \`${WORKER}\``)
    expect(developerInstructions(first)).toBe(block)
    const tools = directTools(first, 'mcp__menkar')
    note(
      `first request: ${tools.length} direct menkar tools; ${deferredList(first).replace(/\n/g, ' ')}`,
    )
    expect(tools.map((t) => t.name)).toEqual(
      expect.arrayContaining(['task_review', 'send_message', 'last_reply', 'task_steps']),
    )
    expect(tools.every((t) => t.parameters !== undefined)).toBe(true)
    expect(deferredList(first)).not.toContain('mcp__menkar')
    const gitAtStart = app.tmpGit()

    // (a) Its task_review wakes the orchestrator once, at the turn's end; last_reply reads it.
    const review = new RegExp(`^\\[Menkar\\] ${WORKER} set task 1 to review: ready ${TIME}`)
    await expect
      .poll(() => app.posts().filter((p) => review.test(p)), { timeout: 30_000 })
      .toHaveLength(1)
    await app.page.screenshot({ path: join(RUN, 'worker-reported.png') })
    await expect
      .poll(() => callAsClaude(app.home(), 'last_reply', { name: WORKER }), { timeout: 15_000 })
      .toContain('Built it and set task 1 to review.')

    // (b) Claude → Codex through `codex queue`, byte-exact; Codex → Claude by its send_message.
    expect(
      await callAsClaude(app.home(), 'send_message', { name: WORKER, text: 'look at a.txt' }),
    ).toContain(`Sent to ${WORKER}.`)
    await expect
      .poll(() => userMessages(records()).at(-1), { timeout: 30_000 })
      .toMatch(
        new RegExp(
          `^\\[Menkar\\] from ${ORCHESTRATOR} \\(Claude Code\\); reply with send_message: look at a\\.txt ${TIME}$`,
        ),
      )
    const queued = app.calls().filter((c) => c[0] === 'queue')
    expect(queued.length).toBeGreaterThan(0)
    const sent = queued.at(-1) ?? []
    expect(userMessages(records()).at(-1)).toBe(sent[sent.indexOf('--message') + 1])
    await expect
      .poll(() => app.posts().filter((p) => p.includes('done, see a.txt')), { timeout: 30_000 })
      .toEqual([
        expect.stringMatching(
          new RegExp(
            `^\\[Menkar\\] from ${WORKER} \\(Codex\\); reply with send_message: done, see a\\.txt ${TIME}$`,
          ),
        ),
      ])

    // (b) A team update reaches it as a turn of its own, and its end wakes nobody.
    await sleep(QUIET_MS)
    const before = app.posts().length
    await act(app.page, { type: 'setRole', session: thread, label: 'Reviewer' })
    await expect
      .poll(() => userMessages(records()).filter((m) => m.includes('Team update')), {
        timeout: 30_000,
      })
      .toHaveLength(1)
    await expect
      .poll(() => records().filter((r) => r.payload?.type === 'task_complete').length, {
        timeout: 20_000,
      })
      .toBe(3)
    await sleep(QUIET_MS)
    expect(app.posts()).toHaveLength(before)

    // (c) One name for the thread, Menkar's.
    expect(app.names().filter((n) => n.id === thread)).toEqual([
      expect.objectContaining({ thread_name: WORKER }),
    ])

    // (d) Menkar's own calls of Codex sync no plugins and leave no .tmp/git-*.
    const own = app.calls().filter((c) => c[0] === 'app-server' || c[0] === 'queue')
    note(`own calls: ${own.map((c) => c.slice(0, 3).join(' ')).join('; ')}`)
    expect(own.length).toBeGreaterThanOrEqual(2)
    for (const call of own) expect(call.slice(0, 3)).toEqual([call[0], '--disable', 'plugins'])
    expect(app.tmpGit().filter((n) => !gitAtStart.includes(n))).toEqual([])

    // (f) The context reading and the usage, from Codex's own records.
    await expect
      .poll(async () => (await state(app.page)).readings[thread], { timeout: 20_000 })
      .toEqual(expect.objectContaining({ percentage: USED, window: WINDOW }))
    const usage = records()
      .filter((r) => r.type === 'token_usage_record')
      .map((r) => r.payload?.usage as { input_tokens: number; output_tokens: number })
    expect(usage.length).toBeGreaterThanOrEqual(5)
    const view = (await usageToday(app.page)) as { totals: { nodes: UsageNode[] } }
    const node = find(view.totals.nodes, WORKER)
    note(`usage: Menkar ${JSON.stringify(node?.tokens)}; ${usage.length} records`)
    expect(node?.tokens.input).toBe(usage.reduce((s, u) => s + u.input_tokens, 0))
    expect(node?.tokens.output).toBe(usage.reduce((s, u) => s + u.output_tokens, 0))
  } finally {
    await app.launched.close()
    model.process.kill()
  }
})
