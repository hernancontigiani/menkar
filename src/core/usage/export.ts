import { awayPeriods } from './bursts'
import type { ExportedTurn, UsageHistory } from './history'
import { addTokens, type Tokens, ZERO_TOKENS } from './nodes'
import type { PaneWindow } from './panes'
import type { Bounds } from './periods'
import { localDay } from './periods'
import { cost } from './prices'
import { isoLocal, tokensJson } from './report'
import { rewriteCost } from './rewrites'
import { statuslineIncrements } from './statusline'

// `menkar usage export`: one row per turn, for an LLM session or a spreadsheet to analyse. The
// rows are a data format with a version: `schema` changes only when a field changes meaning or is
// removed, never when one is added. No prompt or answer text and no path ever goes in a row.
export const EXPORT_SCHEMA = 1

export const EXPORT_KEYS = [
  'schema',
  'turn',
  'session_id',
  'session_name',
  'project',
  'category',
  'origin',
  'opened',
  'opened_epoch',
  'execution_seconds',
  'blocked_seconds',
  'models',
  'cost_usd',
  'cost_exact',
  'rewrite_usd',
  'agent',
  'response_seconds',
] as const

type ModelJson = ReturnType<typeof tokensJson> & { cost_usd: number; priced: boolean }

export interface ExportRow {
  readonly schema: number
  readonly turn: string
  readonly session_id: string
  readonly session_name: string | null
  readonly project: string | null
  readonly category: string | null
  readonly origin: string
  readonly opened: string
  readonly opened_epoch: number
  readonly execution_seconds: Readonly<Record<string, number>>
  readonly blocked_seconds: number
  readonly models: Readonly<Record<string, ModelJson>>
  readonly cost_usd: number
  readonly cost_exact: boolean
  readonly rewrite_usd: number
  readonly agent: string | null
  readonly response_seconds: number | null
}

export interface ExportOptions {
  // each project's current name
  readonly projectNames?: ReadonlyMap<string, string>
  // the name the app shows for each session, when it has one
  readonly names?: ReadonlyMap<string, string>
  // only this project's turns (a project id)
  readonly project?: string
  // the statusline's logs, oldest first
  readonly statuslineLogs: readonly string[]
}

// The turns opened in [start, end), whole. A session the statusline reported a cost for in the
// range is exact turn by turn: each increment goes to the turn in effect when it was reported, as
// categories do, so a turn with none costs 0 and the rows add up to the report's cost. Any other
// turn costs its tokens at list price.
export function exportRows(
  history: UsageHistory,
  bounds: Bounds,
  options: ExportOptions,
): ExportRow[] {
  const labels = history.projectLabels(options.projectNames ?? new Map())
  const exact = new Map<string, number>()
  const exactSessions = new Set<string>()
  for (const inc of statuslineIncrements(
    options.statuslineLogs,
    bounds.start,
    bounds.end,
    (sessionId, at) => history.inFirstTurn(sessionId, at),
  )) {
    const turn = history.turnAt(inc.sessionId, inc.at)
    if (turn === null) continue
    exactSessions.add(inc.sessionId)
    exact.set(turn, (exact.get(turn) ?? 0) + inc.dollars)
  }
  const turns = history.turnsOpened(bounds.start, bounds.end)
  let low = Number.POSITIVE_INFINITY
  let high = Number.NEGATIVE_INFINITY
  for (const t of turns) {
    if (t.end === null || t.next === null) continue
    low = Math.min(low, t.end)
    high = Math.max(high, t.next.opened)
  }
  const away = low < high ? awayPeriods(history.presence(low, high), high) : []
  const rows: ExportRow[] = []
  for (const turn of turns) {
    if (options.project !== undefined && turn.projectId !== options.project) continue
    const byModel = new Map<string, { tokens: Tokens; cost: number; priced: boolean }>()
    for (const { model, hour, tokens } of turn.tokens) {
      const had = byModel.get(model) ?? { tokens: ZERO_TOKENS, cost: 0, priced: true }
      const priced = cost(model, hour, tokens)
      byModel.set(model, {
        tokens: addTokens(had.tokens, tokens),
        cost: had.cost + (priced ?? 0),
        priced: had.priced && priced !== null,
      })
    }
    const models: Record<string, ModelJson> = {}
    for (const [model, m] of [...byModel].sort(([a], [b]) => (a < b ? -1 : 1))) {
      models[model] = { ...tokensJson(m.tokens), cost_usd: m.cost, priced: m.priced }
    }
    const isExact = exactSessions.has(turn.sessionId)
    const estimate = [...byModel.values()].reduce((c, m) => c + m.cost, 0)
    rows.push({
      schema: EXPORT_SCHEMA,
      turn: turn.uuid,
      session_id: turn.sessionId,
      session_name: options.names?.get(turn.sessionId) || history.name(turn.sessionId) || null,
      project: turn.projectId === null ? null : (labels.get(turn.projectId) ?? turn.projectId),
      category: turn.category,
      origin: turn.origin,
      opened: isoLocal(turn.opened),
      opened_epoch: turn.opened,
      execution_seconds: turn.seconds > 0 ? { [turn.origin]: turn.seconds } : {},
      blocked_seconds: turn.blocked,
      models,
      cost_usd: isExact ? (exact.get(turn.uuid) ?? 0) : estimate,
      cost_exact: isExact,
      rewrite_usd: turn.rewrites.reduce((c, r) => c + (rewriteCost(r) ?? 0), 0),
      agent: turn.agent,
      response_seconds: responseSeconds(turn, away),
    })
  }
  return rows
}

