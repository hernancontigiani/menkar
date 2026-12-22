// Preparing to quit (decisions 1.256 and 1.258): which projects are asked to get their sessions
// ready, what Menkar posts, when a tab is settled, what each project's line shows, and when the
// app quits by itself. Imports nothing that needs Node; the time is passed in.

import type { ShownState } from '../agentstate/shown'
import {
  NUDGE_MIN_LEFT_S,
  NUDGE_MIN_TTL_S,
  type NudgeSession,
  nudgeProfile,
  warmFor,
} from './nudge'
import { QUIT_NAMES_MAX, type QuitLine, type QuitLineState } from './quit-view'
import { backgroundable, type WorkerTeam } from './team'

export * from './quit-view'

// What every Quit post starts with, after the "[Menkar] " the frame adds.
export const QUIT_MARKER = 'Quit:'
// How long every project must stay ready before the app quits: a shown state flickers to idle
// between two tool calls, and a session just asked is not yet seen working.
export const QUIT_SETTLE_MS = 3_000
// How often the strip is redrawn for the time it has waited.
export const QUIT_TICK_MS = 30_000

// What a preparation covers: every project and then the app quits, or one project the human closes
// while Menkar goes on (decision 1.270).
export type PrepScope = 'app' | 'project'

// ---------------------------------------------------------------- the card

export type QuitSystem = 'linux' | 'darwin'

export interface CloseFacts {
  readonly lastWindow: boolean
  // macOS: Cmd+Q, the Dock or logging out asked the app to quit.
  readonly quitNoted: boolean
  readonly system: QuitSystem
}

// On Linux the last window's close quits; on macOS only a noted quit does, whatever the windows.
export function closeEndsApp(close: CloseFacts): boolean {
  return close.system === 'darwin' ? close.quitNoted : close.lastWindow
}

export function prepareOffered(close: CloseFacts, classes: readonly QuitClass[]): boolean {
  return closeEndsApp(close) && classes.some((c) => c.kind === 'in')
}

// The one window that shows a noted quit's card: the most recently focused that is open, else the
// first open.
export function quitCardWindow(
  focusOrder: readonly string[],
  open: readonly string[],
): string | null {
  return focusOrder.find((id) => open.includes(id)) ?? open[0] ?? null
}

// ---------------------------------------------------------------- which projects

// A running session as the preparation reads it. `wakeable`: its pane's agent can be posted to.
export interface QuitSession extends Omit<NudgeSession, 'marked' | 'state'> {
  readonly tab: string
  readonly name: string
  readonly state: ShownState | null
  // The distill skill's name when it maintains a skill, else null.
  readonly distill: string | null
}

export interface QuitProject {
  readonly id: string
  readonly name: string
  readonly on: boolean
  readonly team: WorkerTeam
  readonly withYou: readonly string[]
  // Its sessions that have a tab now.
  readonly sessions: readonly QuitSession[]
}

export type QuitOut = 'notPrepared' | 'notRunning' | 'unreachable'

export type QuitClass =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'out'; readonly reason: QuitOut }
  | { readonly kind: 'nothing' }
  | { readonly kind: 'in' }

// Warm with five minutes left on a 1-hour cache, and over the floor: a renew now saves its rewrite.
function savable(s: QuitSession, floor: number, nowS: number): boolean {
  return (
    s.cache !== null &&
    s.cache.ttl >= NUDGE_MIN_TTL_S &&
    warmFor(s.cache, nowS, NUDGE_MIN_LEFT_S) &&
    floor > 0 &&
    s.tokens !== null &&
    s.tokens >= floor
  )
}

const orchestratorOf = (p: QuitProject): QuitSession | undefined =>
  p.team.orchestrator === null ? undefined : p.sessions.find((s) => s.id === p.team.orchestrator)

// The orchestrator's children it prepares: those the human did not take with them.
const childrenOf = (p: QuitProject): QuitSession[] =>
  p.sessions.filter(
    (s) =>
      p.team.orchestrator !== null &&
      p.team.parents[s.id] === p.team.orchestrator &&
      !p.withYou.includes(s.id),
  )

// Whether a project is asked to prepare, at the preparation's start: nothing warm over the floor
// under its orchestrator means its orchestrator would pay to read the post and save nothing.
export function classifyProject(p: QuitProject, floor: number, nowS: number): QuitClass {
  if (!p.on || p.team.orchestrator === null) return { kind: 'hidden' }
  const orchestrator = orchestratorOf(p)
  if (!orchestrator?.wakeable) return { kind: 'out', reason: 'notRunning' }
  const prepared = [orchestrator, ...childrenOf(p)]
  return prepared.some((s) => savable(s, floor, nowS)) ? { kind: 'in' } : { kind: 'nothing' }
}

