// Decision 1.247: the orchestrator renews sessions by the ring's colours, told by one inbox line at
// each crossing — once per crossing, only for running sessions under it and itself, from the
// statusline's readings only, and taken back when it stops being true.
import { describe, expect, test } from 'vitest'
import type { ContextLevel } from '../../../src/core/context/levels'
import {
  type Changes,
  ContextCrossings,
  RED_WAKE_MS,
  RedWakes,
  subjectOf,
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
        colour: 'yellow',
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
      colour: 'red',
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
        colour: 'yellow',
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

// Decision 1.255 (B): a red line still unread 10 minutes after it was added wakes the orchestrator
// once; a line delivered, retracted or replaced before then wakes nobody.
describe('a red line left unread wakes the orchestrator', () => {
  // Timers on a clock the test moves; the inbox as a map of key to the pending entry's number.
  function rig() {
    let clock = 0
    const timers: { at: number; fn: () => void; live: boolean }[] = []
    const inbox = new Map<string, number>()
    const woken: { project: string; key: string; text: string }[] = []
    const wakes = new RedWakes({
      timers: {
        set: (fn, ms) => {
          const timer = { at: clock + ms, fn, live: true }
          timers.push(timer)
          return timer
        },
        clear: (handle) => {
          ;(handle as { live: boolean }).live = false
        },
      },
      unread: async (_project, key, seq) => inbox.get(key) === seq,
      wake: (project, key, text) => woken.push({ project, key, text }),
    })
    const advance = async (ms: number) => {
      clock += ms
      for (const timer of timers)
        if (timer.live && timer.at <= clock) {
          timer.live = false
          timer.fn()
        }
      await Promise.resolve()
      await Promise.resolve()
    }
    // A crossing line added to the inbox, as main adds every one.
    let seq = 0
    const told = (line: Changes['add'][number]) => {
      seq += 1
      inbox.set(line.key, seq)
      wakes.added(P, line, seq)
    }
    return { advance, inbox, woken, told }
  }

  const redLine = () => {
    const crossings = new ContextCrossings()
    const [line] = run(crossings, [child(85)]).add
    if (!line) throw new Error('no red line')
    return line
  }

  test('unread at 10 minutes: one wake, with the line, for the orchestrator', async () => {
    const r = rig()
    const line = redLine()
    r.told(line)
    await r.advance(RED_WAKE_MS - 1)
    expect(r.woken).toEqual([])
    await r.advance(1)
    expect(r.woken).toEqual([{ project: P, key: 'context:w1', text: line.text }])
    expect(subjectOf(line.key)).toBe('w1')
    expect(RED_WAKE_MS).toBe(10 * 60_000)
  })

  test('never twice for one crossing', async () => {
    const r = rig()
    r.told(redLine())
    await r.advance(RED_WAKE_MS)
    await r.advance(RED_WAKE_MS * 6)
    expect(r.woken).toHaveLength(1)
  })

  test('delivered before then: nobody is woken', async () => {
    const r = rig()
    const line = redLine()
    r.told(line)
    await r.advance(RED_WAKE_MS / 2)
    r.inbox.delete(line.key)
    await r.advance(RED_WAKE_MS)
    expect(r.woken).toEqual([])
  })

  test('retracted, then the same key told again: only the new line wakes, at its own 10 minutes', async () => {
    const r = rig()
    const line = redLine()
    r.told(line)
    await r.advance(RED_WAKE_MS / 2)
    r.inbox.delete(line.key)
    r.told(line)
    await r.advance(RED_WAKE_MS / 2)
    expect(r.woken).toEqual([])
    await r.advance(RED_WAKE_MS / 2)
    expect(r.woken).toHaveLength(1)
  })

  test('a yellow line wakes nobody', async () => {
    const r = rig()
    const [line] = steps([62]).flatMap((c) => c.add)
    if (!line) throw new Error('no yellow line')
    expect(line.colour).toBe('yellow')
    r.told(line)
    await r.advance(RED_WAKE_MS * 6)
    expect(r.woken).toEqual([])
  })

  test("the orchestrator's own red line wakes it too", async () => {
    const r = rig()
    const crossings = new ContextCrossings()
    const [line] = run(crossings, [child(85, { id: O, parent: null })]).add
    if (!line) throw new Error('no red line')
    r.told(line)
    await r.advance(RED_WAKE_MS)
    expect(r.woken.map((w) => w.key)).toEqual([`context:${O}`])
  })
})
