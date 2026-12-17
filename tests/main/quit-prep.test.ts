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
  quitPostText,
  quitReadyRefusals,
  type TabFacts,
} from '../../src/core/orchestration/quit'
import { CacheNudger, type NudgeDeps } from '../../src/main/nudge'
import { QuitPrep, type QuitPrepDeps } from '../../src/main/quit-prep'
import type { QuitPrepView } from '../../src/shared/workspace'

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
  const deps: QuitPrepDeps = {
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
  return { prep: new QuitPrep(deps), posts, marked, shown, facts, outcomes, state }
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
    w.prep.turnEnded('pane-tab-O', 'tab-O')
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
    w.prep.turnEnded('pane-tab-O', 'tab-O')
    await vi.advanceTimersByTimeAsync(QUIT_SETTLE_MS + 200)
    expect(w.state.quits).toBe(0)
    expect(w.shown.at(-1)?.lines[0]?.state.kind).toBe('renewing')
    w.prep.turnEnded('pane-tab-W', 'tab-W')
    await vi.advanceTimersByTimeAsync(QUIT_SETTLE_MS + 200)
    expect(w.state.quits).toBe(1)
  })

  test('an edit held at the auto-quit is asked about once; cancelled, the run waits', async () => {
    const w = world()
    w.state.unsaved = ['notes.md']
    w.state.quitAnswer = false
    await w.prep.start()
    w.prep.ready('p1', true)
    w.prep.turnEnded('pane-tab-O', 'tab-O')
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
