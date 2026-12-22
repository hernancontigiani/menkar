// Preparing to quit (decisions 1.256 and 1.258, plan 51): which close offers it, which projects are
// asked, what is posted, when a tab is settled, what each project's line says, and when the app
// quits by itself.
import { describe, expect, test } from 'vitest'
import { SHOWN_STATES, type ShownState } from '../../../src/core/agentstate/shown'
import {
  type CloseFacts,
  classifyProject,
  closeEndsApp,
  consultantsToPost,
  type LookTab,
  preparationPosts,
  prepareOffered,
  projectState,
  QUIT_LINE_KINDS,
  QUIT_SETTLE_MS,
  type QuitClass,
  type QuitLook,
  type QuitProject,
  QuitRun,
  type QuitSession,
  type QuitStart,
  quitCancelText,
  quitCardWindow,
  quitConsultantText,
  quitPostText,
  quitReadyAnswer,
  quitReadyRefusals,
  quitRenewHeading,
  renewFirstPrompt,
  renewScope,
  stoppedOutside,
  type TabFacts,
  tabSettled,
  waitedParts,
  watchedTabs,
} from '../../../src/core/orchestration/quit'

const NOW_S = 1_800_000_000
const FLOOR = 150_000
const MIN = 60_000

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

const cold = { cache: { until: NOW_S - 60, ttl: 3600 } }
const small = { tokens: 40_000 }

// O the orchestrator, W1 and W2 workers, E an expert, C a consultant, H with the human.
const project = (sessions: QuitSession[], over: Partial<QuitProject> = {}): QuitProject => ({
  id: 'p1',
  name: 'menkar',
  on: true,
  team: {
    orchestrator: 'O',
    parents: { W1: 'O', W2: 'O', E: 'O', H: 'O' },
    roles: { E: 'Packaging', C: 'Claude Code' },
  },
  withYou: ['H'],
  sessions,
  ...over,
})

const IN: QuitClass = { kind: 'in' }
const NOTHING: QuitClass = { kind: 'nothing' }

describe('the card', () => {
  // T1 — "This close ends the app" is one rule on both systems.
  test('a close ends the app on Linux at the last window, on macOS only on a noted quit', () => {
    expect(closeEndsApp({ system: 'linux', lastWindow: true, quitNoted: false })).toBe(true)
    expect(closeEndsApp({ system: 'linux', lastWindow: false, quitNoted: false })).toBe(false)
    expect(closeEndsApp({ system: 'darwin', lastWindow: true, quitNoted: false })).toBe(false)
    expect(closeEndsApp({ system: 'darwin', lastWindow: false, quitNoted: true })).toBe(true)
  })

  // T2 — Prepare is offered only when the close ends the app with a project to prepare.
  test('Prepare is offered only for a close that ends the app with a project to prepare', () => {
    const closes: [CloseFacts, boolean][] = [
      [{ system: 'linux', lastWindow: true, quitNoted: false }, true],
      [{ system: 'linux', lastWindow: false, quitNoted: false }, false],
      [{ system: 'darwin', lastWindow: true, quitNoted: false }, false],
      [{ system: 'darwin', lastWindow: false, quitNoted: true }, true],
    ]
    for (const [close, ends] of closes) {
      expect(prepareOffered(close, [NOTHING, IN])).toBe(ends)
      expect(prepareOffered(close, [NOTHING, { kind: 'out', reason: 'notRunning' }])).toBe(false)
    }
  })

  // T18 — One quit card per macOS quit, in the focused window.
  test('a noted quit shows one card, in the focused window', () => {
    expect(quitCardWindow(['w2', 'w1'], ['w1', 'w2'])).toBe('w2')
    expect(quitCardWindow(['w3', 'w1'], ['w1', 'w2'])).toBe('w1')
    expect(quitCardWindow([], ['w4', 'w5'])).toBe('w4')
    expect(quitCardWindow([], [])).toBeNull()
  })
})

