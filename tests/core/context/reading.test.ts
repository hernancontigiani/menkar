// The context reading the ring draws, and how it is kept current (docs/spec/context.md, CTX-1 to
// CTX-16).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  DEFAULT_THRESHOLDS,
  fullest,
  level,
  type Reading,
  readingFor,
  sameReading,
  thresholdsOf,
  tooltip,
} from '../../../src/core/context/reading'
import { ReadingTracker } from '../../../src/core/context/tracker'

function dirs() {
  const root = mkdtempSync(join(process.env.MENKAR_TEST_ROOT ?? '', 'reading-'))
  const sessions = join(root, 'sessions')
  mkdirSync(sessions)
  return {
    sessions,
    transcript: join(root, 's1.jsonl'),
    report(content: unknown) {
      writeFileSync(
        join(sessions, 's1.json'),
        typeof content === 'string' ? content : JSON.stringify(content),
      )
    },
  }
}

const assistant = (timestamp: string, usage: Record<string, number>) =>
  JSON.stringify({ type: 'assistant', timestamp, message: { usage } })

const readFull = (d: ReturnType<typeof dirs>) => readingFor('s1', d.transcript, d.sessions)
// What the ring draws of a reading; the rest has its own tests below.
const read = async (d: ReturnType<typeof dirs>): Promise<Reading | null> => {
  const reading = await readFull(d)
  return (
    reading && { percentage: reading.percentage, window: reading.window, source: reading.source }
  )
}

// An assistant record as Claude Code writes it, with its cache write split by life.
const written = (
  timestamp: string,
  write: { m5: number; h1: number },
  extra: Record<string, unknown> = {},
) =>
  JSON.stringify({
    type: 'assistant',
    timestamp,
    ...extra,
    message: {
      usage: {
        input_tokens: 10,
        cache_creation_input_tokens: write.m5 + write.h1,
        cache_read_input_tokens: 20_000,
        cache_creation: {
          ephemeral_5m_input_tokens: write.m5,
          ephemeral_1h_input_tokens: write.h1,
        },
      },
    },
  })

const sec = (iso: string) => Date.parse(iso) / 1000

