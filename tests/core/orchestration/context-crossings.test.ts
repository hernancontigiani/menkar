// Decision 1.247: the orchestrator renews sessions by the ring's colours, told by one inbox line at
// each crossing — once per crossing, only for running sessions under it and itself, from the
// statusline's readings only, and taken back when it stops being true.
import { describe, expect, test } from 'vitest'
import type { ContextLevel } from '../../../src/core/context/levels'
import {
  type Changes,
  ContextCrossings,
  type Watched,
} from '../../../src/core/orchestration/context-crossings'

const P = 'p1'
const O = 'orch'
const WARN = 60

const levelOf = (pct: number): ContextLevel => (pct >= 80 ? 'full' : pct >= WARN ? 'warn' : 'ok')

function child(pct: number | null, extra: Partial<Watched> = {}): Watched {
  return {
    id: 'w1',
    name: 'menkar-t7',
    parent: O,
    running: true,
    level: pct === null ? null : levelOf(pct),
    percentage: pct,
    tokens: pct === null ? null : pct * 4000,
    ...extra,
  }
}

function run(crossings: ContextCrossings, sessions: readonly Watched[], orchestrator = O): Changes {
  return crossings.observe(P, { orchestrator, warn: WARN, sessions })
}

// The percentages one session reports in turn; every line each reading gives.
function steps(values: readonly (number | null)[], extra: Partial<Watched> = {}): Changes[] {
  const crossings = new ContextCrossings()
  return values.map((pct) => run(crossings, [child(pct, extra)]))
}

const added = (changes: readonly Changes[]) => changes.flatMap((c) => c.add)

describe('a crossing gives one inbox line', () => {
  test('ok → warn: one yellow line, keyed by the session, for an agent to act on', () => {
    expect(added(steps([30, 62]))).toEqual([
      {
        key: 'context:w1',
        text: "menkar-t7's context passed yellow (62%, 248K tokens): ask it to renew at its first natural break.",
      },
    ])
  })

  test('warn → warn: nothing more', () => {
    expect(added(steps([62, 65, 70]))).toHaveLength(1)
  })

  test('warn → full: a red line on the same key', () => {
    const lines = added(steps([62, 81]))
    expect(lines).toHaveLength(2)
    expect(lines[1]).toEqual({
      key: 'context:w1',
      text: "menkar-t7's context passed red (81%, 324K tokens): ask it to renew as soon as possible.",
    })
  })

  test('full → over: nothing more, over is red too', () => {
    const crossings = new ContextCrossings()
    run(crossings, [child(85)])
    expect(run(crossings, [child(120, { level: 'over' })]).add).toEqual([])
  })

  test('ok straight to over: one red line', () => {
    const crossings = new ContextCrossings()
    run(crossings, [child(30)])
    const lines = run(crossings, [child(120, { level: 'over' })]).add
    expect(lines.map((l) => l.text.includes('passed red (120%'))).toEqual([true])
  })

  test('59.8 → 60.1 → 59.9 → 60.2: one line', () => {
    expect(added(steps([59.8, 60.1, 59.9, 60.2]))).toHaveLength(1)
  })

  test('79 ↔ 80 after red: no line more', () => {
    expect(added(steps([81, 79, 80, 79, 80]))).toHaveLength(1)
  })

  test('a fall to 49 (10 points below yellow) re-arms and takes the line back; 61 tells again', () => {
    const changes = steps([62, 49, 61])
    expect(changes[1]).toEqual({ add: [], retract: ['context:w1'] })
    expect(changes[2]?.add).toHaveLength(1)
  })

  test('a fall to 51 does not re-arm', () => {
    expect(steps([62, 51, 61]).flatMap((c) => [...c.add, ...c.retract])).toHaveLength(1)
  })

  test('a new id: the old line is taken back; the new one at 30 then 61 tells', () => {
    const crossings = new ContextCrossings()
    run(crossings, [child(70)])
    const renewed = run(crossings, [child(30, { id: 'w2' })])
    expect(renewed).toEqual({ add: [], retract: ['context:w1'] })
    expect(run(crossings, [child(61, { id: 'w2' })]).add.map((l) => l.key)).toEqual(['context:w2'])
  })

  test('the first statusline reading after a start, already at warn, is a crossing', () => {
    expect(added(steps([65]))).toHaveLength(1)
  })

  test('an estimate (no statusline reading) at red gives no line and changes nothing', () => {
    expect(added(steps([null, null]))).toEqual([])
    const crossings = new ContextCrossings()
    run(crossings, [child(62)])
    expect(run(crossings, [child(null)])).toEqual({ add: [], retract: [] })
    expect(run(crossings, [child(85)]).add).toHaveLength(1)
  })

  test('the orchestrator itself: its own wording', () => {
    const crossings = new ContextCrossings()
    const self = child(62, { id: O, name: 'boss', parent: null })
    expect(run(crossings, [self]).add).toEqual([
      {
        key: `context:${O}`,
        text: 'Your context passed yellow (62%, 248K tokens): renew at your next natural break.',
      },
    ])
    expect(run(crossings, [{ ...self, level: 'full', percentage: 82 }]).add[0]?.text).toBe(
      'Your context passed red (82%, 248K tokens): renew as soon as possible.',
    )
  })

  test('without tokens the line gives the percentage alone', () => {
    expect(added(steps([62], { tokens: null }))[0]?.text).toContain('(62%):')
  })
})