describe('which projects are prepared', () => {
  // T3 — A project is asked only with a reachable orchestrator and something warm to save: its
  // orchestrator would pay a cold read of the post and save nothing.
  test('a project is prepared only with a reachable orchestrator and something warm to save', () => {
    const cls = (p: QuitProject) => classifyProject(p, FLOOR, NOW_S)
    expect(cls(project([session('O')], { on: false }))).toEqual({ kind: 'hidden' })
    expect(
      cls(project([session('O')], { team: { orchestrator: null, parents: {}, roles: {} } })),
    ).toEqual({ kind: 'hidden' })
    expect(cls(project([session('W1')]))).toEqual({ kind: 'out', reason: 'notRunning' })
    expect(cls(project([session('O', { wakeable: false })]))).toEqual({
      kind: 'out',
      reason: 'notRunning',
    })
    expect(cls(project([session('O', cold), session('W1', cold)]))).toEqual(NOTHING)
    expect(cls(project([session('O', small), session('W1')]))).toEqual(IN)
    expect(cls(project([session('O', small), session('H')]))).toEqual(NOTHING)
    expect(cls(project([session('O', { cache: { until: NOW_S + 4 * 60, ttl: 3600 } })]))).toEqual(
      NOTHING,
    )
    expect(cls(project([session('O', { cache: null })]))).toEqual(NOTHING)
    expect(classifyProject(project([session('O')]), 0, NOW_S)).toEqual(NOTHING)

    // Any outcome but 'posted' ('no pane', 'no session', 'protocol', 'error') is not delivered.
    const run = new QuitRun([start('p1', IN)], () => 0)
    run.posted(orchestratorPost(), false)
    expect(run.look([look('p1', [])]).lines[0]?.state).toEqual({
      kind: 'unreachable',
      orchestrator: 'o',
    })
  })

  // T10 — Consultants are posted only as the cache line could post them now.
  test('a consultant is posted only when the cache line could post it', () => {
    const posted = (c: QuitSession, floor = FLOOR) =>
      consultantsToPost(project([session('O'), c]), floor, NOW_S).map((s) => s.id)
    expect(posted(session('C'))).toEqual(['C'])
    expect(posted(session('C', { cache: { until: NOW_S + 4 * 60, ttl: 3600 } }))).toEqual([])
    expect(posted(session('C', cold))).toEqual([])
    expect(posted(session('C', { cache: { until: NOW_S + 20 * 60, ttl: 300 } }))).toEqual([])
    expect(posted(session('C', { cache: null }))).toEqual([])
    expect(posted(session('C', { state: 'working' }))).toEqual([])
    expect(posted(session('C', { state: 'blocked' }))).toEqual([])
    expect(posted(session('C', { wakeable: false }))).toEqual([])
    expect(posted(session('C'), 0)).toEqual([])
    expect(quitConsultantText('15:05', 212_000, null)).toBe(
      'Quit: the human wants to quit Menkar. Your context is 212K tokens and your prompt cache expires at about 15:05. If nothing you hold needs this conversation, renew now with a handoff prompt (renew) that says Menkar is quitting, so the fresh session waits for the human; otherwise answer "stay".',
    )
    expect(quitConsultantText('15:05', 212_000, 'menkar:distill')).toBe(
      'Quit: the human wants to quit Menkar. Your context is 212K tokens and your prompt cache expires at about 15:05. If nothing you hold needs this conversation, run menkar:distill, then renew with a handoff prompt (renew) that says Menkar is quitting, so the fresh session waits for the human; otherwise answer "stay".',
    )
  })

  // T12 — Menkar posts the orchestrators and the eligible consultants directly, and never the
  // orchestrator's children: it decides for them.
  test('a preparation posts the orchestrators and eligible consultants, and nobody else', () => {
    const p = project([
      session('O'),
      session('W1'),
      session('W2', { state: 'working' }),
      session('E'),
      session('C', { distill: 'menkar:distill' }),
    ])
    const posts = preparationPosts([p], [IN], FLOOR, NOW_S, () => '15:05')
    expect(posts.map((x) => [x.session, x.kind])).toEqual([
      ['O', 'orchestrator'],
      ['C', 'consultant'],
    ])
    expect(posts[0]?.text).toBe(quitPostText())
    expect(posts[1]?.text).toBe(quitConsultantText('15:05', 212_000, 'menkar:distill'))
    // Nothing to prepare: no orchestrator post, its consultants still.
    expect(
      preparationPosts([p], [NOTHING], FLOOR, NOW_S, () => '15:05').map((x) => x.session),
    ).toEqual(['C'])
    expect(
      preparationPosts([p], [{ kind: 'out', reason: 'notRunning' }], FLOOR, NOW_S, () => ''),
    ).toEqual([])
    expect(quitPostText()).toBe(
      "Quit: the human wants to quit Menkar. Get this project's sessions ready as your orchestrator skill's quitting.md says, then call quit_ready, and renew yourself if your context is over the floor with your cache warm. Menkar quits once every orchestrator is ready and none of your sessions is mid-turn, mid-renew or starting.",
    )
  })
})

