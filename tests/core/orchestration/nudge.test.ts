// The cache-expiry nudge (plan 50, decision 1.245): who is asked to renew before the prompt cache
// expires, when, and in which words.
import { describe, expect, test } from 'vitest'
import {
  awayAction,
  awayNudgeText,
  awayToolSentence,
  CACHE_MARKER,
  CONSULTANT_MARKER,
  consultantInboxText,
  consultantText,
  dueNudges,
  type NudgeInput,
  type NudgeProject,
  type NudgeSession,
  nudgeText,
  TOPIC_SESSION_MARKER,
  topicSessionInboxText,
  topicSessionText,
} from '../../../src/core/orchestration/nudge'
import type { ReviewWaiter } from '../../../src/core/orchestration/taskState'
import type { Task } from '../../../src/core/orchestration/tasks'
import type { Topic } from '../../../src/core/orchestration/topics'
import { nudgeFloorOf } from '../../../src/core/settings'

const UNTIL = 1_800_000_000
const IN_WINDOW = UNTIL - 600

// O the orchestrator, E an expert, C a consultant, W a worker, H a session the human started, T a
// session started for topic 3.
const TEAM = {
  orchestrator: 'O',
  parents: { E: 'O', W: 'O', T: 'O' } as Record<string, string>,
  roles: { E: 'Packaging', C: 'Claude Code' } as Record<string, string>,
  topicSessions: { T: 3 } as Record<string, number>,
}

const session = (id: string, over: Partial<NudgeSession> = {}): NudgeSession => ({
  id,
  wakeable: true,
  state: 'idle',
  tokens: 212_000,
  cache: { until: UNTIL, ttl: 3600 },
  marked: false,
  ...over,
})

const task = (over: Partial<Task>): Task => ({
  number: 7,
  title: 'A task',
  assignee: 'W',
  star: false,
  state: 'waiting',
  steps: ['one'],
  step: 1,
  note: '',
  waitingOn: 'ci',
  created: '2026-12-13T10:00:00Z',
  updated: '2026-12-13T10:00:00Z',
  ...over,
})

// A task with no wait of its own: in progress, or in review waiting on someone.
function inProgress(): Task {
  const { waitingOn: _none, ...rest } = task({ state: 'in progress' })
  return rest
}
const review = (on: ReviewWaiter): Task => ({
  ...inProgress(),
  state: 'to review',
  reviewWait: { on, note: '' },
})

const topic = (over: Partial<Topic>): Topic => ({
  number: 3,
  title: 'A topic',
  context: '',
  from: 'E',
  blocking: false,
  status: 'discussing',
  created: '2026-12-13T10:00:00Z',
  updated: '2026-12-13T10:00:00Z',
  ...over,
})

function input(
  sessions: NudgeSession[],
  over: Partial<NudgeProject> = {},
  top: Partial<Omit<NudgeInput, 'projects'>> = {},
): NudgeInput {
  return {
    away: false,
    floor: 150_000,
    ...top,
    projects: [
      { on: true, team: TEAM, withYou: [], topics: [], tasks: [task({})], sessions, ...over },
    ],
  }
}

const due = (i: NudgeInput, now = IN_WINDOW) => dueNudges(i, now).map((d) => d.session)

