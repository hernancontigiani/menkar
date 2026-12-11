import { log } from '../../../core/log'
import type { Platform, Process } from '../../platform/types'
import { send } from '../../reap'

// Deep enough for an MCP server started through a shell and npx that runs a browser of its own.
const LEVELS = 10
// One reading of the system's processes. A quit waits for it, so it has an end.
export const READ_WAIT_MS = 1_000
// One that ends with its input gets the time to: the server's death has just closed it.
export const LEFT_TERM_AFTER_MS = 500
export const LEFT_KILL_AFTER_MS = 2_000
const POLL_MS = 100

export interface System extends Pick<Platform, 'descendants' | 'starts'> {
  readonly kill: (pid: number, signal: NodeJS.Signals) => void
}

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms).unref()
  })

async function bounded<T>(reading: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`no answer within ${READ_WAIT_MS} ms`)),
      READ_WAIT_MS,
    ).unref()
  })
  try {
    return await Promise.race([reading, late])
  } finally {
    clearTimeout(timer)
  }
}

// What runs under an OpenCode server that has to be ended by force. OpenCode starts each MCP server
// in a process group of its own, so a signal to the server's group does not reach them, and once
// the server is dead nothing ties them to it: they are recorded while it lives.
export class Leftovers {
  private readonly recorded = new Map<number, string>()

  constructor(private readonly system: System) {}

  // A reading the server did not outlive is dropped: its pid may have been another process's.
  async record(server: number, alive: () => boolean): Promise<void> {
    try {
      const found = await bounded(this.system.descendants(server, LEVELS))
      if (alive()) this.add(found)
    } catch (error) {
      log.warn("what runs under OpenCode's server could not be read", { pid: server, error })
    }
  }

  // After the server's death, when it did not end them itself.
  async end(): Promise<void> {
    if (this.recorded.size === 0) return
    try {
      await sleep(LEFT_TERM_AFTER_MS)
      if (!(await this.signal('SIGTERM'))) return
      for (let waited = 0; waited < LEFT_KILL_AFTER_MS; waited += POLL_MS) {
        await sleep(POLL_MS)
        if ((await this.left()).length === 0) return
      }
      await this.signal('SIGKILL')
    } catch (error) {
      log.warn("what OpenCode's server left could not be read: it gets no more signals", {
        pids: [...this.recorded.keys()],
        error,
      })
    }
  }

  // The same pid with another start time is another process.
  private async left(): Promise<number[]> {
    const starts = await bounded(this.system.starts([...this.recorded.keys()]))
    return [...this.recorded]
      .filter(([pid, start]) => starts.get(pid) === start)
      .map(([pid]) => pid)
  }

  // What they started since they were recorded joins them. A reading its process did not outlive is
  // dropped, as the server's is.
  private async follow(): Promise<void> {
    const under = await bounded(
      Promise.all(
        (await this.left()).map(
          async (pid) => [pid, await this.system.descendants(pid, LEVELS)] as const,
        ),
      ),
    )
    const still = await this.left()
    for (const [pid, found] of under) if (still.includes(pid)) this.add(found)
  }

  private async signal(signal: NodeJS.Signals): Promise<boolean> {
    await this.follow()
    const pids = await this.left()
    for (const pid of pids) {
      log.warn("a process outlived OpenCode's server", { pid, signal })
      send(this.system.kill, pid, signal)
    }
    return pids.length > 0
  }

  private add(found: readonly Process[]): void {
    for (const { pid, start } of found) if (start !== null) this.recorded.set(pid, start)
  }
}