// ---------------------------------------------------------------- the gate

const settledFacts: TabFacts = {
  hasPane: true,
  starting: false,
  shown: 'idle',
  renewAsked: false,
  renewing: false,
  firstPromptPending: false,
  provisional: false,
  turnEndedSinceStart: false,
}

describe('the gate', () => {
  // T4 — A tab is settled only when nothing in it is mid-turn, mid-renew or starting.
  test.each<[string, Partial<TabFacts>]>([
    ['working', { shown: 'working' }],
    ['blocked', { shown: 'blocked' }],
    ['renew asked', { renewAsked: true }],
    ['renewing', { renewing: true }],
    ['no pane but starting', { hasPane: false, shown: null, starting: true }],
    ['provisional id', { provisional: true }],
    ['first prompt pending, no turn end', { firstPromptPending: true }],
  ])(
    'a tab is settled only when nothing in it is mid-turn, mid-renew or starting: %s unsettles',
    (_, over) => {
      expect(tabSettled(settledFacts)).toBe(true)
      expect(tabSettled({ ...settledFacts, ...over })).toBe(false)
    },
  )

  test('a stopped tab, and a first prompt whose turn ended, are settled', () => {
    expect(tabSettled({ ...settledFacts, hasPane: false, shown: null })).toBe(true)
    expect(
      tabSettled({ ...settledFacts, firstPromptPending: true, turnEndedSinceStart: true }),
    ).toBe(true)
    expect(tabSettled({ ...settledFacts, shown: 'done' })).toBe(true)
  })

  // T11 — The gate watches the orchestrator, its children and the consultants Menkar posted.
  test('the gate watches the orchestrator, its children and the consultants it posted', () => {
    const p = project([
      session('O'),
      session('W1'),
      session('H', { state: 'working' }),
      session('C'),
      session('L', { state: 'working' }),
    ])
    expect(watchedTabs(p, new Set()).map((w) => w.tab)).toEqual(['tab-O', 'tab-W1'])
    // The consultant renewed: a new session id in the same tab, still watched.
    const renewed = project([session('O'), session('C2', { tab: 'tab-C' })])
    expect(watchedTabs(renewed, new Set(['tab-C'])).map((w) => w.tab)).toEqual(['tab-O', 'tab-C'])
    const watched = new Set(watchedTabs(p, new Set(['tab-C'])).map((w) => w.tab))
    const running = [
      ...p.sessions.map((s) => ({ tab: s.tab, name: s.name, state: s.state })),
      { tab: 'tab-X', name: 'other-project', state: 'working' as ShownState },
    ]
    expect(stoppedOutside(running, watched)).toEqual(['h', 'l', 'other-project'])
  })
})

// ---------------------------------------------------------------- the run

const start = (id: string, cls: QuitClass): QuitStart => ({
  id,
  name: id,
  cls,
  orchestratorName: 'o',
  orchestratorTab: `${id}-O`,
})

const tab = (t: string, facts: Partial<TabFacts> = {}, orchestrator = false): LookTab => ({
  tab: t,
  name: t,
  orchestrator,
  facts: { ...settledFacts, ...facts },
})

const look = (id: string, tabs: LookTab[], over: Partial<QuitLook> = {}): QuitLook => ({
  id,
  on: true,
  orchestrator: 'O',
  orchestratorTab: `${id}-O`,
  orchestratorName: 'o',
  tabs,
  ...over,
})

const orchestratorPost = () => ({
  project: 'p1',
  session: 'O',
  tab: 'p1-O',
  kind: 'orchestrator' as const,
  text: quitPostText(),
})

class Clock {
  constructor(public t: number) {}
  readonly read = () => this.t
}