export const projectsIn = (
  projects: readonly QuitProject[],
  floor: number,
  nowS: number,
): QuitClass[] => projects.map((p) => classifyProject(p, floor, nowS))

// The consultants Menkar posts itself: only as the cache line could post them now, its window and
// stretch aside and the human's presence ignored. A post to a cold or busy one costs more than it
// saves.
export function consultantsToPost(p: QuitProject, floor: number, nowS: number): QuitSession[] {
  return p.sessions.filter(
    (s) =>
      nudgeProfile(p.team, s.id) === 'consultant' &&
      s.wakeable &&
      (s.state === 'idle' || s.state === 'done') &&
      !p.withYou.includes(s.id) &&
      savable(s, floor, nowS),
  )
}

export interface QuitPost {
  readonly project: string
  readonly session: string
  readonly tab: string
  readonly kind: 'orchestrator' | 'consultant'
  readonly text: string
}

// Every post a preparation sends: each orchestrator of a project in, and the eligible consultants
// of the projects in or with nothing to prepare. Never the orchestrator's children: it decides for
// them. `clock` turns a reading's cache `until`, in Unix seconds, into the clock time the session
// reads its expiry at, "15:05".
export function preparationPosts(
  projects: readonly QuitProject[],
  classes: readonly QuitClass[],
  floor: number,
  nowS: number,
  clock: (atS: number) => string,
  scope: PrepScope = 'app',
): QuitPost[] {
  const posts: QuitPost[] = []
  projects.forEach((p, i) => {
    const cls = classes[i]
    if (cls?.kind !== 'in' && cls?.kind !== 'nothing') return
    const orchestrator = orchestratorOf(p)
    if (cls.kind === 'in' && orchestrator)
      posts.push({
        project: p.id,
        session: orchestrator.id,
        tab: orchestrator.tab,
        kind: 'orchestrator',
        text: quitPostText(scope),
      })
    for (const s of consultantsToPost(p, floor, nowS)) {
      if (s.cache === null || s.tokens === null) continue
      posts.push({
        project: p.id,
        session: s.id,
        tab: s.tab,
        kind: 'consultant',
        text: quitConsultantText(clock(s.cache.until), s.tokens, s.distill, scope),
      })
    }
  })
  return posts
}

// ---------------------------------------------------------------- the watch

export interface WatchedTab {
  readonly tab: string
  readonly name: string
  readonly orchestrator: boolean
}

// What the gate waits on, recomputed at each look from the project's current team: the
// orchestrator's tab, its children's but those with the human, and the consultants Menkar posted,
// kept by tab since a renew changes the session's id and keeps the tab.
export function watchedTabs(p: QuitProject, postedTabs: ReadonlySet<string>): WatchedTab[] {
  const watched: WatchedTab[] = []
  const orchestrator = orchestratorOf(p)
  if (orchestrator)
    watched.push({ tab: orchestrator.tab, name: orchestrator.name, orchestrator: true })
  for (const s of childrenOf(p)) watched.push({ tab: s.tab, name: s.name, orchestrator: false })
  for (const s of p.sessions)
    if (postedTabs.has(s.tab) && !watched.some((w) => w.tab === s.tab))
      watched.push({ tab: s.tab, name: s.name, orchestrator: false })
  return watched
}

export interface RunningTab {
  readonly tab: string
  readonly name: string
  readonly state: ShownState | null
}

// The working sessions the quit will cut without waiting: outside every watch, they hold nothing,
// and the strip names them so the human can cancel.
export function stoppedOutside(
  running: readonly RunningTab[],
  watched: ReadonlySet<string>,
): string[] {
  return running.filter((r) => r.state === 'working' && !watched.has(r.tab)).map((r) => r.name)
}

// The sessions Menkar stops once their project, prepared alone, is ready: the workers whose tab a
// close only hides, which would go on running with no tab.
export const workersToStop = (p: QuitProject): string[] =>
  p.sessions.filter((s) => backgroundable(p.team, p.withYou, s.id)).map((s) => s.id)

// ---------------------------------------------------------------- the gate

