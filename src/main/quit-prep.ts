import { CACHE_MARGIN_S } from '../core/context/reading'
import { log } from '../core/log'
import type { WakeOutcome } from '../core/orchestration/ask'
import {
  type LookTab,
  preparationPosts,
  projectsIn,
  QUIT_SETTLE_MS,
  QUIT_TICK_MS,
  type QuitLook,
  type QuitProject,
  QuitRun,
  type QuitStart,
  quitCancelText,
  quitReadyRefusals,
  type RunningTab,
  stoppedOutside,
  type TabFacts,
  watchedTabs,
} from '../core/orchestration/quit'
import type { QuitPrepView } from '../shared/workspace'

// What the preparation needs from the rest of main; the workspace gives it, a test fakes it.
export interface QuitPrepDeps {
  // Every project, its sessions that have a tab now.
  projects(): QuitProject[]
  // Every agent session with a pane, in any project or none.
  running(): RunningTab[]
  // A tab's facts as main holds them now, with the pane it has; the turn end since the pane
  // started is the preparation's to say.
  facts(tab: string): {
    readonly pane: string | null
    readonly facts: Omit<TabFacts, 'turnEndedSinceStart'>
  }
  floor(): number
  // In milliseconds.
  now(): number
  // A moment in Unix seconds as the clock time a session reads, "15:05".
  clock(atS: number): string
  // Directly, alone, with the orchestrator's counts when `counts`.
  wake(session: string, text: string, counts: boolean): Promise<WakeOutcome>
  // The pane is about to be delivered one of Menkar's own posts.
  posting(session: string): void
  // The cache line's stretch mark: a session that answered a Quit post is not asked again.
  markStretch(session: string): void
  // Every window's edited files, by name.
  unsaved(): string[]
  // Quits as Quit now does; false when the human cancelled the unsaved question.
  quit(): Promise<boolean>
  // The strip's content changed; null when no preparation runs.
  show(view: QuitPrepView | null): void
}

export class QuitPrep {
  private run: QuitRun | null = null
  // Panes that ended a turn since they started; a pane's first prompt is then not pending, even
  // when the agent's Stop record never comes.
  private readonly ended = new Set<string>()
  private ticker: ReturnType<typeof setInterval> | null = null
  private settle: ReturnType<typeof setTimeout> | null = null
  private unsavedFile: string | null = null
  // The auto-quit's unsaved question was cancelled: only Quit now or Cancel ends the run.
  private held = false
  private lastView: QuitPrepView = { lines: [], stopped: [], unsaved: null }
  private quitting = false

  constructor(private readonly deps: QuitPrepDeps) {}

  get running(): boolean {
    return this.run?.running === true
  }

  // Prepare and quit: a second one while one runs is ignored.
  async start(): Promise<void> {
    if (this.running) return
    const projects = this.deps.projects()
    const floor = this.deps.floor()
    const nowS = this.deps.now() / 1000
    const classes = projectsIn(projects, floor, nowS)
    const starts: QuitStart[] = projects.map((p, i) => {
      const orchestrator = p.sessions.find((s) => s.id === p.team.orchestrator)
      return {
        id: p.id,
        name: p.name,
        cls: classes[i] ?? { kind: 'hidden' },
        orchestratorName: orchestrator?.name ?? '',
        orchestratorTab: orchestrator?.tab ?? null,
      }
    })
    const run = new QuitRun(starts, () => this.deps.now())
    this.run = run
    this.unsavedFile = null
    this.held = false
    this.quitting = false
    this.ticker = setInterval(() => this.look(), QUIT_TICK_MS)
    this.ticker.unref?.()
    // The reading's `until` has the margin off; the post names Claude Code's own expiry.
    const posts = preparationPosts(projects, classes, floor, nowS, (at) =>
      this.deps.clock(at + CACHE_MARGIN_S),
    )
    for (const post of posts) {
      this.deps.posting(post.session)
      this.deps.markStretch(post.session)
      const outcome = await this.deps
        .wake(post.session, post.text, post.kind === 'orchestrator')
        .catch((error: unknown) => {
          log.warn('a quit post failed', { session: post.session, error })
          return 'error' as const
        })
      if (outcome !== 'posted')
        log.warn('a quit post was not delivered', { session: post.session, outcome })
      if (this.run === run) run.posted(post, outcome === 'posted')
    }
    log.info('a preparation to quit started', { posts: posts.length })
    this.look()
  }