describe('never nudged', () => {
  test.each<[string, NudgeInput]>([
    ['working', input([session('E', { state: 'working' })])],
    ['blocked', input([session('E', { state: 'blocked' })])],
    ['with you while the human is here', input([session('E')], { withYou: ['E'] })],
    [
      'a human-started session with you, the human away',
      input([session('H')], { withYou: ['H'] }, { away: true }),
    ],
    [
      'held by its discussing topic while the human is here',
      input([session('E')], { topics: [topic({})] }),
    ],
    [
      "held by its task's discussing topic",
      input([session('W')], { topics: [topic({ from: 'X', task: 7 })] }),
    ],
    ['the orchestrator while the human is here', input([session('O')])],
    [
      'the orchestrator while any topic is discussing, the human here',
      input([session('O')], { topics: [topic({ from: 'X' })] }),
    ],
    ['under the floor', input([session('E', { tokens: 149_999 })])],
    ['the floor at 0', input([session('E')], {}, { floor: 0 })],
    ['no tokens known', input([session('E', { tokens: null })])],
    ['cold (no cache)', input([session('E', { cache: null })])],
    ['a 5-minute cache', input([session('E', { cache: { until: UNTIL, ttl: 300 } })])],
    ['no waker', input([session('E', { wakeable: false })])],
    ['the mode off', input([session('E')], { on: false })],
    ['a session the human started', input([session('H')])],
    ['already nudged this stretch', input([session('E', { marked: true })])],
    [
      'a topic session held by its discussing topic while the human is here',
      input([session('T')], { topics: [topic({ from: 'X' })] }),
    ],
  ])('%s', (_name, i) => {
    expect(due(i)).toEqual([])
  })

  test('inside 300 s of the end, and after it', () => {
    const i = input([session('E')])
    expect(due(i, UNTIL - 299)).toEqual([])
    expect(due(i, UNTIL)).toEqual([])
    expect(due(i, UNTIL + 30)).toEqual([])
  })

  test('a clock jump from before the window to past the end nudges nothing', () => {
    const i = input([session('E')])
    expect(due(i, UNTIL - 900)).toEqual([])
    expect(due(i, UNTIL + 30)).toEqual([])
  })

  test('a discussing topic holds nothing once the human is away', () => {
    expect(due(input([session('E')], { topics: [topic({})] }, { away: true }))).toEqual(['E'])
  })
})

describe('nudged, each profile, in the window', () => {
  test.each<[string, NudgeInput, string]>([
    ['the orchestrator, the human away', input([session('O')], {}, { away: true }), 'O'],
    ['an expert', input([session('E')]), 'E'],
    ['a worker waiting on ci', input([session('W')]), 'W'],
    [
      'a worker in review waiting on pr-approval',
      input([session('W')], {
        tasks: [review('pr-approval')],
      }),
      'W',
    ],
    [
      'a worker in review waiting on pr-merge',
      input([session('W')], {
        tasks: [review('pr-merge')],
      }),
      'W',
    ],
    [
      'a worker waiting on topic 3',
      input([session('W')], { tasks: [task({ waitingOn: 'topic 3' })] }),
      'W',
    ],
    [
      'a worker waiting on a session',
      input([session('W')], { tasks: [task({ waitingOn: 'claude-cli' })] }),
      'W',
    ],
  ])('%s → nudged at until − 600 s', (_name, i, id) => {
    expect(due(i)).toEqual([id])
    expect(due(i, UNTIL - 299)).toEqual([])
  })

  test.each(['build', 'release', 'other'])('a worker waiting on %s is not', (on) => {
    expect(due(input([session('W')], { tasks: [task({ waitingOn: on })] }))).toEqual([])
  })

  // Decision 1.263: an open topic linked to a task in review is a wait like "topic N".
  test.each<[string, Partial<Topic>]>([
    ['open', { status: 'open' }],
    ['discussing, the human away', { status: 'discussing' }],
  ])("a worker in review with its task's %s topic → nudged", (name, over) => {
    const i = input(
      [session('W')],
      { tasks: [review('orchestrator')], topics: [topic({ from: 'X', task: 7, ...over })] },
      { away: name.includes('away') },
    )
    expect(due(i)).toEqual(['W'])
  })

  test.each<[string, Partial<Topic>]>([
    ['its closed topic', { task: 7, status: 'closed' }],
    ["another task's open topic", { task: 8, status: 'open' }],
    ['an open topic of no task', { status: 'open' }],
  ])('a worker in review with %s is not', (_name, over) => {
    const i = input([session('W')], {
      tasks: [review('orchestrator')],
      topics: [topic({ from: 'X', ...over })],
    })
    expect(due(i)).toEqual([])
  })

  test('a worker in a discussing topic of its task is held while the human is here', () => {
    const i = input([session('W')], {
      tasks: [review('orchestrator')],
      topics: [topic({ from: 'X', task: 7 })],
    })
    expect(due(i)).toEqual([])
  })

  // Decision 1.263: "with you" holds a session only while the human is here.
  test.each<[string, string, Partial<NudgeProject>]>([
    ['the orchestrator', 'O', {}],
    ['an expert', 'E', {}],
    ['a consultant', 'C', {}],
    ['a waiting worker', 'W', {}],
    ['a topic session', 'T', { tasks: [] }],
  ])('%s with you, the human away → nudged', (_name, id, over) => {
    expect(due(input([session(id)], { withYou: [id], ...over }, { away: true }))).toEqual([id])
  })

  test('a worker with you, the human away, with no qualifying wait is not', () => {
    const i = input([session('W')], { withYou: ['W'], tasks: [inProgress()] }, { away: true })
    expect(due(i)).toEqual([])
  })

  test('a worker in progress, or in review waiting on the orchestrator, is not', () => {
    expect(due(input([session('W')], { tasks: [inProgress()] }))).toEqual([])
    expect(
      due(
        input([session('W')], {
          tasks: [review('orchestrator')],
        }),
      ),
    ).toEqual([])
  })

  test('done counts as idle', () => {
    expect(due(input([session('E', { state: 'done' })]))).toEqual(['E'])
  })

  // A topic session has no task to wait on, and is still nudged once its topic closed: it has
  // nothing left to do.
  test.each<[string, Partial<NudgeProject>]>([
    ['with no task', { tasks: [] }],
    ['while its topic is open', { tasks: [], topics: [topic({ from: 'X', status: 'open' })] }],
    ['after its topic closed', { tasks: [], topics: [topic({ from: 'X', status: 'closed' })] }],
  ])('a topic session %s → nudged as a topic session', (_name, over) => {
    expect(dueNudges(input([session('T')], over), IN_WINDOW)).toEqual([
      { project: 0, session: 'T', profile: 'topic', reported: false },
    ])
  })
})