export interface TabFacts {
  readonly hasPane: boolean
  // Held from before a renew's hang-up to the end of the fresh pane's start.
  readonly starting: boolean
  readonly shown: ShownState | null
  readonly renewAsked: boolean
  readonly renewing: boolean
  // The session's first prompt was sent and its Stop record not yet seen.
  readonly firstPromptPending: boolean
  // An id the agent has not bound yet.
  readonly provisional: boolean
  // A turn end, shown or Stop, was seen on this pane since it started: an interrupted turn, or a
  // Stop record that never comes, still ends the first turn.
  readonly turnEndedSinceStart: boolean
}

export function tabSettled(f: TabFacts): boolean {
  if (!f.hasPane) return !f.starting
  if (f.shown !== 'idle' && f.shown !== 'done') return false
  if (f.renewAsked || f.renewing || f.starting || f.provisional) return false
  return !f.firstPromptPending || f.turnEndedSinceStart
}

// Mid-renew or mid-start, as the strip says it.
const renewingTab = (f: TabFacts): boolean =>
  f.renewAsked ||
  f.renewing ||
  f.starting ||
  (f.hasPane && f.provisional) ||
  (f.hasPane && f.firstPromptPending && !f.turnEndedSinceStart)

// ---------------------------------------------------------------- each project's line

export interface LookTab extends WatchedTab {
  readonly facts: TabFacts
}

export interface StateInput {
  readonly cls: QuitClass
  readonly orchestratorName: string
  readonly tabs: readonly LookTab[]
  // In: quit_ready was called in this preparation, and a turn end on the orchestrator's tab came
  // after it.
  readonly called: boolean
  readonly endSinceCall: boolean
  // Ready, but not yet for QUIT_SETTLE_MS.
  readonly settling: boolean
  readonly waitedMs: number
}

function named(
  kind: 'blocked' | 'renewing' | 'working',
  tabs: readonly LookTab[],
): QuitLineState | null {
  const sorted = [...tabs.filter((t) => t.orchestrator), ...tabs.filter((t) => !t.orchestrator)]
  const first = sorted[0]
  if (!first) return null
  return { kind, name: first.name, more: sorted.length - QUIT_NAMES_MAX }
}

// The one state a project's line shows: the first that applies, in the order of the strip's table.
export function projectState(input: StateInput): QuitLineState {
  const { cls, tabs } = input
  if (cls.kind === 'hidden' || cls.kind === 'out') {
    const reason = cls.kind === 'out' ? cls.reason : 'notPrepared'
    return reason === 'unreachable'
      ? { kind: 'unreachable', orchestrator: input.orchestratorName }
      : { kind: reason }
  }
  const blocked = named(
    'blocked',
    tabs.filter((t) => t.facts.hasPane && t.facts.shown === 'blocked'),
  )
  if (blocked) return blocked
  if (cls.kind === 'in' && !input.called)
    return { kind: 'waiting', orchestrator: input.orchestratorName, waitedMs: input.waitedMs }
  const renewing = named(
    'renewing',
    tabs.filter((t) => renewingTab(t.facts)),
  )
  if (renewing) return renewing
  // Whatever else keeps a tab unsettled reads as work under way.
  const working = named(
    'working',
    tabs.filter((t) => !tabSettled(t.facts)),
  )
  if (working) return working
  if ((cls.kind === 'in' && !input.endSinceCall) || input.settling) return { kind: 'finishing' }
  return cls.kind === 'nothing' ? { kind: 'nothing' } : { kind: 'ready' }
}

// ---------------------------------------------------------------- the run

export interface QuitStart {
  readonly id: string
  readonly name: string
  readonly cls: QuitClass
  readonly orchestratorName: string
  // The orchestrator's tab at the start: a renew keeps it, another session taking the mark does
  // not.
  readonly orchestratorTab: string | null
}

// A project as it is at one look.
export interface QuitLook {
  readonly id: string
  readonly on: boolean
  readonly orchestrator: string | null
  readonly orchestratorTab: string | null
  readonly orchestratorName: string
  readonly tabs: readonly LookTab[]
}

export interface QuitView {
  readonly lines: readonly QuitLine[]
  // Every project in or with nothing to prepare has stayed ready for QUIT_SETTLE_MS.
  readonly due: boolean
}

export type QuitReadyResult =
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly text: string }

interface RunProject {
  readonly start: QuitStart
  cls: QuitClass
  // The order of the call among the run's events, null before it.
  readyAt: number | null
  // When it turned ready this stretch, on the clock; null while not ready.
  readySince: number | null
}

const counted = (cls: QuitClass) => cls.kind === 'in' || cls.kind === 'nothing'

export class QuitRun {
  private readonly projects = new Map<string, RunProject>()
  // Per tab, the order of its last merged turn end among the run's events.
  private readonly turnEnds = new Map<string, number>()
  private readonly started: number
  private seq = 0
  private active = true
  // The consultants posted, by tab.
  readonly postedTabs = new Set<string>()

