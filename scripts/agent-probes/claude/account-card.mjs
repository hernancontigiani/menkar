// The card that stops a session resumed under another login, with two invented accounts: is it read as
// blocked on its first and its last choice and on the question the last one opens, and what becomes of
// a prompt given to that resume, answered with Continue and with Exit? Claude Code shows the card only
// to accounts that have it turned on, so the throwaway home's cached feature flags turn it on. An
// invented login would be tried against the real service: every host but 127.0.0.1 goes to a local
// proxy that refuses.
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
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

const SESSION = '77777777-aaaa-4bbb-8ccc-777777777777'
const ADA = { id: '1', email: 'ada@example.com', organization: 'Ada Example Org' }
const BOB = { id: '2', email: 'bob@example.org', organization: 'Bob Example Org' }
const FLAGS = { tengu_serene_hammock: true, tengu_snuggly_meadow: true }
const DOWN = '\x1b[B'
const ENTER = '\r'

const uuid = (id, part) =>
  `${id.repeat(8)}-${part.repeat(4)}-4${id.repeat(3)}-8${id.repeat(3)}-${id.repeat(12)}`

function login(run, { id, email, organization }) {
  const ids = { accountUuid: uuid(id, '1'), organizationUuid: uuid(id, '2') }
  const file = join(run.home, '.claude.json')
  const { customApiKeyResponses: _, ...config } = readJson(file)
  const cached = { cachedFeatureFlags: FLAGS, cachedGrowthBookFeatures: FLAGS }
  const at = { cachedFeatureFlagsAt: Date.now(), cachedGrowthBookFeaturesAt: Date.now() }
  const oauthAccount = { ...ids, emailAddress: email, organizationName: organization }
  writeFileSync(file, JSON.stringify({ ...config, ...cached, ...at, oauthAccount }))
  const claudeAiOauth = {
    ...ids,
    accessToken: `invented-access-${id}`,
    refreshToken: `invented-refresh-${id}`,
    expiresAt: Date.now() + 86_400_000,
    scopes: ['user:inference', 'user:profile'],
    subscriptionType: 'max',
  }
  const credentials = join(run.home, '.claude', '.credentials.json')
  writeFileSync(credentials, JSON.stringify({ claudeAiOauth }), { mode: 0o600 })
}

const proxy = createServer((_, res) => res.writeHead(502).end())
proxy.on('connect', (_, socket) => {
  socket.on('error', () => socket.destroy())
  socket.end('HTTP/1.1 502 Refused\r\n\r\n')
})
await new Promise((done) => proxy.listen(0, '127.0.0.1', done))
const refuse = `http://127.0.0.1:${proxy.address().port}`
const extraEnv = {
  ANTHROPIC_API_KEY: undefined,
  HTTPS_PROXY: refuse,
  HTTP_PROXY: refuse,
  NO_PROXY: '127.0.0.1',
}

// A session of Ada's, resumed as Bob with a prompt, and the keys given to the card.
async function resumed(name, keys) {
  const run = makeRun(`account-card-${name}`)
  const start = async (args, options) => {
    const api = await startApi(() => text('PROBE-DONE'))
    const reads = await runClaude(run, api, args, { ...options, extraEnv })
    await api.close()
    return { reads, requests: JSON.stringify(api.requests) }
  }
  login(run, ADA)
  await start(['--session-id', SESSION, 'PROBE-SEED'], { seconds: 8 })
  login(run, BOB)
  const { reads, requests } = await start(['--resume', SESSION, 'PROBE-HELD'], {
    seconds: 14,
    keys: keys.map((key, i) => [7 + i, key]),
  })
  keep(run, 'pty.raw', bytesOf(reads))
  const verdicts = await judge(reads)
  return { run, verdicts, sent: requests.includes('PROBE-HELD') }
}

const onward = await resumed('continue', [DOWN, DOWN, DOWN, ENTER, DOWN, ENTER])
const exit = await resumed('exit', [ENTER])
proxy.close()

const CARDS = [
  ['the card on its first choice', /belongs to another account[\s\S]*❯ Exit Claude Code$/u],
  ['the card on its last choice', /belongs to another account[\s\S]*❯ Continue, and don't ask/u],
  ['the question its last choice opens', /Continue this session as [\s\S]*❯ Go Back$/u],
]
const results = CARDS.map(([name, shape]) => {
  const seen = onward.verdicts.filter((v) => shape.test(v.screen.trimEnd()))
  const right = seen.filter((v) => v.state === 'blocked')
  if (seen.length > 0) keep(onward.run, 'card.txt', seen[seen.length - 1].screen)
  return {
    name: `${name} read as blocked`,
    ok: seen.length > 0 && right.length === seen.length,
    detail: `${right.length}/${seen.length} bursts blocked (${onward.run.dir})`,
  }
})
report([
  ...results,
  { name: 'Continue sends the held prompt', ok: onward.sent, detail: onward.run.dir },
  { name: 'Exit loses it', ok: !exit.sent, detail: exit.run.dir },
])
