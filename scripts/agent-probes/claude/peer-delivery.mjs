// Menkar's post to the messaging socket when it lands on a busy session: while a turn runs a tool,
// and while a permission card is open (then answered Yes). For each, which request first carries
// the post (the running turn's next request, beside the tool's result, or a turn of its own), the
// transcript's peer record, and how many times a UserPromptSubmit hook ran, with what.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { bytesOf, keep, makeRun, readJson, report, runClaude, startApi } from './lib.mjs'

const call = (command) => ({
  blocks: [
    {
      type: 'tool_use',
      id: `toolu_${Date.now()}`,
      name: 'Bash',
      input: { command, description: 'Probe' },
    },
  ],
  stop: 'tool_use',
})
const say = (t) => ({ blocks: [{ type: 'text', text: t }], stop: 'end_turn' })

async function post(run, marker) {
  const registry = join(run.home, '.claude', 'sessions')
  const entry = readdirSync(registry).find((f) => /^\d+\.json$/.test(f))
  if (entry === undefined) throw new Error('no registry entry')
  const { messagingSocketPath } = readJson(join(registry, entry))
  if (!messagingSocketPath.startsWith('/tmp/'))
    throw new Error(`refusing socket ${messagingSocketPath}`)
  const frame = {
    type: 'user',
    message: { content: `[Menkar] ${marker}` },
    from: 'menkar',
    msg_id: `m-${marker}`,
  }
  const socket = connect(messagingSocketPath)
  await new Promise((done) => socket.on('connect', done))
  socket.end(`${JSON.stringify(frame)}\n`)
}

function transcriptOf(run, session) {
  const projects = join(run.home, '.claude', 'projects')
  for (const folder of readdirSync(projects)) {
    const path = join(projects, folder, `${session}.jsonl`)
    if (existsSync(path))
      return readFileSync(path, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
  }
  return []
}

const lastMessage = (body) => JSON.stringify(body.messages?.at(-1) ?? '')

// `command` is the tool the first prompt calls; `allow` lets it run with no card; `answer` is typed
// once the post is in (Enter on the card's highlighted Yes).
async function probe(name, { command, allow, answer, mode }) {
  const run = makeRun(`peer-delivery-${name}`)
  const marker = `probe-peer-${name}`
  const hookLog = join(run.dir, 'hook.log')
  const settingsFile = join(run.dir, 'settings.json')
  writeFileSync(
    settingsFile,
    JSON.stringify({
      ...(allow && { permissions: { allow: [`Bash(${command})`] } }),
      hooks: {
        UserPromptSubmit: [
          {
            hooks: [{ type: 'command', command: `{ date +%s%N; cat; echo; } >> '${hookLog}'` }],
          },
        ],
      },
    }),
  )
  const api = await startApi((body) => {
    const main = Array.isArray(body.tools) && body.tools.length > 0
    if (!main) return say('PROBE-SIDE')
    // The prompt may sit in an earlier block than the last one: reminders follow it.
    const all = JSON.stringify(body.messages ?? [])
    if (all.includes('tool_result')) return say('PROBE-AFTER-TOOL')
    if (all.includes('PROBE-FIRST') && !all.includes('probe-peer')) return call(command)
    return say('PROBE-DONE')
  })
  const session = '77777777-aaaa-4bbb-8ccc-777777777777'
  let postedAt = 0
  const running = runClaude(
    run,
    api,
    [
      '--settings',
      settingsFile,
      '--session-id',
      session,
      ...(mode ? ['--permission-mode', mode] : []),
      'PROBE-FIRST',
    ],
    { seconds: 30, keys: answer ? [[16, answer]] : [] },
  )
  // Post once the tool call has been answered: during the sleep, or while the card is up.
  for (let i = 0; i < 200; i++) {
    if (api.requests.some((r) => JSON.stringify(r.body.messages ?? []).includes('PROBE-FIRST')))
      break
    await sleep(100)
  }
  await sleep(1500)
  postedAt = Date.now()
  await post(run, marker)
  const reads = await running
  await api.close()
  keep(run, 'pty.raw', bytesOf(reads))

  const mains = api.requests.filter(
    (r) => r.path.startsWith('/v1/messages') && Array.isArray(r.body.tools) && r.body.tools.length,
  )
  const first = mains.findIndex((r) => JSON.stringify(r.body.messages).includes(marker))
  const carrier = mains[first]
  const withResult =
    carrier !== undefined && JSON.stringify(carrier.body.messages).includes('tool_result')
  const sameMessage = carrier !== undefined && lastMessage(carrier.body).includes(marker)
  const transcript = transcriptOf(run, session)
  // When the tool's result was recorded: after the post means the card was still up when it came.
  const resultAt = transcript.find(
    (r) => r.type === 'user' && JSON.stringify(r.message?.content ?? '').includes('tool_result'),
  )?.timestamp
  const records = transcript.map((r) => ({
    type: r.type,
    peer: r.origin?.kind === 'peer',
    text: JSON.stringify(r.message?.content ?? '').slice(0, 80),
  }))
  const hook = existsSync(hookLog) ? readFileSync(hookLog, 'utf8') : ''
  const hookRuns = hook
    .split('\n')
    .filter((l) => /^\d{19}$/.test(l))
    .map(Number)
  const summary = {
    name,
    postedAt,
    mainRequests: mains.length,
    carrierIndex: first,
    carrierLastMessage: carrier ? lastMessage(carrier.body).slice(0, 400) : null,
    withResult,
    sameMessage,
    records,
    hookRuns: hookRuns.map((ns) => ({ msAfterPost: Math.round(ns / 1e6 - postedAt) })),
    hookPrompts: hook
      .split('\n')
      .filter((l) => l.startsWith('{'))
      .map((l) => JSON.parse(l).prompt?.slice(0, 80)),
    ranTool: resultAt !== undefined,
    resultMsAfterPost: resultAt === undefined ? null : Date.parse(resultAt) - postedAt,
  }
  keep(run, 'summary.json', JSON.stringify(summary, null, 2))
  return { run, summary }
}

const mid = await probe('mid-turn', { command: 'sleep 6 && touch probe-ran', allow: true })
const card = await probe('card-yes', {
  command: 'git push origin main',
  allow: false,
  answer: '\r',
  mode: 'manual',
})
const describe = (s) =>
  `carrier=main#${s.carrierIndex}/${s.mainRequests} withToolResult=${s.withResult} inLastMessage=${s.sameMessage} ranTool=${s.ranTool} resultMsAfterPost=${s.resultMsAfterPost} hook=${JSON.stringify(s.hookRuns)} hookPrompts=${JSON.stringify(s.hookPrompts)}`
report([
  {
    name: 'mid-turn: the post reaches the model (recorded, not judged)',
    ok: mid.summary.carrierIndex >= 0,
    detail: `${describe(mid.summary)} (${mid.run.dir})`,
  },
  {
    name: 'card open at the post, then Yes: the post reaches the model (recorded)',
    ok: card.summary.carrierIndex >= 0 && card.summary.resultMsAfterPost > 0,
    detail: `${describe(card.summary)} (${card.run.dir})`,
  },
])
