// Decision 1.242: a wake posted to an orchestrator whose pane is blocked (a card it waits behind)
// counts as delivered only once a turn starts there; if the pane ends first, what it carried goes
// to the orchestrator's inbox.
import { describe, expect, test } from 'vitest'
import { HeldWakes } from '../../../src/core/orchestration/held-wakes'

const a = { key: 'k1', text: 'worker ended its turn' }
const b = { key: 'k2', text: 'worker asked a question' }

describe('HeldWakes', () => {
  test('a turn starting in the pane takes its held wakes as delivered', () => {
    const held = new HeldWakes()
    held.hold('pane', 'p1', [a])
    held.turnStarted('pane')
    expect(held.exited('pane')).toBeNull()
  })

  test('the pane ending first gives back every held wake, in order, with its project', () => {
    const held = new HeldWakes()
    held.hold('pane', 'p1', [a])
    held.hold('pane', 'p1', [b])
    expect(held.exited('pane')).toEqual({ projectId: 'p1', entries: [a, b] })
    expect(held.exited('pane')).toBeNull()
  })

  test('another pane’s turn does not deliver this one’s', () => {
    const held = new HeldWakes()
    held.hold('pane', 'p1', [a])
    held.turnStarted('other')
    expect(held.exited('pane')).toEqual({ projectId: 'p1', entries: [a] })
  })

  test('holding nothing holds nothing', () => {
    const held = new HeldWakes()
    held.hold('pane', 'p1', [])
    expect(held.exited('pane')).toBeNull()
  })
})
