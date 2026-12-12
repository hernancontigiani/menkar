import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { shellQuote } from '../../core/command'

// macOS's terminal holds at most 1,024 bytes in one line until the shell's line editor reads it
// raw, and the start is typed before then: a longer command is cut. So the command goes into a file
// of its own, and the shell is typed a short line that runs it there. The file says, first, to
// remove itself: the shell goes on reading what it opened, and nothing of a first prompt is left
// once the agent runs.
export function typedThroughFile(folder: () => string): (command: string) => string {
  let swept = false
  return (command) => {
    const dir = folder()
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    // A crash leaves the files of the panes that had not read theirs.
    if (!swept) {
      swept = true
      for (const name of readdirSync(dir)) rmSync(join(dir, name), { force: true })
    }
    const file = join(dir, `${randomUUID()}.sh`)
    writeFileSync(file, `rm -f ${shellQuote(file)}\n${command}`, { mode: 0o600, flag: 'wx' })
    return `. ${shellQuote(file)}\n`
  }
}
