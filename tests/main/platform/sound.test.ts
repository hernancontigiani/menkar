import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { describe, expect, test } from 'vitest'
import { soundPlayer } from '../../../src/main/platform/sound'

class FakePlayer extends EventEmitter {
  unref(): void {}
}

function harness(present = true) {
  const started: { file: string; player: FakePlayer }[] = []
  let beeps = 0
  const player = soundPlayer({
    start: (file) => {
      const player = new FakePlayer()
      started.push({ file, player })
      return player as unknown as ChildProcess
    },
    exists: () => present,
  })
  const play = (file: string) =>
    player(file, () => {
      beeps += 1
    })
  return { play, started, beeps: () => beeps }
}

describe('a notification sound', () => {
  test('a burst of the same sound starts one player until it ends; another sound starts its own', () => {
    const { play, started } = harness()
    play('/sounds/done')
    play('/sounds/done')
    play('/sounds/blocked')
    expect(started.map((s) => s.file)).toEqual(['/sounds/done', '/sounds/blocked'])
    started[0]?.player.emit('exit', 0)
    play('/sounds/done')
    expect(started.map((s) => s.file)).toEqual(['/sounds/done', '/sounds/blocked', '/sounds/done'])
  })

  test('with no player installed it beeps, and the next one is tried again', () => {
    const { play, started, beeps } = harness()
    play('/sounds/done')
    started[0]?.player.emit('error', new Error('spawn paplay ENOENT'))
    expect(beeps()).toBe(1)
    play('/sounds/done')
    expect(started).toHaveLength(2)
  })

  test('a file that is not there beeps and starts nothing', () => {
    const { play, started, beeps } = harness(false)
    play('/sounds/done')
    expect([started.length, beeps()]).toEqual([0, 1])
  })
})
