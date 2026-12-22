// Preparing to quit in main (plan 51): the posts it sends, the stretch mark they set, the facts it
// gathers per tab, the auto-quit with its unsaved question, and Cancel. Main's state is faked.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { ShownState } from '../../src/core/agentstate/shown'
import { now } from '../../src/core/clock'
import type { WakeOutcome } from '../../src/core/orchestration/ask'
import type { NudgeSession } from '../../src/core/orchestration/nudge'
import {
  QUIT_SETTLE_MS,
  type QuitProject,
  type QuitSession,
  quitCancelText,
  quitConsultantText,
  quitPostText,
  quitReadyRefusals,
  type RunningTab,
  type TabFacts,
  workersToStop,
} from '../../src/core/orchestration/quit'
import { CacheNudger, type NudgeDeps } from '../../src/main/nudge'
import { QuitPrep, type QuitPrepDeps, startQuitPrep } from '../../src/main/quit-prep'
import type { ProjectPrepView, QuitPrepView } from '../../src/shared/workspace'

const NOW_MS = 1_800_000_000_000
const NOW_S = NOW_MS / 1000

const session = (id: string, over: Partial<QuitSession> = {}): QuitSession => ({
  id,
  tab: `tab-${id}`,
  name: id.toLowerCase(),
  wakeable: true,
  state: 'idle',
  tokens: 212_000,
  cache: { until: NOW_S + 20 * 60, ttl: 3600 },
  distill: null,
  ...over,
})

const quietFacts: Omit<TabFacts, 'turnEndedSinceStart'> = {
  hasPane: true,
  starting: false,
  shown: 'idle',
  renewAsked: false,
  renewing: false,
  firstPromptPending: false,
  provisional: false,
}

