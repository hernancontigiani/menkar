// The report's tree and its figures as they are shown: shared by the terminal, main and the
// Usage window's page, so nothing here imports Node.
import type { Bounds, Day } from './periods'
import type { TokenCounts } from './prices'
import type { TasksPeriod } from './sections'

export interface Tokens extends TokenCounts {}

export const ZERO_TOKENS: Tokens = {
  input: 0,
  output: 0,
  cacheWrite: 0,
  cacheWrite1h: 0,
  cacheRead: 0,
}

// One model's share of a node: its tokens and their list-price cost. Time is not split by model: a
// turn can run on several at once (a subagent on Haiku while the main model answers).
export interface ModelUsage {
  readonly tokens: Tokens
  // list price; an exact cost reported by the statusline is per session, never per model
  readonly cost: number
  // false: this model is missing from the price table, so its cost counts as 0
  readonly priced: boolean
}

export type Models = Readonly<Record<string, ModelUsage>>

export function addModels(a: Models, b: Models): Record<string, ModelUsage> {
  const out: Record<string, ModelUsage> = { ...a }
  for (const [model, usage] of Object.entries(b)) {
    const had = out[model]
    out[model] = had
      ? {
          tokens: addTokens(had.tokens, usage.tokens),
          cost: had.cost + usage.cost,
          priced: had.priced && usage.priced,
        }
      : usage
  }
  return out
}

export function addTokens(a: Tokens, b: Tokens): Tokens {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    cacheWrite1h: a.cacheWrite1h + b.cacheWrite1h,
    cacheRead: a.cacheRead + b.cacheRead,
  }
}

// The rewrites after idle under a node: how many, their cache write, its list-price cost (a model
// with no price adds 0, as the node's `allPriced` already says of the same tokens).
export interface Rewrites {
  readonly count: number
  readonly tokens: number
  readonly cost: number
}

export const ZERO_REWRITES: Rewrites = { count: 0, tokens: 0, cost: 0 }

export function addRewrites(a: Rewrites, b: Rewrites): Rewrites {
  return { count: a.count + b.count, tokens: a.tokens + b.tokens, cost: a.cost + b.cost }
}

export function totalTokens(t: Tokens): number {
  return t.input + t.output + t.cacheWrite + t.cacheRead
}

export const CATEGORIES = [
  'plan',
  'design',
  'build',
  'test',
  'deploy',
  'maintain',
  'other',
] as const
export const NO_PROJECT = '(no project)'
export const UNCLASSIFIED = '(unclassified)'

export interface Node {
  readonly label: string
  readonly kind: 'project' | 'category' | 'session'
  readonly execution: Readonly<Record<string, number>>
  readonly blocked: number
  readonly tokens: Tokens
  // the same tokens and the list-price cost, by model id as stored, a long-prompt key folded into
  // its model
  readonly models: Models
  readonly cost: number
  // every session under it reported its cost through the statusline
  readonly costExact: boolean
  // every model under it was in the price table
  readonly allPriced: boolean
  readonly rewrites: Rewrites
  readonly children: readonly Node[]
  // a category node's: one of CATEGORIES, null for "(unclassified)"
  readonly category?: string | null
}

export interface Report {
  readonly bounds: Bounds
  readonly nodes: readonly Node[]
  readonly limits: readonly [number, number] | null
  readonly tooNew: boolean
}

export function totalExecution(node: Pick<Node, 'execution'>): number {
  let sum = 0
  for (const seconds of Object.values(node.execution)) sum += seconds
  return sum
}

// Half to even, as every figure Menkar prints: `2.5m` prints as `2m`.
function fixed(value: number, digits: number): string {
  const scale = 10 ** digits
  const scaled = value * scale
  const floor = Math.floor(scaled)
  const diff = scaled - floor
  let rounded: number
  if (Math.abs(diff - 0.5) < 1e-9) rounded = floor % 2 === 0 ? floor : floor + 1
  else rounded = Math.round(scaled)
  return (rounded / scale).toFixed(digits)
}

// Hours with one decimal from an hour up; whole minutes below, so a short session is not 0.0h.
export function formatDuration(seconds: number): string {
  return seconds >= 3600 ? `${fixed(seconds / 3600, 1)}h` : `${fixed(seconds / 60, 0)}m`
}

export function formatTokens(count: number): string {
  return count >= 1_000_000 ? `${fixed(count / 1_000_000, 1)}M` : `${fixed(count / 1000, 0)}k`
}

export function formatCost(node: Pick<Node, 'cost' | 'costExact' | 'allPriced'>): string {
  return `${node.costExact ? '$' : '~$'}${fixed(node.cost, 2)}${node.allPriced ? '' : '+'}`
}

export function formatPercent(value: number): string {
  return fixed(value, 0)
}

// Which period the Usage window asks for.
export type UsageWhich =
  | { readonly kind: 'period'; readonly period: 'today' | '7d' | '30d' }
  | { readonly kind: 'month'; readonly year: number; readonly month: number }
  | { readonly kind: 'all' }

