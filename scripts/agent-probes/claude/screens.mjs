// The screens Menkar reads that `permission.mjs` leaves out, each judged by main's detectState at the
// end of each burst: Write's and WebFetch's cards, the trust dialog of a new folder, a running turn
// with reduced motion, a failed request's retry line, a compaction's line and a background shell's
// count after the turn.
import { writeFileSync } from 'node:fs'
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

const call = (name, input) => ({
  blocks: [{ type: 'tool_use', id: 'toolu_probe', name, input }],
  stop: 'tool_use',
})
const inTurn = (body) =>
  JSON.stringify(body.messages ?? []).includes('PROBE-CALL') && body.tools?.length > 0
const answered = (body) => JSON.stringify(body.messages ?? []).includes('"tool_result"')
const once = (name, input) => (body) =>
  inTurn(body) && !answered(body) ? call(name, input) : text('PROBE-DONE')
const still = {
  prefersReducedMotion: true,
  enabledPlugins: { 'cc-plugin-title-mark@builtin': false },
}

// `shown` picks the verdicts that count, by what is on the screen.
const SCENARIOS = [
  {
    name: 'write',
    state: 'blocked',
    mode: 'manual',
    shown: /Do you want to create/i,
    answer: once('Write', { file_path: 'probe.txt', content: 'one\ntwo\n' }),
  },
  {
    name: 'webfetch',
    state: 'blocked',
    mode: 'manual',
    shown: /Do you want to allow/i,
    answer: once('WebFetch', { url: 'https://example.com/', prompt: 'Read it' }),
  },
  {
    name: 'reduced-motion',
    state: 'working',
    mode: 'manual',
    shown: /\$ sleep 6|Bash\(sleep 6/,
    hidden: /PROBE-DONE/,
    every: 250,
    seconds: 16,
    settings: { ...still, permissions: { allow: ['Bash(sleep 6)'] } },
    answer: once('Bash', { command: 'sleep 6', description: 'Wait' }),
  },
  {
    name: 'retry',
    state: 'working',
    mode: 'manual',
    shown: /retrying|will retry/i,
    every: 250,
    seconds: 14,
    settings: still,
    answer: (body) => (inTurn(body) ? { error: 529 } : text('PROBE-DONE')),
  },
  {
    name: 'compaction',
    state: 'working',
    mode: 'manual',
    shown: /Compacting/i,
    every: 250,
    seconds: 22,
    settings: still,
    keys: [
      [7, '/compact'],
      [8, '\r'],
    ],
    answer: async (body) => {
      if (/summary/i.test(JSON.stringify(body.messages?.at(-1) ?? ''))) await sleep(6000)
      return text('PROBE-DONE')
    },
  },
  {
    name: 'background-shell',
    state: 'working',
    mode: 'manual',
    shown: /PROBE-DONE[\s\S]*1 shell/,
    // The effort's label over the box in a session's first seconds pushes the count out of reach.
    hidden: /\/effort/,
    seconds: 14,
    settings: { permissions: { allow: ['Bash(sleep 60)'] } },
    answer: once('Bash', { command: 'sleep 60', description: 'Wait', run_in_background: true }),
  },
  {
    name: 'trust',
    state: 'blocked',
    mode: 'manual',
    shown: /trust/i,
    untrusted: true,
    seconds: 8,
    answer: () => text('PROBE-DONE'),
  },
]

const only = process.argv.slice(2)
const results = []
for (const s of SCENARIOS.filter((s) => only.length === 0 || only.includes(s.name))) {
  const run = makeRun(`screens-${s.name}`)
  if (s.untrusted) {
    const config = join(run.home, '.claude.json')
    writeFileSync(config, JSON.stringify({ ...readJson(config), projects: {} }))
  }
  const api = await startApi(s.answer)
  const settings = s.settings ? ['--settings', JSON.stringify(s.settings)] : []
  const args = ['PROBE-CALL please', '--permission-mode', s.mode, ...settings]
  const reads = await runClaude(run, api, args, { seconds: s.seconds ?? 12, keys: s.keys ?? [] })
  await api.close()
  keep(run, 'pty.raw', bytesOf(reads))
  const verdicts = await judge(reads, { every: s.every })
  const shown = verdicts.filter((v) => s.shown.test(v.screen) && !s.hidden?.test(v.screen))
  const wrong = shown.filter((v) => v.state !== s.state)
  const kept = wrong[0] ?? shown.at(-1) ?? verdicts.at(-1)
  keep(run, 'card.txt', kept?.screen ?? '')
  keep(run, 'title.txt', kept?.title ?? '')
  results.push({
    name: `${s.name} read as ${s.state}`,
    ok: shown.length > 0 && wrong.length === 0,
    detail: `${shown.length - wrong.length}/${shown.length} ${s.state} (${run.dir})`,
  })
}
report(results)