describe('the reading', () => {
  test('CTX-1 a report newer than the last message is the reading: exact, green', async () => {
    const d = dirs()
    d.report({ percentage: 47.2, window: 200000, updated_at: '2026-11-08T10:00:05+00:00' })
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:00:00Z', { input_tokens: 5 })}\n`)
    const reading = await read(d)
    expect(reading).toEqual({ percentage: 47.2, window: 200000, source: 'statusline' })
    expect(level(47.2)).toBe('ok')
    expect(tooltip(reading as Reading)).toBe('47% of 200k')
  })

  test('CTX-2 a message newer than the report makes it an estimate', async () => {
    const d = dirs()
    d.report({ percentage: 47.2, window: 200000, updated_at: '2026-11-08T10:00:05+00:00' })
    writeFileSync(
      d.transcript,
      `${assistant('2026-11-08T10:00:09Z', { input_tokens: 1000, cache_creation_input_tokens: 20000, cache_read_input_tokens: 99000 })}\n`,
    )
    const reading = await read(d)
    expect(reading).toEqual({ percentage: 60, window: 200000, source: 'estimate' })
    expect(level(60)).toBe('warn')
    expect(tooltip(reading as Reading)).toBe('~60% of 200k (estimate)')
  })

  test('CTX-3 an estimate is rounded to one decimal', async () => {
    const d = dirs()
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:00:00Z', { input_tokens: 159_999 })}\n`)
    expect((await read(d))?.percentage).toBe(80)
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:00:00Z', { input_tokens: 159_000 })}\n`)
    expect((await read(d))?.percentage).toBe(79.5)
  })

  // Decision 1.22, amended 2026-12-11: red from 80 by default, and both edges a setting.
  test.each([
    [59.9, 'ok'],
    [60, 'warn'],
    [79.99, 'warn'],
    [80, 'full'],
  ] as const)('CTX-4 %d%% is %s', (percentage, expected) => {
    expect(level(percentage)).toBe(expected)
  })

  test.each([
    [49.99, 'ok'],
    [50, 'warn'],
    [69.99, 'warn'],
    [70, 'full'],
  ] as const)('with yellow from 50 and red from 70, %d%% is %s', (percentage, expected) => {
    expect(level(percentage, { warn: 50, full: 70 })).toBe(expected)
  })

  test.each([
    [
      { warn: 60, full: 90 },
      { warn: 60, full: 90 },
    ],
    [
      { warn: 1, full: 100 },
      { warn: 1, full: 100 },
    ],
    [{ warn: 70, full: 70 }, DEFAULT_THRESHOLDS],
    [{ warn: 80, full: 60 }, DEFAULT_THRESHOLDS],
    [{ warn: 0, full: 90 }, DEFAULT_THRESHOLDS],
    [{ warn: 60, full: 101 }, DEFAULT_THRESHOLDS],
    [{ warn: 60.5, full: 90 }, DEFAULT_THRESHOLDS],
    [{ warn: '60', full: 90 }, DEFAULT_THRESHOLDS],
    [{}, DEFAULT_THRESHOLDS],
  ] as [Record<string, unknown>, unknown][])(
    'the edges %j read as %j: whole numbers 1 to 100, yellow below red',
    (raw, expected) => {
      expect(thresholdsOf(raw.warn, raw.full)).toEqual(expected)
    },
  )

  test('CTX-5 a stale report still gives the window', async () => {
    const d = dirs()
    d.report({ percentage: 10, window: 1_000_000, updated_at: '2026-11-08T09:00:00+00:00' })
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:00:00Z', { input_tokens: 300_000 })}\n`)
    const reading = await read(d)
    expect(reading).toEqual({ percentage: 30, window: 1_000_000, source: 'estimate' })
    expect(tooltip(reading as Reading)).toBe('~30% of 1M (estimate)')
  })

  test.each([[0], ['200000'], [1.5]])(
    'CTX-6 a window of %j falls back to 200,000',
    async (window) => {
      const d = dirs()
      d.report({ percentage: null, window, updated_at: '2026-11-08T11:00:00+00:00' })
      writeFileSync(
        d.transcript,
        `${assistant('2026-11-08T10:00:00Z', { input_tokens: 100_000 })}\n`,
      )
      expect((await read(d))?.window).toBe(200_000)
    },
  )

  test('CTX-7 a fresh report with no percentage leaves the estimate', async () => {
    const d = dirs()
    d.report({ percentage: null, window: 200000, updated_at: '2026-11-08T11:00:00+00:00' })
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:00:00Z', { input_tokens: 20_000 })}\n`)
    expect(await read(d)).toEqual({ percentage: 10, window: 200000, source: 'estimate' })
  })

  test('CTX-8 no report and no assistant message: no reading', async () => {
    const d = dirs()
    writeFileSync(d.transcript, `${JSON.stringify({ type: 'user', message: { content: 'hi' } })}\n`)
    expect(await read(d)).toBeNull()
  })

  test.each([['[1, 2]'], ['{not json']])(
    'CTX-9 a session file %s is no report',
    async (content) => {
      const d = dirs()
      d.report(content)
      writeFileSync(
        d.transcript,
        `${assistant('2026-11-08T10:00:00Z', { input_tokens: 20_000 })}\n`,
      )
      expect((await read(d))?.source).toBe('estimate')
    },
  )

  test('CTX-10 a last assistant message beyond the tail is found by reading the whole file', async () => {
    const d = dirs()
    const filler = `${JSON.stringify({ type: 'user', message: { content: 'x'.repeat(1000) } })}\n`
    writeFileSync(
      d.transcript,
      `${assistant('2026-11-08T10:00:00Z', { input_tokens: 40_000 })}\n${filler.repeat(1100)}`,
    )
    expect(await read(d)).toEqual({ percentage: 20, window: 200000, source: 'estimate' })
  })

  test('CTX-11 the cut first line of the tail is not parsed', async () => {
    const d = dirs()
    const early = assistant('2026-11-08T09:00:00Z', { input_tokens: 20_000 })
    // a long assistant line whose start falls before the last 256 KiB
    const cut = JSON.stringify({
      type: 'assistant',
      timestamp: '2026-11-08T10:00:00Z',
      message: { usage: { input_tokens: 180_000 }, pad: 'p'.repeat(300 * 1024) },
    })
    writeFileSync(d.transcript, `${early}\n${cut}`)
    // the only complete assistant line in the tail is none: the whole file is read, and its last
    // assistant line is the long one, complete there
    expect((await read(d))?.percentage).toBe(90)
    writeFileSync(d.transcript, `${early}\n${cut.slice(0, -1)}`)
    expect((await read(d))?.percentage).toBe(10)
  })

  test('CTX-12 a reading above 100 keeps its real figure in the tooltip', () => {
    expect(tooltip({ percentage: 130, window: 200000, source: 'statusline' })).toBe('130% of 200k')
    expect(level(130)).toBe('full')
  })

  test("CTX-13 a tab's ring is its fullest pane's", () => {
    const a: Reading = { percentage: 35, window: 200000, source: 'statusline' }
    const b: Reading = { percentage: 82, window: 200000, source: 'estimate' }
    expect(fullest([a, b])).toBe(b)
    expect(fullest([null, a])).toBe(a)
    expect(fullest([null, null])).toBeNull()
  })
})

