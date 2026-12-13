// Claude Code's statusline command for the sessions Menkar knows about. Claude Code runs it after
// each assistant message with the session's state as one JSON object on stdin, and shows what it
// prints as the bar. On the way it leaves the session's latest context reading and one usage line
// for the app.
//
// It runs inside Claude Code's process tree, whether or not Menkar is running: its imports are
// limited to Node's own modules and three of Menkar's that import nothing else (the clock, the
// paths and the inbox's text), so the file also runs as it is under Node (the tests do so). It never fails: a statusline that errors shows an error
// in every Claude session, so a bad payload still exits 0 with a bar.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { now } from '../clock.ts'
import { INBOX_TEXT_MAX_BYTES, type InboxLine, inboxText } from '../orchestration/inbox-text.ts'
import { appDirs } from '../paths.ts'

export const FALLBACK = 'menkar'
// Claude Code cancels a statusline run when the next trigger comes.
export const CHAINED_TIMEOUT_MS = 2000

// The keys of the session file, in the order written; the app's reader takes its names from here.
export const SESSION_KEYS = [
  'session_id',
  'session_name',
  'transcript_path',
  'cwd',
  'model',
  'percentage',
  'window',
  'input_tokens',
  'updated_at',
  'cache_ttl',
  'cache_expires_at',
] as const

// The prompt cache's lives Claude Code reports, in seconds; any other is not taken.
const CACHE_TTLS: Readonly<Record<string, number>> = { '5m': 300, '1h': 3600 }

// The keys of one usage line; the usage report reads some of them.
export const USAGE_KEYS = [
  'at',
  'session_id',
  'cwd',
  'model',
  'cost_usd',
  'lines_added',
  'lines_removed',
  'five_hour_pct',
  'seven_day_pct',
] as const

export const sessionsDir = (): string => join(appDirs().cache, 'sessions')
// Apart from sessionsDir, which the app watches for readings.
export const sessionStartsDir = (): string => join(appDirs().cache, 'session-starts')
export const costBaselinesDir = (): string => join(appDirs().cache, 'cost-baselines')
// Where the Stop hook tells Menkar a pane's turn ended; the control files' folder.
export const turnEndsDir = (): string => join(appDirs().cache, 'control', 'turn-ends')
// Where Menkar leaves the orchestrator's inbox for its prompt hook, by pane; the same folder.
export const inboxDir = (): string => join(appDirs().cache, 'control', 'inbox')

// What the SessionStart hook leaves for a session: Claude Code's `source`, when, and the Menkar pane
// it runs in (null outside one), which is how the app learns that a pane's session changed id.
export const START_KEYS = ['session_id', 'source', 'at', 'pane'] as const
// The sources the hook keeps: a new session and a cleared one, whose totals start at nothing, a
// compaction, and a resume, which the app follows but which keeps the session's baseline. `fork`
// stays unknown, since whether its total starts again is not Menkar's to know.
export const START_SOURCES = ['startup', 'resume', 'clear', 'compact'] as const
// Set by the app in every pty it starts, and inherited by the hook through Claude Code.
export const PANE_ENV = 'MENKAR_PANE'
// A session's baseline: its total when it last compacted (0 when new, null when not known), and
// which hook record set it.
export const BASELINE_KEYS = ['baseline_usd', 'start_at'] as const
// A first sighting below this total, with no hook record, is taken for a new session.
export const FRESH_BELOW_USD = 0.01
export const usageLogFile = (): string => join(appDirs().cache, 'usage.jsonl')
// The app's own settings, where the maximum context wanted is kept: read, never written, here.
export const appStateFile = (): string => join(appDirs().config, 'state.json')
// The setting's key and range, as the app's own settings have them; this program imports neither.
export const CONTEXT_MAX_KEY = 'context_max'
export const CONTEXT_MAX_RANGE = [100_000, 2_000_000] as const
export const chainedStatuslineFile = (): string => join(appDirs().config, 'chained-statusline.json')

type Payload = Record<string, unknown>