function world() {
  const sessions = [session('O'), session('W'), session('C')]
  const project: QuitProject = {
    id: 'p1',
    name: 'menkar',
    on: true,
    team: { orchestrator: 'O', parents: { W: 'O' }, roles: { C: 'Claude Code' } },
    withYou: [],
    sessions,
  }
  const facts = new Map<string, Omit<TabFacts, 'turnEndedSinceStart'>>()
  const posts: [string, string, boolean][] = []
  const marked: string[] = []
  const shown: (QuitPrepView | null)[] = []
  const outcomes: Record<string, WakeOutcome> = {}
  const state = { unsaved: [] as string[], quitAnswer: true, quits: 0 }
  const ended = new Set<string>()
  const deps: QuitPrepDeps = {
    scope: 'app',
    endedTurn: (pane) => ended.has(pane),
    projects: () => [project],
    running: () => sessions.map((s) => ({ tab: s.tab, name: s.name, state: s.state })),
    facts: (tab) => ({ pane: `pane-${tab}`, facts: facts.get(tab) ?? quietFacts }),
    floor: () => 150_000,
    now,
    clock: () => '15:05',
    wake: async (id, text, counts) => {
      posts.push([id, text, counts])
      return outcomes[id] ?? 'posted'
    },
    posting: () => undefined,
    markStretch: (id) => marked.push(id),
    unsaved: () => state.unsaved,
    quit: async () => {
      state.quits++
      return state.quitAnswer
    },
    show: (view) => shown.push(view),
  }
  const prep = new QuitPrep(deps)
  // As main does: the pane's mark first, then the preparation.
  const turnEnded = (tab: string) => {
    ended.add(`pane-${tab}`)
    prep.turnEnded(tab)
  }
  return { prep, turnEnded, posts, marked, shown, facts, outcomes, state }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_MS)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a preparation in main', () => {
  test('it posts the orchestrator with its counts and the consultant without, and marks each stretch', async () => {
    const w = world()
    await w.prep.start()
    expect(w.posts.map(([id, , counts]) => [id, counts])).toEqual([
      ['O', true],
      ['C', false],
    ])
    expect(w.posts[0]?.[1]).toBe(quitPostText())
    expect(w.marked).toEqual(['O', 'C'])
    expect(w.shown.at(-1)?.lines[0]?.state.kind).toBe('waiting')
  })

  test('the orchestrator ready, its turn ended, the app quits after the settle', async () => {
    const w = world()
    await w.prep.start()
    expect(w.prep.ready('p1', false)).toEqual({
      ok: false,
      text: quitReadyRefusals.notOrchestrator,
    })
    expect(w.prep.ready('p1', true).ok).toBe(true)
    w.turnEnded('tab-O')
    expect(w.state.quits).toBe(0)
    await vi.advanceTimersByTimeAsync(QUIT_SETTLE_MS + 200)
    expect(w.state.quits).toBe(1)
    expect(w.shown.at(-1)).toBeNull()
    expect(w.prep.running).toBe(false)
  })

  test("a first prompt whose Stop record never comes is settled by the pane's turn end", async () => {
    const w = world()
    w.facts.set('tab-W', { ...quietFacts, firstPromptPending: true })
    await w.prep.start()
    w.prep.ready('p1', true)
    w.turnEnded('tab-O')
    await vi.advanceTimersByTimeAsync(QUIT_SETTLE_MS + 200)
    expect(w.state.quits).toBe(0)
    expect(w.shown.at(-1)?.lines[0]?.state.kind).toBe('renewing')
    w.turnEnded('tab-W')
    await vi.advanceTimersByTimeAsync(QUIT_SETTLE_MS + 200)
    expect(w.state.quits).toBe(1)
  })

  test('an edit held at the auto-quit is asked about once; cancelled, the run waits', async () => {
    const w = world()
    w.state.unsaved = ['notes.md']
    w.state.quitAnswer = false
    await w.prep.start()
    w.prep.ready('p1', true)
    w.turnEnded('tab-O')
    await vi.advanceTimersByTimeAsync(QUIT_SETTLE_MS + 200)
    expect(w.state.quits).toBe(1)
    expect(w.shown.some((v) => v?.unsaved === 'notes.md')).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(w.state.quits).toBe(1)
    expect(w.prep.running).toBe(true)
  })

  test('cancel tells the orchestrator reached, and a late ready is refused', async () => {
    const w = world()
    await w.prep.start()
    w.posts.length = 0
    await w.prep.cancel()
    expect(w.posts).toEqual([['O', quitCancelText(), true]])
    expect(w.shown.at(-1)).toBeNull()
    expect(w.prep.ready('p1', true)).toEqual({ ok: false, text: quitReadyRefusals.notPreparing })
  })

  test.each(['no pane', 'no session', 'protocol', 'error'] as const)(
    'an orchestrator not reached (%s) is out, and its cancel is not sent',
    async (outcome) => {
      const w = world()
      w.outcomes.O = outcome
      await w.prep.start()
      expect(w.shown.at(-1)?.lines[0]?.state).toEqual({ kind: 'unreachable', orchestrator: 'o' })
      w.posts.length = 0
      await w.prep.cancel()
      expect(w.posts).toEqual([])
    },
  )
})

// ---------------------------------------------------------------- one project alone (decision 1.270)

