import { describe, expect, it } from 'vitest'
import { RING_COLORS, RING_RADIUS, RING_SIZE, RING_STROKE, ringOf } from '../../src/core/ring'

const reading = (
  percentage: number,
  source: 'statusline' | 'estimate' = 'statusline',
  window = 200_000,
) => ({
  percentage,
  window,
  source,
})

describe('the context ring', () => {
  it('LOOK-18 green below 60 %, yellow from 60 to 79, red from 80 (decision 1.22); full at 100 and above', () => {
    expect(RING_COLORS).toEqual({
      ok: 'rgb(102,191,115)',
      warn: 'rgb(242,191,64)',
      full: 'rgb(235,84,84)',
    })
    expect([59, 60, 79, 80, 100, 130].map((p) => ringOf(reading(p)).color)).toEqual([
      RING_COLORS.ok,
      RING_COLORS.warn,
      RING_COLORS.warn,
      RING_COLORS.full,
      RING_COLORS.full,
      RING_COLORS.full,
    ])
    expect(ringOf(reading(100)).fraction).toBe(1)
    const custom = { warn: 30, full: 50 }
    expect([29, 30, 49, 50].map((p) => ringOf(reading(p), custom).color)).toEqual([
      RING_COLORS.ok,
      RING_COLORS.warn,
      RING_COLORS.warn,
      RING_COLORS.full,
    ])
    expect(ringOf(reading(130)).fraction).toBe(1)
  })

  it('LOOK-19 at 25 %: track at 25 % opacity, a quarter arc at full, 2.5 px stroke, radius 5.5 in 14 × 14', () => {
    const r = ringOf(reading(25))
    expect([r.trackOpacity, r.arcOpacity, r.fraction]).toEqual([0.25, 1, 0.25])
    expect([RING_STROKE, RING_RADIUS, RING_SIZE]).toEqual([2.5, 5.5, 14])
    expect(r.title).toEqual({ key: 'ring.reported', values: { pct: '25', window: '200k' } })
  })

  it('LOOK-19 an estimate draws at 45 % of those opacities and says so; a million-token window reads 1M', () => {
    const r = ringOf(reading(25, 'estimate'))
    expect([r.trackOpacity, r.arcOpacity]).toEqual([0.25 * 0.45, 0.45])
    expect(r.title).toEqual({ key: 'ring.estimate', values: { pct: '25', window: '200k' } })
    expect(ringOf(reading(25, 'statusline', 1_000_000)).title.values.window).toBe('1M')
    expect(ringOf(reading(25, 'statusline', 400_000)).title.values.window).toBe('400k')
    expect(ringOf(reading(25, 'statusline', 258_600)).title.values.window).toBe('259k')
  })
})

describe('the ring under a maximum context wanted', () => {
  const withTokens = (tokens: number, source: 'statusline' | 'estimate' = 'statusline') => ({
    ...reading((100 * tokens) / 1_000_000, source, 1_000_000),
    tokens,
  })

  it('fills against the maximum: 400K of a 400K maximum on a 1M window is a whole arc', () => {
    expect(ringOf(withTokens(400_000), undefined, 400_000).fraction).toBe(1)
    expect(ringOf(withTokens(248_000), undefined, 400_000).color).toBe(RING_COLORS.warn)
  })

  it('past the maximum the arc stays whole and red, the look block 10 changes', () => {
    const r = ringOf(withTokens(480_000), undefined, 400_000)
    expect([r.fraction, r.color]).toEqual([1, RING_COLORS.full])
  })

  it('the tooltip names the maximum and the window the model compacts at', () => {
    expect(ringOf(withTokens(248_000), undefined, 400_000).title).toEqual({
      key: 'ring.max',
      values: { pct: '62', max: '400k', window: '1M' },
    })
    expect(ringOf(withTokens(248_000, 'estimate'), undefined, 400_000).title.key).toBe(
      'ring.maxEstimate',
    )
    expect(ringOf(withTokens(248_000), undefined, 0).title.key).toBe('ring.reported')
  })
})