function isObject(value: unknown): value is Payload {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// A nested key whose parent is missing or not an object reads as null.
function get(payload: Payload, ...keys: string[]): unknown {
  let value: unknown = payload
  for (const key of keys) {
    if (!isObject(value)) return null
    value = value[key]
  }
  return value ?? null
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

export function sessionRecord(
  payload: Payload,
  stamp: string,
): Record<(typeof SESSION_KEYS)[number], unknown> {
  const expires = get(payload, 'prompt_cache', 'expires_at')
  return {
    session_id: get(payload, 'session_id'),
    session_name: get(payload, 'session_name'),
    transcript_path: get(payload, 'transcript_path'),
    cwd: get(payload, 'cwd'),
    model: get(payload, 'model', 'id'),
    percentage: get(payload, 'context_window', 'used_percentage'),
    window: get(payload, 'context_window', 'context_window_size'),
    input_tokens: get(payload, 'context_window', 'total_input_tokens'),
    updated_at: stamp,
    cache_ttl: cacheTtl(get(payload, 'prompt_cache', 'ttl')),
    cache_expires_at: isNumber(expires) ? expires : null,
  }
}

function cacheTtl(ttl: unknown): number | null {
  return typeof ttl === 'string' && Object.hasOwn(CACHE_TTLS, ttl)
    ? (CACHE_TTLS[ttl] ?? null)
    : null
}

export function usageRecord(
  payload: Payload,
  stamp: string,
): Record<(typeof USAGE_KEYS)[number], unknown> {
  return {
    at: stamp,
    session_id: get(payload, 'session_id'),
    cwd: get(payload, 'cwd'),
    model: get(payload, 'model', 'id'),
    cost_usd: get(payload, 'cost', 'total_cost_usd'),
    lines_added: get(payload, 'cost', 'total_lines_added'),
    lines_removed: get(payload, 'cost', 'total_lines_removed'),
    five_hour_pct: get(payload, 'rate_limits', 'five_hour', 'used_percentage'),
    seven_day_pct: get(payload, 'rate_limits', 'seven_day', 'used_percentage'),
  }
}

// Half to even, as every figure Menkar prints.
function fixed(value: number, digits: number): string {
  const scaled = value * 10 ** digits
  const floor = Math.floor(scaled)
  const rounded =
    Math.abs(scaled - floor - 0.5) < 1e-9
      ? floor % 2 === 0
        ? floor
        : floor + 1
      : Math.round(scaled)
  return (rounded / 10 ** digits).toFixed(digits)
}

// The maximum context wanted, when the user set one; 0 when none, or when the app's state cannot be
// read: the bar then shows Claude Code's own percentage.
export function contextMax(): number {
  try {
    const state: unknown = JSON.parse(readFileSync(appStateFile(), 'utf8'))
    const max = get(isObject(state) ? state : {}, 'settings', CONTEXT_MAX_KEY)
    const [low, high] = CONTEXT_MAX_RANGE
    return Number.isInteger(max) && (max as number) >= low && (max as number) <= high
      ? (max as number)
      : 0
  } catch {
    return 0 // no state yet, or one being replaced: Claude Code's own percentage
  }
}

// The percentage the bar shows: of the maximum context wanted when it is below the window, as the
// ring counts it, not clamped; else Claude Code's own.
function shownPercentage(payload: Payload, max: number): unknown {
  const window = get(payload, 'context_window', 'context_window_size')
  const tokens = get(payload, 'context_window', 'total_input_tokens')
  return max > 0 && isNumber(window) && max < window && isNumber(tokens)
    ? (100 * tokens) / max
    : get(payload, 'context_window', 'used_percentage')
}

// Menkar's own bar: the session's name, else the start of its id; its context and its cost since its
// last compaction, or in all while that is not known.
export function bar(payload: Payload, sinceCompaction: number | null = null, max = 0): string {
  const name = get(payload, 'session_name')
  const id = get(payload, 'session_id')
  const parts = [
    typeof name === 'string' && name !== ''
      ? name
      : typeof id === 'string' && id !== ''
        ? id.slice(0, 8)
        : FALLBACK,
  ]
  const percentage = shownPercentage(payload, max)
  if (isNumber(percentage)) parts.push(`${fixed(percentage, 0)}%`)
  const cost = get(payload, 'cost', 'total_cost_usd')
  if (isNumber(cost)) parts.push(`$${fixed(sinceCompaction ?? cost, 2)}`)
  return parts.join(' · ')
}

// UTC with its offset and microseconds, as every line of the log has it:
// 2026-11-08T14:03:21.512000+00:00.
function stamp(): string {
  return new Date(now()).toISOString().replace('Z', '000+00:00')
}

function writeAtomically(path: string, dir: string, text: string): void {
  mkdirSync(dir, { recursive: true })
  const temporary = join(dir, `.tmp-${randomBytes(6).toString('hex')}`)
  try {
    writeFileSync(temporary, text)
    renameSync(temporary, path)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}

export function record(payload: Payload): void {
  const sessionId = payload.session_id
  // A path separator in the id would escape the sessions directory.
  if (typeof sessionId !== 'string' || sessionId === '' || sessionId.includes('/')) return
  const at = stamp()
  const dir = sessionsDir()
  writeAtomically(join(dir, `${sessionId}.json`), dir, JSON.stringify(sessionRecord(payload, at)))
  mkdirSync(appDirs().cache, { recursive: true })
  // One line in one write, appended: concurrent sessions never interleave inside a line.
  appendFileSync(usageLogFile(), `${JSON.stringify(usageRecord(payload, at))}\n`)
}

const validId = (id: unknown): id is string =>
  // A path separator in the id would escape the directory.
  typeof id === 'string' && id !== '' && !id.includes('/') && id !== '.' && id !== '..'

function readRecord(path: string): Payload | null {
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
    return isObject(value) ? value : null
  } catch {
    return null // none yet, or not one Menkar wrote
  }
}

// The SessionStart hook: a start is noted for the statusline's next run, and for the app.
export function recordSessionStart(
  payload: Payload,
  pane: string | undefined = process.env[PANE_ENV],
): void {
  const id = payload.session_id
  const source = payload.source
  if (!validId(id) || !START_SOURCES.includes(source as (typeof START_SOURCES)[number])) return
  const dir = sessionStartsDir()
  const entry: Record<(typeof START_KEYS)[number], unknown> = {
    session_id: id,
    source,
    at: stamp(),
    pane: pane || null,
  }
  writeAtomically(join(dir, `${id}.json`), dir, JSON.stringify(entry))
}

export type PaneStartSource = 'clear' | 'resume' | 'compact'

// A hook record telling that the session in a Menkar pane now runs under another id (a clear's new
// one, or the one an in-session resume picked), or that it compacted.
export function paneStart(
  text: string,
): { pane: string; sessionId: string; source: PaneStartSource } | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null // a record cut short, or not one the hook wrote
  }
  if (!isObject(value)) return null
  const { pane, session_id: sessionId, source } = value
  if (source !== 'clear' && source !== 'resume' && source !== 'compact') return null
  return typeof pane === 'string' && pane !== '' && validId(sessionId)
    ? { pane, sessionId, source }
    : null
}