// Two projects in the mode, each with an orchestrator, a worker and a consultant to save, one
// preparation each, and the quit's over both.
function twoProjects() {
  const facts = new Map<string, Omit<TabFacts, 'turnEndedSinceStart'>>()
  const ended = new Set<string>()
  const events: string[] = []
  const posts: [string, string][] = []
  const gate: { held: Promise<void> | null } = { held: null }
  const outcomes: Record<string, WakeOutcome> = {}
  const projects = new Map<string, QuitProject>(
    ['1', '2'].map((n) => [
      `p${n}`,
      {
        id: `p${n}`,
        name: `project ${n}`,
        on: true,
        team: {
          orchestrator: `O${n}`,
          parents: { [`W${n}`]: `O${n}` },
          roles: { [`C${n}`]: 'Claude Code' },
        },
        withYou: [],
        sessions: [session(`O${n}`), session(`W${n}`), session(`C${n}`)],
      },
    ]),
  )
  const factsOf = (tab: string) => facts.get(tab) ?? quietFacts
  const running = (of: readonly QuitProject[]): RunningTab[] =>
    of.flatMap((p) =>
      p.sessions
        .filter((x) => factsOf(x.tab).hasPane)
        .map((x) => ({ tab: x.tab, name: x.name, state: factsOf(x.tab).shown })),
    )
  const shared = {
    endedTurn: (pane: string) => ended.has(pane),
    facts: (tab: string) => ({
      pane: factsOf(tab).hasPane ? `pane-${tab}` : null,
      facts: factsOf(tab),
    }),
    floor: () => 150_000,
    now,
    clock: () => '15:05',
    wake: async (id: string, text: string): Promise<WakeOutcome> => {
      posts.push([id, text])
      if (gate.held) await gate.held
      return outcomes[id] ?? 'posted'
    },
    posting: () => undefined,
    markStretch: () => undefined,
  }
  const shown = new Map<string, (ProjectPrepView | null)[]>()
  const preps = new Map<string, QuitPrep>()
  const prepare = (id: string) => {
    const views: (ProjectPrepView | null)[] = []
    shown.set(id, views)
    const own = () => [projects.get(id)].filter((p) => p !== undefined)
    const prep = new QuitPrep({
      ...shared,
      scope: 'project',
      projects: own,
      running: () => running(own()),
      stopWorkers: () => events.push(`stop ${id}`),
      told: () => events.push(`told ${id}`),
      show: (view) => {
        views.push(view)
        if (view === null) preps.delete(id)
      },
    })
    preps.set(id, prep)
    return prep.start()
  }
  const quit = new QuitPrep({
    ...shared,
    scope: 'app',
    projects: () => [...projects.values()],
    running: () => running([...projects.values()]),
    unsaved: () => [],
    quit: async () => {
      events.push('quit')
      return true
    },
    show: () => undefined,
  })
  const turnEnded = (tab: string) => {
    ended.add(`pane-${tab}`)
    for (const p of [quit, ...preps.values()]) p.turnEnded(tab)
  }
  const set = (tab: string, over: Partial<TabFacts>) => {
    facts.set(tab, { ...quietFacts, ...over })
    for (const p of [quit, ...preps.values()]) p.changed()
  }
  const settle = () => vi.advanceTimersByTimeAsync(QUIT_SETTLE_MS + 200)
  const makeReady = async (n: string) => {
    preps.get(`p${n}`)?.ready(`p${n}`, true)
    turnEnded(`tab-O${n}`)
    await settle()
  }
  const last = (id: string) => shown.get(id)?.at(-1)
  return {
    projects,
    preps,
    quit,
    prepare,
    posts,
    events,
    outcomes,
    gate,
    set,
    turnEnded,
    settle,
    makeReady,
    last,
  }
}

const gone = { hasPane: false, shown: null }