  // The strip's Cancel, or Restart now: nothing renewed is undone; each orchestrator reached is
  // told, and an undelivered word is dropped, never left in an inbox for a later preparation.
  async cancel(): Promise<void> {
    const run = this.run
    if (!run?.running) return
    const told = run.cancel()
    this.stop()
    this.deps.show(null)
    const projects = this.deps.projects()
    for (const id of told) {
      const orchestrator = projects.find((p) => p.id === id)?.team.orchestrator
      if (!orchestrator) continue
      this.deps.posting(orchestrator)
      const outcome = await this.deps
        .wake(orchestrator, quitCancelText(), true)
        .catch(() => 'error' as const)
      if (outcome !== 'posted')
        log.warn('the cancel of a preparation was not delivered', {
          session: orchestrator,
          outcome,
        })
    }
    log.info('a preparation to quit was cancelled')
  }

  // Quit now, or the quit the preparation ends in: nothing more to watch.
  end(): void {
    this.run?.cancel()
    this.stop()
    this.deps.show(null)
  }

  ready(project: string, isOrchestrator: boolean): { ok: boolean; text: string } {
    if (!isOrchestrator) return { ok: false, text: quitReadyRefusals.notOrchestrator }
    if (!this.run) return { ok: false, text: quitReadyRefusals.notPreparing }
    const answer = this.run.ready(project, true)
    if (answer.ok) log.info('an orchestrator said its project is ready to quit', { project })
    this.look()
    return answer
  }

  // A merged turn end, shown or Stop, on a pane in a tab.
  turnEnded(pane: string, tab: string | null): void {
    this.ended.add(pane)
    if (tab !== null) this.run?.turnEnded(tab)
    this.changed()
  }

  forgetPane(pane: string): void {
    this.ended.delete(pane)
  }

  // A shown state, a renew or a start changed.
  changed(): void {
    if (this.running) this.look()
  }

  private stop(): void {
    if (this.ticker) clearInterval(this.ticker)
    if (this.settle) clearTimeout(this.settle)
    this.ticker = null
    this.settle = null
  }

  private look(): void {
    const run = this.run
    if (!run?.running || this.quitting) return
    const projects = this.deps.projects()
    const looks: QuitLook[] = projects.map((p) => {
      const orchestrator = p.sessions.find((s) => s.id === p.team.orchestrator)
      const tabs: LookTab[] = watchedTabs(p, run.postedTabs).map((w) => {
        const { pane, facts } = this.deps.facts(w.tab)
        return {
          ...w,
          facts: { ...facts, turnEndedSinceStart: pane !== null && this.ended.has(pane) },
        }
      })
      return {
        id: p.id,
        on: p.on,
        orchestrator: p.team.orchestrator,
        orchestratorTab: orchestrator?.tab ?? null,
        orchestratorName: orchestrator?.name ?? '',
        tabs,
      }
    })
    const view = run.look(looks)
    const watched = new Set(looks.flatMap((l) => l.tabs.map((t) => t.tab)))
    this.lastView = {
      lines: view.lines,
      stopped: stoppedOutside(this.deps.running(), watched),
      unsaved: this.unsavedFile,
    }
    this.deps.show(this.lastView)
    if (view.due) {
      void this.quitWhenDue()
      return
    }
    // Inside the settle no fact changes by itself: look again once it has passed.
    const quiet = view.lines.every((l) =>
      ['finishing', 'nothing', 'ready', 'notPrepared', 'notRunning', 'unreachable'].includes(
        l.state.kind,
      ),
    )
    if (quiet && !this.settle)
      this.settle = setTimeout(() => {
        this.settle = null
        this.look()
      }, QUIT_SETTLE_MS + 100)
  }

  // Ready: quits, asking first about edited files. Their question cancelled, it waits for Quit now
  // or Cancel.
  private async quitWhenDue(): Promise<void> {
    if (this.held || this.quitting) return
    this.unsavedFile = this.deps.unsaved()[0] ?? null
    this.quitting = true
    if (this.unsavedFile !== null) this.deps.show({ ...this.lastView, unsaved: this.unsavedFile })
    const quit = await this.deps.quit()
    this.quitting = false
    if (quit) {
      this.end()
      return
    }
    this.held = true
    log.info('the auto-quit waits: unsaved edits were kept')
    this.look()
  }
}