function keepBaseline(id: string, baseline: number | null, startAt: unknown): void {
  const entry: Record<(typeof BASELINE_KEYS)[number], unknown> = {
    baseline_usd: baseline,
    start_at: startAt,
  }
  const dir = costBaselinesDir()
  writeAtomically(join(dir, `${id}.json`), dir, JSON.stringify(entry))
}

// What the session has spent since its last compaction, keeping the baseline for later runs and
// resumes; null while that is not known (first seen with a cost, and no compaction since).
export function costSinceCompaction(payload: Payload): number | null {
  const id = payload.session_id
  const total = get(payload, 'cost', 'total_cost_usd')
  if (!validId(id) || !isNumber(total)) return null
  const start = readRecord(join(sessionStartsDir(), `${id}.json`))
  const kept = readRecord(join(costBaselinesDir(), `${id}.json`))
  let baseline: number | null
  if (
    start !== null &&
    start.source !== 'resume' &&
    typeof start.at === 'string' &&
    start.at !== kept?.start_at
  ) {
    baseline = start.source === 'compact' ? total : 0
    keepBaseline(id, baseline, start.at)
  } else if (kept === null) {
    baseline = total < FRESH_BELOW_USD ? 0 : null
    keepBaseline(id, baseline, null)
  } else baseline = isNumber(kept.baseline_usd) ? kept.baseline_usd : null
  return baseline === null ? null : Math.max(0, total - baseline)
}

function chainedCommand(): string | null {
  try {
    const data: unknown = JSON.parse(readFileSync(chainedStatuslineFile(), 'utf8'))
    const command = isObject(data) ? data.command : null
    return typeof command === 'string' && command.trim() !== '' ? command : null
  } catch {
    return null // no file, or not one the app wrote: nothing to chain
  }
}

// The user's own statusline, run with the same stdin; its output is the bar when it succeeded.
export function chainedBar(stdin: string, timeoutMs = CHAINED_TIMEOUT_MS): string | null {
  const command = chainedCommand()
  if (command === null) return null
  const result = spawnSync('/bin/sh', ['-c', command], {
    input: stdin,
    encoding: 'utf8',
    timeout: timeoutMs,
  })
  // EPIPE: the command exited without reading its stdin, before the state was all written to it;
  // it still ran, and its exit status says whether it succeeded.
  const broken = result.error as NodeJS.ErrnoException | undefined
  if ((broken && broken.code !== 'EPIPE') || result.status !== 0) return null
  const output = (result.stdout ?? '').replace(/\n+$/, '')
  return output.trim() === '' ? null : output
}

export function runStatusline(stdin: string, chainedTimeoutMs = CHAINED_TIMEOUT_MS): string {
  let payload: unknown
  try {
    payload = JSON.parse(stdin)
  } catch {
    return FALLBACK
  }
  if (!isObject(payload)) return FALLBACK
  try {
    record(payload)
  } catch {
    // A full disk or a read-only cache costs the app a reading, never the bar.
  }
  let since: number | null = null
  try {
    since = costSinceCompaction(payload)
  } catch {
    // The same: the bar then shows the total alone.
  }
  return chainedBar(stdin, chainedTimeoutMs) ?? bar(payload, since, contextMax())
}