// Since 2.1.336 Claude Code's percentage counts against the window it compacts at, which it does not
// report: Math.round(100 * tokens / window), clamped to 100.
describe('the window the percentage counts against', () => {
  const SIZE = 1_000_000
  const AT = '2026-11-08T10:00:05+00:00'
  const claude = (input_tokens: number, window: number, extra: Record<string, unknown> = {}) => ({
    percentage: Math.min(100, Math.round((100 * input_tokens) / window)),
    window: SIZE,
    input_tokens,
    model: 'claude-opus-5-5',
    updated_at: AT,
    ...extra,
  })

  test.each([
    [25, 400_000, '25% of 400k'],
    [50, 200_000, '50% of 200k'],
    [10, SIZE, '10% of 1M'],
  ])(
    'CTX-18 100,000 tokens reported as %d percent are of a window of %d',
    async (percentage, window, text) => {
      const d = dirs()
      d.report(claude(100_000, window))
      const reading = await read(d)
      expect(reading).toEqual({ percentage, window, source: 'statusline' })
      expect(tooltip(reading as Reading)).toBe(text)
    },
  )

  test('CTX-19 the estimate after the report counts against the same window', async () => {
    const d = dirs()
    d.report(claude(100_000, 400_000))
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:01:00Z', { input_tokens: 120_000 })}\n`)
    expect(await read(d)).toEqual({ percentage: 30, window: 400_000, source: 'estimate' })
  })

  test('CTX-20 the full window stays the full window at every figure', async () => {
    const d = dirs()
    for (let tokens = 0; tokens <= 1_100_000; tokens += 7_919) {
      d.report(claude(tokens, SIZE))
      expect((await read(d))?.window).toBe(SIZE)
    }
  })

  test('CTX-21 from a first reply of 15,000 tokens, 400k is said at every figure', async () => {
    const d = dirs()
    for (let tokens = 15_000; tokens <= 450_000; tokens += 1_013) {
      d.report(claude(tokens, 400_000))
      expect((await read(d))?.window).toBe(400_000)
    }
  })

  test('CTX-22 an odd window is narrowed report by report, and no label comes back', async () => {
    const d = dirs()
    const said: number[] = []
    for (let tokens = 15_000; tokens <= 130_000; tokens += 1_013) {
      d.report(claude(tokens, 123_456))
      const window = (await read(d))?.window ?? 0
      if (said.at(-1) !== window) said.push(window)
    }
    expect(new Set(said).size).toBe(said.length)
    expect(Math.abs((said.at(-1) ?? 0) - 123_456)).toBeLessThan(1000)
  })

  test.each([
    ['0%', { percentage: 0, input_tokens: 1000 }],
    ['no percentage', { percentage: null }],
    ['a percentage in text', { percentage: '25' }],
    ['no tokens', { input_tokens: null }],
    ['0 tokens', { input_tokens: 0 }],
    ['tokens in text', { input_tokens: '100000' }],
    ['negative tokens', { input_tokens: -5 }],
    ['a window above the full one', { percentage: 5, input_tokens: 100_000 }],
  ])('CTX-23 %s gives the full window', async (_name, extra) => {
    const d = dirs()
    d.report(claude(100_000, 400_000, extra))
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:00:00Z', { input_tokens: 50_000 })}\n`)
    expect((await read(d))?.window).toBe(SIZE)
  })

  test('CTX-24 a compaction, which reports nothing until the next reply, keeps the window', async () => {
    const d = dirs()
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:00:00Z', { input_tokens: 100_000 })}\n`)
    d.report(claude(100_000, 400_000))
    await read(d)
    d.report(claude(0, 400_000, { percentage: null }))
    expect(await read(d)).toEqual({ percentage: 25, window: 400_000, source: 'estimate' })
  })

  test('CTX-25 a change of the setting or of the model replaces the window', async () => {
    const d = dirs()
    const windowAfter = async (report: unknown) => {
      d.report(report)
      return (await read(d))?.window
    }
    expect(await windowAfter(claude(100_000, 400_000))).toBe(400_000)
    expect(await windowAfter(claude(101_000, 200_000))).toBe(200_000)
    expect(await windowAfter(claude(102_000, SIZE))).toBe(SIZE)
    expect(await windowAfter(claude(103_000, 400_000))).toBe(400_000)
    // another model says nothing yet about its window: what the last one had is not its own
    const other = { model: 'claude-sonnet-5-5', percentage: null }
    expect(await windowAfter({ ...claude(0, 400_000), ...other, updated_at: AT })).toBeUndefined()
    writeFileSync(d.transcript, `${assistant('2026-11-08T10:00:00Z', { input_tokens: 50_000 })}\n`)
    expect((await read(d))?.window).toBe(SIZE)
  })

  test('CTX-26 at 100% the window already known is kept', async () => {
    const d = dirs()
    d.report(claude(150_000, 200_000))
    await read(d)
    d.report(claude(390_000, 200_000))
    expect(await read(d)).toEqual({ percentage: 100, window: 200_000, source: 'statusline' })
  })
})

