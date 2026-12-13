import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { t } from '../i18n'
import { windowLabel } from '../ring'
import { parseSeconds } from '../usage/transcript'
import { sessionsDir } from './statusline'
import type { Reading } from './types'

// How full a session's context window is: exact when Menkar's statusline reported it after the
// last assistant message, otherwise estimated from that message.

// The keys of the session file this reader uses; the statusline writes them (a parity test holds
// the two sides together).
export const CONTEXT_READ_KEYS = [
  'percentage',
  'window',
  'input_tokens',
  'model',
  'updated_at',
  'cache_ttl',
  'cache_expires_at',
] as const

// The transcript never says the window's size: a session that never reported is estimated over
// this, which is why the ring says "estimate".
export const DEFAULT_WINDOW = 200_000
// The last assistant message is almost always in the last few lines.
const TAIL_BYTES = 256 * 1024
// Taken off the cache's expiry: Claude Code counts it from the response, and the server refreshed
// the cache when it read the request, up to a long answer earlier.
export const CACHE_MARGIN_S = 60
// A cache write's life when its 5-minute part is not nil, or when it has no split at all.
const SHORT_TTL_S = 300
const LONG_TTL_S = 3600

export {
  DEFAULT_THRESHOLDS,
  type Level,
  level,
  type Thresholds,
  thresholdsOf,
} from './levels'
export type { Reading }

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readJsonObject(path: string): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = JSON.parse(await readFile(path, 'utf8'))
    return isObject(value) ? value : null
  } catch {
    return null // missing, unreadable or not JSON: no report
  }
}

function tokens(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : 0
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

interface Assistant {
  readonly tokens: number
  readonly at: number
  // The cache's life this message's write gives it, or null when it wrote nothing.
  readonly ttl: number | null
}

// A main-chain assistant message: a subagent's prefix is its own and neither reads nor refreshes
// the main conversation's cache.
function assistantUsage(line: string): Assistant | null {
  if (!line.includes('"assistant"')) return null
  let entry: unknown
  try {
    entry = JSON.parse(line)
  } catch {
    return null
  }
  if (!isObject(entry) || entry.type !== 'assistant' || entry.isSidechain === true) return null
  const usage = isObject(entry.message) ? entry.message.usage : null
  const at = parseSeconds(entry.timestamp)
  if (!isObject(usage) || at === null) return null
  const written = tokens(usage.cache_creation_input_tokens)
  const parts = isObject(usage.cache_creation) ? usage.cache_creation : {}
  // Both parts in one write: the shorter governs, never warm too long.
  const long =
    tokens(parts.ephemeral_1h_input_tokens) > 0 && tokens(parts.ephemeral_5m_input_tokens) === 0
  return {
    tokens: tokens(usage.input_tokens) + written + tokens(usage.cache_read_input_tokens),
    at,
    ttl: written > 0 ? (long ? LONG_TTL_S : SHORT_TTL_S) : null,
  }
}

// The transcript's last main-chain assistant message, and the last one that wrote the cache.
export interface LastAssistant {
  readonly tokens: number
  readonly at: number
  readonly write: { readonly at: number; readonly ttl: number } | null
}

// The tail first, the whole file only when the tail has no assistant message. A write before the
// tail is not looked for: every request writes its new tokens, so the last write is almost always
// the last message.
export async function lastAssistantUsage(transcript: string): Promise<LastAssistant | null> {
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    handle = await open(transcript, 'r')
    const size = (await handle.stat()).size
    for (const start of size > TAIL_BYTES ? [size - TAIL_BYTES, 0] : [0]) {
      const buffer = Buffer.alloc(size - start)
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, start)
      let lines = buffer.subarray(0, bytesRead).toString('utf8').split(/\r?\n/)
      if (start > 0) lines = lines.slice(1) // the first line of a tail is cut
      let last: Assistant | null = null
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const found = assistantUsage(lines[i] ?? '')
        if (found === null) continue
        last ??= found
        if (found.ttl !== null) {
          return { tokens: last.tokens, at: last.at, write: { at: found.at, ttl: found.ttl } }
        }
      }
      if (last !== null) return { tokens: last.tokens, at: last.at, write: null }
    }
  } catch {
    return null // an unreadable transcript has no message to estimate from
  } finally {
    await handle?.close()
  }
  return null
}

// Half to even, as every figure Menkar prints.
function round(value: number, digits: number): number {
  const scaled = value * 10 ** digits
  const floor = Math.floor(scaled)
  const rounded =
    Math.abs(scaled - floor - 0.5) < 1e-9
      ? floor % 2 === 0
        ? floor
        : floor + 1
      : Math.round(scaled)
  return rounded / 10 ** digits
}

// What a session's reports leave possible for the window its percentage counts against: above `low`,
// up to `high`, for one model and full size.
interface WindowRange {
  readonly model: unknown
  readonly size: number
  readonly low: number
  readonly high: number
}

// By session file. Kept between reads so each report narrows the last one's range: on its own, a
// whole percent leaves a range that moves with every report, and the window said would move with it.
const ranges = new Map<string, WindowRange>()