// From the turn's end to the human's next message in its session. Null when there is none yet,
// when another turn came first (the agent was not waiting on the human), and when the human was
// away at some point of the wait: that is not a response.
export function responseSeconds(
  turn: Pick<ExportedTurn, 'end' | 'next'>,
  away: readonly Bounds[],
): number | null {
  const { end, next } = turn
  if (end === null || next === null || next.origin !== 'human' || next.prompted) return null
  if (next.opened < end) return null
  if (away.some((p) => p.start < next.opened && p.end > end)) return null
  return next.opened - end
}

export function exportJsonl(
  rows: readonly (
    | ExportRow
    | ActivityExportRow
    | TaskExportRow
    | PaneExportRow
    | RewriteExportRow
  )[],
): string {
  return rows.map((row) => `${JSON.stringify(row)}\n`).join('')
}

export const CSV_COLUMNS = [
  'schema',
  'turn',
  'session_id',
  'session_name',
  'project',
  'category',
  'origin',
  'opened',
  'opened_epoch',
  'execution_seconds',
  'blocked_seconds',
  'input',
  'output',
  'cache_write',
  'cache_write_1h',
  'cache_read',
  'models',
  'cost_usd',
  'cost_exact',
  'rewrite_usd',
  'agent',
  'response_seconds',
] as const

