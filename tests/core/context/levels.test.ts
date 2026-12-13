// The maximum context wanted: what every percentage Menkar shows counts against.
import { describe, expect, test } from 'vitest'
import { againstMax, fullestOf, levelOf } from '../../../src/core/context/levels'
import type { Reading } from '../../../src/core/context/types'

const reading = (tokens: number | undefined, window: number, percentage: number): Reading => ({
  percentage,
  window,
  source: 'statusline',
  ...(tokens === undefined ? {} : { tokens }),
})

describe('no maximum leaves the percentage untouched', () => {
  test.each([
    ['no maximum', reading(328_000, 800_000, 41), 0],
    ['a maximum at or above the window', reading(328_000, 800_000, 41), 1_000_000],
    ['a maximum equal to the window', reading(328_000, 800_000, 41), 800_000],
    ['a reading with no tokens', reading(undefined, 800_000, 41), 400_000],
  ])('%s', (_case, r, max) => {
    expect(againstMax(r, max)).toEqual({ percentage: 41, over: false, max: null })
  })

  test('an estimate past 100 with no maximum stays as it is, not over', () => {
    const estimate: Reading = { ...reading(260_000, 200_000, 130), source: 'estimate' }
    expect(againstMax(estimate, 0)).toEqual({ percentage: 130, over: false, max: null })
  })
})

describe('under a maximum, the percentage is of it and passes 100', () => {
  test('300K of a 400K maximum on an 800K window is 75, not over', () => {
    expect(againstMax(reading(300_000, 800_000, 37.5), 400_000)).toEqual({
      percentage: 75,
      over: false,
      max: 400_000,
    })
  })

  test('480K of it is 120, over', () => {
    expect(againstMax(reading(480_000, 800_000, 60), 400_000)).toEqual({
      percentage: 120,
      over: true,
      max: 400_000,
    })
  })

  test('the maximum itself is 100, not over', () => {
    expect(againstMax(reading(400_000, 800_000, 50), 400_000).over).toBe(false)
  })

  test("Codex's baseline leaves both sides: 212K with 12K of baseline under 412K is 50", () => {
    const codex: Reading = { ...reading(212_000, 950_000, 21), baseline: 12_000 }
    expect(againstMax(codex, 412_000).percentage).toBe(50)
  })
})

describe('the level and the fullest follow the maximum', () => {
  const thresholds = { warn: 60, full: 80 }

  test('the over flag, and only it, reads over', () => {
    expect(levelOf({ percentage: 120, over: true, max: 400_000 }, thresholds)).toBe('over')
    expect(levelOf({ percentage: 130, over: false, max: null }, thresholds)).toBe('full')
    expect(levelOf({ percentage: 62, over: false, max: 400_000 }, thresholds)).toBe('warn')
  })

  test("a tab's fullest session is the fullest against the maximum", () => {
    // 41% of an 800K window, 300K tokens; 60% of a 200K window, 120K tokens.
    const big = reading(328_000, 800_000, 41)
    const small = reading(120_000, 200_000, 60)
    expect(fullestOf([small, big], 0)).toBe(small)
    expect(fullestOf([small, big], 150_000)).toBe(big)
    expect(fullestOf([], 150_000)).toBeNull()
  })
})
