import { describe, expect, test } from 'vitest'
import { knownAfterRescan } from '../../src/main/known'

function harness(foundAfter: number, stillAfterRescan = true) {
  let rescans = 0
  let still = true
  const answer = knownAfterRescan(
    'a1b2c3d4',
    () => rescans >= foundAfter,
    async () => {
      rescans += 1
      still = stillAfterRescan
    },
    () => still,
  )
  return { answer, rescans: () => rescans }
}

describe('a session looked for before its restart', () => {
  test('one already in the list is known with no rescan', async () => {
    const { answer, rescans } = harness(0)
    expect([await answer, rescans()]).toEqual([true, 0])
  })

  test('one the list has not seen yet is found by one rescan', async () => {
    const { answer, rescans } = harness(1)
    expect([await answer, rescans()]).toEqual([true, 1])
  })

  test('one still missing after the rescan is not known, and the list is read once only', async () => {
    const { answer, rescans } = harness(Number.POSITIVE_INFINITY)
    expect([await answer, rescans()]).toEqual([false, 1])
  })

  test('a pane that changed during the rescan is not restarted', async () => {
    const { answer } = harness(1, false)
    expect(await answer).toBe(false)
  })
})
