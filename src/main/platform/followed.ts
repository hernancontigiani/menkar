import type { Row } from './ps'

// The processes a hung-up terminal leaves to end, on a system that tells no session id. They are
// the ones on the shell's terminal at the hang-up: a process that left the terminal's session
// (a daemon that other tabs use, a server started detached) has no terminal and is not among them.
// Later, only a child of one of them, in its group, joins: the terminal's name says nothing once
// the shell is gone, since another tab's terminal may take it.
export class Followed {
  readonly #starts = new Map<number, string>()
  readonly #foreground: number | null

  constructor(shell: number, rows: readonly Row[]) {
    const own = rows.find((row) => row.pid === shell)
    const all = own
      ? rows.filter((row) => row === own || (own.tty !== null && row.tty === own.tty))
      : []
    for (const row of all) this.#starts.set(row.pid, row.start)
    const group = own?.foreground ?? 0
    const led = all.some((row) => row.group === group)
    this.#foreground = group > 0 && group !== own?.group && led ? group : null
  }

  // The terminal's foreground process group (the agent), when it is not the shell's.
  get foreground(): number | null {
    return this.#foreground
  }

  // Who of them is still there. The same pid with another start time is another process.
  left(rows: readonly Row[]): Row[] {
    const there = new Map<number, Row>()
    for (const row of rows) if (this.#starts.get(row.pid) === row.start) there.set(row.pid, row)
    for (let grew = true; grew; ) {
      grew = false
      for (const row of rows) {
        if (there.has(row.pid) || there.get(row.parent)?.group !== row.group) continue
        there.set(row.pid, row)
        this.#starts.set(row.pid, row.start)
        grew = true
      }
    }
    return [...there.values()].filter((row) => row.state !== 'Z')
  }
}
