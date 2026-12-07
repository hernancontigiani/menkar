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

const read = (d: ReturnType<typeof dirs>) => readingFor('s1', d.transcript, d.sessions)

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

  // Decision 1.22: red from 90 by default (it was 80), and both edges a setting.
  test.each([
    [59.9, 'ok'],
    [60, 'warn'],
    [80, 'warn'],
    [89.99, 'warn'],
    [90, 'full'],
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
})