function csvField(value: string | number | boolean | null): string {
  if (value === null) return ''
  const text = String(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

// One row per turn with the same scalar fields; the tokens are the turn's totals and `models` its
// model ids joined by ";". By-model figures are in the JSONL rows only.
export function exportCsv(rows: readonly ExportRow[]): string {
  const lines = [CSV_COLUMNS.join(',')]
  for (const row of rows) {
    const models = Object.values(row.models)
    const total = (key: 'input' | 'output' | 'cache_write' | 'cache_write_1h' | 'cache_read') =>
      models.reduce((n, m) => n + m[key], 0)
    const fields: (string | number | boolean | null)[] = [
      row.schema,
      row.turn,
      row.session_id,
      row.session_name,
      row.project,
      row.category,
      row.origin,
      row.opened,
      row.opened_epoch,
      Object.values(row.execution_seconds).reduce((n, s) => n + s, 0),
      row.blocked_seconds,
      total('input'),
      total('output'),
      total('cache_write'),
      total('cache_write_1h'),
      total('cache_read'),
      Object.keys(row.models).join(';'),
      row.cost_usd,
      row.cost_exact,
      row.rewrite_usd,
      row.agent,
      row.response_seconds,
    ]
    lines.push(fields.map(csvField).join(','))
  }
  return `${lines.join('\n')}\n`
}

// `--rows activity`: one row per activity event, with its own schema. Never a text, a path or a
// typed name: the table holds none.
export const ACTIVITY_EXPORT_SCHEMA = 1

export const ACTIVITY_EXPORT_KEYS = [
  'schema',
  'event',
  'kind',
  'at',
  'at_epoch',
  'project',
  'session_id',
  'topic',
  'task',
  'next',
  'blocked_seconds',
] as const

export type ActivityExportRow = {
  readonly [K in (typeof ACTIVITY_EXPORT_KEYS)[number]]: string | number | null
}

// The human's presence is every project's: a project's rows keep it.
const EVERY_PROJECT = new Set(['away', 'back', 'app_start'])

export function exportActivityRows(
  history: UsageHistory,
  bounds: Bounds,
  options: Pick<ExportOptions, 'projectNames' | 'project'>,
): ActivityExportRow[] {
  const labels = history.projectLabels(options.projectNames ?? new Map())
  for (const [id, name] of options.projectNames ?? []) if (!labels.has(id)) labels.set(id, name)
  return history
    .activityRows(bounds.start, bounds.end)
    .filter(
      (e) =>
        options.project === undefined ||
        e.projectId === options.project ||
        (e.projectId === null && EVERY_PROJECT.has(e.kind)),
    )
    .map((e) => ({
      schema: ACTIVITY_EXPORT_SCHEMA,
      event: e.id,
      kind: e.kind,
      at: isoLocal(e.at),
      at_epoch: e.at,
      project: e.projectId === null ? null : (labels.get(e.projectId) ?? e.projectId),
      session_id: e.sessionId,
      topic: e.topic,
      task: e.task,
      next: e.next,
      blocked_seconds: e.blockedSeconds,
    }))
}

export function exportActivityCsv(rows: readonly ActivityExportRow[]): string {
  const lines = [ACTIVITY_EXPORT_KEYS.join(',')]
  for (const row of rows) lines.push(ACTIVITY_EXPORT_KEYS.map((k) => csvField(row[k])).join(','))
  return `${lines.join('\n')}\n`
}

// `--rows tasks`: one row per recorded task state, with its own schema. Whom a task waits on is a
// kind and a session's id or a topic's number, never the text typed.
export const TASK_EXPORT_SCHEMA = 1

export const TASK_EXPORT_KEYS = [
  'schema',
  'event',
  'at',
  'at_epoch',
  'project',
  'task',
  'state',
  'wait_kind',
  'wait_ref',
  'assignee',
  'baseline',
] as const

export type TaskExportRow = {
  readonly [K in (typeof TASK_EXPORT_KEYS)[number]]: string | number | boolean | null
}

export function exportTaskRows(
  history: UsageHistory,
  bounds: Bounds,
  options: Pick<ExportOptions, 'projectNames' | 'project'>,
): TaskExportRow[] {
  const labels = history.projectLabels(options.projectNames ?? new Map())
  for (const [id, name] of options.projectNames ?? []) if (!labels.has(id)) labels.set(id, name)
  return history
    .taskStateRows(bounds.start, bounds.end, options.project)
    .filter((r) => r.at >= bounds.start)
    .map((r) => ({
      schema: TASK_EXPORT_SCHEMA,
      event: r.id,
      at: isoLocal(r.at),
      at_epoch: r.at,
      project: labels.get(r.projectId) ?? r.projectId,
      task: r.task,
      state: r.state,
      wait_kind: r.waitKind,
      wait_ref: r.waitRef,
      assignee: r.assignee,
      baseline: r.baseline,
    }))
}

export function exportTaskCsv(rows: readonly TaskExportRow[]): string {
  const lines = [TASK_EXPORT_KEYS.join(',')]
  for (const row of rows) lines.push(TASK_EXPORT_KEYS.map((k) => csvField(row[k])).join(','))
  return `${lines.join('\n')}\n`
}

// `--rows panes`: one row per 15-minute window, with its own schema. Counts over every project;
// never a project, a session, a pane or a name.
export const PANE_EXPORT_SCHEMA = 1

export const PANE_EXPORT_KEYS = [
  'schema',
  'window_start',
  'window_start_epoch',
  'covered_seconds',
  'blocked_max',
  'blocked_seconds',
  'working_max',
  'working_seconds',
  'idle_max',
  'idle_seconds',
  'done_max',
  'done_seconds',
] as const

export type PaneExportRow = {
  readonly [K in (typeof PANE_EXPORT_KEYS)[number]]: string | number | null
}

// Sums of times read to the millisecond: the float noise of adding them goes no further.
const milliseconds = (seconds: number) => Math.round(seconds * 1000) / 1000

export function exportPaneRows(windows: readonly PaneWindow[]): PaneExportRow[] {
  return windows.map((w) => {
    const of = (state: keyof NonNullable<PaneWindow['counts']>) => w.counts?.[state] ?? null
    return {
      schema: PANE_EXPORT_SCHEMA,
      window_start: isoLocal(w.start),
      window_start_epoch: w.start,
      covered_seconds: milliseconds(w.covered),
      blocked_max: of('blocked')?.max ?? null,
      blocked_seconds: nullable(of('blocked')?.seconds),
      working_max: of('working')?.max ?? null,
      working_seconds: nullable(of('working')?.seconds),
      idle_max: of('idle')?.max ?? null,
      idle_seconds: nullable(of('idle')?.seconds),
      done_max: of('done')?.max ?? null,
      done_seconds: nullable(of('done')?.seconds),
    }
  })
}

const nullable = (seconds: number | undefined) =>
  seconds === undefined ? null : milliseconds(seconds)

export function exportPaneCsv(rows: readonly PaneExportRow[]): string {
  const lines = [PANE_EXPORT_KEYS.join(',')]
  for (const row of rows) lines.push(PANE_EXPORT_KEYS.map((k) => csvField(row[k])).join(','))
  return `${lines.join('\n')}\n`
}

// `--rows rewrites`: one row per rewrite after idle, in the range by its moment, with its own
// schema. Never a text or a path.
export const REWRITE_EXPORT_SCHEMA = 1

export const REWRITE_EXPORT_KEYS = [
  'schema',
  'turn',
  'session_id',
  'session_name',
  'project',
  'day',
  'at',
  'at_epoch',
  'gap_seconds',
  'model',
  'tokens',
  'tokens_1h',
  'cost_usd',
  'priced',
  'agent',
] as const

export type RewriteExportRow = {
  readonly [K in (typeof REWRITE_EXPORT_KEYS)[number]]: string | number | boolean | null
}

const pad2 = (n: number) => String(n).padStart(2, '0')

export function exportRewriteRows(
  history: UsageHistory,
  bounds: Bounds,
  options: Pick<ExportOptions, 'projectNames' | 'names' | 'project'>,
): RewriteExportRow[] {
  const labels = history.projectLabels(options.projectNames ?? new Map())
  return history
    .rewritesAt(bounds.start, bounds.end)
    .filter((r) => options.project === undefined || r.projectId === options.project)
    .map((r) => {
      const day = localDay(r.at)
      const priced = rewriteCost(r)
      return {
        schema: REWRITE_EXPORT_SCHEMA,
        turn: r.uuid,
        session_id: r.sessionId,
        session_name: options.names?.get(r.sessionId) || history.name(r.sessionId) || null,
        project: r.projectId === null ? null : (labels.get(r.projectId) ?? r.projectId),
        day: `${day.year}-${pad2(day.month)}-${pad2(day.day)}`,
        at: isoLocal(r.at),
        at_epoch: r.at,
        gap_seconds: r.gap,
        model: r.model,
        tokens: r.tokens,
        tokens_1h: r.tokens1h,
        cost_usd: priced ?? 0,
        priced: priced !== null,
        agent: r.agent,
      }
    })
}

export function exportRewriteCsv(rows: readonly RewriteExportRow[]): string {
  const lines = [REWRITE_EXPORT_KEYS.join(',')]
  for (const row of rows) lines.push(REWRITE_EXPORT_KEYS.map((k) => csvField(row[k])).join(','))
  return `${lines.join('\n')}\n`
}
