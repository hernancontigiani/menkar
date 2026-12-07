import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, vi } from 'vitest'

function alive(pid: number): boolean {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    return stat.slice(stat.lastIndexOf(')') + 2)[0] !== 'Z'
  } catch {
    return false
  }
}

// Every stand-in `opencode serve` started in this HOME has ended. Stopping one only closes its
// input: until it ends it still writes there, under the next test's setup.
export async function serversGone(home: string): Promise<void> {
  const file = join(home, 'opencode-serve-pids.txt')
  if (!existsSync(file)) return
  const pids = readFileSync(file, 'utf8').trim().split('\n').map(Number)
  await vi.waitFor(() => expect(pids.filter(alive)).toEqual([]), { timeout: 8_000, interval: 20 })
}
