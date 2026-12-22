// The command line Menkar starts Claude Code with, in its order: a new session, its resume after a kill
// that leaves the registry's entry behind, a fork, and a resume while the first is still open in another
// terminal. Checked on what the model, the hooks, the status line and Menkar's MCP server got; then the
// percentage the status line gives for 100,000 tokens of a 1M model under three auto-compact settings.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  bytesOf,
  judge,
  keep,
  makeRun,
  readJson,
  report,
  runClaude,
  startApi,
  text,
} from './lib.mjs'

const MODEL = 'claude-opus-5-5'
const SESSION = '77777777-aaaa-4bbb-8ccc-777777777777'
const FORK = '77777777-aaaa-4bbb-8ccc-888888888888'
const results = []
const check = (name, ok, detail) => results.push({ name, ok, detail })

// A stdio MCP server with one tool, which writes the pane it was given to a file.
const SERVER = `
const fs = require('node:fs')
let rest = ''
process.stdin.on('data', (chunk) => {
  rest += chunk
  const lines = rest.split('\\n')
  rest = lines.pop()
  for (const line of lines) {
    if (!line.trim()) continue
    const { id, method, params } = JSON.parse(line)
    if (id === undefined) continue
    let result = {}
    if (method === 'initialize')
      result = { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'probe', version: '1' } }
    if (method === 'tools/list')
      result = { tools: [{ name: 'probe_tool', description: 'probe', inputSchema: { type: 'object', properties: {} } }] }
    if (method === 'tools/call') {
      fs.writeFileSync(process.argv[2], String(process.env.MENKAR_PANE))
      result = { content: [{ type: 'text', text: 'PROBE-TOOL-RESULT' }] }
    }
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n')
  }
})
`

const run = makeRun('start')
const at = (name) => join(run.dir, name)
writeFileSync(at('server.cjs'), SERVER)
const server = (out) => ({
  type: 'stdio',
  command: process.execPath,
  args: [at('server.cjs'), at(out)],
})
const config = join(run.home, '.claude.json')
writeFileSync(
  config,
  JSON.stringify({ ...readJson(config), mcpServers: { theirs: server('theirs.txt') } }),
)

mkdirSync(at('plugin/.claude-plugin'), { recursive: true })
mkdirSync(at('plugin/skills/probe-skill'), { recursive: true })
writeFileSync(
  at('plugin/.claude-plugin/plugin.json'),
  JSON.stringify({ name: 'probeplug', version: '0.1.0' }),
)
writeFileSync(
  at('plugin/skills/probe-skill/SKILL.md'),
  '---\nname: probe-skill\ndescription: PROBE-SKILL-LISTED\n---\n\nBody\n',
)
writeFileSync(at('team.txt'), 'PROBE-TEAM-BLOCK')
const append = (name) => ({
  type: 'command',
  command: `cat >> '${at(name)}'; echo >> '${at(name)}'`,
})
writeFileSync(
  at('settings.json'),
  JSON.stringify({
    statusLine: append('statusline.jsonl'),
    hooks: {
      SessionStart: [{ hooks: [append('starts.jsonl')] }],
      Stop: [{ hooks: [append('stops.jsonl')] }],
    },
    permissions: { allow: ['mcp__menkar'] },
    crossSessionInbound: 'accept',
    mcpServers: { ignored: server('ignored.txt') },
  }),
)
const rest = [
  '--mcp-config',
  JSON.stringify({ mcpServers: { menkar: server('menkar.txt') } }),
  '--plugin-dir',
  at('plugin'),
  '--settings',
  at('settings.json'),
  '--append-system-prompt-file',
  at('team.txt'),
]
const lines = (name) =>
  existsSync(at(name))
    ? readFileSync(at(name), 'utf8')
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l))
    : []

const api = await startApi((body) => {
  const asked = JSON.stringify(body.messages ?? [])
  if (body.tools && asked.includes('PROBE-SEED') && !asked.includes('tool_result')) {
    // Deferred or not, the tool answers to its name.
    return {
      blocks: [{ type: 'tool_use', id: 'toolu_mcp', name: 'mcp__menkar__probe_tool', input: {} }],
      stop: 'tool_use',
    }
  }
  return text('PROBE-DONE')
})
const mains = (from) => api.requests.slice(from).filter((r) => r.body.tools)
const holds = (from, word) =>
  mains(from).some((r) => JSON.stringify(r.body.messages).includes(word))
const registry = () => {
  const dir = join(run.home, '.claude', 'sessions')
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => /^\d+\.json$/.test(f))
        .map((f) => readJson(join(dir, f)))
    : []
}
const extraEnv = { MENKAR_PANE: 'p7' }

