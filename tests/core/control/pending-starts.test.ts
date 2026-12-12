// Decision 1.242: a start Menkar gave a first prompt to is kept in state.json until the agent has
// the session; a later launch starts it again with that prompt within a day, and after a day keeps
// its row with where the prompt is.
import { describe, expect, test } from 'vitest'
import {
  PENDING_START_MS,
  type PendingStart,
  pendingStarts,
  restartOf,
  withoutPendingStarts,
  withPendingStart,
} from '../../../src/core/control/pending-starts'
import { parseState } from '../../../src/core/state'

const start: PendingStart = {
  kind: 'new',
  agent: 'claude',
  cwd: '/home/u/work',
  name: 'worker',
  model: 'opus',
  prompt: 'Read the task.',
  at: 1_000,
}

describe('pending_starts', () => {
  test('a start is kept beside the keys that were there, and read back whole', () => {
    const state = withPendingStart(parseState({ settings: { a: 1 } }), 's1', start)
    expect(state.rest.settings).toEqual({ a: 1 })
    expect(pendingStarts(state)).toEqual({ s1: start })
  })

  test('clearing the last one removes the key; clearing one not there keeps the same state', () => {
    const state = parseState({ settings: {} })
    expect(withPendingStart(state, 's1', null)).toBe(state)
    const cleared = withPendingStart(withPendingStart(state, 's1', start), 's1', null)
    expect(Object.keys(cleared.rest)).toEqual(['settings'])
  })

  test('a malformed entry is skipped, not fatal', () => {
    const state = parseState({
      pending_starts: {
        good: start,
        noPrompt: { ...start, prompt: 3 },
        badKind: { ...start, kind: 'fork' },
        notObject: 'x',
      },
    })
    expect(Object.keys(pendingStarts(state))).toEqual(['good'])
  })

  test('optional fields stay absent when absent', () => {
    const bare: PendingStart = { kind: 'resume', agent: 'codex', cwd: null, prompt: 'p', at: 5 }
    expect(pendingStarts(withPendingStart(parseState({}), 's', bare))).toEqual({ s: bare })
  })

  test('only the ids still held are kept', () => {
    let state = withPendingStart(parseState({}), 'a', start)
    state = withPendingStart(state, 'b', start)
    const kept = withoutPendingStarts(state, (id) => id === 'a')
    expect(Object.keys(pendingStarts(kept))).toEqual(['a'])
    expect(withoutPendingStarts(kept, () => true)).toBe(kept)
  })

  test('started again within a day, lost after it', () => {
    expect(restartOf(start, start.at + PENDING_START_MS)).toBe('again')
    expect(restartOf(start, start.at + PENDING_START_MS + 1)).toBe('lost')
    expect(PENDING_START_MS).toBe(24 * 60 * 60 * 1000)
  })
})
