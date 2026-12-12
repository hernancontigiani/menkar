import type { WakeEntry } from '../control/events'

// A post the agent's socket accepted while its pane was blocked waits behind what blocks it: a
// card whose first choice ends the session drops it. Held by pane until a turn starts there.
export class HeldWakes {
  private readonly held = new Map<string, { projectId: string; entries: WakeEntry[] }>()

  hold(pane: string, projectId: string, entries: readonly WakeEntry[]): void {
    if (entries.length === 0) return
    const own = this.held.get(pane)
    if (own) own.entries.push(...entries)
    else this.held.set(pane, { projectId, entries: [...entries] })
  }

  turnStarted(pane: string): void {
    this.held.delete(pane)
  }

  // The pane ended with them still held: they were never read.
  exited(pane: string): { projectId: string; entries: WakeEntry[] } | null {
    const own = this.held.get(pane)
    this.held.delete(pane)
    return own ?? null
  }
}
