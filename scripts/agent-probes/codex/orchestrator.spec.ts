// A Codex orchestrator started from the first-time card, the real `codex` against the stand-in
// model: its first prompt arrives whole and names the orchestrator skill's path, which it reads
// with no approval card; the team block and Menkar's tools are in its first request; its thread
// gets one name, Menkar's.
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import {
  developerInstructions,
  directTools,
  launch,
  noter,
  PLUGIN,
  type Record_,
  RUN,
  startModel,
  userMessages,
  userTexts,
} from './lib'

const SKILL = join(PLUGIN, 'skills', 'orchestrator', 'SKILL.md')

const script = {
  rules: [
    {
      match: 'Load `menkar:orchestrator`',
      steps: [{ shell: `cat ${SKILL}` }, { text: 'Ready to orchestrate.' }],
    },
  ],
  default: 'Noted.',
}

test('orchestrator: from the card, its prompt whole, its skill read by path, team block, direct tools, one name', async () => {
  const model = await startModel('orchestrator', script)
  const app = await launch(model)
  const note = noter('orchestrator')
  try {
    const card = app.page.locator('.orch-card')
    await app.page.locator('#orchestration-switch').click()
    await expect(card).toBeVisible()
    await card.locator('input[value="#new"]').check()
    const codex = card.locator('.card-agent .agent-picker button[data-agent="codex"]')
    await expect(codex).toBeEnabled({ timeout: 15_000 })
    await codex.click()
    await expect(codex).toHaveAttribute('aria-pressed', 'true')
    for (const box of await card.locator('.card-managed:visible input').all()) await box.uncheck()
    await card.locator('.responses button', { hasText: 'Start' }).click()
    await expect(card).toHaveCount(0)

    // Its start: the prompt after `--`, naming the skill's path in the build.
    await expect
      .poll(() => app.calls().find((c) => c.includes('--') && c[0] !== 'queue'), {
        timeout: 20_000,
      })
      .toBeDefined()
    const start = app.calls().find((c) => c.includes('--') && c[0] !== 'queue') ?? []
    const prompt = start.at(-1) ?? ''
    note(`prompt: ${prompt}`)
    expect(prompt).toContain(
      `Load \`menkar:orchestrator\` by reading its SKILL.md at ${SKILL}, whole.`,
    )

    const threadOf = () =>
      [...app.rollouts()].find(([, r]) => userMessages(r)[0] === prompt)?.[0] ?? ''
    await expect.poll(threadOf, { timeout: 30_000 }).not.toBe('')
    const thread = threadOf()
    const records = (): Record_[] => app.rollouts().get(thread) ?? []
    note(`orchestrator thread ${thread}`)

    // Its first request: the prompt byte-exact, the team block, Menkar's tools direct.
    // The rollout records the message before Codex sends the request that carries it.
    await expect
      .poll(() => model.requests().some((r) => userTexts(r).at(-1) === prompt), { timeout: 20_000 })
      .toBe(true)
    const first = model.requests().find((r) => userTexts(r).at(-1) === prompt)
    if (!first) throw new Error('no request carried the prompt whole')
    const passed = start.find((a) => a.startsWith('developer_instructions='))
    expect(passed, 'Menkar passed -c developer_instructions').toBeDefined()
    const block = JSON.parse(passed?.slice('developer_instructions='.length) ?? '""')
    expect(block).toContain('You are its orchestrator.')
    expect(developerInstructions(first)).toBe(block)
    expect(directTools(first, 'mcp__menkar').map((t) => t.name)).toEqual(
      expect.arrayContaining(['start_session', 'task_add', 'send_message']),
    )

    // The skill read by its path with no approval card: the command ran and the turn ended.
    await expect
      .poll(
        () =>
          records()
            .filter((r) => r.type === 'response_item' && r.payload?.type === 'function_call_output')
            .map((r) => String(r.payload?.output ?? '')),
        { timeout: 30_000 },
      )
      .toEqual([expect.stringContaining('name: orchestrator')])
    await expect
      .poll(() => records().some((r) => r.payload?.type === 'task_complete'), { timeout: 20_000 })
      .toBe(true)

    // One name for its thread, Menkar's.
    await expect
      .poll(() => app.names().filter((n) => n.id === thread), { timeout: 20_000 })
      .toEqual([expect.objectContaining({ thread_name: 'orchestrator' })])
    await expect(app.page.locator(`.row[data-session="${thread}"]`)).toContainText('orchestrator')
    await app.page.screenshot({ path: join(RUN, 'orchestrator-started.png') })
  } finally {
    await app.launched.close()
    model.process.kill()
  }
})
