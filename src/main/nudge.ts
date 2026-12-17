import type { ShownState } from '../core/agentstate/shown'
import { CACHE_MARGIN_S } from '../core/context/reading'
import { log } from '../core/log'
import type { WakeOutcome } from '../core/orchestration/ask'
import {
  type AwayAction,
  awayAction,
  awayNudgeText,
  awayToolSentence,
  type ConsultantNews,
  consultantInboxText,
  consultantText,
  type NudgeInput,
  type NudgeSession,
  type NudgeVariant,
  nudgeCandidates,
  nudgeText,
  type TopicSessionNews,
  topicSessionInboxText,
  topicSessionPosted,
  topicSessionText,
} from '../core/orchestration/nudge'

// What the nudge needs from the rest of main; the workspace gives it, a test fakes it.
export interface NudgeDeps {
  // Every mode-on project's sessions with a pane, as they are now; `marked` is filled here.
  input(): NudgeInput
  shown(session: string): ShownState | null
  post(session: string, text: string): Promise<WakeOutcome>
  // The pane is about to be delivered one of Menkar's own posts: its turn end is read as such.
  posting(session: string): void
  // Read from the session's transcript; false when it cannot be.
  stretchNudged(session: string): Promise<boolean>
  onlyOwnPosts(session: string): Promise<boolean>
  lastTurnRewrote(session: string): Promise<boolean | null>
  variant(session: string): NudgeVariant
  // A moment in Unix seconds as the clock time a session reads, "15:05".
  clock(at: number): string
  // The human is away, and this orchestrator was not posted: the inbox line as before.
  awayInbox(session: string): void
  // A topic session's news for its orchestrator, and that orchestrator as the nudge reads it;
  // null when the session is tied to no topic.
  topicNews(
    session: string,
  ): { readonly news: TopicSessionNews; readonly orchestrator: NudgeSession | null } | null
  // A consultant's news for its orchestrator, as `topicNews`; null when it cannot be told.
  consultantNews(
    session: string,
  ): { readonly news: ConsultantNews; readonly orchestrator: NudgeSession | null } | null
  // An inbox line under `key`, in the project of the session it tells of.
  newsInbox(session: string, key: string, text: string): void
}

// The orchestrator a human's going away concerns, and when they went.
export interface AwayTarget {
  readonly session: NudgeSession
  readonly since: number
}

export class CacheNudger {
  // Per session, whether this idle stretch was asked; absent, not known yet.
  private readonly marks = new Map<string, boolean>()
  // The transcript is read once per session per run, the first time it is a candidate.
  private readonly scanned = new Set<string>()
  // Nudged, waiting for the turn the post opened to end, to check it landed warm.
  private readonly checking = new Map<string, number>()
  // The end of the turn that called human_away keeps the mark that call set.
  private readonly keepPastTurnEnd = new Set<string>()
  // Orchestrators working when the human went away: posted, or told by inbox, at their turn end.
  private readonly awayPending = new Map<string, number>()
  private running = false

  constructor(
    private readonly deps: NudgeDeps,
    private readonly floor: () => number,
  ) {}

