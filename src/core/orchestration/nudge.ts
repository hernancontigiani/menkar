// The cache-expiry nudge: an idle session holding a large context is asked, once per idle
// stretch and shortly before its prompt cache expires, whether to renew. Imports nothing that
// needs Node; the time is passed in.

import type { ShownState } from '../agentstate/shown'
import { parkingTask, type Task } from './tasks'
import { isTopicSession, isWorker, type WorkerTeam } from './team'
import type { Topic } from './topics'

// About ten minutes before the cache expires, and never in its last five: a long answer before
// the post could take the rest, and a post to a cold session causes the very rewrite it exists to
// avoid.
export const NUDGE_LEAD_S = 600
export const NUDGE_MIN_LEFT_S = 300
export const NUDGE_TICK_MS = 30_000
// Five-minute caches are not nudged: they would be after every short pause.
export const NUDGE_MIN_TTL_S = 3600
// How far back a session's transcript is read for a nudge already sent in this stretch.
export const NUDGE_SCAN_BYTES = 8 * 1024 * 1024

// What every text of this plan's posts starts with, after the "[Menkar] " the frame adds.
export const CACHE_MARKER = 'Cache:'
// What the orchestrator's post about a topic session starts with: not CACHE_MARKER, so the
// orchestrator's own stretch is never taken as nudged by it.
export const TOPIC_SESSION_MARKER = 'Topic session:'
// What the orchestrator's post about a consultant starts with, for the same reason.
export const CONSULTANT_MARKER = 'Consultant:'

// The waits a worker may be renewed on: the long ones another party ends. `build`, `release` and
// `other` are not among them.
const OUTSIDE_WAITS = new Set(['build', 'ci', 'release', 'pr-approval', 'pr-merge', 'other'])
const NUDGED_WAITS = new Set(['ci', 'pr-approval', 'pr-merge'])

function waitQualifies(on: string): boolean {
  if (NUDGED_WAITS.has(on)) return true
  if (/^topic \d+$/.test(on)) return true
  return !OUTSIDE_WAITS.has(on) && on.trim() !== ''
}

export type NudgeProfile = 'orchestrator' | 'expert' | 'consultant' | 'worker' | 'topic'

export interface NudgeSession {
  readonly id: string
  // Its pane's agent can be posted to.
  readonly wakeable: boolean
  readonly state: ShownState
  readonly tokens: number | null
  readonly cache: { readonly until: number; readonly ttl: number } | null
  // Menkar already nudged this idle stretch, or knows it did.
  readonly marked: boolean
}

export interface NudgeProject {
  readonly on: boolean
  readonly team: WorkerTeam
  readonly withYou: readonly string[]
  readonly topics: readonly Topic[]
  readonly tasks: readonly Task[]
  readonly sessions: readonly NudgeSession[]
}

export interface NudgeInput {
  readonly away: boolean
  readonly floor: number
  readonly projects: readonly NudgeProject[]
}

// Who a session is to the nudge, or null when it is none of the profiles nudged.
export function nudgeProfile(team: WorkerTeam, id: string): NudgeProfile | null {
  if (team.orchestrator === null) return null
  if (id === team.orchestrator) return 'orchestrator'
  if (isTopicSession(team, id)) return 'topic'
  if (isWorker(team, id)) return 'worker'
  const role = team.roles[id]
  if (role === undefined) return null
  if (team.parents[id] === team.orchestrator) return 'expert'
  return team.parents[id] === undefined ? 'consultant' : null
}

function workerWaits(project: NudgeProject, id: string): boolean {
  const task = parkingTask(project.tasks, id)
  if (!task) return false
  if (task.state === 'waiting') return task.waitingOn !== undefined && waitQualifies(task.waitingOn)
  if (task.state !== 'to review') return false
  if (task.reviewWait?.on === 'pr-approval' || task.reviewWait?.on === 'pr-merge') return true
  // An open topic of a task in review is a wait on it, as "topic N" is.
  return project.topics.some((t) => t.task === task.number && t.status !== 'closed')
}