export function runSessionStart(stdin: string): void {
  try {
    const payload: unknown = JSON.parse(stdin)
    if (isObject(payload)) recordSessionStart(payload)
  } catch {
    // A hook that fails shows an error in the session: a bad payload or a full disk notes nothing.
  }
}

// The Stop hook: the turn in this pane is over. A pane id names the file, so it is a plain word.
export function recordTurnEnd(
  payload: Payload,
  pane: string | undefined = process.env[PANE_ENV],
): void {
  const id = payload.session_id
  if (!validId(id) || !pane || !/^[A-Za-z0-9_-]{1,100}$/.test(pane)) return
  const dir = turnEndsDir()
  writeAtomically(join(dir, `${pane}.json`), dir, JSON.stringify({ session_id: id, at: stamp() }))
}

export function runTurnEnd(stdin: string): void {
  try {
    const payload: unknown = JSON.parse(stdin)
    if (isObject(payload)) recordTurnEnd(payload)
  } catch {
    // The same as the SessionStart hook: a failed hook shows in the session, so it fails quietly.
  }
}

function inboxLine(value: unknown): InboxLine | null {
  if (!isObject(value)) return null
  const { seq, at, text } = value
  if (typeof seq !== 'number' || typeof at !== 'number' || typeof text !== 'string') return null
  return { seq, at, text }
}

// The keys of the inbox file main writes and the prompt hook reads.
export const INBOX_KEYS = ['session_id', 'dropped', 'entries', 'away_since', 'standing'] as const

// The prompt hook: the inbox main wrote for this pane, as the prompt's additional context. It
// writes nothing and clears nothing: main learns what the model was given from the transcript.
// Whatever fails, it prints nothing: an error or a non-zero exit would show in the session, and
// exit 2 would block the prompt.
export function runPromptSubmit(
  stdin: string,
  pane: string | undefined = process.env[PANE_ENV],
): string {
  try {
    if (!pane || !/^[A-Za-z0-9_-]{1,100}$/.test(pane)) return ''
    const payload: unknown = JSON.parse(stdin)
    if (!isObject(payload) || !validId(payload.session_id)) return ''
    const file: unknown = JSON.parse(readFileSync(join(inboxDir(), `${pane}.json`), 'utf8'))
    if (!isObject(file) || file.session_id !== payload.session_id) return ''
    const raw = Array.isArray(file.entries) ? file.entries : []
    const entries = raw.map(inboxLine)
    if (entries.some((x) => x === null)) return ''
    const awaySince =
      typeof file.away_since === 'number' && Number.isFinite(file.away_since)
        ? file.away_since
        : null
    const standing = Array.isArray(file.standing)
      ? file.standing.filter((x): x is string => typeof x === 'string' && x !== '')
      : []
    if (entries.length === 0 && awaySince === null && standing.length === 0) return ''
    const dropped = typeof file.dropped === 'number' && file.dropped > 0 ? file.dropped : 0
    const additionalContext = inboxText(
      entries.filter((x): x is InboxLine => x !== null),
      dropped,
      INBOX_TEXT_MAX_BYTES,
      awaySince,
      standing,
    )
    return JSON.stringify({
      hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext },
    })
  } catch {
    return '' // no inbox for this pane, or one being replaced: nothing to give this time
  }
}

function readStdin(): string {
  try {
    return readFileSync(0, 'utf8')
  } catch {
    return '' // no stdin at all: the fallback bar
  }
}

// The same file is Menkar's SessionStart hook when called with this argument.
export const SESSION_START_ARG = 'session-start'
// And Menkar's Stop hook with this one.
export const TURN_END_ARG = 'turn-end'
// And the orchestrator's prompt hook with this one.
export const PROMPT_SUBMIT_ARG = 'prompt-submit'
// And, for an agent whose hook says only that a compaction is about to run, a compaction's start.
export const PRE_COMPACT_ARG = 'pre-compact'

export function runPreCompact(stdin: string): void {
  try {
    const payload: unknown = JSON.parse(stdin)
    if (isObject(payload)) recordSessionStart({ ...payload, source: 'compact' })
  } catch {
    // A hook that fails is skipped by the agent: a bad payload or a full disk notes nothing.
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === SESSION_START_ARG) runSessionStart(readStdin())
  else if (process.argv[2] === PRE_COMPACT_ARG) runPreCompact(readStdin())
  else if (process.argv[2] === TURN_END_ARG) runTurnEnd(readStdin())
  else if (process.argv[2] === PROMPT_SUBMIT_ARG) {
    const out = runPromptSubmit(readStdin())
    if (out) process.stdout.write(out)
  } else process.stdout.write(`${runStatusline(readStdin())}\n`)
}
