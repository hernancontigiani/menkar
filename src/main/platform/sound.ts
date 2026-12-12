import type { ChildProcess } from 'node:child_process'

export interface SoundDeps {
  readonly start: (file: string) => ChildProcess
  readonly exists: (file: string) => boolean
}

// Plays a file without waiting on it, or beeps when it cannot. A file still playing is not
// started again: a burst of events would otherwise stack one sound over another.
export function soundPlayer(deps: SoundDeps): (file: string, beep: () => void) => void {
  const playing = new Set<string>()
  return (file, beep) => {
    if (!deps.exists(file)) {
      beep()
      return
    }
    if (playing.has(file)) return
    playing.add(file)
    const player = deps.start(file)
    // With no player installed, the system beep instead.
    player.on('error', () => {
      playing.delete(file)
      beep()
    })
    player.on('exit', () => playing.delete(file))
    player.unref()
  }
}
