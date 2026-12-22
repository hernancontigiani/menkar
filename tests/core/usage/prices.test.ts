// The price table: every model this repository's sessions run on is priced.
import { expect, test } from 'vitest'
import { priceFor } from '../../../src/core/usage/prices'

const DAY = Date.UTC(2026, 11, 13, 12) / 1000

test.each(['claude-fable-5-2', 'claude-mythos-5-2', 'claude-fable-5-2[1m]'])(
  '%s is priced',
  (model) => {
    expect(priceFor(model, DAY)).not.toBeNull()
  },
)

// Plan 50's cost line for the cache nudge: a read of the whole context against a rewrite of it.
test.each(['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-sonnet-5-5'])(
  '%s: a cache read is 1/40 of a 1-hour write and 1/25 of a 5-minute one',
  (model) => {
    const price = priceFor(model, DAY)
    expect(price).not.toBeNull()
    expect((price?.cacheRead ?? 0) / (price?.cacheWrite1h ?? 1)).toBeCloseTo(1 / 40, 10)
    expect((price?.cacheRead ?? 0) / (price?.cacheWrite5m ?? 1)).toBeCloseTo(1 / 25, 10)
  },
)