// Claude Code says Math.round(100 * tokens / window), at most 100, and not that window: the one it
// compacts at, never above the full size. Null when the report says nothing of it.
function rangeOf(report: Record<string, unknown>, size: number): WindowRange | null {
  const { model, percentage, input_tokens: used } = report
  if (typeof percentage !== 'number' || !Number.isFinite(percentage) || percentage < 1) return null
  if (typeof used !== 'number' || !Number.isFinite(used) || used <= 0) return null
  // At 100 the figure is clamped: the window may be any smaller one.
  const low = percentage >= 100 ? 0 : (200 * used) / (2 * percentage + 1)
  return { model, size, low, high: Math.min(size, (200 * used) / (2 * percentage - 1)) }
}

// The full size while it is possible, else the largest multiple of the roundest step. Narrowing a
// range keeps that choice until a report rules it out.
function windowIn(range: WindowRange): number {
  if (range.high >= range.size) return range.size
  for (const step of [100_000, 50_000, 10_000, 5000, 1000]) {
    const window = Math.floor(range.high / step) * step
    if (window > range.low) return window
  }
  return Math.floor(range.high)
}

function windowOf(path: string, report: Record<string, unknown>, size: number): number {
  const before = ranges.get(path)
  const known = before?.size === size && before.model === report.model ? before : null
  const said = rangeOf(report, size)
  let range = said ?? known
  if (said !== null && known !== null) {
    const low = Math.max(said.low, known.low)
    const high = Math.min(said.high, known.high)
    // Ranges that do not meet: the setting changed, and only the new report counts.
    if (low < high) range = { ...said, low, high }
  }
  if (range === null) {
    ranges.delete(path)
    return size
  }
  ranges.set(path, range)
  return windowIn(range)
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

// The cache by Claude Code's own report when it is fresh and has it, else by the last write.
function cacheOf(
  report: Record<string, unknown>,
  fresh: boolean,
  last: LastAssistant | null,
): { until: number; ttl: number } | null {
  const { cache_ttl: ttl, cache_expires_at: expires } = report
  if (fresh && finite(ttl) && ttl > 0 && finite(expires)) {
    return { until: expires - CACHE_MARGIN_S, ttl }
  }
  const write = last?.write
  if (!write) return null
  return { until: write.at + write.ttl - CACHE_MARGIN_S, ttl: write.ttl }
}

export async function readingFor(
  sessionId: string,
  transcript: string,
  dir = sessionsDir(),
): Promise<Reading | null> {
  const path = join(dir, `${sessionId}.json`)
  const reported = (await readJsonObject(path)) ?? {}
  const reportedAt = parseSeconds(reported.updated_at)
  const reportedWindow = reported.window
  const window =
    typeof reportedWindow === 'number' && Number.isInteger(reportedWindow) && reportedWindow > 0
      ? windowOf(path, reported, reportedWindow)
      : DEFAULT_WINDOW
  const last = await lastAssistantUsage(transcript)
  const percentage = reported.percentage
  const fresh = reportedAt !== null && (last === null || reportedAt >= last.at)
  const facts = {
    baseline: 0,
    ...(last === null ? {} : { activeAt: last.at }),
    cache: cacheOf(reported, fresh, last),
  }
  if (finite(percentage) && fresh) {
    const used = reported.input_tokens
    const counted = finite(used) && used >= 0 ? Math.trunc(used) : last?.tokens
    return {
      percentage,
      window,
      source: 'statusline',
      ...(counted === undefined ? {} : { tokens: counted }),
      ...facts,
    }
  }
  if (last === null) return null
  return {
    percentage: round((100 * last.tokens) / window, 1),
    window,
    source: 'estimate',
    tokens: last.tokens,
    ...facts,
  }
}

export function tooltip(reading: Reading): string {
  const params = { pct: String(round(reading.percentage, 0)), window: windowLabel(reading.window) }
  return reading.source === 'statusline'
    ? t('context.tooltip.statusline', params)
    : t('context.tooltip.estimate', params)
}

// A tab's ring: the fullest of its sessions' readings, the pane about to run out.
export function fullest(readings: readonly (Reading | null)[]): Reading | null {
  let found: Reading | null = null
  for (const reading of readings) {
    if (reading !== null && (found === null || reading.percentage > found.percentage))
      found = reading
  }
  return found
}

// Main's snapshot also carries the tokens to the thousand, the last reply and the cache's expiry:
// a change there republishes it, while the windows are pushed only what they draw.
export function sameForSnapshot(a: Reading | null, b: Reading | null): boolean {
  const thousands = (r: Reading) => (r.tokens === undefined ? null : Math.round(r.tokens / 1000))
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      sameReading(a, b) &&
      thousands(a) === thousands(b) &&
      a.activeAt === b.activeAt &&
      (a.cache?.until ?? null) === (b.cache?.until ?? null) &&
      (a.cache?.ttl ?? null) === (b.cache?.ttl ?? null))
  )
}

export function sameReading(a: Reading | null, b: Reading | null): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      a.percentage === b.percentage &&
      a.window === b.window &&
      a.source === b.source)
  )
}
