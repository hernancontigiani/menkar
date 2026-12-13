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