// What the Usage window draws for a period: the Totals, one report per bar (by project, and by
// category while classification is on), and what bounds the month stepper.
export interface UsageView {
  readonly totals: Report
  readonly bars: readonly { readonly project: Report; readonly category: Report | null }[]
  readonly bucket: 'hour' | 'day' | 'month'
  readonly firstMonth: { readonly year: number; readonly month: number } | null
  readonly tooNew: boolean
  readonly categories: boolean
  // the opener window's project, whose figures these are unless every project was asked for;
  // null when Usage has no project to scope to (no window, or one with no project open)
  readonly project: { readonly id: string; readonly name: string } | null
  // whether the figures are that project's alone
  readonly scoped: boolean
}

// Which day or week Your time asks for.
export type ActivityWhich =
  | { readonly kind: 'day'; readonly day: Day }
  | { readonly kind: 'week'; readonly first: Day }

// What Your time draws, with what its arrows and its hover need.
export interface ActivityView {
  readonly which: ActivityWhich
  readonly reading:
    | { readonly kind: 'day'; readonly day: ActivityDay }
    | { readonly kind: 'week'; readonly week: ActivityWeek }
  // the history's first turn's day, where ‹ stops
  readonly firstDay: Day | null
  readonly projectNames: readonly (readonly [string, string])[]
  readonly tooNew: boolean
  readonly project: { readonly id: string; readonly name: string } | null
  readonly scoped: boolean
}

// What Task times draws for its period.
export interface TaskFlowView {
  readonly period: TasksPeriod
  readonly flow: TaskFlow
  readonly tooNew: boolean
  readonly project: { readonly id: string; readonly name: string } | null
  readonly scoped: boolean
}

// One burst of the human's activity as a day shows it: clipped to the day, with its whole length
// and what it held for the hover. A burst of one action has start = end.
export interface ActivityBurst {
  readonly start: number
  readonly end: number
  readonly fullStart: number
  readonly fullEnd: number
  readonly messages: number
  readonly prompts: number
  // the whole burst's messages per project id, most first; null for a turn with no project
  readonly byProject: readonly { readonly project: string | null; readonly messages: number }[]
}

export interface ActivityHour {
  readonly bounds: Bounds
  readonly messages: number
  readonly prompts: number
}

// A local day by the hour: 23 or 25 hours on a daylight-saving change.
export interface ActivityDay {
  readonly bounds: Bounds
  readonly hours: readonly ActivityHour[]
  readonly bursts: readonly ActivityBurst[]
  // clipped to the day
  readonly away: readonly Bounds[]
  // the bursts' time inside the day
  readonly burstSeconds: number
  readonly messages: number
  readonly prompts: number
  readonly switches: number
}

export interface ActivityWeekDay {
  readonly bounds: Bounds
  readonly bursts: readonly ActivityBurst[]
  readonly away: readonly Bounds[]
  readonly burstSeconds: number
  readonly messages: number
  readonly prompts: number
  // the bursts' switches made this day: the human's next message going to a different session
  readonly switches: number
}

// A week's focus, for the line under its table.
export interface WeekFocus {
  readonly messages: number
  // the bursts' time inside the week
  readonly activeSeconds: number
  readonly switches: number
  // of `messages`, the ones to the orchestrator; null when the project has none
  readonly toOrchestrator: number | null
}

export interface ActivityWeek {
  readonly bounds: Bounds
  readonly days: readonly ActivityWeekDay[]
  readonly focus: WeekFocus
  // null: no message that week
  readonly before: WeekFocus | null
}

// The states a task spends time in; done and dropped end it.
export type FlowState = 'queued' | 'in progress' | 'waiting' | 'to review'

// Each task's whole time in a state inside the window: their median and their sum.
export interface FlowFigure {
  readonly tasks: number
  readonly medianSeconds: number
  readonly totalSeconds: number
  // of those tasks, the ones counted from a baseline inside the window: their time before it was
  // not recorded
  readonly sinceBaseline: number
}

export interface FlowStateFigure {
  readonly state: FlowState
  readonly figure: FlowFigure
  // whom it waits on, as recorded (`topic`, `session`, `other` for waiting; `orchestrator`,
  // `human`, `pr-approval`, `pr-merge` for to review), null for a wait with none
  readonly waiters: readonly { readonly waiter: string | null; readonly figure: FlowFigure }[]
}

export interface TaskFlow {
  readonly bounds: Bounds
  // the tasks with any time in a state inside the window
  readonly tasks: number
  // of those tasks, by their state at the window's end or now, whichever is first
  readonly done: number
  readonly dropped: number
  readonly open: number
  readonly sinceBaseline: number
  // the earliest baseline row that marked a task, null when none did
  readonly baselineAt: number | null
  readonly states: readonly FlowStateFigure[]
}
