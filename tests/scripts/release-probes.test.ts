import { describe, expect, test } from 'vitest'
import { run } from '../../scripts/agent-probes/release.mjs'
import type { Call } from '../../scripts/release-check/exec.mjs'

// A run that spends the human's own plan exits 2 before any agent starts, unless approved; its
// message names the probe and whose plan, and no number the human could take for a measured cost.
describe('paid runs ask first', () => {
  test.each([
    [['v1.0.0', '--cursor'], /cursor probe "worker".*Cursor plan/],
    [['v1.0.0', '--real-model', 'codex'], /codex probe "real-model".*OpenAI account/],
  ])('%j without --approved-by-human exits 2 and runs nothing', async (argv, names) => {
    const calls: Call[] = []
    const lines: string[] = []
    const code = await run(argv, {
      exec: (call) => {
        calls.push(call)
        return { status: 0, stdout: '', stderr: '' }
      },
      env: {},
      log: (line) => lines.push(line),
    })
    expect(code).toBe(2)
    expect(calls).toEqual([])
    expect(lines.join('\n')).toMatch(names)
    expect(lines.join('\n')).toContain('--approved-by-human')
    expect(lines.join('\n')).not.toMatch(/\d/)
  })
})