// Decision 1.267: a consultant is not posted while the human is here; its orchestrator is told.
describe('a consultant', () => {
  const C = (over: Partial<NudgeSession> = {}) => session('C', over)

  test('over the floor, in its window, the human here → reported to the orchestrator', () => {
    expect(dueNudges(input([C()]), IN_WINDOW)).toEqual([
      { project: 0, session: 'C', profile: 'consultant', reported: true },
    ])
  })

  test('the human away → nudged directly', () => {
    expect(dueNudges(input([C()], {}, { away: true }), IN_WINDOW)).toEqual([
      { project: 0, session: 'C', profile: 'consultant', reported: false },
    ])
  })

  test.each<[string, NudgeInput, number]>([
    ['under the floor', input([C({ tokens: 149_999 })]), IN_WINDOW],
    ['before its window', input([C()]), UNTIL - 601],
    ['in its last 5 minutes', input([C()]), UNTIL - 299],
    ['working', input([C({ state: 'working' })]), IN_WINDOW],
    ['already reported this stretch', input([C({ marked: true })]), IN_WINDOW],
    ['with you while the human is here', input([C()], { withYou: ['C'] }), IN_WINDOW],
    ['held by its discussing topic', input([C()], { topics: [topic({ from: 'C' })] }), IN_WINDOW],
  ])('%s → nothing', (_name, i, now) => {
    expect(dueNudges(i, now)).toEqual([])
  })

  test('no other profile is reported', () => {
    const all = ['O', 'E', 'W', 'T'].map((id) => session(id))
    const i = input(all, { tasks: [task({})] }, { away: true })
    expect(dueNudges(i, IN_WINDOW).filter((d) => d.reported)).toEqual([])
    expect(dueNudges(input(all), IN_WINDOW).filter((d) => d.reported)).toEqual([])
  })
})

describe('the away post', () => {
  const NOW = UNTIL - 40 * 60
  test.each<[string, Partial<NudgeSession>, number, string]>([
    ['warm at 212K with 40 minutes left', {}, NOW, 'post'],
    ['with 4 minutes left', {}, UNTIL - 240, 'inbox'],
    ['cold', { cache: null }, NOW, 'inbox'],
    ['warm at 90K', { tokens: 90_000 }, NOW, 'inbox'],
    ['working', { state: 'working' }, NOW, 'wait'],
    ['blocked', { state: 'blocked' }, NOW, 'inbox'],
    ['a 5-minute cache', { cache: { until: UNTIL, ttl: 300 } }, NOW, 'inbox'],
  ])('%s → %s', (_name, over, now, action) => {
    expect(awayAction(session('O', over), 150_000, now)).toBe(action)
  })
  test('the floor at 0 never posts', () => {
    expect(awayAction(session('O'), 0, NOW)).toBe('inbox')
  })
})