  // One look over every candidate: a candidate never looked at is read from its transcript first,
  // and its pane's state is read again right before posting.
  async tick(now: number): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      const input = this.deps.input()
      for (const due of nudgeCandidates(input, now)) {
        if (this.marks.get(due.session) === true) continue
        if (!this.scanned.has(due.session)) {
          this.scanned.add(due.session)
          if (await this.deps.stretchNudged(due.session)) {
            this.marks.set(due.session, true)
            continue
          }
        }
        const session = input.projects[due.project]?.sessions.find((s) => s.id === due.session)
        if (!session?.cache || session.tokens === null) continue
        if (due.reported) {
          await this.report(session, now)
          continue
        }
        if ((await this.nudge(session, now)) && due.profile === 'topic')
          await this.tellOrchestrator(session, now)
      }
    } finally {
      this.running = false
    }
  }

  // Whether it was tried: a pane that turned busy since the look is left for a later tick.
  private async nudge(session: NudgeSession, now: number): Promise<boolean> {
    const state = this.deps.shown(session.id)
    if (state !== 'idle' && state !== 'done') return false
    if (!session.cache || session.tokens === null) return false
    // Whatever the outcome: a post that failed is not tried again in this stretch.
    this.marks.set(session.id, true)
    const text = nudgeText(
      this.deps.clock(session.cache.until + CACHE_MARGIN_S),
      session.tokens,
      this.deps.variant(session.id),
    )
    this.deps.posting(session.id)
    // The reading's `until` has the margin off; the post names Claude Code's own expiry.
    const outcome = await this.deps.post(session.id, text)
    if (outcome === 'posted') {
      this.checking.set(session.id, session.tokens)
      log.info('an idle session was asked about its cache', { session: session.id, at: now })
    } else log.warn('a cache nudge was not delivered', { session: session.id, outcome })
    return true
  }

  // A consultant in its window while the human is here: not asked, its orchestrator is told, once
  // in the consultant's stretch.
  private async report(session: NudgeSession, now: number): Promise<void> {
    const state = this.deps.shown(session.id)
    if (state !== 'idle' && state !== 'done') return
    this.marks.set(session.id, true)
    const found = this.deps.consultantNews(session.id)
    if (!found) return
    const { news, orchestrator } = found
    await this.tell(session, orchestrator, now, {
      post: (expires) => consultantText(news, expires),
      key: `consultant:${news.name}`,
      inbox: consultantInboxText(news),
    })
    log.info("a consultant's cache was reported to its orchestrator", {
      session: session.id,
      at: now,
    })
  }

  // A topic session was nudged: its orchestrator is told.
  private async tellOrchestrator(session: NudgeSession, now: number): Promise<void> {
    const found = this.deps.topicNews(session.id)
    if (!found) return
    const { news, orchestrator } = found
    await this.tell(session, orchestrator, now, {
      post: (expires) => topicSessionText(news, expires),
      key: `topic-session:${news.name}`,
      inbox: topicSessionInboxText(news),
    })
  }

  // The orchestrator is posted when idle and warm, else told by its inbox. The post is Menkar's
  // own and sets no mark of the orchestrator's.
  private async tell(
    session: NudgeSession,
    orchestrator: NudgeSession | null,
    now: number,
    texts: {
      readonly post: (expires: string) => string
      readonly key: string
      readonly inbox: string
    },
  ): Promise<void> {
    if (
      orchestrator &&
      session.cache &&
      topicSessionPosted(orchestrator, now) &&
      topicSessionPosted(
        { ...orchestrator, state: this.deps.shown(orchestrator.id) ?? 'working' },
        now,
      )
    ) {
      this.deps.posting(orchestrator.id)
      const text = texts.post(this.deps.clock(session.cache.until + CACHE_MARGIN_S))
      if ((await this.deps.post(orchestrator.id, text)) === 'posted') return
      log.warn('a post to the orchestrator was not delivered; the inbox tells it', {
        session: session.id,
      })
    }
    this.deps.newsInbox(session.id, texts.key, texts.inbox)
  }

  // A turn of the session ended. A stretch ends at a turn someone other than Menkar opened, but
  // the one that called human_away.
  async turnEnded(session: string, now: number): Promise<void> {
    const tokens = this.checking.get(session)
    if (tokens !== undefined) {
      this.checking.delete(session)
      const rewrote = await this.deps.lastTurnRewrote(session).catch((error: unknown) => {
        log.warn('a nudged turn could not be read', { session, error })
        return null
      })
      if (rewrote === true) log.warn('a cache nudge arrived cold', { session, tokens })
    }
    if (this.marks.get(session) === true) {
      const own = await this.deps.onlyOwnPosts(session).catch((error: unknown) => {
        log.warn('a turn could not be read; its stretch ends', { session, error })
        return false
      })
      if (!own) {
        if (this.keepPastTurnEnd.delete(session)) return
        this.marks.set(session, false)
      }
    } else if (this.marks.has(session)) this.marks.set(session, false)
    const since = this.awayPending.get(session)
    if (since !== undefined) {
      this.awayPending.delete(session)
      await this.awayTo(session, since, now)
    }
  }

  // The human went away: each orchestrator warm over the floor is posted instead of told by inbox.
  async away(targets: readonly AwayTarget[], now: number): Promise<void> {
    for (const target of targets) {
      const action = awayAction(target.session, this.floor(), now)
      if (action === 'wait') this.awayPending.set(target.session.id, target.since)
      else await this.act(target.session, action, target.since)
    }
  }

  // The human is back: an orchestrator still working since they left is told by the inbox, which
  // the return then updates.
  back(): void {
    for (const session of this.awayPending.keys()) this.deps.awayInbox(session)
    this.awayPending.clear()
  }

  // The orchestrator's turn ended while the human is away: posted if it still qualifies.
  private async awayTo(session: string, since: number, now: number): Promise<void> {
    const target = this.deps
      .input()
      .projects.flatMap((p) => p.sessions)
      .find((s) => s.id === session)
    if (!target) {
      this.deps.awayInbox(session)
      return
    }
    const action = awayAction(target, this.floor(), now)
    await this.act(target, action === 'wait' ? 'inbox' : action, since)
  }

  private async act(session: NudgeSession, action: AwayAction, since: number): Promise<void> {
    if (action !== 'post' || session.tokens === null) {
      this.deps.awayInbox(session.id)
      return
    }
    this.marks.set(session.id, true)
    this.deps.posting(session.id)
    const outcome = await this.deps.post(
      session.id,
      awayNudgeText(this.deps.clock(since), session.tokens),
    )
    if (outcome === 'posted') this.checking.set(session.id, session.tokens)
    else {
      log.warn('the away post was not delivered; the inbox tells it', {
        session: session.id,
        outcome,
      })
      this.deps.awayInbox(session.id)
    }
  }

  // human_away called by an orchestrator: the sentence its reply carries, or null. The call sets
  // the mark, kept past the end of the turn that called it.
  awayTool(session: NudgeSession, now: number): string | null {
    const action = awayAction({ ...session, state: 'idle' }, this.floor(), now)
    if (action !== 'post' || session.tokens === null) return null
    this.marks.set(session.id, true)
    this.keepPastTurnEnd.add(session.id)
    return awayToolSentence(session.tokens)
  }

  // Another of Menkar's posts asked this stretch already: no cache post follows it.
  markStretch(session: string): void {
    this.marks.set(session, true)
  }

  forget(session: string): void {
    this.marks.delete(session)
    this.scanned.delete(session)
    this.checking.delete(session)
    this.keepPastTurnEnd.delete(session)
    this.awayPending.delete(session)
  }
}
