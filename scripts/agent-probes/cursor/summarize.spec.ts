// /summarize on a resumed pane (both items on): a resume runs no sessionStart, so Menkar does not
// know what Cursor's summary kept of the creation's block and tells the whole block again, as a
// "[Menkar] Team update" text, with the session's next wake. Only the turns that needs: the first,
// one idle wake to make the pane a resumed one, the summary, and the retold block.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from '@playwright/test'
import {
  callAsClaude,
  checker,
  flat,
  launchTeam,
  noter,
  openPrefs,
  RUN,
  sleep,
  startWorker,
  stopAtLimit,
  takeControl,
  typeIn,
  until as untilOr,
  WORKER,
} from './lib'

const { check, stopped } = checker('summarize')
const MARKER = '[Menkar] Team update:'

test('/summarize on a resumed pane', async () => {
  const team = await launchTeam()
  const until = (f: () => boolean | Promise<boolean>, ms: number) => untilOr(team, f, ms)
  const note = noter('summarize')
  const p = team.page
  const idle = () =>
    until(() => {
      const last = team.hookLog().at(-1)
      return !!last && last.event === 'stop' && Date.now() / 1000 - Number(last.at) > 10
    }, 180_000)
  let id = ''
  const users = () =>
    flat(team.transcript(id))
      .filter((x) => x.role === 'user')
      .map((x) => String(x.text))
  const trace = async (label: string) => {
    await stopAtLimit(team)
    const last = team.hookLog().at(-1)
    note(
      `${label}: starts ${team.starts().length}, held ${team.held().length}, last hook ${last?.event}/${last?.status ?? ''}, users ${users().length}, screen: ${(
        await team.screen()
      )
        .split('\n')
        .filter((l) => l.trim())
        .slice(-4)
        .join(' ⏎ ')
        .slice(0, 220)}`,
    )
  }
  try {
    const prefs = await openPrefs(team)
    await prefs.locator('[data-key="agent-item-cursor-hooks"]').check()
    await prefs.locator('[data-key="agent-item-cursor-allow"]').check()
    await sleep(1500)
    await prefs.close()
    id = await startWorker(team, 'Say OK.')
    await until(async () => (await team.screen()).includes('Trust this workspace'), 20_000)
    await takeControl(team)
    await p.locator('.xterm:visible .xterm-helper-textarea').first().focus()
    await p.keyboard.press('a')
    await idle()

    // One idle wake: the pane is now a resumed one, given no block at its start.
    const s0 = team.starts().length
    await callAsClaude(team.home(), 'send_message', {
      name: WORKER,
      text: 'reply exactly IDLE-WAKE',
    })
    await until(() => users().some((u) => u.includes('IDLE-WAKE')), 240_000)
    const resumed = team
      .starts()
      .slice(s0)
      .some((s) => s.startsWith(`--resume ${id}`))
    check('the pane is a resumed one', resumed, team.starts().slice(s0).join(' / ').slice(0, 160))
    await idle()

    // The summary, then whatever reaches the chat after it.
    await takeControl(team)
    const before = users().length
    const startsBefore = team.starts().length
    await typeIn(p, '/summarize')
    let retold = ''
    for (let i = 0; i < 60 && !retold; i++) {
      await sleep(5000)
      await trace('after /summarize')
      retold =
        users()
          .slice(before)
          .find((u) => u.includes(MARKER)) ?? ''
    }
    const after = flat(team.transcript(id)).filter((x) => x.role === 'user')
    writeFileSync(join(RUN, 'after-summarize.json'), JSON.stringify(after.slice(before), null, 1))
    writeFileSync(join(RUN, 'retold-block.txt'), retold)
    check(
      "6 after /summarize on a resumed pane, Menkar's whole block told again",
      retold !== '' &&
        retold.includes(`You are \`${WORKER}\``) &&
        retold.includes('GetDynamicTools'),
      retold === ''
        ? `no "${MARKER}" text after the summary; held ${team.held().length}`
        : `${retold.length} characters, by ${team.starts().length > startsBefore ? 'a resume' : 'a followup'}`,
    )
  } catch (e) {
    stopped(e)
    throw e
  } finally {
    writeFileSync(join(RUN, 'summarize-starts.txt'), team.starts().join('\n'))
    writeFileSync(
      join(RUN, 'summarize-hooklog.jsonl'),
      team
        .hookLog()
        .map((l) => JSON.stringify(l))
        .join('\n'),
    )
    await team.launched.close()
  }
})