describe('who never crosses', () => {
  test('a stopped child past red', () => {
    expect(added(steps([90], { running: false }))).toEqual([])
  })

  test('64 stopped children past red at a restart', () => {
    const crossings = new ContextCrossings()
    const stopped = Array.from({ length: 64 }, (_, i) =>
      child(90, { id: `w${i}`, name: `t${i}`, running: false }),
    )
    expect(run(crossings, stopped).add).toEqual([])
  })

  test('a child of a session that is not the orchestrator', () => {
    expect(added(steps([90], { parent: 'someone' }))).toEqual([])
  })

  test('a loose session (a consultant)', () => {
    expect(added(steps([90], { parent: null }))).toEqual([])
  })

  test('an orchestrator without an inbox: no line for anyone', () => {
    const crossings = new ContextCrossings()
    const self = child(90, { id: O, parent: null })
    const sessions = [child(90), self]
    expect(crossings.observe(P, { orchestrator: null, warn: WARN, sessions }).add).toEqual([])
  })
})

describe('taken back when it stops being true', () => {
  test('stopped, parked, hidden or gone from the project: retracted, and told again from scratch', () => {
    const crossings = new ContextCrossings()
    run(crossings, [child(70)])
    expect(run(crossings, [child(70, { running: false })])).toEqual({
      add: [],
      retract: ['context:w1'],
    })
    expect(run(crossings, [])).toEqual({ add: [], retract: [] })
    expect(run(crossings, [child(70)]).add).toHaveLength(1)
  })

  test('its task closes: retracted, and still told until it re-arms', () => {
    const crossings = new ContextCrossings()
    run(crossings, [child(70)])
    expect(crossings.taskClosed(P, 'w1')).toEqual(['context:w1'])
    expect(run(crossings, [child(75)]).add).toEqual([])
    expect(run(crossings, [child(85)]).add).toHaveLength(1)
  })

  test('a task closing for a session never told retracts nothing', () => {
    expect(new ContextCrossings().taskClosed(P, 'w1')).toEqual([])
  })

  test('the mark moving empties the memory: the new orchestrator hears again', () => {
    const crossings = new ContextCrossings()
    run(crossings, [child(70)])
    crossings.moved(P)
    expect(run(crossings, [child(70)]).add).toHaveLength(1)
  })

  test('one project’s memory is not another’s', () => {
    const crossings = new ContextCrossings()
    run(crossings, [child(70)])
    expect(
      crossings.observe('p2', { orchestrator: O, warn: WARN, sessions: [child(70)] }).add,
    ).toHaveLength(1)
  })
})
