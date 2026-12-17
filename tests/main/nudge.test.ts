// The cache nudge's tick in main (plan 50): the stretch's marks, the re-check before posting, the
// self-check after a nudged turn, the away post and human_away's sentence. The posts are faked.
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { ShownState } from '../../src/core/agentstate/shown'
import { log } from '../../src/core/log'
import type { NudgeSession } from '../../src/core/orchestration/nudge'
import { CacheNudger, type NudgeDeps } from '../../src/main/nudge'

const UNTIL = 1_800_000_000
const IN_WINDOW = UNTIL - 600
const TEAM = { orchestrator: 'O', parents: { E: 'O' }, roles: { E: 'Packaging' } }

const TOPIC_TEAM = { orchestrator: 'O', parents: { E: 'O' }, roles: {}, topicSessions: { E: 4 } }
// E a consultant: a role, and no parent.
const CONSULTANT_TEAM = { orchestrator: 'O', parents: {}, roles: { E: 'Claude Code' } }

function world(
  over: Partial<NudgeSession> = {},
  opts: { readonly topic?: boolean; readonly consultant?: boolean; readonly away?: boolean } = {},
) {
  const state: Record<string, ShownState> = { E: 'idle', O: 'idle' }
  const sessions: Record<string, NudgeSession> = {
    E: {
      id: 'E',
      wakeable: true,
      state: 'idle',
      tokens: 212_000,
      cache: { until: UNTIL, ttl: 3600 },
      marked: false,
      ...over,
    },
    O: {
      id: 'O',
      wakeable: true,
      state: 'idle',
      tokens: 212_000,
      cache: { until: UNTIL, ttl: 3600 },
      marked: false,
    },
  }
  const posts: [string, string][] = []
  const inbox: string[] = []
  const topicLines: [string, string][] = []
  const flags: string[] = []
  const reads = { nudged: false, own: true, rewrote: false as boolean | null }
  let outcome: 'posted' | 'no session' = 'posted'
  // Called between the pure check and the post: the human may type in that moment.
  let beforeShown: (() => void) | null = null
  const deps: NudgeDeps = {
    input: () => ({
      away: opts.away === true,
      floor: 150_000,
      projects: [
        {
          on: true,
          team: opts.topic ? TOPIC_TEAM : opts.consultant ? CONSULTANT_TEAM : TEAM,
          withYou: [],
          topics: [],
          tasks: [],
          sessions: Object.values(sessions).map((s) => ({ ...s, state: state[s.id] ?? 'idle' })),
        },
      ],
    }),
    shown: (id) => {
      beforeShown?.()
      return state[id] ?? null
    },
    post: async (id, text) => {
      posts.push([id, text])
      return outcome
    },
    posting: (id) => flags.push(id),
    stretchNudged: async () => reads.nudged,
    onlyOwnPosts: async () => reads.own,
    lastTurnRewrote: async () => reads.rewrote,
    variant: () => ({ child: true, distill: null }),
    clock: (at) => new Date(at * 1000).toISOString().slice(11, 16),
    awayInbox: (id) => inbox.push(id),
    topicNews: (id) =>
      id === 'E'
        ? {
            news: {
              name: 'notes',
              topic: 4,
              title: 'Release notes',
              closed: false,
              tokens: 212_000,
            },
            orchestrator: { ...(sessions.O as NudgeSession), state: state.O ?? 'idle' },
          }
        : null,
    consultantNews: (id) =>
      id === 'E'
        ? {
            news: { name: 'probe', tokens: 212_000 },
            orchestrator: { ...(sessions.O as NudgeSession), state: state.O ?? 'idle' },
          }
        : null,
    newsInbox: (_id, key, text) => topicLines.push([key, text]),
  }
  const nudger = new CacheNudger(deps, () => 150_000)
  return {
    nudger,
    posts,
    inbox,
    topicLines,
    flags,
    reads,
    state,
    sessions,
    fail: () => {
      outcome = 'no session'
    },
    onShown: (fn: () => void) => {
      beforeShown = fn
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the tick', () => {
  test('one post starting with Cache:, then none in the same stretch', async () => {
    const w = world()
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts.map(([id]) => id)).toEqual(['E'])
    expect(w.posts[0]?.[1].startsWith('Cache: your prompt cache expires at about ')).toBe(true)
    expect(w.flags).toEqual(['E'])
    await w.nudger.tick(IN_WINDOW + 30)
    expect(w.posts).toHaveLength(1)
  })

  test('the time named is the expiry, without the margin', async () => {
    const w = world()
    await w.nudger.tick(IN_WINDOW)
    const expiry = new Date((UNTIL + 60) * 1000).toISOString().slice(11, 16)
    expect(w.posts[0]?.[1]).toContain(`expires at about ${expiry};`)
  })

  test('the state turns working between the check and the post → no post, no mark', async () => {
    const w = world()
    w.onShown(() => {
      w.state.E = 'working'
    })
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts).toEqual([])
    w.state.E = 'idle'
    w.onShown(() => {})
    await w.nudger.tick(IN_WINDOW + 30)
    expect(w.posts.map(([id]) => id)).toEqual(['E'])
  })

  test('a failed post sets the mark: not tried again in the stretch', async () => {
    const w = world()
    w.fail()
    await w.nudger.tick(IN_WINDOW)
    await w.nudger.tick(IN_WINDOW + 30)
    expect(w.posts).toHaveLength(1)
  })

  test('a stretch the transcript says was nudged is not nudged again after a restart', async () => {
    const w = world()
    w.reads.nudged = true
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts).toEqual([])
  })

  test('the transcript is read once per run, not at every tick', async () => {
    const w = world()
    const read = vi.fn(async () => false)
    const nudger = new CacheNudger(
      { ...(w.nudger as unknown as { deps: NudgeDeps }).deps, stretchNudged: read },
      () => 150_000,
    )
    await nudger.tick(IN_WINDOW)
    await nudger.turnEnded('E', IN_WINDOW + 10)
    w.reads.own = false
    await nudger.turnEnded('E', IN_WINDOW + 20)
    await nudger.tick(IN_WINDOW + 30)
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('the stretch', () => {
  test('a turn end only own posts opened keeps the mark; a human turn end clears it', async () => {
    const w = world()
    await w.nudger.tick(IN_WINDOW)
    w.reads.own = true
    await w.nudger.turnEnded('E', IN_WINDOW + 10)
    await w.nudger.tick(IN_WINDOW + 30)
    expect(w.posts).toHaveLength(1)
    w.reads.own = false
    await w.nudger.turnEnded('E', IN_WINDOW + 40)
    await w.nudger.tick(IN_WINDOW + 60)
    expect(w.posts).toHaveLength(2)
  })
})

describe('the self-check', () => {
  test('a nudged turn whose first request rewrote the prompt → one warning with session and tokens', async () => {
    const warn = vi.spyOn(log, 'warn')
    const w = world()
    w.reads.rewrote = true
    await w.nudger.tick(IN_WINDOW)
    await w.nudger.turnEnded('E', IN_WINDOW + 10)
    await w.nudger.turnEnded('E', IN_WINDOW + 20)
    const cold = warn.mock.calls.filter(([message]) => message === 'a cache nudge arrived cold')
    expect(cold).toEqual([['a cache nudge arrived cold', { session: 'E', tokens: 212_000 }]])
  })

  test('a read → no warning', async () => {
    const warn = vi.spyOn(log, 'warn')
    const w = world()
    w.reads.rewrote = false
    await w.nudger.tick(IN_WINDOW)
    await w.nudger.turnEnded('E', IN_WINDOW + 10)
    expect(warn.mock.calls.some(([m]) => m === 'a cache nudge arrived cold')).toBe(false)
  })
})

describe('the away post', () => {
  const NOW = UNTIL - 40 * 60
  const SINCE = NOW
  test('warm at 212K with 40 minutes left → one direct post starting Cache:, no inbox line', async () => {
    const w = world()
    await w.nudger.away([{ session: w.sessions.O as NudgeSession, since: SINCE }], NOW)
    expect(w.posts.map(([id, text]) => [id, text.slice(0, 27)])).toEqual([
      ['O', 'Cache: the human is away si'],
    ])
    expect(w.inbox).toEqual([])
  })

  test('it counts as the stretch’s nudge: no 10-minute nudge follows', async () => {
    const w = world()
    await w.nudger.away([{ session: w.sessions.O as NudgeSession, since: SINCE }], NOW)
    await w.nudger.turnEnded('O', NOW + 10)
    expect(w.posts).toHaveLength(1)
  })

  test.each<[string, Partial<NudgeSession>, number]>([
    ['4 minutes left', {}, UNTIL - 240],
    ['cold', { cache: null }, NOW],
    ['warm at 90K', { tokens: 90_000 }, NOW],
  ])('%s → the inbox line, no post', async (_name, over, now) => {
    const w = world()
    const session = { ...(w.sessions.O as NudgeSession), ...over }
    await w.nudger.away([{ session, since: SINCE }], now)
    expect(w.posts).toEqual([])
    expect(w.inbox).toEqual(['O'])
  })

  test('working → posted at its turn end while still away', async () => {
    const w = world()
    const session = { ...(w.sessions.O as NudgeSession), state: 'working' as const }
    await w.nudger.away([{ session, since: SINCE }], NOW)
    expect(w.posts).toEqual([])
    await w.nudger.turnEnded('O', NOW + 60)
    expect(w.posts.map(([id]) => id)).toEqual(['O'])
    expect(w.inbox).toEqual([])
  })

  test('working, and the human back first → the inbox line, no post', async () => {
    const w = world()
    const session = { ...(w.sessions.O as NudgeSession), state: 'working' as const }
    await w.nudger.away([{ session, since: SINCE }], NOW)
    w.nudger.back()
    await w.nudger.turnEnded('O', NOW + 60)
    expect(w.posts).toEqual([])
    expect(w.inbox).toEqual(['O'])
  })

  test('undelivered → the inbox line', async () => {
    const w = world()
    w.fail()
    await w.nudger.away([{ session: w.sessions.O as NudgeSession, since: SINCE }], NOW)
    expect(w.inbox).toEqual(['O'])
  })
})

describe('human_away', () => {
  const NOW = UNTIL - 40 * 60
  test('warm at 212K → the reply carries the sentence; the mark survives that turn’s end', async () => {
    const w = world()
    const caller = { ...(w.sessions.O as NudgeSession), state: 'working' as const }
    expect(w.nudger.awayTool(caller, NOW)).toBe(
      'Your context is 212K tokens. If nothing you hold needs this conversation, renew now with a handoff prompt (renew); otherwise answer "stay".',
    )
    w.reads.own = false
    await w.nudger.turnEnded('O', NOW + 5)
    const away = w.nudger as unknown as { marks: Map<string, boolean> }
    expect(away.marks.get('O')).toBe(true)
    await w.nudger.turnEnded('O', NOW + 50)
    expect(away.marks.get('O')).toBe(false)
  })

  test('at 90K → no sentence, no mark', () => {
    const w = world()
    const caller = { ...(w.sessions.O as NudgeSession), tokens: 90_000 }
    expect(w.nudger.awayTool(caller, NOW)).toBeNull()
  })
})

describe("a topic session's nudge tells the orchestrator", () => {
  test('orchestrator idle and warm → the session nudged, then one direct post starting Topic session:', async () => {
    const w = world({}, { topic: true })
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts.map(([id]) => id)).toEqual(['E', 'O'])
    const expiry = new Date((UNTIL + 60) * 1000).toISOString().slice(11, 16)
    expect(w.posts[1]?.[1]).toBe(
      `Topic session: notes (topic 4: Release notes, open) has 212K tokens and its cache expires at about ${expiry}: close the topic or park the session, unless it is still needed.`,
    )
    expect(w.flags).toEqual(['E', 'O'])
    expect(w.topicLines).toEqual([])
  })

  test.each<[string, Partial<NudgeSession>, ShownState]>([
    ['cold', { cache: null }, 'idle'],
    ['inside its last 5 minutes', { cache: { until: IN_WINDOW + 200, ttl: 3600 } }, 'idle'],
    ['working', {}, 'working'],
    ['blocked', {}, 'blocked'],
  ])('orchestrator %s → the inbox line without the time, no post to it', async (_n, over, st) => {
    const w = world({}, { topic: true })
    Object.assign(w.sessions.O as NudgeSession, over)
    w.state.O = st
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts.map(([id]) => id)).toEqual(['E'])
    expect(w.topicLines).toEqual([
      [
        'topic-session:notes',
        'notes (topic 4) was idle with 212K tokens: close the topic or park it.',
      ],
    ])
  })

  test('the post undelivered → the inbox line', async () => {
    const w = world({}, { topic: true })
    w.fail()
    await w.nudger.tick(IN_WINDOW)
    expect(w.topicLines).toHaveLength(1)
  })

  test("the post sets no mark of the orchestrator's", async () => {
    const w = world({}, { topic: true })
    await w.nudger.tick(IN_WINDOW)
    const marks = (w.nudger as unknown as { marks: Map<string, boolean> }).marks
    expect(marks.has('O')).toBe(false)
  })

  test('an expert nudged tells the orchestrator nothing', async () => {
    const w = world()
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts.map(([id]) => id)).toEqual(['E'])
    expect(w.topicLines).toEqual([])
  })
})

