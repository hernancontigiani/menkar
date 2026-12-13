// The prompt cache's lifetime as Claude Code requests it and reports it, on a stand-in API that
// answers like the real one: each request's `cache_control` blocks and their `ttl`, the
// `anthropic-beta` header, the transcript's `usage.cache_creation`, and the status line's
// `prompt_cache` object. A real cache is the server's: hits and expiry are not measured here.
//
// `--expiry` adds a run that waits past a 5-minute cache's `expires_at` (about six minutes) to see
// whether the status line runs again with no request made.
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bytesOf, keep, makeRun, report, runClaude, startApi } from './lib.mjs'

const PREFIX = 5000

// Where each `cache_control` sits in a request, and its ttl ('5m' when the field is absent).
function marks(body) {
  const found = []
  const walk = (node, path) => {
    if (Array.isArray(node)) {
      for (const [i, item] of node.entries()) walk(item, `${path}[${i}]`)
    } else if (node && typeof node === 'object') {
      if (node.cache_control) found.push(`${path}=${node.cache_control.ttl ?? '5m'}`)
      for (const [key, value] of Object.entries(node)) {
        if (key !== 'cache_control') walk(value, path ? `${path}.${key}` : key)
      }
    }
  }
  walk({ system: body.system, tools: body.tools, messages: body.messages }, '')
  return found
}

// The reply's usage as the real API would give it: the first main request writes the prefix with
// the ttl it asked for (or `forced`), the next ones read it; a `miss` writes it again.
function usageFor(body, mainSeen, forced, miss = false) {
  const ttls = marks(body).map((m) => m.split('=')[1])
  const ttl = forced ?? (ttls.includes('1h') ? '1h' : '5m')
  const read = mainSeen && !miss
  const write = read ? 0 : PREFIX
  return {
    input_tokens: 10,
    output_tokens: 1,
    cache_creation_input_tokens: write,
    cache_read_input_tokens: read ? PREFIX : 0,
    cache_creation: {
      ephemeral_5m_input_tokens: ttl === '5m' ? write : 0,
      ephemeral_1h_input_tokens: ttl === '1h' ? write : 0,
    },
  }
}

// `missOn`: the main request whose last message holds this text is answered as a miss. `resume`: after the run, the same home
// runs `--resume` with a prompt in a new process, as Menkar does at a restart; the stand-in starts
// afresh, so that process's first request writes the whole prefix again.
async function probe(
  name,
  { env = {}, settings = {}, forced, seconds = 24, missOn, resume, third } = {},
) {
  const run = makeRun(`cache-ttl-${name}`)
  const lines = join(run.dir, 'statusline')
  const settingsFile = join(run.dir, 'settings.json')
  writeFileSync(
    settingsFile,
    JSON.stringify({
      ...settings,
      statusLine: {
        type: 'command',
        command: `mkdir -p '${lines}'; cat > '${lines}'/$(date +%s%N).json`,
      },
    }),
  )
  const standIn = () => {
    let mains = 0
    return startApi((body) => {
      const main = Array.isArray(body.tools) && body.tools.length > 0
      const usage = usageFor(
        body,
        main && mains > 0,
        main ? forced : undefined,
        missOn !== undefined && JSON.stringify(body.messages?.at(-1) ?? '').includes(missOn),
      )
      if (main) mains += 1
      return { blocks: [{ type: 'text', text: 'PROBE-DONE' }], stop: 'end_turn', usage }
    })
  }
  const session = '66666666-aaaa-4bbb-8ccc-666666666666'
  let api = await standIn()
  let reads = await runClaude(
    run,
    api,
    ['--settings', settingsFile, '--session-id', session, 'PROBE-FIRST'],
    {
      seconds,
      keys: [
        [10, 'PROBE-SECOND'],
        [10.6, '\r'],
        ...(third
          ? [
              [18, 'PROBE-THIRD'],
              [18.6, '\r'],
            ]
          : []),
      ],
      extraEnv: env,
    },
  )
  await api.close()
  keep(run, 'pty.raw', bytesOf(reads))
  if (resume) {
    renameSync(lines, `${lines}-before-resume`)
    api = await standIn()
    reads = await runClaude(
      run,
      api,
      ['--settings', settingsFile, '--resume', session, 'PROBE-AFTER-RESUME'],
      { seconds: 16, extraEnv: env },
    )
    await api.close()
    keep(run, 'pty-resume.raw', bytesOf(reads))
  }
  const requests = api.requests
    .filter((r) => r.path.startsWith('/v1/messages') && !r.path.includes('count_tokens'))
    .map((r) => ({
      main: Array.isArray(r.body.tools) && r.body.tools.length > 0,
      messages: r.body.messages?.length ?? 0,
      beta: r.headers['anthropic-beta'] ?? '',
      marks: marks(r.body),
    }))
  const statusline = readdirSync(lines, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => ({
      at: Number(e.name.slice(0, -5)) / 1e9,
      json: JSON.parse(readFileSync(join(lines, e.name), 'utf8') || '{}'),
    }))
    .sort((a, b) => a.at - b.at)
  const transcriptDir = readdirSync(join(run.home, '.claude/projects'))[0]
  const transcript = readFileSync(
    join(run.home, '.claude/projects', transcriptDir, `${session}.jsonl`),
    'utf8',
  )
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((r) => r.type === 'assistant')
    .map((r) => r.message.usage)
  const summary = {
    name,
    env,
    settings,
    forced,
    requests,
    transcript,
    statusline: statusline.map((s) => ({
      at: s.at,
      current_usage: s.json.context_window?.current_usage,
      prompt_cache: s.json.prompt_cache,
    })),
  }
  keep(run, 'summary.json', JSON.stringify(summary, null, 2))
  return { run, summary }
}

