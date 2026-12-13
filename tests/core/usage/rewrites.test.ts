// Rewrites after idle: a main-chain request that writes most of its context again once the cache
// it had written has outlived its life.
process.env.TZ = 'America/Argentina/Buenos_Aires'

import { describe, expect, test } from 'vitest'
import { UsageCache } from '../../../src/core/usage/cache'
import { UsageHistory } from '../../../src/core/usage/history'
import { runPass } from '../../../src/core/usage/pass'
import { midnight } from '../../../src/core/usage/periods'
import { buildReport } from '../../../src/core/usage/report'
import {
  findIdleRewrites,
  GAP_SLACK_S,
  type MainRequest,
  REWRITE_SHARE,
  rewriteCost,
} from '../../../src/core/usage/rewrites'
import { at, memberships, prompt, response, usageDirs } from '../../factories/usage'

const T0 = midnight({ year: 2026, month: 11, day: 8 }) + 10 * 3600

function request(at: number, tokens: Partial<MainRequest> = {}, id = `m-${at}`): MainRequest {
  return {
    messageId: id,
    requestId: `r-${id}`,
    at,
    model: 'claude-opus-5-5',
    input: 0,
    output: 0,
    cacheWrite: 0,
    cacheWrite1h: 0,
    cacheRead: 0,
    ...tokens,
  }
}

const HOUR_WRITE = { cacheWrite: 180_000, cacheWrite1h: 180_000 }
const WHOLE = { input: 10, cacheWrite: 290_000, cacheWrite1h: 290_000, cacheRead: 20_000 }

describe('the definition', () => {
  test('the constants the design states', () => {
    expect([REWRITE_SHARE, GAP_SLACK_S]).toEqual([0.5, 30])
  })

  test('a whole write past a 1-hour life is a rewrite, with its gap', () => {
    const found = findIdleRewrites([request(T0, HOUR_WRITE), request(T0 + 3900, WHOLE)])
    expect(found).toEqual([
      {
        messageId: `m-${T0 + 3900}`,
        requestId: `r-m-${T0 + 3900}`,
        at: T0 + 3900,
        model: 'claude-opus-5-5',
        tokens: 290_000,
        tokens1h: 290_000,
        gap: 3900,
      },
    ])
  })

  test.each([
    ['20 seconds short of the life, inside the slack', 3580, 1],
    ['ten minutes short of the life', 3000, 0],
  ])('%s', (_, gap, count) => {
    expect(findIdleRewrites([request(T0, HOUR_WRITE), request(T0 + gap, WHOLE)])).toHaveLength(
      count,
    )
  })

  test('a gap with mostly a read is not a rewrite: the share decides, not a zero read', () => {
    const read = { cacheWrite: 30_000, cacheWrite1h: 30_000, cacheRead: 270_000 }
    expect(findIdleRewrites([request(T0, HOUR_WRITE), request(T0 + 3900, read)])).toEqual([])
  })

  test("a session's first request is never one", () => {
    expect(findIdleRewrites([request(T0, WHOLE)])).toEqual([])
  })

  test('a 5-minute life: a whole write six minutes later is a rewrite', () => {
    const fiveMinutes = { cacheWrite: 2000, cacheWrite1h: 0 }
    const whole = { cacheWrite: 200_000, cacheWrite1h: 0, cacheRead: 5000 }
    const found = findIdleRewrites([request(T0, fiveMinutes), request(T0 + 360, whole)])
    expect(found.map((r) => [r.gap, r.tokens, r.tokens1h])).toEqual([[360, 200_000, 0]])
  })

  test('the life is the last write at or before the previous request, the shorter part when both', () => {
    const both = { cacheWrite: 3000, cacheWrite1h: 1000 }
    const found = findIdleRewrites([
      request(T0, both),
      request(T0 + 60, { cacheRead: 50_000 }),
      request(T0 + 60 + 400, WHOLE),
    ])
    expect(found.map((r) => r.gap)).toEqual([400])
  })

  test('the request before the range seeds the gap and the life', () => {
    const found = findIdleRewrites([request(T0 + 3900, WHOLE)], { at: T0, life: 3600 })
    expect(found.map((r) => r.gap)).toEqual([3900])
  })
})