describe('the run', () => {
  // T5 — Ready needs quit_ready and a merged turn end on the orchestrator's tab after it.
  test("a project is ready only after quit_ready and a turn end on the orchestrator's tab since", () => {
    const clock = new Clock(0)
    const run = new QuitRun([start('p1', IN)], clock.read)
    const o = (facts: Partial<TabFacts> = {}) => [tab('p1-O', facts, true)]
    run.turnEnded('p1-O')
    expect(run.look([look('p1', o())]).lines[0]?.state.kind).toBe('waiting')
    expect(run.ready('p1', true)).toEqual({ ok: true, text: quitReadyAnswer() })
    expect(run.look([look('p1', o())]).lines[0]?.state.kind).toBe('finishing')
    // However long it waits, a call with no turn end since holds the project.
    clock.t += 10 * QUIT_SETTLE_MS
    const held = run.look([look('p1', o())])
    expect(held.lines[0]?.state.kind).toBe('finishing')
    expect(held.due).toBe(false)
    // It renews in the turn that called: renew asked, then the fresh session in the same tab.
    expect(run.look([look('p1', o({ renewAsked: true }))]).lines[0]?.state.kind).toBe('renewing')
    run.turnEnded('p1-O')
    const fresh = o({ firstPromptPending: true, shown: 'working' })
    expect(run.look([look('p1', fresh)]).lines[0]?.state.kind).toBe('renewing')
    expect(
      run.look([look('p1', o({ firstPromptPending: true, shown: 'idle' }))]).lines[0]?.state.kind,
    ).toBe('renewing')
    run.turnEnded('p1-O')
    const done = o({ firstPromptPending: true, turnEndedSinceStart: true })
    expect(run.look([look('p1', done)]).lines[0]?.state.kind).toBe('finishing')
    clock.t += QUIT_SETTLE_MS
    const view = run.look([look('p1', done)])
    expect(view.lines[0]?.state.kind).toBe('ready')
    expect(view.due).toBe(true)
  })

  // T7 — The app quits only after every project stayed ready for QUIT_SETTLE_MS, on the clock.
  test('the app quits only after every project stayed ready for QUIT_SETTLE_MS', () => {
    const t = 1_000_000
    const clock = new Clock(t)
    const run = new QuitRun([start('p1', NOTHING)], clock.read)
    const at = (ms: number, facts: Partial<TabFacts> = {}) => {
      clock.t = t + ms
      return run.look([look('p1', [tab('w', facts)])]).due
    }
    expect(at(0)).toBe(false)
    expect(at(1000, { shown: 'working' })).toBe(false)
    expect(at(1500)).toBe(false)
    expect(at(4499)).toBe(false)
    expect(at(4500)).toBe(true)

    const back = new Clock(t)
    const run2 = new QuitRun([start('p1', NOTHING)], back.read)
    const at2 = (ms: number) => {
      back.t = t + ms
      return run2.look([look('p1', [tab('w')])]).due
    }
    expect(at2(0)).toBe(false)
    expect(at2(1000)).toBe(false)
    // The clock goes back ten minutes while settling: the settle starts again from there.
    expect(at2(-10 * MIN)).toBe(false)
    expect(at2(-10 * MIN + 2999)).toBe(false)
    expect(at2(-10 * MIN + 3000)).toBe(true)
  })

  // T8 — No time limit: an orchestrator that never answers holds its project, however long.
  test('an orchestrator that never answers holds its project, however long', () => {
    const t0 = new Date(2026, 11, 14, 23, 50).getTime()
    const clock = new Clock(t0)
    const run = new QuitRun([start('p1', IN)], clock.read)
    clock.t = new Date(2026, 11, 15, 2, 10).getTime()
    const view = run.look([look('p1', [tab('p1-O', {}, true)])])
    const state = view.lines[0]?.state
    expect(state?.kind).toBe('waiting')
    expect(view.due).toBe(false)
    if (state?.kind !== 'waiting') throw new Error('not waiting')
    expect(waitedParts(state.waitedMs)).toEqual({ hours: 2, minutes: 20 })
    clock.t = t0 - 5 * MIN
    const back = run.look([look('p1', [tab('p1-O', {}, true)])]).lines[0]?.state
    expect(back?.kind === 'waiting' && back.waitedMs).toBe(0)
    expect(waitedParts(-1)).toEqual({ hours: 0, minutes: 0 })
  })

  // T9 — A preparation with every project out never quits by itself.
  test('a preparation with every project out waits for the human', () => {
    const clock = new Clock(0)
    const run = new QuitRun(
      [start('p1', { kind: 'out', reason: 'notRunning' }), start('p2', { kind: 'hidden' })],
      clock.read,
    )
    clock.t = 60 * MIN
    run.look([look('p1', [])])
    clock.t += QUIT_SETTLE_MS
    const view = run.look([look('p1', [])])
    expect(view.due).toBe(false)
    expect(view.lines.map((l) => l.state.kind)).toEqual(['notRunning'])
  })

  // T13 — Cancel ends the preparation, undoes nothing, and refuses a late quit_ready.
  test('cancel ends the preparation, undoes nothing, and refuses a late ready', () => {
    const run = new QuitRun([start('p1', IN), start('p2', IN)], () => 0)
    run.posted(orchestratorPost(), true)
    run.posted({ ...orchestratorPost(), project: 'p2' }, false)
    run.ready('p1', true)
    expect(run.cancel()).toEqual(['p1'])
    expect(run.running).toBe(false)
    expect(run.ready('p1', true)).toEqual({ ok: false, text: quitReadyRefusals.notPreparing })
    expect(run.look([look('p1', [tab('p1-O', {}, true)])]).due).toBe(false)
    expect(quitReadyRefusals.notPreparing).toBe(
      'Menkar is not preparing to quit or to close this project: that ended, or the human cancelled it. If they cancelled, tell the sessions you renewed to go on.',
    )
    expect(quitCancelText()).toBe(
      'Quit: cancelled; the human is staying. Sessions already renewed stay renewed: tell them to go on.',
    )
    const again = new QuitRun([start('p1', IN)], () => 0)
    again.turnEnded('p1-O')
    expect(again.look([look('p1', [tab('p1-O', {}, true)])]).lines[0]?.state.kind).toBe('waiting')
  })

  // T14 — quit_ready is the orchestrator's, during a preparation, for a project in it.
  test("quit_ready is the orchestrator's, during a preparation, for a project in it", () => {
    const clock = new Clock(0)
    const run = new QuitRun(
      [start('p1', IN), start('p2', { kind: 'out', reason: 'notRunning' }), start('p3', NOTHING)],
      clock.read,
    )
    expect(run.ready('p1', false)).toEqual({ ok: false, text: quitReadyRefusals.notOrchestrator })
    expect(run.ready('p2', true)).toEqual({ ok: false, text: quitReadyRefusals.notPreparing })
    expect(run.ready('p3', true)).toEqual({ ok: false, text: quitReadyRefusals.notPreparing })
    expect(run.ready('p9', true)).toEqual({ ok: false, text: quitReadyRefusals.notPreparing })
    expect(run.ready('p1', true).ok).toBe(true)
    run.turnEnded('p1-O')
    // A second call keeps the first mark: the turn end after it still counts.
    expect(run.ready('p1', true).ok).toBe(true)
    run.look([look('p1', [tab('p1-O', {}, true)])])
    clock.t += QUIT_SETTLE_MS
    expect(run.look([look('p1', [tab('p1-O', {}, true)])]).lines[0]?.state.kind).toBe('ready')
    expect(quitReadyRefusals.notOrchestrator).toBe(
      'Only the orchestrator says its project is ready.',
    )
  })

  // T15 — A project that leaves the mode or loses its orchestrator mid-preparation is out.
  test('a project that leaves the mode or loses its orchestrator mid-preparation is out, not prepared', () => {
    const cases: Partial<QuitLook>[] = [
      { on: false },
      { orchestrator: null },
      { orchestratorTab: 'another-tab' },
    ]
    for (const over of cases) {
      const run = new QuitRun([start('p1', IN)], () => 0)
      expect(run.look([look('p1', [], over)]).lines[0]?.state.kind).toBe('notPrepared')
      // Out for the rest of the run, even when it comes back.
      expect(run.look([look('p1', [])]).lines[0]?.state.kind).toBe('notPrepared')
      expect(run.ready('p1', true).ok).toBe(false)
    }
    // A renew keeps the tab, and the mark.
    const run = new QuitRun([start('p1', IN)], () => 0)
    expect(run.look([look('p1', [], { orchestrator: 'O2' })]).lines[0]?.state.kind).toBe('waiting')
  })
})