// Plan 50's reading: the tokens, the last reply and the prompt cache, Claude Code's own report of
// the cache first, the transcript's last main-chain write as the fallback.
describe('the tokens, the last reply and the cache', () => {
  test('a fresh report gives its tokens and its expiry less the margin', async () => {
    const d = dirs()
    const expires = sec('2026-12-13T15:05:00Z')
    d.report({
      percentage: 21,
      window: 1_000_000,
      input_tokens: 212_000,
      updated_at: '2026-12-13T14:05:01+00:00',
      cache_ttl: 3600,
      cache_expires_at: expires,
    })
    writeFileSync(d.transcript, `${written('2026-12-13T14:05:00Z', { m5: 2000, h1: 0 })}\n`)
    expect(await readFull(d)).toEqual({
      percentage: 21,
      window: 1_000_000,
      source: 'statusline',
      tokens: 212_000,
      baseline: 0,
      activeAt: sec('2026-12-13T14:05:00Z'),
      cache: { until: expires - 60, ttl: 3600 },
    })
  })

  test('a report older than the last reply is not taken: the transcript gives the cache', async () => {
    const d = dirs()
    d.report({
      percentage: 21,
      window: 1_000_000,
      input_tokens: 212_000,
      updated_at: '2026-12-13T13:00:00+00:00',
      cache_ttl: 3600,
      cache_expires_at: sec('2026-12-13T14:00:00Z'),
    })
    writeFileSync(d.transcript, `${written('2026-12-13T14:00:00Z', { m5: 0, h1: 180_000 })}\n`)
    expect(await readFull(d)).toMatchObject({
      source: 'estimate',
      tokens: 200_010,
      cache: { until: sec('2026-12-13T14:59:00Z'), ttl: 3600 },
    })
  })

  test('a fresh report without the cache keys falls back to the transcript', async () => {
    const d = dirs()
    d.report({
      percentage: 21,
      window: 1_000_000,
      input_tokens: 212_000,
      updated_at: '2026-12-13T14:00:01+00:00',
    })
    writeFileSync(d.transcript, `${written('2026-12-13T14:00:00Z', { m5: 2000, h1: 0 })}\n`)
    expect(await readFull(d)).toMatchObject({
      source: 'statusline',
      tokens: 212_000,
      cache: { until: sec('2026-12-13T14:04:00Z'), ttl: 300 },
    })
  })

  test.each([
    ['a 1-hour write alone', { m5: 0, h1: 180_000 }, 3600],
    ['a 5-minute write alone', { m5: 2000, h1: 0 }, 300],
    ['both parts: the shorter governs', { m5: 2000, h1: 180_000 }, 300],
  ])('the fallback takes its life from %s', async (_name, write, ttl) => {
    const d = dirs()
    writeFileSync(d.transcript, `${written('2026-12-13T14:00:00Z', write)}\n`)
    expect((await readFull(d))?.cache).toEqual({
      until: sec('2026-12-13T14:00:00Z') + ttl - 60,
      ttl,
    })
  })

  test('a write with no split is taken for the short life', async () => {
    const d = dirs()
    writeFileSync(
      d.transcript,
      `${assistant('2026-12-13T14:00:00Z', { input_tokens: 10, cache_creation_input_tokens: 5000 })}\n`,
    )
    expect((await readFull(d))?.cache?.ttl).toBe(300)
  })

  test("a subagent's record after the main one is not the last reply nor the last write", async () => {
    const d = dirs()
    writeFileSync(
      d.transcript,
      [
        written('2026-12-13T14:00:00Z', { m5: 0, h1: 180_000 }),
        written('2026-12-13T14:10:00Z', { m5: 4000, h1: 0 }, { isSidechain: true }),
      ].join('\n'),
    )
    expect(await readFull(d)).toMatchObject({
      tokens: 200_010,
      activeAt: sec('2026-12-13T14:00:00Z'),
      cache: { until: sec('2026-12-13T14:59:00Z'), ttl: 3600 },
    })
  })

  test('a reply after the last write keeps the write as the life and itself as the last reply', async () => {
    const d = dirs()
    writeFileSync(
      d.transcript,
      [
        written('2026-12-13T14:00:00Z', { m5: 0, h1: 180_000 }),
        written('2026-12-13T14:02:00Z', { m5: 0, h1: 0 }),
      ].join('\n'),
    )
    expect(await readFull(d)).toMatchObject({
      activeAt: sec('2026-12-13T14:02:00Z'),
      cache: { until: sec('2026-12-13T14:59:00Z'), ttl: 3600 },
    })
  })

  test('no write at all: no cache, the last reply still given', async () => {
    const d = dirs()
    writeFileSync(d.transcript, `${written('2026-12-13T14:00:00Z', { m5: 0, h1: 0 })}\n`)
    expect(await readFull(d)).toMatchObject({ cache: null, activeAt: sec('2026-12-13T14:00:00Z') })
  })

  test('a transcript with no subagent record keeps the estimate it had', async () => {
    const d = dirs()
    writeFileSync(
      d.transcript,
      `${assistant('2026-11-08T10:00:09Z', { input_tokens: 1000, cache_creation_input_tokens: 20000, cache_read_input_tokens: 99000 })}\n`,
    )
    expect(await readFull(d)).toMatchObject({ percentage: 60, source: 'estimate', tokens: 120_000 })
  })

  test('two readings that differ only in the last reply or the cache draw the same', () => {
    const a: Reading = {
      percentage: 21,
      window: 1_000_000,
      source: 'statusline',
      tokens: 212_000,
      activeAt: 100,
      cache: { until: 3700, ttl: 3600 },
    }
    expect(sameReading(a, { ...a, activeAt: 200, cache: { until: 3800, ttl: 3600 } })).toBe(true)
    expect(sameReading(a, { ...a, percentage: 22 })).toBe(false)
  })
})