// A discussing topic holds, while the human is here, its own sessions and the orchestrator.
function heldByTopic(project: NudgeProject, id: string): boolean {
  for (const topic of project.topics) {
    if (topic.status !== 'discussing') continue
    if (id === project.team.orchestrator || topic.from === id) return true
    if (project.team.topicSessions?.[id] === topic.number) return true
    if (topic.task !== undefined) {
      const task = project.tasks.find((x) => x.number === topic.task)
      if (task?.assignee === id) return true
    }
  }
  return false
}

// Whether the cache is warm with at least `minLeft` seconds before it may already be gone.
export const warmFor = (cache: NudgeSession['cache'], now: number, minLeft: number): boolean =>
  cache !== null && now < cache.until - minLeft

// The conditions every nudge shares, but the window and the stretch: the away post shares them
// too.
export function overFloor(session: NudgeSession, floor: number): boolean {
  return floor > 0 && session.tokens !== null && session.tokens >= floor
}

function eligible(input: NudgeInput, project: NudgeProject, s: NudgeSession): boolean {
  if (!project.on || !s.wakeable || s.cache === null) return false
  if (s.cache.ttl < NUDGE_MIN_TTL_S) return false
  if (s.state !== 'idle' && s.state !== 'done') return false
  if (!input.away && project.withYou.includes(s.id)) return false
  if (!input.away && heldByTopic(project, s.id)) return false
  const profile = nudgeProfile(project.team, s.id)
  if (profile === null) return false
  // The orchestrator is the session the human types into; a consultant too, but its orchestrator
  // is told of it instead (`reported`).
  if (!input.away && profile === 'orchestrator') return false
  if (!overFloor(s, input.floor)) return false
  if (profile === 'worker' && !workerWaits(project, s.id)) return false
  return true
}

// Inside the window: from ten minutes before the cache's end to five, never after it.
export const inWindow = (cache: { readonly until: number }, now: number): boolean =>
  cache.until - NUDGE_LEAD_S <= now && now < cache.until - NUDGE_MIN_LEFT_S

export interface DueNudge {
  readonly project: number
  readonly session: string
  readonly profile: NudgeProfile
  // Told to its project's orchestrator instead of posted: a consultant while the human is here.
  readonly reported: boolean
}

// Every session that meets all the conditions but the stretch's mark: `unmarked` is the caller's
// to settle (a session never looked at in this run is read from its transcript first).
export function nudgeCandidates(input: NudgeInput, now: number): DueNudge[] {
  const due: DueNudge[] = []
  input.projects.forEach((project, index) => {
    for (const s of project.sessions) {
      if (!eligible(input, project, s) || s.cache === null || !inWindow(s.cache, now)) continue
      const profile = nudgeProfile(project.team, s.id)
      if (profile)
        due.push({
          project: index,
          session: s.id,
          profile,
          reported: !input.away && profile === 'consultant',
        })
    }
  })
  return due
}

// The sessions to nudge now: the candidates whose stretch has not been nudged.
export function dueNudges(input: NudgeInput, now: number): DueNudge[] {
  const marked = new Set(
    input.projects.flatMap((p) => p.sessions.filter((s) => s.marked).map((s) => s.id)),
  )
  return nudgeCandidates(input, now).filter((d) => !marked.has(d.session))
}

// When the human goes away, an orchestrator gets a post instead of the inbox line when its cache
// is warm with five minutes left and it is over the floor; working, it is posted once idle. The
// human leaves at any time of the hour, so the nudge's window does not apply.
export type AwayAction = 'post' | 'wait' | 'inbox'

export function awayAction(s: NudgeSession, floor: number, now: number): AwayAction {
  if (!s.wakeable || s.cache === null || s.cache.ttl < NUDGE_MIN_TTL_S) return 'inbox'
  if (!overFloor(s, floor) || !warmFor(s.cache, now, NUDGE_MIN_LEFT_S)) return 'inbox'
  if (s.state === 'working') return 'wait'
  return s.state === 'blocked' ? 'inbox' : 'post'
}

