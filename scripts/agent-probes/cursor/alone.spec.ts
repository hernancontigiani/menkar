// Without Cursor's items: the real "Run this MCP tool?" card read as blocked. Then a Cursor
// orchestrator (both items on), woken through its waker by a Claude worker's messages.
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from '@playwright/test'
import {
  act,
  callAsClaude,
  checker,
  flat,
  launchTeam,
  noter,
  openPrefs,
  RUN,
  shot,
  sleep,
  startWorker,
  takeControl,
  typeIn,
  until as untilOr,
} from './lib'

const { check, stopped } = checker('alone')
// Cursor's descriptor says it does not orchestrate (`orchestrates: false`), and main refuses to mark
// a Cursor session as one: this test needs a build with that flag on. ALONE_ORCHESTRATOR=1 runs it.
const ORCHESTRATOR = process.env.ALONE_ORCHESTRATOR === '1'

test('no items: the card', async () => {
  const team = await launchTeam()
  const until = (f: () => boolean | Promise<boolean>, ms: number) => untilOr(team, f, ms)
  const note = noter('alone-card')
  const p = team.page
  try {
    check(
      'no items: no hooks.json written',
      !existsSync(join(team.home(), '.cursor', 'hooks.json')),
    )
    const id = await startWorker(
      team,
      'Call Menkar’s task_list tool once and quote what it returns.',
    )
    await until(async () => (await team.screen()).includes('Trust this workspace'), 20_000)
    await takeControl(team)
    await p.locator('.xterm:visible .xterm-helper-textarea').first().focus()
    await p.keyboard.press('a')
    const card = await until(
      async () => (await team.screen()).includes('Run this MCP tool?'),
      120_000,
    )
    await sleep(2500)
    const dot = await team.dot(id)
    const screen = await team.screen()
    writeFileSync(join(RUN, 'screen-mcp-card.txt'), screen)
    await shot(p, 'alone-card')
    check(
      '3 without the allow item: the card read as blocked',
      card && String(dot).includes('blocked'),
      String(dot),
    )
    await p.keyboard.press('y')
    const done = await until(
      () => flat(team.transcript(id)).some((x) => x.tool === 'CallDynamicTool'),
      60_000,
    )
    await sleep(5000)
    const dotAfter = await team.dot(id)
    note(`after y: called ${done}; dot ${dotAfter}`)
    check(
      '3 answered card: the tool runs, the dot leaves blocked',
      done && !String(dotAfter).includes('blocked'),
      String(dotAfter),
    )
  } catch (e) {
    stopped(e)
    throw e
  } finally {
    await team.launched.close()
  }
})