  constructor(
    starts: readonly QuitStart[],
    private readonly clock: () => number,
    private readonly scope: PrepScope = 'app',
  ) {
    this.started = clock()
    for (const start of starts)
      this.projects.set(start.id, { start, cls: start.cls, readyAt: null, readySince: null })
  }

  get running(): boolean {
    return this.active
  }

  // A post's outcome: an orchestrator not reached takes its project out; a consultant reached is
  // watched.
  posted(post: QuitPost, delivered: boolean): void {
    if (post.kind === 'consultant') {
      if (delivered) this.postedTabs.add(post.tab)
      return
    }
    const p = this.projects.get(post.project)
    if (p && !delivered) p.cls = { kind: 'out', reason: 'unreachable' }
  }

  // The project's orchestrator ended before the project was ready: it can never call quit_ready.
  orchestratorGone(project: string): void {
    const p = this.projects.get(project)
    if (p && counted(p.cls)) p.cls = { kind: 'out', reason: 'notRunning' }
  }

  // The orchestrators that were reached, by project, for Cancel's post.
  postedProjects(): string[] {
    return [...this.projects.values()].filter((p) => p.cls.kind === 'in').map((p) => p.start.id)
  }

  ready(project: string, isOrchestrator: boolean): QuitReadyResult {
    if (!isOrchestrator) return { ok: false, text: quitReadyRefusals.notOrchestrator }
    const p = this.projects.get(project)
    const asked = p?.cls.kind === 'in' || (this.scope === 'project' && p?.cls.kind === 'nothing')
    if (!this.active || !p || !asked) return { ok: false, text: quitReadyRefusals.notPreparing }
    if (p.readyAt === null) p.readyAt = ++this.seq
    return { ok: true, text: quitReadyAnswer(this.scope) }
  }

  turnEnded(tab: string): void {
    this.turnEnds.set(tab, ++this.seq)
  }

  // Ends the preparation; what was renewed stays renewed. The projects whose orchestrator was
  // reached are returned, to be told.
  cancel(): string[] {
    const told = this.active ? this.postedProjects() : []
    this.active = false
    for (const p of this.projects.values()) {
      p.readyAt = null
      p.readySince = null
    }
    this.turnEnds.clear()
    this.postedTabs.clear()
    return told
  }

  look(looks: readonly QuitLook[]): QuitView {
    const now = this.clock()
    const lines: QuitLine[] = []
    let all = this.active
    let any = false
    for (const p of this.projects.values()) {
      const look = looks.find((l) => l.id === p.start.id)
      this.leaveIfGone(p, look)
      if (p.cls.kind === 'hidden') continue
      const tabs = look?.tabs ?? []
      const orchestratorTab = look?.orchestratorTab ?? p.start.orchestratorTab
      const called = p.readyAt !== null
      const end = orchestratorTab === null ? undefined : this.turnEnds.get(orchestratorTab)
      const endSinceCall = p.readyAt !== null && end !== undefined && end > p.readyAt
      const settled = tabs.every((t) => tabSettled(t.facts))
      const ready = counted(p.cls) && settled && (p.cls.kind === 'nothing' || endSinceCall)
      if (!ready || !this.active) p.readySince = null
      else if (p.readySince === null || now < p.readySince) p.readySince = now
      const settling = p.readySince !== null && now - p.readySince < QUIT_SETTLE_MS
      if (counted(p.cls)) {
        any = true
        if (p.readySince === null || settling) all = false
      }
      lines.push({
        project: p.start.id,
        name: p.start.name,
        state: projectState({
          cls: p.cls,
          orchestratorName: look?.orchestratorName ?? p.start.orchestratorName,
          tabs,
          called,
          endSinceCall,
          settling,
          waitedMs: Math.max(0, now - this.started),
        }),
      })
    }
    return { lines, due: any && all }
  }

  // A project that left the mode, or whose orchestrator mark went to a session in another tab, is
  // out for the rest of the run.
  private leaveIfGone(p: RunProject, look: QuitLook | undefined): void {
    if (!counted(p.cls)) return
    const gone =
      look === undefined ||
      !look.on ||
      look.orchestrator === null ||
      (look.orchestratorTab !== null &&
        p.start.orchestratorTab !== null &&
        look.orchestratorTab !== p.start.orchestratorTab)
    if (gone) p.cls = { kind: 'out', reason: 'notPrepared' }
  }
}

// ---------------------------------------------------------------- the texts