// ---------------------------------------------------------------- the texts

// How a session renews, by who it is: a child's parent agreed to it, a maintainer distills first.
export interface NudgeVariant {
  readonly child: boolean
  // The distill skill's name as the session's team block writes it; null when it maintains none.
  readonly distill: string | null
}

const thousands = (tokens: number) => `${Math.round(tokens / 1000)}K`

function renewAsk(variant: NudgeVariant): string {
  const renew = variant.distill
    ? `run ${variant.distill}, then renew with a handoff`
    : variant.child
      ? 'renew now with a handoff'
      : 'renew now with a handoff prompt'
  if (variant.child)
    return `If nothing you hold needs this conversation, ${renew} that carries your task (renew); your parent agreed to this. Otherwise answer "stay".`
  return `If nothing you hold needs this conversation, ${renew} (renew); otherwise answer "stay".`
}

// English: an agent reads it. The frame adds "[Menkar] ", the time and, for the orchestrator, its
// counts. `expires` is the clock time the cache expires at, as the session's own clock reads it.
export function nudgeText(expires: string, tokens: number, variant: NudgeVariant): string {
  return `${CACHE_MARKER} your prompt cache expires at about ${expires}; your context is ${thousands(tokens)} tokens. ${renewAsk(variant)}`
}

// The post an orchestrator gets when the human goes away, in place of the inbox line.
export function awayNudgeText(since: string, tokens: number): string {
  return `${CACHE_MARKER} the human is away since ${since}; your context is ${thousands(tokens)} tokens. ${renewAsk({ child: false, distill: null })}`
}

// What the orchestrator is told when a topic session is nudged: posted when it is idle and warm,
// else an inbox line, without the time a later reading would find stale.
export interface TopicSessionNews {
  readonly name: string
  readonly topic: number
  readonly title: string
  readonly closed: boolean
  readonly tokens: number
}

export function topicSessionText(news: TopicSessionNews, expires: string): string {
  return `${TOPIC_SESSION_MARKER} ${news.name} (topic ${news.topic}: ${news.title}, ${news.closed ? 'closed' : 'open'}) has ${thousands(news.tokens)} tokens and its cache expires at about ${expires}: close the topic or park the session, unless it is still needed.`
}

export function topicSessionInboxText(news: TopicSessionNews): string {
  return `${news.name} (topic ${news.topic}) was idle with ${thousands(news.tokens)} tokens: close the topic or park it.`
}

// Whether the orchestrator gets the topic session's news as a post: idle, its cache warm with
// five minutes left; never a post to a cold or busy one.
export function topicSessionPosted(orchestrator: NudgeSession | null, now: number): boolean {
  return (
    orchestrator !== null &&
    orchestrator.wakeable &&
    (orchestrator.state === 'idle' || orchestrator.state === 'done') &&
    warmFor(orchestrator.cache, now, NUDGE_MIN_LEFT_S)
  )
}

// What the orchestrator is told, instead of a nudge, of a consultant whose cache nears its end
// while the human is here: posted or an inbox line, as a topic session's news.
export interface ConsultantNews {
  readonly name: string
  readonly tokens: number
}

export function consultantText(news: ConsultantNews, expires: string): string {
  return `${CONSULTANT_MARKER} ${news.name} has ${thousands(news.tokens)} tokens and its cache expires at about ${expires}; it was not asked, the human is here. Decide whether it renews (tell it to call renew), or raise a topic for the human.`
}

export function consultantInboxText(news: ConsultantNews): string {
  return `${news.name} (consultant) was idle with ${thousands(news.tokens)} tokens: decide whether it renews, or raise a topic for the human.`
}

// The same sentence, for human_away's reply to the orchestrator that called it.
export function awayToolSentence(tokens: number): string {
  return `Your context is ${thousands(tokens)} tokens. ${renewAsk({ child: false, distill: null })}`
}