const first = runClaude(
  run,
  api,
  ['--session-id', SESSION, '-n', 'Probe name', '--model', MODEL, 'PROBE-SEED', ...rest],
  { seconds: 14, extraEnv },
)
await sleep(12_000)
const named = registry()
keep(run, 'new.raw', bytesOf(await first))
const [request] = mains(0)
check(
  "new: --session-id and -n are the registry's",
  named.some((e) => e.sessionId === SESSION && e.name === 'Probe name'),
  JSON.stringify(named.map(({ sessionId, name, status }) => ({ sessionId, name, status }))),
)
check("new: --model is the request's", request?.body.model === MODEL, String(request?.body.model))
check(
  'new: the team block is in the system prompt',
  JSON.stringify(request?.body.system ?? '').includes('PROBE-TEAM-BLOCK'),
  run.dir,
)
check(
  'new: the plugin skill is listed',
  JSON.stringify(request?.body ?? '').includes('PROBE-SKILL-LISTED'),
  run.dir,
)
check(
  "new: Menkar's tool ran with no card and the pane's env",
  holds(0, 'PROBE-TOOL-RESULT') &&
    existsSync(at('menkar.txt')) &&
    readFileSync(at('menkar.txt'), 'utf8') === 'p7',
  run.dir,
)
const all = JSON.stringify(mains(0).map((r) => r.body))
check(
  "new: the user's own MCP server stays, one in --settings is ignored",
  all.includes('mcp__theirs__') && !all.includes('mcp__ignored__'),
  run.dir,
)
check(
  'new: SessionStart, Stop and the status line ran',
  lines('starts.jsonl').some((l) => l.source === 'startup') &&
    lines('stops.jsonl').length > 0 &&
    lines('statusline.jsonl').length > 0,
  `${lines('starts.jsonl').length} starts, ${lines('stops.jsonl').length} stops`,
)

let from = api.requests.length
const resumed = await runClaude(run, api, ['--resume', SESSION, 'PROBE-RESUMED', ...rest], {
  seconds: 10,
  extraEnv,
})
keep(run, 'resume.raw', bytesOf(resumed))
check(
  'resume after a kill: the prompt goes with the history, no dialog',
  holds(from, 'PROBE-RESUMED') && holds(from, 'PROBE-SEED'),
  run.dir,
)
check(
  'resume: the same id and model',
  lines('starts.jsonl').some((l) => l.source === 'resume' && l.session_id === SESSION) &&
    mains(from)[0]?.body.model === MODEL,
  String(mains(from)[0]?.body.model),
)

from = api.requests.length
const forked = await runClaude(
  run,
  api,
  ['--resume', SESSION, '--fork-session', '--session-id', FORK, 'PROBE-FORKED', ...rest],
  { seconds: 10, extraEnv },
)
keep(run, 'fork.raw', bytesOf(forked))
check(
  'fork: the history under the new id',
  holds(from, 'PROBE-FORKED') &&
    holds(from, 'PROBE-SEED') &&
    lines('starts.jsonl').some((l) => l.session_id === FORK),
  run.dir,
)

from = api.requests.length
const open = runClaude(run, api, ['--resume', SESSION, ...rest], { seconds: 18, extraEnv })
await sleep(7000)
const second = await runClaude(run, api, ['--resume', SESSION, 'PROBE-SECOND', ...rest], {
  seconds: 10,
  extraEnv,
})
keep(run, 'open-first.raw', bytesOf(await open))
keep(run, 'open-second.raw', bytesOf(second))
const last = (await judge(second)).at(-1)
keep(run, 'card.txt', last?.screen ?? '')
check(
  'resume while still open elsewhere: the prompt goes',
  holds(from, 'PROBE-SECOND'),
  `${last?.state} at the end (${run.dir})`,
)
await api.close()

for (const [name, extra, expected] of [
  ['the default', {}, 25],
  ['autoCompactWindow 200000', { autoCompactWindow: 200_000 }, 50],
  ['auto-compact off', { autoCompactEnabled: false }, 10],
]) {
  const other = makeRun('start-percentage')
  const file = join(other.dir, 'statusline.jsonl')
  const standin = await startApi(() => ({
    ...text('PROBE-DONE'),
    usage: { input_tokens: 100_000, output_tokens: 1 },
  }))
  const settings = {
    statusLine: { type: 'command', command: `cat >> '${file}'; echo >> '${file}'` },
    ...extra,
  }
  await runClaude(
    other,
    standin,
    ['--model', MODEL, 'PROBE-SEED', '--settings', JSON.stringify(settings)],
    { seconds: 9 },
  )
  await standin.close()
  const reports = existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l))
    : []
  const window = reports.at(-1)?.context_window
  check(
    `100,000 tokens of a 1M model under ${name}: ${expected}%`,
    window?.used_percentage === expected && window?.context_window_size === 1_000_000,
    `${window?.used_percentage}% of ${window?.context_window_size} (${other.dir})`,
  )
}
report(results)
