// The models' context limits from Menkar's own OpenCode server, against a loopback server that
// answers GET /api/model as the fixtures of v2.3.0 and v2.5.1 do.
import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { ModelLimits, type ModelLimitsOptions } from '../../../../src/main/agents/opencode/limits'
import { basicAuth, type Running } from '../../../../src/main/agents/opencode/server'

const CATALOG = join(import.meta.dirname, '..', '..', '..', 'data', 'agents', 'opencode', 'catalog')
const modelsOf = (version: string): unknown =>
  JSON.parse(readFileSync(join(CATALOG, `models-${version}.json`), 'utf8'))

type Reply = { readonly status?: number; readonly body: unknown } | 'never'

const model = (providerID: string, id: string, context: number) => ({
  providerID,
  id,
  limit: { context, output: 1 },
})

const open: Server[] = []
afterEach(() => {
  for (const server of open.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

// Answers the nth request with the nth reply, and every later one with the last.
async function serving(...replies: Reply[]) {
  const asked: { url: string; method: string; authorization: string | undefined }[] = []
  const server = createServer((request, response) => {
    asked.push({
      url: request.url ?? '',
      method: request.method ?? '',
      authorization: request.headers.authorization,
    })
    const reply = replies[Math.min(asked.length, replies.length) - 1]
    if (reply === undefined || reply === 'never') return
    response.writeHead(reply.status ?? 200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(reply.body))
  })
  open.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const running: Running = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    password: 'secret',
    features: { entries: true, mcp: true },
  }
  return { asked, running }
}

// The limits over one server, the sessions they were said to change for, and a read that waits for
// what the server says.
function over(server: ModelLimitsOptions['server'], options: Partial<ModelLimitsOptions> = {}) {
  const changes: string[] = []
  const limits = new ModelLimits({
    server,
    open: () => true,
    changed: (sessionId) => changes.push(sessionId),
    emptyRetryMs: 5,
    ...options,
  })
  const read = (folder: string, provider: string, id: string, session = 's1') =>
    limits.limit(session, folder, provider, id)
  const becomes = (value: number | null, folder: string, provider: string, id: string) =>
    vi.waitFor(() => expect(read(folder, provider, id)).toBe(value), { interval: 5 })
  return { limits, changes, read, becomes }
}
const on = (running: Running, options: Partial<ModelLimitsOptions> = {}) =>
  over(() => Promise.resolve(running), options)

// Long enough for an answer of the loopback server to have been taken.
const settled = () => new Promise((resolve) => setTimeout(resolve, 150))

test.each(['2.3.0', '2.5.1'])('the limit of a model as v%s gives it', async (version) => {
  const { asked, running } = await serving({ body: modelsOf(version) })
  const { read, becomes } = on(running)
  await becomes(123_000, '/home/demo/project', 'anthropic', 'claude-opus-4-5')
  // Only in the user's own configuration.
  expect(read('/home/demo/project', 'stub', 'm1')).toBe(50_000)
  expect(asked).toEqual([
    {
      url: '/api/model?location%5Bdirectory%5D=%2Fhome%2Fdemo%2Fproject',
      method: 'GET',
      authorization: basicAuth('secret'),
    },
  ])
})

test('a session read before its server runs learns its limit past the empty answers, once', async () => {
  const { asked, running } = await serving(
    { body: { data: [] } },
    { body: { data: [] } },
    { body: { data: [model('p', 'm', 1000)] } },
  )
  let server: Promise<Running> | null = null
  const { limits, changes, read } = over(() => server)
  expect(read('/w', 'p', 'm', 's1')).toBeNull()
  expect(read('/w', 'p', 'unknown', 's2')).toBeNull()
  server = Promise.resolve(running)
  limits.shown('s1')
  await vi.waitFor(() => expect(changes).toEqual(['s1']))
  expect(read('/w', 'p', 'm', 's1')).toBe(1000)
  await settled()
  expect(changes).toEqual(['s1'])
  expect(asked).toHaveLength(3)
})

test('a folder is asked for only for a session a pane shows; one that is not keeps what is known', async () => {
  const { asked, running } = await serving({ body: { data: [model('p', 'm', 1000)] } })
  const open = new Set<string>()
  const { limits, changes, read } = over(() => Promise.resolve(running), {
    open: (sessionId) => open.has(sessionId),
  })
  expect(read('/w', 'p', 'm', 'parked')).toBeNull()
  expect(read('/other', 'p', 'm', 'elsewhere')).toBeNull()
  expect(read('/w', 'p', 'm', 'shown')).toBeNull()
  await settled()
  expect(asked).toEqual([])
  open.add('shown')
  limits.shown('shown')
  await vi.waitFor(() => expect(changes).toEqual(['parked', 'shown']))
  expect(read('/w', 'p', 'm', 'parked')).toBe(1000)
  expect(read('/other', 'p', 'm', 'elsewhere')).toBeNull()
  await settled()
  expect(asked).toHaveLength(1)
})

test('a list that stays empty is asked for a bounded number of times', async () => {
  const { asked, running } = await serving({ body: { data: [] } })
  const { read, changes } = on(running)
  expect(read('/w', 'p', 'm')).toBeNull()
  await vi.waitFor(() => expect(asked).toHaveLength(10))
  await settled()
  expect(read('/w', 'p', 'm')).toBeNull()
  await settled()
  expect(asked).toHaveLength(10)
  expect(changes).toEqual([])
})

test('the same id under two providers has the limit of each', async () => {
  const { running } = await serving({
    body: { data: [model('one', 'm', 1000), model('two', 'm', 2000)] },
  })
  const { read, becomes } = on(running)
  await becomes(1000, '/w', 'one', 'm')
  expect(read('/w', 'two', 'm')).toBe(2000)
  expect(read('/w', 'three', 'm')).toBeNull()
})

test('each folder is asked for on its own, its name encoded whole', async () => {
  const { asked, running } = await serving(
    { body: { data: [model('p', 'm', 1000)] } },
    { body: { data: [model('p', 'm', 2000)] } },
  )
  const { read, becomes } = on(running)
  await becomes(1000, '/w/my shop', 'p', 'm')
  await becomes(2000, '/w/a&b=c#d', 'p', 'm')
  expect(read('/w/my shop', 'p', 'm')).toBe(1000)
  expect(asked.map(({ url }) => [...new URL(url, 'http://x').searchParams])).toEqual([
    [['location[directory]', '/w/my shop']],
    [['location[directory]', '/w/a&b=c#d']],
  ])
})

test('a missing model is asked for again, but not before its time', async () => {
  const replies: Reply[] = [
    { body: { data: [model('p', 'old', 1000)] } },
    { body: { data: [model('p', 'old', 1000), model('p', 'new', 2000)] } },
  ]
  const soon = await serving(...replies)
  const patient = on(soon.running)
  await patient.becomes(1000, '/w', 'p', 'old')
  expect(patient.read('/w', 'p', 'new')).toBeNull()
  await settled()
  expect(patient.read('/w', 'p', 'new')).toBeNull()
  expect(soon.asked).toHaveLength(1)

  const later = await serving(...replies)
  const eager = on(later.running, { askEveryMs: 0 })
  await eager.becomes(1000, '/w', 'p', 'old')
  await eager.becomes(2000, '/w', 'p', 'new')
  expect(later.asked).toHaveLength(2)
})

test('reads that arrive together ask once', async () => {
  const { asked, running } = await serving({ body: { data: [model('p', 'm', 1000)] } })
  const { changes, read } = on(running)
  for (const session of ['s1', 's2', 's3']) read('/w', 'p', 'm', session)
  await vi.waitFor(() => expect(changes).toEqual(['s1', 's2', 's3']))
  expect(asked).toHaveLength(1)
})

test('a limit outlives its server, and only the list of the next one replaces it', async () => {
  const first = await serving({ body: { data: [model('p', 'm', 1000)] } })
  const second = await serving(
    { status: 500, body: null },
    { body: { data: [] } },
    { body: { data: [model('p', 'm', 2000)] } },
  )
  let server: Promise<Running> | null = Promise.resolve(first.running)
  const { changes, read, becomes } = over(() => server, { askEveryMs: 0 })
  await becomes(1000, '/w', 'p', 'm')
  server = null
  expect(read('/w', 'p', 'm')).toBe(1000)
  await settled()
  changes.length = 0
  server = Promise.resolve(second.running)
  expect(read('/w', 'p', 'm')).toBe(1000)
  await vi.waitFor(() => expect(second.asked).toHaveLength(1))
  await settled()
  expect(changes).toEqual([])
  expect(read('/w', 'p', 'm')).toBe(1000)
  await vi.waitFor(() => expect(changes).toEqual(['s1']))
  expect(read('/w', 'p', 'm')).toBe(2000)
})

test('a server started while the one before is being asked is asked too', async () => {
  const stuck = await serving('never')
  const next = await serving({ body: { data: [model('p', 'm', 2000)] } })
  let running = stuck.running
  const { limits, changes, read } = over(() => Promise.resolve(running))
  read('/w', 'p', 'm')
  await vi.waitFor(() => expect(stuck.asked).toHaveLength(1))
  running = next.running
  limits.shown('s1')
  await vi.waitFor(() => expect(changes).toEqual(['s1']))
  expect(read('/w', 'p', 'm')).toBe(2000)
})

test.each<[string, Reply]>([
  ['answers an error', { status: 500, body: { data: [model('p', 'm', 1000)] } }],
  ['answers another shape', { body: { models: {} } }],
  ['never answers', 'never'],
])('a server that %s gives no limit', async (_what, reply) => {
  const { asked, running } = await serving(reply)
  const { changes, read } = on(running, { answerWaitMs: 50 })
  expect(read('/w', 'p', 'm')).toBeNull()
  await settled()
  expect(read('/w', 'p', 'm')).toBeNull()
  expect(changes).toEqual([])
  expect(asked).toHaveLength(1)
})

test('a request never answered is given up, and the next one is taken', async () => {
  const { asked, running } = await serving('never', { body: { data: [model('p', 'm', 1000)] } })
  const { becomes } = on(running, { answerWaitMs: 50, askEveryMs: 0 })
  await becomes(1000, '/w', 'p', 'm')
  expect(asked).toHaveLength(2)
})

test('no server, or one that did not start, gives no limit', async () => {
  expect(over(() => null).read('/w', 'p', 'm')).toBeNull()
  const failed = over(() => Promise.reject(new Error('it did not start')))
  expect(failed.read('/w', 'p', 'm')).toBeNull()
  await settled()
  expect(failed.read('/w', 'p', 'm')).toBeNull()
})