// ---------------------------------------------------------------- the line

describe("each project's line", () => {
  const base = {
    orchestratorName: 'set',
    called: false,
    endSinceCall: false,
    settling: false,
    waitedMs: 4 * MIN,
  }

  // T6 — Each project shows one state, the first of the strip's table, and every case has one.
  test("each project shows one state, in the table's order", () => {
    expect(
      projectState({
        ...base,
        cls: IN,
        tabs: [tab('w', { shown: 'blocked' }), tab('o', { shown: 'blocked' }, true)],
      }),
    ).toEqual({ kind: 'blocked', name: 'o', more: 1 })
    expect(
      projectState({
        ...base,
        cls: IN,
        called: true,
        tabs: [tab('o', {}, true), tab('a', { renewing: true }), tab('b', { shown: 'working' })],
      }),
    ).toEqual({ kind: 'renewing', name: 'a', more: 0 })
    expect(projectState({ ...base, cls: IN, tabs: [tab('o', {}, true)] })).toEqual({
      kind: 'waiting',
      orchestrator: 'set',
      waitedMs: 4 * MIN,
    })
    expect(projectState({ ...base, cls: NOTHING, tabs: [tab('a')] })).toEqual({ kind: 'nothing' })

    // Every combination of the facts yields a state, and a quiet one only when every tab settles.
    const bools = [false, true]
    const shown: (ShownState | null)[] = [...SHOWN_STATES, null]
    const facts: TabFacts[] = []
    for (const hasPane of bools)
      for (const starting of bools)
        for (const s of shown)
          for (const renewAsked of bools)
            for (const renewing of bools)
              for (const firstPromptPending of bools)
                for (const provisional of bools)
                  for (const turnEndedSinceStart of bools)
                    facts.push({
                      hasPane,
                      starting,
                      shown: s,
                      renewAsked,
                      renewing,
                      firstPromptPending,
                      provisional,
                      turnEndedSinceStart,
                    })
    expect(facts.length).toBe(2 * 2 * 5 * 2 ** 5)
    const classes: QuitClass[] = [
      IN,
      NOTHING,
      { kind: 'hidden' },
      { kind: 'out', reason: 'notRunning' },
      { kind: 'out', reason: 'unreachable' },
      { kind: 'out', reason: 'notPrepared' },
    ]
    let seen = 0
    for (const cls of classes)
      for (const f of facts)
        for (const called of bools)
          for (const endSinceCall of bools)
            for (const settling of bools) {
              const state = projectState({
                ...base,
                cls,
                called,
                endSinceCall,
                settling,
                tabs: [tab('o', f, true)],
              })
              expect(QUIT_LINE_KINDS).toContain(state.kind)
              if (state.kind === 'ready' || state.kind === 'nothing')
                expect(tabSettled(f)).toBe(true)
              seen++
            }
    expect(seen).toBe(classes.length * facts.length * 8)
  })
})

