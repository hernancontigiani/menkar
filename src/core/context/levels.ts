// The context ring's levels: the one definition the ring, the reading and the settings share. No
// Node import: the window and Preferences use it as is.
import type { Reading } from './types'

export type Level = 'ok' | 'warn' | 'full'

// Yellow from `warn` %, red from `full` %; green is everything below yellow.
export interface Thresholds {
  readonly warn: number
  readonly full: number
}

export const DEFAULT_THRESHOLDS: Thresholds = { warn: 60, full: 80 }

const valid = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 100

// Two edges are kept only together: whole numbers from 1 to 100, yellow below red. Anything else
// is the defaults, both of them, so the three ranges always cover 0–100 without a gap.
export function thresholdsOf(warn: unknown, full: unknown): Thresholds {
  return valid(warn) && valid(full) && warn < full ? { warn, full } : DEFAULT_THRESHOLDS
}

export function level(percentage: number, thresholds: Thresholds = DEFAULT_THRESHOLDS): Level {
  return percentage >= thresholds.full ? 'full' : percentage >= thresholds.warn ? 'warn' : 'ok'
}

// Past the maximum context wanted: only the flag below sets it, never a percentage past 100, which
// an estimate reaches with no maximum at all.
export type ContextLevel = Level | 'over'

// The maximum context wanted, in tokens: 0 is none.
export const CONTEXT_MAX_MIN = 100_000
export const CONTEXT_MAX_MAX = 2_000_000

export function contextMaxOf(value: unknown): number | null {
  return value === 0 ||
    (Number.isInteger(value) &&
      (value as number) >= CONTEXT_MAX_MIN &&
      (value as number) <= CONTEXT_MAX_MAX)
    ? (value as number)
    : null
}

// What a percentage Menkar shows counts against: `max` is the maximum when it applies, else null
// and the percentage is the agent's own.
export interface Against {
  readonly percentage: number
  readonly over: boolean
  readonly max: number | null
}

export function againstMax(reading: Reading, max: number): Against {
  const tokens = reading.tokens
  if (max <= 0 || max >= reading.window || tokens === undefined)
    return { percentage: reading.percentage, over: false, max: null }
  const baseline = reading.baseline ?? 0
  return {
    percentage: Math.round((100 * (tokens - baseline)) / (max - baseline)),
    over: tokens > max,
    max,
  }
}

export function levelOf(
  against: Against,
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
): ContextLevel {
  return against.over ? 'over' : level(against.percentage, thresholds)
}

// A tab's or a group's ring: the session closest to running out, against the maximum.
export function fullestOf(readings: readonly Reading[], max: number): Reading | null {
  let found: Reading | null = null
  let most = Number.NEGATIVE_INFINITY
  for (const reading of readings) {
    const percentage = againstMax(reading, max).percentage
    if (percentage > most) {
      found = reading
      most = percentage
    }
  }
  return found
}