// The heading of quitting.md's section for one project.
export const CLOSING_HEADING = 'When only this project closes'

const thousands = (tokens: number) => `${Math.round(tokens / 1000)}K`

// English: an agent reads them. The frame adds "[Menkar] ", the time and, for the orchestrator, its
// counts.
export function quitPostText(scope: PrepScope = 'app'): string {
  if (scope === 'project')
    return `${QUIT_MARKER} the human wants to close this project for now; Menkar itself keeps running. Get this project's sessions ready as your orchestrator skill's quitting.md says, in "${CLOSING_HEADING}", then call quit_ready, and renew yourself if your context is over the floor with your cache warm. Menkar then tells the human, who closes the tabs.`
  return `${QUIT_MARKER} the human wants to quit Menkar. Get this project's sessions ready as your orchestrator skill's quitting.md says, then call quit_ready, and renew yourself if your context is over the floor with your cache warm. Menkar quits once every orchestrator is ready and none of your sessions is mid-turn, mid-renew or starting.`
}

// `distill` is the distill skill's name for a consultant that maintains a skill, else null.
export function quitConsultantText(
  expires: string,
  tokens: number,
  distill: string | null,
  scope: PrepScope = 'app',
): string {
  const [wants, says] =
    scope === 'project'
      ? ['close this project for now', 'the project is closing']
      : ['quit Menkar', 'Menkar is quitting']
  const renew = distill
    ? `run ${distill}, then renew with a handoff prompt (renew)`
    : 'renew now with a handoff prompt (renew)'
  return `${QUIT_MARKER} the human wants to ${wants}. Your context is ${thousands(tokens)} tokens and your prompt cache expires at about ${expires}. If nothing you hold needs this conversation, ${renew} that says ${says}, so the fresh session waits for the human; otherwise answer "stay".`
}

export function quitCancelText(scope: PrepScope = 'app'): string {
  if (scope === 'project')
    return `${QUIT_MARKER} cancelled; the human is going on with this project. Sessions already renewed stay renewed: tell them to go on.`
  return `${QUIT_MARKER} cancelled; the human is staying. Sessions already renewed stay renewed: tell them to go on.`
}

// The first prompt of a session renewed while Menkar prepares to quit: Menkar heads it, whatever
// the handoff says, since the fresh session starts before the quit and cannot tell whether the
// restart it reads about has happened.
export function quitRenewHeading(scope: PrepScope = 'app'): string {
  if (scope === 'project')
    return `[Menkar] ${QUIT_MARKER} the human is closing this project for now, and this session was renewed while it is prepared. Read the handoff below, if there is one, then end your turn. Do nothing more, whatever the handoff says, until you are told to go on: by the human, by your orchestrator once the human writes again, or by Menkar saying it was cancelled.`
  return `[Menkar] ${QUIT_MARKER} Menkar is quitting, and this session was renewed while it prepares. Read the handoff below, if there is one, then end your turn. Do nothing more, whatever the handoff says about the restart, until you are told to go on: by the human after the restart, by your orchestrator once the human writes again, or by Menkar saying the quit was cancelled.`
}

// Which preparation heads the renew of a session of `project`, null for none: the quit's heads
// every session's. `preparing`: the projects prepared alone that were not ready yet.
export function renewScope(
  project: string | null,
  quitting: boolean,
  preparing: ReadonlySet<string>,
): PrepScope | null {
  if (quitting) return 'app'
  return project !== null && preparing.has(project) ? 'project' : null
}

// `handoff` is the renew's prompt, null without one; unchanged while no preparation runs.
export function renewFirstPrompt(
  handoff: string | null,
  preparing: boolean,
  scope: PrepScope = 'app',
): string | null {
  if (!preparing) return handoff
  const heading = quitRenewHeading(scope)
  return handoff === null || handoff === '' ? heading : `${heading}\n\n${handoff}`
}

export function quitReadyAnswer(scope: PrepScope = 'app'): string {
  if (scope === 'project')
    return "Noted. Menkar tells the human once this project's sessions have ended their turns and finished their renews and starts, and stops your workers then. Renew now if quitting.md says so, then end your turn."
  return "Noted. Menkar quits once this project's sessions have ended their turns and finished their renews and starts. Renew now if quitting.md says so, then end your turn."
}

export const quitReadyRefusals = {
  notOrchestrator: 'Only the orchestrator says its project is ready.',
  notPreparing:
    'Menkar is not preparing to quit or to close this project: that ended, or the human cancelled it. If they cancelled, tell the sessions you renewed to go on.',
} as const