describe('one project prepared alone', () => {
  // T1 — Only the sessions of the project prepared are posted, with the words of a project that
  // closes while Menkar goes on.
  test("a one-project preparation posts only that project's sessions", async () => {
    const w = twoProjects()
    await w.prepare('p1')
    expect(w.posts).toEqual([
      ['O1', quitPostText('project')],
      ['C1', quitConsultantText('15:05', 212_000, null, 'project')],
    ])
    expect(w.last('p1')).toMatchObject({
      line: { project: 'p1', state: { kind: 'waiting' } },
      ready: false,
      dismiss: false,
    })
  })

  // T2 and T15 — Ready stops the workers, then tells the human, once, and never quits; the watch
  // goes on, so the line stays true.
  test('ready stops the workers and then tells the human, once, and the line stays true', async () => {
    const w = twoProjects()
    await w.prepare('p1')
    expect(w.preps.get('p1')?.ready('p1', true).ok).toBe(true)
    w.turnEnded('tab-O1')
    expect(w.events).toEqual([])
    await w.settle()
    expect(w.events).toEqual(['stop p1', 'told p1'])
    expect(w.last('p1')).toMatchObject({
      line: { state: { kind: 'ready' } },
      ready: true,
      dismiss: true,
    })
    w.set('tab-W1', { shown: 'working' })
    expect(w.last('p1')).toMatchObject({
      line: { state: { kind: 'working', name: 'w1' } },
      ready: false,
      dismiss: true,
    })
    w.set('tab-W1', {})
    await w.settle()
    expect(w.last('p1')?.ready).toBe(true)
    expect(w.preps.get('p1')?.ready('p1', true).ok).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(w.events).toEqual(['stop p1', 'told p1'])
  })

  test('a project with nothing to prepare is ready once quiet, and its workers are stopped too', async () => {
    const w = twoProjects()
    const p = w.projects.get('p1') as QuitProject
    w.projects.set('p1', { ...p, sessions: p.sessions.map((x) => ({ ...x, cache: null })) })
    await w.prepare('p1')
    expect(w.posts).toEqual([])
    await w.settle()
    expect(w.events).toEqual(['stop p1', 'told p1'])
    expect(w.last('p1')).toMatchObject({ line: { state: { kind: 'nothing' } }, ready: true })
  })

  // T3 — Two projects are prepared independently.
  test('two projects are prepared independently', async () => {
    const w = twoProjects()
    await w.prepare('p1')
    await w.prepare('p2')
    await w.makeReady('1')
    expect(w.events).toEqual(['stop p1', 'told p1'])
    expect(w.last('p2')?.line.state.kind).toBe('waiting')
    w.posts.length = 0
    await w.preps.get('p2')?.dismiss()
    expect(w.posts).toEqual([['O2', quitCancelText('project')]])
    expect(w.last('p2')).toBeNull()
    expect(w.last('p1')?.ready).toBe(true)
  })

  // T4 — A turn that ended before the preparation started counts: a first prompt whose Stop record
  // never comes would otherwise hold the project for ever.
  test('a turn end from before the preparation counts', async () => {
    const w = twoProjects()
    w.turnEnded('tab-W1')
    w.set('tab-W1', { firstPromptPending: true })
    await w.prepare('p1')
    await w.makeReady('1')
    expect(w.events).toEqual(['stop p1', 'told p1'])
  })

  // T5 — Before ready it is Cancel, which tells the orchestrator reached; once ready, or when the
  // project cannot be prepared, it is Dismiss, which posts nothing.
  test('cancel tells the orchestrator reached, dismiss tells nobody', async () => {
    const cancelled = twoProjects()
    await cancelled.prepare('p1')
    cancelled.posts.length = 0
    await cancelled.preps.get('p1')?.dismiss()
    expect(cancelled.posts).toEqual([['O1', quitCancelText('project')]])

    const ready = twoProjects()
    await ready.prepare('p1')
    await ready.makeReady('1')
    ready.posts.length = 0
    await ready.preps.get('p1')?.dismiss()
    expect(ready.posts).toEqual([])
    expect(ready.last('p1')).toBeNull()

    const unreached = twoProjects()
    unreached.outcomes.O1 = 'no pane'
    await unreached.prepare('p1')
    expect(unreached.last('p1')).toMatchObject({
      line: { state: { kind: 'unreachable' } },
      dismiss: true,
    })
    unreached.posts.length = 0
    await unreached.preps.get('p1')?.dismiss()
    expect(unreached.posts).toEqual([])
  })

  // A Cancel, or a quit taking over, while the first post is under way.
  test('a preparation ended while it posts sends no more posts', async () => {
    const w = twoProjects()
    let release = () => {}
    w.gate.held = new Promise<void>((resolve) => {
      release = resolve
    })
    const started = w.prepare('p1')
    w.preps.get('p1')?.end()
    release()
    await started
    expect(w.posts.map(([id]) => id)).toEqual(['O1'])
    expect(w.last('p1')).toBeNull()
  })

  // T6 — The run ends in silence once nothing of the project runs, and says so when only its
  // orchestrator is gone; the gap of a renew ends neither.
  test('the run ends when nothing of the project runs, and a renew is not that', async () => {
    const w = twoProjects()
    await w.prepare('p1')
    w.posts.length = 0
    for (const tab of ['tab-W1', 'tab-C1']) w.set(tab, gone)
    w.set('tab-O1', { ...gone, starting: true })
    expect(w.last('p1')?.line.state.kind).toBe('waiting')
    w.set('tab-O1', gone)
    expect(w.last('p1')).toBeNull()
    expect(w.posts).toEqual([])
    expect(w.events).toEqual([])
  })

  test('an orchestrator gone before ready leaves the run, to be dismissed', async () => {
    const w = twoProjects()
    await w.prepare('p1')
    w.set('tab-O1', { ...gone, starting: true })
    expect(w.last('p1')?.dismiss).toBe(false)
    w.set('tab-O1', gone)
    await w.settle()
    expect(w.last('p1')).toMatchObject({
      line: { state: { kind: 'notRunning' } },
      ready: false,
      dismiss: true,
    })
    expect(w.events).toEqual([])
  })

  test('an orchestrator closed after ready leaves the project ready', async () => {
    const w = twoProjects()
    await w.prepare('p1')
    await w.makeReady('1')
    w.set('tab-O1', gone)
    expect(w.last('p1')).toMatchObject({ line: { state: { kind: 'ready' } }, ready: true })
  })

  test('a project deleted ends its run in silence', async () => {
    const w = twoProjects()
    await w.prepare('p1')
    w.posts.length = 0
    w.projects.delete('p1')
    w.preps.get('p1')?.changed()
    expect(w.last('p1')).toBeNull()
    expect(w.posts).toEqual([])
  })

  // T7 — The quit takes over: every one-project run ends without a cancel post, and the quit's own
  // posts go to every project.
  test("a quit's preparation ends every one-project run without a cancel post", async () => {
    const w = twoProjects()
    await w.prepare('p1')
    await w.prepare('p2')
    w.posts.length = 0
    await startQuitPrep(w.quit, w.preps.values())
    expect(w.preps.size).toBe(0)
    expect(w.posts.map(([id]) => id)).toEqual(['O1', 'C1', 'O2', 'C2'])
    expect(w.posts[0]?.[1]).toBe(quitPostText())
    expect(w.last('p1')).toBeNull()
  })

  // Working sessions outside the watch are named, the project's own only.
  test('a session at work outside the watch is named', async () => {
    const w = twoProjects()
    const p = w.projects.get('p1') as QuitProject
    w.projects.set('p1', { ...p, withYou: ['W1'] })
    await w.prepare('p1')
    w.set('tab-W1', { shown: 'working' })
    w.set('tab-W2', { shown: 'working' })
    expect(w.last('p1')?.working).toEqual(['w1'])
  })

  // T9 — A renew is headed only until the project is first ready.
  test('its renews are headed until it is first ready', async () => {
    const w = twoProjects()
    await w.prepare('p1')
    const prep = w.preps.get('p1')
    expect(prep?.preparing).toBe(true)
    await w.makeReady('1')
    expect(prep?.running).toBe(true)
    expect(prep?.preparing).toBe(false)
  })

  // T15 — Whose process ends when the project is ready: the sessions whose tab a close only hides.
  test('only the workers of the project are stopped', () => {
    const p: QuitProject = {
      id: 'p1',
      name: 'menkar',
      on: true,
      team: {
        orchestrator: 'O',
        parents: { W: 'O', H: 'O', E: 'O', T: 'O', X: 'O2' },
        roles: { E: 'Packaging', C: 'Claude Code' },
        topicSessions: { T: 4 },
      },
      withYou: ['H'],
      sessions: ['O', 'W', 'H', 'E', 'C', 'T', 'X', 'L'].map((id) => session(id)),
    }
    expect(workersToStop(p)).toEqual(['W'])
  })
})