// Decision 1.267.
describe("a consultant's cache, the human here, is reported to the orchestrator", () => {
  const expiry = new Date((UNTIL + 60) * 1000).toISOString().slice(11, 16)

  test('orchestrator idle and warm → one post to it starting Consultant:, none to the consultant', async () => {
    const w = world({}, { consultant: true })
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts).toEqual([
      [
        'O',
        `Consultant: probe has 212K tokens and its cache expires at about ${expiry}; it was not asked, the human is here. Decide whether it renews (tell it to call renew), or raise a topic for the human.`,
      ],
    ])
    expect(w.flags).toEqual(['O'])
    expect(w.topicLines).toEqual([])
  })

  test.each<[string, Partial<NudgeSession>, ShownState]>([
    ['cold', { cache: null }, 'idle'],
    ['working', {}, 'working'],
  ])('orchestrator %s → the inbox line, no post', async (_n, over, st) => {
    const w = world({}, { consultant: true })
    Object.assign(w.sessions.O as NudgeSession, over)
    w.state.O = st
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts).toEqual([])
    expect(w.topicLines).toEqual([
      [
        'consultant:probe',
        'probe (consultant) was idle with 212K tokens: decide whether it renews, or raise a topic for the human.',
      ],
    ])
  })

  test('the post undelivered → the inbox line', async () => {
    const w = world({}, { consultant: true })
    w.fail()
    await w.nudger.tick(IN_WINDOW)
    expect(w.topicLines).toHaveLength(1)
  })

  test('once per stretch: told again only after a turn the human opened', async () => {
    const w = world({}, { consultant: true })
    await w.nudger.tick(IN_WINDOW)
    await w.nudger.tick(IN_WINDOW + 30)
    expect(w.posts).toHaveLength(1)
    w.reads.own = false
    await w.nudger.turnEnded('E', IN_WINDOW + 40)
    await w.nudger.tick(IN_WINDOW + 60)
    expect(w.posts.map(([id]) => id)).toEqual(['O', 'O'])
  })

  test('the human away → the consultant is nudged directly, the orchestrator not told', async () => {
    const w = world({}, { consultant: true, away: true })
    // The orchestrator, away too, would be nudged on its own: under the floor it is not.
    ;(w.sessions.O as { tokens: number }).tokens = 90_000
    await w.nudger.tick(IN_WINDOW)
    expect(w.posts.map(([id]) => id)).toEqual(['E'])
    expect(w.posts[0]?.[1].startsWith('Cache: ')).toBe(true)
    expect(w.topicLines).toEqual([])
  })

  test.each<[string, Partial<NudgeSession>, number]>([
    ['under the floor', { tokens: 149_999 }, IN_WINDOW],
    ['outside its window', {}, UNTIL - 900],
  ])('%s → nothing', async (_n, over, now) => {
    const w = world(over, { consultant: true })
    await w.nudger.tick(now)
    expect(w.posts).toEqual([])
    expect(w.topicLines).toEqual([])
  })
})
