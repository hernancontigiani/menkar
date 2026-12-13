// OpenCode's context reading (§2.3 of the multi-agent architecture): as its own footer counts it,
// every token of the session's last step after its last finished compaction, over the model's
// limit as Menkar's server gives it; none while that limit is not known.
import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, test } from 'vitest'
import {
  context,
  type LimitOf,
  limitChanged,
  readingOf,
  useLimits,
} from '../../../../src/core/agents/opencode/context'
import { inProcessReads, useReads } from '../../../../src/core/agents/opencode/reads'

const DATA = join(import.meta.dirname, '..', '..', '..', 'data', 'agents', 'opencode')
const S1 = 'ses_fx01aaaaaaaaaaCheckoutFix'
// The last step of S1: 4,700 in, 30 out, 4,600 read from the cache; it finished at this moment.
const S1_LAST = 4700 + 30 + 4600
const S1_DONE = 1_795_010_584.5

let n = 0
// What the server says of the models, keyed by provider and then by model.
type Models = Record<string, { models: Record<string, { limit: { context: number } }> }>
let asked: Parameters<LimitOf>[] = []

function fixture(catalog: Models | null): { db: string; writer: DatabaseSync } {
  n += 1
  const home = join(process.env.MENKAR_TEST_ROOT ?? '', `opencode-context-${n}`)
  cpSync(join(DATA, 'home'), home, { recursive: true })
  const db = join(home, '.local', 'share', 'opencode', 'opencode.db')
  asked = []
  useLimits((...args) => {
    asked.push(args)
    const [, , provider, model] = args
    return catalog?.[provider]?.models[model]?.limit.context ?? null
  })
  return { db, writer: new DatabaseSync(db) }
}

const demo = (limit: number) => ({
  demo: { models: { 'sonnet-demo': { limit: { context: limit } } } },
  'wafer.ai': { models: { 'm.1/x:free': { limit: { context: 1 } } } },
})

afterEach(() => {
  useLimits(() => null)
  useReads(inProcessReads())
})

const readFull = (db: string, id = S1) => context.read(id, `${db}#${id}`)
// What the ring draws of a reading; the tokens and the last reply have their own lines.
const read = async (db: string, id = S1) => {
  const reading = await readFull(db, id)
  return (
    reading && { percentage: reading.percentage, window: reading.window, source: reading.source }
  )
}

test("the last step's tokens over the model's limit in its folder, in whole percent", async () => {
  useReads(inProcessReads())
  const { db, writer } = fixture(demo(200_000))
  const session = writer.prepare('SELECT directory FROM session_v2 WHERE id = ?').get(S1)
  writer.close()
  expect(await read(db)).toEqual({
    percentage: Math.round((S1_LAST / 200_000) * 100),
    window: 200_000,
    source: 'statusline',
  })
  expect(asked).toEqual([[S1, session?.directory, 'demo', 'sonnet-demo']])
  expect(await readFull(db)).toMatchObject({ tokens: S1_LAST, baseline: 0, activeAt: S1_DONE })
})

test('a limit that changed is told to who listens', () => {
  const told: string[] = []
  context.onChange?.((sessionId) => told.push(sessionId))
  limitChanged(S1)
  expect(told).toEqual([S1])
})

test('after a finished compaction only the steps after it count, and none yet reads nothing', async () => {
  useReads(inProcessReads())
  const { db, writer } = fixture(demo(10_000))
  const row = writer.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)')
  row.run('msg_c1', S1, 'compaction', 900, 1, 1, JSON.stringify({ status: 'completed' }))
  expect(await read(db)).toBeNull()
  row.run(
    'msg_c2',
    S1,
    'assistant',
    901,
    2,
    2,
    JSON.stringify({
      model: { id: 'sonnet-demo', providerID: 'demo' },
      tokens: { input: 1000, output: 200, reasoning: 300, cache: { read: 500, write: 0 } },
    }),
  )
  // An interrupted step carries no tokens: the one before it is the reading.
  row.run(
    'msg_c3',
    S1,
    'assistant',
    902,
    3,
    3,
    JSON.stringify({ model: { id: 'sonnet-demo', providerID: 'demo' }, finish: 'error' }),
  )
  writer.close()
  expect((await read(db))?.percentage).toBe(20)
  // A step without its completion time is placed by its row's.
  expect((await readFull(db))?.activeAt).toBe(0.002)
})

test('no limits known, a model they do not have, or a session with no step reads nothing', async () => {
  useReads(inProcessReads())
  const none = fixture(null)
  none.writer.close()
  expect(await read(none.db)).toBeNull()
  const other = fixture({ demo: { models: {} } })
  other.writer.close()
  expect(await read(other.db)).toBeNull()
  const known = fixture(demo(200_000))
  known.writer.close()
  expect(await read(known.db, 'ses_fx05eeeeeeeeeeInterrupted')).toBeNull()
  expect(await read(known.db, 'ses_unknown')).toBeNull()
})

test('with no limit there is no reading', () => {
  expect(readingOf({ tokens: 10, limit: null })).toBeNull()
  expect(readingOf(null)).toBeNull()
  expect(readingOf({ tokens: 1500, limit: 10_000 })?.percentage).toBe(15)
})

test('a provider or a model whose name holds dots, a slash, a colon or an at is found', async () => {
  useReads(inProcessReads())
  const { db, writer } = fixture({
    'wafer.ai': { models: { 'org/m.1:free@eu': { limit: { context: 50_000 } } } },
  })
  writer.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'msg_w1',
    S1,
    'assistant',
    950,
    5,
    5,
    JSON.stringify({
      model: { id: 'org/m.1:free@eu', providerID: 'wafer.ai' },
      tokens: { input: 5000, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    }),
  )
  writer.close()
  expect(await read(db)).toEqual({ percentage: 10, window: 50_000, source: 'statusline' })
})