// T17 — A Quit post sets the cache line's stretch mark: the session that answered it is not asked
// again by a cache post in the same idle stretch.
describe("the cache line's stretch", () => {
  test('a session posted a Quit post is not nudged again in that stretch', async () => {
    const until = NOW_S + 7 * 60
    const posts: string[] = []
    const consultant: NudgeSession = {
      id: 'C',
      wakeable: true,
      state: 'idle',
      tokens: 212_000,
      cache: { until, ttl: 3600 },
      marked: false,
    }
    const deps: NudgeDeps = {
      input: () => ({
        away: true,
        floor: 150_000,
        projects: [
          {
            on: true,
            team: { orchestrator: 'O', parents: {}, roles: { C: 'Claude Code' } },
            withYou: [],
            topics: [],
            tasks: [],
            sessions: [consultant],
          },
        ],
      }),
      shown: (): ShownState => 'idle',
      post: async (id) => {
        posts.push(id)
        return 'posted'
      },
      posting: () => undefined,
      stretchNudged: async () => false,
      onlyOwnPosts: async () => true,
      lastTurnRewrote: async () => false,
      variant: () => ({ child: false, distill: null }),
      clock: () => '15:05',
      awayInbox: () => undefined,
      topicNews: () => null,
      consultantNews: () => null,
      newsInbox: () => undefined,
    }
    const nudger = new CacheNudger(deps, () => 150_000)
    nudger.markStretch('C')
    await nudger.tick(NOW_S)
    expect(posts).toEqual([])
    const fresh = new CacheNudger(deps, () => 150_000)
    await fresh.tick(NOW_S)
    expect(posts).toEqual(['C'])
  })
})