describe('the texts', () => {
  test('the plain line, as the plan words it', () => {
    expect(nudgeText('15:05', 212_000, { child: false, distill: null })).toBe(
      'Cache: your prompt cache expires at about 15:05; your context is 212K tokens. If nothing you hold needs this conversation, renew now with a handoff prompt (renew); otherwise answer "stay".',
    )
  })
  test("a child's line carries its task and its parent's agreement", () => {
    expect(nudgeText('15:05', 212_000, { child: true, distill: null })).toBe(
      'Cache: your prompt cache expires at about 15:05; your context is 212K tokens. If nothing you hold needs this conversation, renew now with a handoff that carries your task (renew); your parent agreed to this. Otherwise answer "stay".',
    )
  })
  test("a maintainer's line distills first", () => {
    expect(nudgeText('15:05', 212_000, { child: false, distill: '`menkar:distill`' })).toBe(
      'Cache: your prompt cache expires at about 15:05; your context is 212K tokens. If nothing you hold needs this conversation, run `menkar:distill`, then renew with a handoff (renew); otherwise answer "stay".',
    )
  })
  test("a child maintainer's line does both", () => {
    expect(nudgeText('15:05', 212_000, { child: true, distill: '`menkar:distill`' })).toBe(
      'Cache: your prompt cache expires at about 15:05; your context is 212K tokens. If nothing you hold needs this conversation, run `menkar:distill`, then renew with a handoff that carries your task (renew); your parent agreed to this. Otherwise answer "stay".',
    )
  })
  test('the away post and its sentence in human_away', () => {
    expect(awayNudgeText('14:12', 212_000)).toBe(
      'Cache: the human is away since 14:12; your context is 212K tokens. If nothing you hold needs this conversation, renew now with a handoff prompt (renew); otherwise answer "stay".',
    )
    expect(awayToolSentence(212_000)).toBe(
      'Your context is 212K tokens. If nothing you hold needs this conversation, renew now with a handoff prompt (renew); otherwise answer "stay".',
    )
  })
  test('every text starts with the marker', () => {
    expect(nudgeText('1', 1, { child: true, distill: null }).startsWith(CACHE_MARKER)).toBe(true)
    expect(awayNudgeText('1', 1).startsWith(CACHE_MARKER)).toBe(true)
  })
})

describe("the orchestrator's news of a topic session", () => {
  const news = { name: 'notes', topic: 12, title: 'Release notes', closed: false, tokens: 212_000 }
  test('the post, as the plan words it, starts with its own marker, not the cache one', () => {
    expect(topicSessionText(news, '15:05')).toBe(
      'Topic session: notes (topic 12: Release notes, open) has 212K tokens and its cache expires at about 15:05: close the topic or park the session, unless it is still needed.',
    )
    expect(topicSessionText({ ...news, closed: true }, '15:05')).toContain('Release notes, closed)')
    expect(TOPIC_SESSION_MARKER.startsWith(CACHE_MARKER)).toBe(false)
  })

  test('the inbox line has no time', () => {
    expect(topicSessionInboxText(news)).toBe(
      'notes (topic 12) was idle with 212K tokens: close the topic or park it.',
    )
  })
})

describe("the orchestrator's news of a consultant", () => {
  const news = { name: 'probe', tokens: 198_000 }
  test('the post names it, its tokens and the expiry, with its own marker', () => {
    expect(consultantText(news, '15:05')).toBe(
      'Consultant: probe has 198K tokens and its cache expires at about 15:05; it was not asked, the human is here. Decide whether it renews (tell it to call renew), or raise a topic for the human.',
    )
    expect(CONSULTANT_MARKER.startsWith(CACHE_MARKER)).toBe(false)
  })

  test('the inbox line has no time', () => {
    expect(consultantInboxText(news)).toBe(
      'probe (consultant) was idle with 198K tokens: decide whether it renews, or raise a topic for the human.',
    )
  })
})

describe('the floor', () => {
  test.each<[unknown, number | null]>([
    [0, 0],
    [150_000, 150_000],
    [50_000, 50_000],
    [2_000_000, 2_000_000],
    [49_999, null],
    [2_000_001, null],
    ['x', null],
    [150_000.5, null],
  ])('%s → %s', (value, kept) => {
    expect(nudgeFloorOf(value)).toBe(kept)
  })
})