const mainTtls = (s) => [
  ...new Set(s.requests.filter((r) => r.main).flatMap((r) => r.marks.map((m) => m.split('=')[1]))),
]
const lastCache = (s) =>
  s.statusline
    .map((l) => l.prompt_cache)
    .filter(Boolean)
    .at(-1)

const results = []
const plain = await probe('default')
results.push([
  'API key, no setting: the main conversation asks 5m everywhere',
  mainTtls(plain.summary).join() === '5m',
  `${mainTtls(plain.summary)} (${plain.run.dir})`,
])
const env = await probe('env-1h', { env: { CLAUDE_CODE_PROMPT_CACHE_TTL: '1h' } })
results.push([
  'CLAUDE_CODE_PROMPT_CACHE_TTL=1h: the main conversation asks 1h',
  mainTtls(env.summary).includes('1h'),
  `${mainTtls(env.summary)} (${env.run.dir})`,
])
const setting = await probe('settings-1h', { settings: { promptCacheTtl: '1h' } })
results.push([
  'promptCacheTtl "1h" in --settings: the main conversation asks 1h',
  mainTtls(setting.summary).includes('1h'),
  `${mainTtls(setting.summary)} (${setting.run.dir})`,
])
for (const { run, summary } of [plain, env, setting]) {
  const record = summary.transcript.find((u) => u?.cache_creation)
  results.push([
    `${summary.name}: the transcript keeps usage.cache_creation's two keys`,
    record !== undefined &&
      'ephemeral_5m_input_tokens' in record.cache_creation &&
      'ephemeral_1h_input_tokens' in record.cache_creation,
    `${JSON.stringify(record?.cache_creation)} (${run.dir})`,
  ])
  const cache = lastCache(summary)
  results.push([
    `${summary.name}: the status line carries prompt_cache with ttl and expires_at`,
    cache !== undefined && typeof cache.ttl === 'string' && 'expires_at' in cache,
    `${JSON.stringify(cache && { warm: cache.warm, ttl: cache.ttl, expires_at: cache.expires_at })} (${run.dir})`,
  ])
}
// The request asks 5m and the reply says the write was 1h: which one prompt_cache.ttl follows.
const reply1h = await probe('reply-1h', { forced: '1h' })
results.push([
  'request 5m, reply 1h: prompt_cache.ttl recorded (not judged)',
  true,
  `${lastCache(reply1h.summary)?.ttl} (${reply1h.run.dir})`,
])
// A miss inside one process, after a turn that read the cache, is diagnosed: the field becomes an
// object with its causes. (A miss right after the first write is counted but left undiagnosed.)
const inProcess = await probe('miss', { missOn: 'PROBE-THIRD', third: true, seconds: 30 })
const missCache = lastCache(inProcess.summary)
results.push([
  'a miss inside the process: last_miss_cause holds a causes array',
  Array.isArray(missCache?.last_miss_cause?.causes) && missCache.misses === 1,
  `misses=${missCache?.misses} last_miss_cause=${JSON.stringify(missCache?.last_miss_cause)} (${inProcess.run.dir})`,
])
// A restart: the resumed process's first request writes the whole prefix again, and Claude Code
// counts it as a cold start, not a miss.
const resumed = await probe('resume', { resume: true })
const resumedCache = lastCache(resumed.summary)
results.push([
  "a resume's first request, written again whole: last_miss_cause stays null, misses 0",
  resumedCache !== undefined && resumedCache.last_miss_cause === null && resumedCache.misses === 0,
  `misses=${resumedCache?.misses} requests=${resumedCache?.requests} last_miss_cause=${JSON.stringify(resumedCache?.last_miss_cause)} cache_write_tokens=${resumedCache?.cache_write_tokens} (${resumed.run.dir})`,
])
if (process.argv.includes('--expiry')) {
  const expiry = await probe('expiry', { seconds: 370 })
  const cache = lastCache(expiry.summary)
  const last = expiry.summary.statusline.at(-1)
  const requestsAfterTurn = expiry.summary.requests.length
  results.push([
    'past expires_at the status line runs again with warm false, no request made',
    last?.prompt_cache?.warm === false,
    `last run warm=${last?.prompt_cache?.warm} expires_at=${cache?.expires_at} runs=${expiry.summary.statusline.length} requests=${requestsAfterTurn} (${expiry.run.dir})`,
  ])
}
report(results.map(([name, ok, detail]) => ({ name, ok, detail })))
