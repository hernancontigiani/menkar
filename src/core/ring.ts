import { againstMax, DEFAULT_THRESHOLDS, levelOf, type Thresholds } from './context/levels'
import type { Reading } from './context/types'
import type { Key } from './i18n'

// The context ring, drawn the same in every theme and style.
export const RING_COLORS = {
  ok: 'rgb(102,191,115)',
  warn: 'rgb(242,191,64)',
  full: 'rgb(235,84,84)',
  over: 'rgb(255,45,45)',
} as const
export const RING_SIZE = 14
export const RING_RADIUS = 5.5
export const RING_STROKE = 2.5
export const RING_CENTRE_RADIUS = 3
const TRACK_OPACITY = 0.25
const ESTIMATE_SCALE = 0.45

export interface Ring {
  readonly color: string
  readonly trackOpacity: number
  readonly arcOpacity: number
  // The arc's share of the circle, 0 to 1, from 12 o'clock clockwise.
  readonly fraction: number
  // The radius of a disc filled at the centre, at the arc's opacity; 0 draws none.
  readonly centre: number
  readonly title: { readonly key: Key; readonly values: Readonly<Record<string, string>> }
}

// The window as the tooltip says it: in millions, else in thousands.
export function windowLabel(window: number): string {
  return window >= 1_000_000
    ? `${Math.round(window / 1_000_000)}M`
    : `${Math.round(window / 1000)}k`
}

// Under a maximum context wanted the ring fills against it; past it the arc stays whole, in a
// brighter red than full's, with a filled centre that reads at 14 px without motion.
export function ringOf(
  reading: Reading,
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
  max = 0,
): Ring {
  const against = againstMax(reading, max)
  const shown = levelOf(against, thresholds)
  const color = RING_COLORS[shown]
  const estimate = reading.source === 'estimate'
  const scale = estimate ? ESTIMATE_SCALE : 1
  const pct = String(Math.round(against.percentage))
  const window = windowLabel(reading.window)
  return {
    color,
    trackOpacity: TRACK_OPACITY * scale,
    arcOpacity: scale,
    fraction: against.over ? 1 : Math.max(0, Math.min(100, against.percentage)) / 100,
    centre: against.over ? RING_CENTRE_RADIUS : 0,
    title:
      against.max === null
        ? { key: estimate ? 'ring.estimate' : 'ring.reported', values: { pct, window } }
        : {
            key: estimate ? 'ring.maxEstimate' : 'ring.max',
            values: { pct, max: windowLabel(against.max), window },
          },
  }
}