// Decision 1.262: a session renewed while Menkar prepares to quit is told by Menkar to wait,
// whatever its handoff says.
describe("the renewed session's first prompt", () => {
  const handoff = 'After the restart: tell w-1 and w-2 to go on.'

  test('while the preparation runs, Menkar heads the handoff with its wait line', () => {
    expect(renewFirstPrompt(handoff, true)).toBe(`${quitRenewHeading()}\n\n${handoff}`)
    expect(quitRenewHeading()).toBe(
      '[Menkar] Quit: Menkar is quitting, and this session was renewed while it prepares. Read the handoff below, if there is one, then end your turn. Do nothing more, whatever the handoff says about the restart, until you are told to go on: by the human after the restart, by your orchestrator once the human writes again, or by Menkar saying the quit was cancelled.',
    )
  })

  test('a renew without a handoff still gets the line', () => {
    expect(renewFirstPrompt(null, true)).toBe(quitRenewHeading())
    expect(renewFirstPrompt('', true)).toBe(quitRenewHeading())
  })

  test('without a preparation the handoff is unchanged', () => {
    expect(renewFirstPrompt(handoff, false)).toBe(handoff)
    expect(renewFirstPrompt(null, false)).toBeNull()
  })
})

// Decision 1.270: one project prepared to close while Menkar goes on.
describe('one project prepared alone', () => {
  // T8 — quit_ready answers by what is being prepared.
  test('quit_ready answers by what is being prepared', () => {
    const NOTED_PROJECT =
      "Noted. Menkar tells the human once this project's sessions have ended their turns and finished their renews and starts, and stops your workers then. Renew now if quitting.md says so, then end your turn."
    const NOTED_QUIT =
      "Noted. Menkar quits once this project's sessions have ended their turns and finished their renews and starts. Renew now if quitting.md says so, then end your turn."
    const alone = (cls: QuitClass) => new QuitRun([start('p1', cls)], () => 0, 'project')
    expect(alone(IN).ready('p1', true)).toEqual({ ok: true, text: NOTED_PROJECT })
    // Nothing to prepare, so never posted: its call is still about this project.
    expect(alone(NOTHING).ready('p1', true)).toEqual({ ok: true, text: NOTED_PROJECT })
    const clock = new Clock(0)
    const ready = new QuitRun([start('p1', IN)], clock.read, 'project')
    ready.ready('p1', true)
    ready.turnEnded('p1-O')
    const tabs = [look('p1', [tab('p1-O', {}, true)])]
    ready.look(tabs)
    clock.t += QUIT_SETTLE_MS
    expect(ready.look(tabs).due).toBe(true)
    expect(ready.ready('p1', true)).toEqual({ ok: true, text: NOTED_PROJECT })
    expect(new QuitRun([start('p1', IN)], () => 0).ready('p1', true)).toEqual({
      ok: true,
      text: NOTED_QUIT,
    })
    ready.cancel()
    expect(ready.ready('p1', true)).toEqual({ ok: false, text: quitReadyRefusals.notPreparing })
    expect(alone(IN).ready('p1', false)).toEqual({
      ok: false,
      text: quitReadyRefusals.notOrchestrator,
    })
  })

  // T9 — Only the prepared project's renews are headed; a quit heads every project's.
  test("a renew is headed for the quit, or for its own project's preparation", () => {
    const p1 = new Set(['p1'])
    expect(renewScope('p1', false, p1)).toBe('project')
    expect(renewScope('p2', false, p1)).toBeNull()
    expect(renewScope(null, false, p1)).toBeNull()
    expect(renewScope('p1', false, new Set())).toBeNull()
    expect(renewScope('p1', true, new Set())).toBe('app')
    expect(renewScope(null, true, new Set())).toBe('app')
    expect(renewFirstPrompt('go on', true, 'project')).toBe(
      `${quitRenewHeading('project')}\n\ngo on`,
    )
  })

  // T10 — The marker is what makes a post Menkar's own and what the skill's index names; Menkar
  // goes on running, so no text may say it quits.
  test('every text starts with the marker, and none says Menkar is quitting', () => {
    const texts = [
      quitPostText('project'),
      quitConsultantText('15:05', 212_000, null, 'project'),
      quitConsultantText('15:05', 212_000, 'menkar:distill', 'project'),
      quitCancelText('project'),
      quitRenewHeading('project').replace('[Menkar] ', ''),
    ]
    for (const text of texts) {
      expect(text.startsWith('Quit: ')).toBe(true)
      expect(text).not.toMatch(/Menkar is quitting|Menkar quits|quit Menkar|restart/)
    }
    expect(texts).toEqual([
      'Quit: the human wants to close this project for now; Menkar itself keeps running. Get this project\'s sessions ready as your orchestrator skill\'s quitting.md says, in "When only this project closes", then call quit_ready, and renew yourself if your context is over the floor with your cache warm. Menkar then tells the human, who closes the tabs.',
      'Quit: the human wants to close this project for now. Your context is 212K tokens and your prompt cache expires at about 15:05. If nothing you hold needs this conversation, renew now with a handoff prompt (renew) that says the project is closing, so the fresh session waits for the human; otherwise answer "stay".',
      'Quit: the human wants to close this project for now. Your context is 212K tokens and your prompt cache expires at about 15:05. If nothing you hold needs this conversation, run menkar:distill, then renew with a handoff prompt (renew) that says the project is closing, so the fresh session waits for the human; otherwise answer "stay".',
      'Quit: cancelled; the human is going on with this project. Sessions already renewed stay renewed: tell them to go on.',
      'Quit: the human is closing this project for now, and this session was renewed while it is prepared. Read the handoff below, if there is one, then end your turn. Do nothing more, whatever the handoff says, until you are told to go on: by the human, by your orchestrator once the human writes again, or by Menkar saying it was cancelled.',
    ])
  })
})