describe('the cost', () => {
  test('the 1-hour part at the 1-hour price and the rest at the 5-minute price, by the request key', () => {
    expect(
      rewriteCost({
        model: 'claude-opus-5-5',
        at: T0,
        tokens: 290_000,
        tokens1h: 290_000,
      }),
    ).toBeCloseTo((290_000 * 8) / 1e6, 12)
    expect(
      rewriteCost({ model: 'claude-opus-5-5', at: T0, tokens: 100_000, tokens1h: 40_000 }),
    ).toBeCloseTo((40_000 * 8 + 60_000 * 5) / 1e6, 12)
    expect(
      rewriteCost({
        model: 'claude-haiku-5-5@long',
        at: T0,
        tokens: 150_000,
        tokens1h: 150_000,
      }),
    ).toBeCloseTo((150_000 * 1) / 1e6, 12)
    expect(rewriteCost({ model: 'unknown-model', at: T0, tokens: 1, tokens1h: 0 })).toBeNull()
  })
})

describe('read from the cache and stored', () => {
  const pass = (dirs: ReturnType<typeof usageDirs>) =>
    runPass(memberships(), {
      claudeProjects: dirs.claudeProjects,
      cache: dirs.cache,
      history: dirs.history,
    })

  test("the cache finds a turn's rewrites over the main chain only, the request before the turn included", () => {
    const dirs = usageDirs('rewrites-cache')
    dirs.transcript('s1', [
      prompt('10:00:00'),
      response('10:00:10', { tokens: { cacheWrite: 180_000, cacheWrite1h: 180_000 } }),
      prompt('11:05:00'),
      response('11:05:10', {
        tokens: { input: 10, cacheWrite: 290_000, cacheWrite1h: 290_000, cacheRead: 20_000 },
      }),
    ])
    dirs.subagent('s1', 'a1', [
      {
        ...response('11:05:05', {
          id: 'msg_side',
          tokens: { cacheWrite: 5000, cacheWrite1h: 5000 },
        }),
        isSidechain: true,
      },
    ])
    const cache = new UsageCache(dirs.cache)
    try {
      cache.ingest(dirs.claudeProjects)
      expect(cache.idleRewrites('s1', 'u-10:00:00')).toEqual([])
      expect(cache.idleRewrites('s1', 'u-11:05:00')?.map((r) => [r.messageId, r.gap])).toEqual([
        ['msg_11:05:10', 3900],
      ])
      expect(cache.idleRewrites('s1', 'u-gone')).toBeNull()
    } finally {
      cache.close()
    }
  })

  test('a rewrite at 00:10 after a 23:00 turn counts on the new day', () => {
    const dirs = usageDirs('rewrites-day')
    dirs.transcript('s1', [
      { ...prompt('23:00:00'), timestamp: at('23:00:00', '2026-11-07') },
      {
        ...response('23:00:10', { tokens: { cacheWrite: 180_000, cacheWrite1h: 180_000 } }),
        timestamp: at('23:00:10', '2026-11-07'),
      },
      { ...prompt('00:10:00'), timestamp: at('00:10:00', '2026-11-08') },
      {
        ...response('00:10:10', {
          tokens: { cacheWrite: 290_000, cacheWrite1h: 290_000, cacheRead: 100 },
        }),
        timestamp: at('00:10:10', '2026-11-08'),
      },
    ])
    pass(dirs)
    const history = new UsageHistory(dirs.history)
    try {
      const day = (d: number) => ({
        start: midnight({ year: 2026, month: 11, day: d }),
        end: midnight({ year: 2026, month: 11, day: d + 1 }),
      })
      const rewrites = (d: number) =>
        buildReport(history, day(d), { statuslineLogs: [] }).nodes.map((n) => n.rewrites)
      expect(rewrites(7)).toEqual([{ count: 0, tokens: 0, cost: 0 }])
      const eighth = rewrites(8)
      expect(eighth.map((r) => [r.count, r.tokens])).toEqual([[1, 290_000]])
      expect(eighth[0]?.cost).toBeCloseTo((290_000 * 8) / 1e6, 12)
    } finally {
      history.close()
    }
  })
})
