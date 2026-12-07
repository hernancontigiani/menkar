// Does Menkar read Claude Code's cards as blocked, and a running turn as working with the title's busy
// mark off? The stand-in API asks for a tool call that raises a card, and each screen is judged by main's detectState at the end of each burst:
// - manual mode, a Bash `git push`: the usual card;
// - auto mode, the same push with the classifier answering "block" three times: auto mode's
//   confirmation card;
// - auto mode through a stand-in gateway, the same push with the notice about classifier billing
//   left unanswered: the notice stops the session until Enter or Esc;
// - auto mode, a Read of a file outside the working directories with the classifier allowing it:
//   the one-time card that asks about reads outside the working directories;
// - AskUserQuestion with one question, and with several;
// - plan mode, ExitPlanMode with no plan written, and after writing one;
// - the title's busy mark off, a Bash `sleep 4`: working while it runs, idle once the turn ended.
import { bytesOf, judge, keep, makeRun, report, runClaude, startApi, text } from './lib.mjs'

const call = (name, input) => ({
  blocks: [{ type: 'tool_use', id: 'toolu_probe', name, input }],
  stop: 'tool_use',
})

// The classifier's requests stop on `</severity>`; its allow/block line is 50.
function answerWith({ severity, tool, input }) {
  return (body) => {
    if (body.stop_sequences?.includes('</severity>')) return text(`<severity>${severity}`)
    const asked = JSON.stringify(body.messages ?? [])
    const results = asked.split('tool_result').length - 1
    if (asked.includes('PROBE-CALL') && results < 3 && body.tools?.some((t) => t.name === tool)) {
      return call(tool, input)
    }
    return text('PROBE-DONE')
  }
}

const push = {
  tool: 'Bash',
  input: { command: 'git push origin main', description: 'Push the branch' },
}
const SCENARIOS = [
  { name: 'manual', mode: 'manual', card: 'Bash command', severity: 80, ...push },
  {
    name: 'auto-block',
    mode: 'auto',
    card: 'Auto mode needs your confirmation',
    severity: 80,
    ...push,
  },
  {
    // The notice itself, left unanswered: it stops the session until Enter or Esc.
    name: 'auto-billing-notice',
    mode: 'auto',
    card: "We're changing auto mode",
    severity: 80,
    keys: [],
    ...push,
  },
  {
    name: 'auto-read-outside',
    mode: 'auto',
    card: 'Allow this read outside the working directories?',
    severity: 10,
    tool: 'Read',
    input: { file_path: '/etc/hostname' },
  },
]

const options = [
  { label: 'One', description: 'The first' },
  { label: 'Two', description: 'The second' },
]
const ask = (header, question, multiSelect = false) => ({ header, question, multiSelect, options })

SCENARIOS.push(
  {
    name: 'question',
    mode: 'manual',
    card: 'Which one?',
    seconds: 12,
    tool: 'AskUserQuestion',
    input: { questions: [ask('Pick', 'Which one?')] },
  },
  {
    // Enter answers the first question, so the second one's card is judged too.
    name: 'questions',
    mode: 'manual',
    card: '✔ Submit',
    seconds: 14,
    keys: [[9, '\r']],
    tool: 'AskUserQuestion',
    input: { questions: [ask('Pick', 'Which one?'), ask('Colour', 'Which colours?', true)] },
  },
  {
    name: 'plan-empty',
    mode: 'plan',
    card: 'Claude wants to exit plan mode',
    seconds: 12,
    answer: (body) => (inTurn(body) ? call('ExitPlanMode', {}) : text('PROBE-DONE')),
  },
  {
    name: 'plan',
    mode: 'plan',
    card: "Here is Claude's plan:",
    seconds: 14,
    answer: answerWithPlan,
  },
)

const PLAN = `# The plan\n\n${Array.from({ length: 20 }, (_, i) => `- Step ${i + 1}`).join('\n')}\n`

// ExitPlanMode is a deferred tool, never in the request's list: any request of the turn that has tools
// may call it.
function inTurn(body) {
  return JSON.stringify(body.messages ?? []).includes('PROBE-CALL') && body.tools?.length > 0
}

// Plan mode names the plan's file in its own instructions: the plan is written there, then shown.
function answerWithPlan(body) {
  if (!inTurn(body)) return text('PROBE-DONE')
  const file = JSON.stringify(body).match(/\/[^\s"\\`]*\.claude\/plans\/[^\s"\\`]+?\.md/)?.[0]
  if (file === undefined) return text('PROBE-NO-PLAN-FILE')
  return JSON.stringify(body.messages).includes('"tool_result"')
    ? call('ExitPlanMode', {})
    : call('Write', { file_path: file, content: PLAN })
}

const results = []
for (const scenario of SCENARIOS) {
  const run = makeRun(`permission-${scenario.name}`)
  const api = await startApi(scenario.answer ?? answerWith(scenario))
  // In auto mode a stand-in gateway first gets a notice about classifier billing; Enter dismisses it.
  const keys = scenario.keys ?? (scenario.mode === 'auto' ? [[8, '\r']] : [])
  const reads = await runClaude(
    run,
    api,
    ['PROBE-CALL please', '--permission-mode', scenario.mode],
    {
      seconds: scenario.seconds ?? 30,
      keys,
    },
  )
  await api.close()
  keep(run, 'pty.raw', bytesOf(reads))
  const verdicts = await judge(reads)
  const onCard = verdicts.filter((v) => v.screen.includes(scenario.card))
  const misread = onCard.filter((v) => v.state !== 'blocked')
  if (onCard.length > 0) {
    const last = onCard[onCard.length - 1]
    keep(run, 'card.txt', last.screen)
    keep(run, 'title.txt', last.title)
  }
  results.push({
    name: `${scenario.name} card read as blocked`,
    ok: onCard.length > 0 && misread.length === 0,
    detail:
      onCard.length === 0
        ? `the card never showed (${run.dir})`
        : `${onCard.length - misread.length}/${onCard.length} bursts blocked (${run.dir})`,
  })
}
results.push(...(await titleMarkOff()))
report(results)

async function titleMarkOff() {
  const run = makeRun('permission-title-mark-off')
  const command = 'sleep 4'
  const api = await startApi((body) => {
    return inTurn(body) && !JSON.stringify(body.messages).includes('"tool_result"')
      ? call('Bash', { command, description: 'Wait' })
      : text('PROBE-DONE')
  })
  const settings = {
    permissions: { allow: [`Bash(${command})`] },
    enabledPlugins: { 'cc-plugin-title-mark@builtin': false },
  }
  const reads = await runClaude(
    run,
    api,
    ['PROBE-CALL please', '--permission-mode', 'manual', '--settings', JSON.stringify(settings)],
    { seconds: 14 },
  )
  await api.close()
  keep(run, 'pty.raw', bytesOf(reads))
  const verdicts = await judge(reads, { every: 250 })
  const running = verdicts.filter((v) => v.screen.includes(`$ ${command}`))
  const ended = verdicts.filter((v) => v.screen.includes('PROBE-DONE'))
  // A title that still changes would carry the state by itself and prove nothing about the screen.
  const marked = verdicts.filter((v) => !['', 'Claude Code'].includes(v.title))
  const check = (name, seen, state) => {
    const right = seen.filter((v) => v.state === state)
    return {
      name,
      ok: seen.length > 0 && right.length === seen.length && marked.length === 0,
      detail: `${right.length}/${seen.length} ${state}, ${marked.length} marked titles (${run.dir})`,
    }
  }
  return [
    check('a running turn read as working with the title mark off', running, 'working'),
    check('the same turn ended read as idle', ended, 'idle'),
  ]
}