describe('keeping it current', () => {
  test('CTX-14 a statusline write re-reads its session; a temporary file does not', async () => {
    const reads: string[] = []
    const tracker = new ReadingTracker(async (sessionId) => {
      reads.push(sessionId)
      return { percentage: reads.length, window: 200000, source: 'statusline' }
    })
    await tracker.track('abc', '/t/abc.jsonl')
    await tracker.track('.tmp-x1', '/t/odd.jsonl')
    reads.length = 1
    await tracker.fileChanged('abc.json')
    await tracker.fileChanged('.tmp-x1.json')
    await tracker.fileChanged('notes.txt')
    expect(reads).toEqual(['abc', 'abc'])
    expect(tracker.get('abc')?.percentage).toBe(2)
  })

  test('CTX-15 ten events during a read cost exactly one more read', async () => {
    let reads = 0
    let release = () => {}
    const tracker = new ReadingTracker(() => {
      reads += 1
      return new Promise((resolve) => {
        release = () => resolve({ percentage: reads, window: 200000, source: 'statusline' })
      })
    })
    const first = tracker.track('s', '/t/s.jsonl')
    for (let i = 0; i < 10; i += 1) void tracker.fileChanged('s.json')
    release()
    await first
    await new Promise((resolve) => setTimeout(resolve, 0))
    release()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(reads).toBe(2)
  })

  test('CTX-16 an unchanged reading signals nothing', async () => {
    const tracker = new ReadingTracker(async () => ({
      percentage: 40,
      window: 200000,
      source: 'statusline',
    }))
    const changes: string[] = []
    tracker.onChange((sessionId) => changes.push(sessionId))
    await tracker.track('s', '/t/s.jsonl')
    await tracker.fileChanged('s.json')
    expect(changes).toEqual(['s'])
  })

  // A turn's end asks every followed session for its reading again (Codex's is in its rollout):
  // for a Claude session it is one more read of the same files, which changes nothing shown.
  test("CTX-17 a turn's end re-reads its session, and the same reading signals nothing", async () => {
    let reads = 0
    const tracker = new ReadingTracker(async () => {
      reads += 1
      return { percentage: 40, window: 200000, source: 'statusline' }
    })
    const changes: string[] = []
    tracker.onChange((sessionId) => changes.push(sessionId))
    await tracker.track('s', '/t/s.jsonl')
    await tracker.request('s')
    await tracker.request('not-followed')
    expect(reads).toBe(2)
    expect(changes).toEqual(['s'])
  })

  // The snapshot carries the tokens to the thousand, the last reply and the cache's expiry; the
  // windows draw only the percentage, the window and the source.
  test('the snapshot is told of the tokens across a thousand, a new reply or a new expiry', async () => {
    let next: Reading = {
      percentage: 21,
      window: 1_000_000,
      source: 'statusline',
      tokens: 212_100,
      activeAt: 100,
      cache: { until: 3700, ttl: 3600 },
    }
    const tracker = new ReadingTracker(async () => next)
    const drawn: string[] = []
    const snapshot: string[] = []
    tracker.onChange((sessionId) => drawn.push(sessionId))
    tracker.onSnapshotChange((sessionId) => snapshot.push(sessionId))
    await tracker.track('s', '/t/s.jsonl')
    expect([drawn.length, snapshot.length]).toEqual([1, 1])
    next = { ...next, tokens: 212_400 }
    await tracker.request('s')
    expect([drawn.length, snapshot.length]).toEqual([1, 1])
    next = { ...next, tokens: 213_600 }
    await tracker.request('s')
    expect([drawn.length, snapshot.length]).toEqual([1, 2])
    next = { ...next, cache: { until: 3800, ttl: 3600 } }
    await tracker.request('s')
    expect([drawn.length, snapshot.length]).toEqual([1, 3])
    next = { ...next, activeAt: 200 }
    await tracker.request('s')
    expect([drawn.length, snapshot.length]).toEqual([1, 4])
    next = { ...next, percentage: 22 }
    await tracker.request('s')
    expect([drawn.length, snapshot.length]).toEqual([2, 5])
  })
})