test('a Cursor orchestrator woken through its waker', async () => {
  test.skip(!ORCHESTRATOR, 'needs a build whose Cursor descriptor orchestrates')
  const team = await launchTeam()
  const until = (f: () => boolean | Promise<boolean>, ms: number) => untilOr(team, f, ms)
  const note = noter('alone-orch')
  const p = team.page
  // The orchestrator's skill reads files and runs shell commands, each behind Cursor's card: the
  // human would answer them, so the waits here answer each with its first choice, Run (once).
  let answered = 0
  const answering = (f: () => boolean | Promise<boolean>, ms: number) =>
    until(async () => {
      if (await f()) return true
      const screen = await team.screen()
      if (/Run this (command|MCP tool)\?/.test(screen)) {
        answered++
        note(
          `card answered: ${
            screen
              .split('\n')
              .filter((l) => l.includes('Not in allowlist') || l.includes(': '))
              .slice(-1)[0] ?? ''
          }`,
        )
        await p.locator('.xterm:visible .xterm-helper-textarea').first().focus()
        await p.keyboard.press('y')
        await sleep(1500)
      }
      return false
    }, ms)
  try {
    const prefs = await openPrefs(team)
    await prefs.locator('[data-key="agent-item-cursor-hooks"]').check()
    await prefs.locator('[data-key="agent-item-cursor-allow"]').check()
    await sleep(1500)
    await prefs.close()
    await act(p, {
      type: 'startNew',
      agent: 'cursor',
      folder: join(team.home(), 'work'),
      name: 'corch',
      orchestrator: true,
    })
    await until(async () => (await team.screen()).includes('Trust this workspace'), 30_000)
    await takeControl(team)
    await p.locator('.xterm:visible .xterm-helper-textarea').first().focus()
    await p.keyboard.press('a')
    await answering(() => team.hookLog().some((l) => l.event === 'stop'), 360_000)
    await sleep(5000)
    note(
      `starts: ${JSON.stringify(team.starts()).slice(0, 300)}; first stop ${JSON.stringify(team.hookLog().filter((l) => l.event === 'stop'))}`,
    )
    note(
      `screen: ${(await team.screen())
        .split('\n')
        .filter((l) => l.trim())
        .slice(-6)
        .join(' ⏎ ')}`,
    )
    await takeControl(team)
    await typeIn(
      p,
      'This is the human: leave the intake for later and ask me nothing now. Call Menkar’s start_session tool right away with agent "claude", name "helper" and prompt "hi". Then say STARTED and stop.',
    )
    const helper = await answering(() => existsSync(join(team.home(), 'claude-args.txt')), 240_000)
    await shot(p, 'alone-orch-after-ask')
    note(
      `after ask: ${(await team.screen())
        .split('\n')
        .filter((l) => l.trim())
        .slice(-8)
        .join(' ⏎ ')}`,
    )
    if (!helper) {
      check('9 the Cursor orchestrator starts a Claude worker', false)
      return
    }
    check('9 the Cursor orchestrator starts a Claude worker', helper)
    const orchId = (() => {
      const d = team.transcriptsDir()
      return existsSync(d) ? (readdirSync(d)[0] ?? '') : ''
    })()
    await answering(() => team.hookLog().filter((l) => l.event === 'stop').length >= 2, 120_000)
    await sleep(8000)
    // The name the worker sees for its orchestrator: a Cursor session started from New does not
    // keep the name typed there, so it is read from list_sessions rather than assumed. Until the
    // worker joins the project, list_sessions answers a sentence, not JSON: asked again until then.
    let orchName = ''
    for (let i = 0; i < 30 && !orchName; i++) {
      const answer = await callAsClaude(team.home(), 'list_sessions', {})
      if (answer.startsWith('{')) {
        const listed = JSON.parse(answer) as { sessions: { name: string; orchestrator: boolean }[] }
        orchName = listed.sessions.find((x) => x.orchestrator)?.name ?? ''
      } else note(`list_sessions: ${answer.slice(0, 120)}`)
      if (!orchName) await sleep(2000)
    }
    note(`the orchestrator as listed: ${orchName}`)
    if (!orchName) {
      check('9 the orchestrator found by list_sessions', false)
      return
    }
    // Two messages from the worker while the orchestrator is idle: each one a hangup and a resume.
    const s0 = team.starts().length
    for (const code of ['ORCH-WAKE-1', 'ORCH-WAKE-2']) {
      const r = await callAsClaude(team.home(), 'send_message', {
        name: orchName,
        text: `reply exactly ${code}`,
      })
      note(`send ${code}: ${r}`)
      const got = await answering(
        () =>
          flat(team.transcript(orchId)).some(
            (x) => x.role === 'user' && String(x.text).includes(code),
          ),
        120_000,
      )
      await answering(
        () =>
          flat(team.transcript(orchId)).some(
            (x) => x.role === 'assistant' && String(x.text).includes(code),
          ),
        60_000,
      )
      await sleep(8000)
      check(`9 orchestrator woken (${code})`, got)
    }
    const restarts = team
      .starts()
      .slice(s0)
      .filter((s) => s.includes('--resume'))
    note(`restarts for two idle wakes: ${restarts.length}; cards answered so far ${answered}`)
    check(
      '9 how often it restarts: one resume per idle wake',
      restarts.length === 2,
      `${restarts.length} resumes: ${restarts.map((s) => s.slice(0, 80)).join(' | ')}`,
    )
    // A message while it works rides on the turn's end: no restart.
    await takeControl(team)
    await typeIn(p, 'Count from 1 to 60, one number per line, no tools.')
    await sleep(3000)
    const s1 = team.starts().length
    await callAsClaude(team.home(), 'send_message', {
      name: orchName,
      text: 'reply exactly ORCH-BUSY',
    })
    const busy = await answering(
      () =>
        flat(team.transcript(orchId)).some(
          (x) => x.role === 'user' && String(x.text).includes('ORCH-BUSY'),
        ),
      120_000,
    )
    check(
      '9 a message while it works: the followup, no restart',
      busy && team.starts().length === s1,
      `${team.starts().length - s1} new starts`,
    )
    await shot(p, 'alone-orch')
  } catch (e) {
    stopped(e)
    throw e
  } finally {
    writeFileSync(join(RUN, 'alone-starts.txt'), team.starts().join('\n'))
    await team.launched.close()
  }
})
