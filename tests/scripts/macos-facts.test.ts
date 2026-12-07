import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { childEnv, report, timesLine } from '../../scripts/macos-facts.mjs'

describe('macos-facts', () => {
  // The log of a hosted run is public.
  test('what it runs gets no token from the environment', () => {
    const env = childEnv({
      PATH: '/usr/bin',
      HOME: '/Users/ana',
      GITHUB_TOKEN: 'ghs_example',
      ACTIONS_RUNTIME_TOKEN: 'example',
    })
    expect(env).toEqual({ PATH: '/usr/bin', HOME: '/Users/ana', LC_ALL: 'C', TZ: 'UTC' })
  })

  test('a question that fails is a line, and the next ones are still asked', async () => {
    const lines: string[] = []
    await report(
      [
        [
          'throws',
          () => {
            throw new Error('no such file')
          },
        ],
        ['rejects', () => Promise.reject(new Error('no answer in time'))],
        ['answers', () => 'yes'],
      ],
      (line) => lines.push(line),
    )
    expect(lines).toEqual([
      '\n## throws',
      'no answer: no such file',
      '\n## rejects',
      'no answer: no answer in time',
      '\n## answers',
      'yes',
    ])
  })

  test('the times of several runs show the fastest, the middle and the slowest', () => {
    expect(timesLine([30.4, 10, 200])).toBe('3 runs: fastest 10 ms, middle 30 ms, slowest 200 ms')
  })

  // On a developer's machine, a Mac included, its window would open on their screen.
  test('off the hosted runner it asks nothing and ends well', () => {
    const { status, stdout } = spawnSync(
      process.execPath,
      [join(__dirname, '../../scripts/macos-facts.mjs')],
      { encoding: 'utf8', env: { PATH: process.env.PATH } },
    )
    expect(status).toBe(0)
    expect(stdout).toBe('macos-facts: only for the hosted macOS runner; nothing asked\n')
  })
})
