import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import type { ContextSource } from '../core/agents/types'
import type { Reading } from '../core/context/reading'
import { shellQuote, writeSessionSettings } from '../core/context/settings'
import { sessionsDir } from '../core/context/statusline'
import { ReadingTracker } from '../core/context/tracker'
import { log } from '../core/log'
import { snapshotsChanged } from './control'
import { platform } from './platform'
import type { FolderWatch } from './platform/types'

// The statusline is a script Claude Code runs after each assistant message, outside Menkar's
// window. Electron's own binary runs it as plain Node, so no system Node is needed.
export function statuslineCommand(): string {
  const script = join(import.meta.dirname, 'statusline.js')
  return `ELECTRON_RUN_AS_NODE=1 ${shellQuote(process.execPath)} ${shellQuote(script)}`
}

// The path every `claude` Menkar starts carries as `--settings <path>`, written (when it changed)
// before it is returned; a project's session gets its project's own, granting its files folder.
// Cursor's commands carry no such flag.
export function sessionSettingsFile(project?: {
  readonly id: string
  readonly folder: string
}): Promise<string> {
  return writeSessionSettings(statuslineCommand(), project)
}

// Each followed session's agent's reading.
const sources = new Map<string, ContextSource>()

const tracker = new ReadingTracker(
  (sessionId, transcript) =>
    sources.get(sessionId)?.read(sessionId, transcript) ?? Promise.resolve(null),
)

// Starts following a session's context: its reading now, and again whenever the statusline writes
// its file or one of its turns ends. The window calls it for each member session of the project it
// shows whose agent reads a context.
export function trackContext(sessionId: string, transcript: string, source: ContextSource): void {
  sources.set(sessionId, source)
  void tracker.track(sessionId, transcript)
}

// A turn of the session ended: an agent whose reading is in its own files has a new one.
export function turnEndedContext(sessionId: string): void {
  void tracker.request(sessionId)
}

export function contextReading(sessionId: string): Reading | null {
  return tracker.get(sessionId)
}

// A reading is a file per session shown, and the next message brings the next one.
const REREAD_MS = 15_000

// Watches the statusline's session files; every window learns of a changed reading.
export function startContextReadings(): () => void {
  const dir = sessionsDir()
  mkdirSync(dir, { recursive: true })
  const stopChanges = tracker.onChange((sessionId, reading) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send('context:reading', { sessionId, reading })
    }
  })
  const stopSnapshots = tracker.onSnapshotChange(() => snapshotsChanged())
  let watcher: FolderWatch | null = null
  try {
    watcher = platform().watch(dir, { rereadMs: REREAD_MS }, (name) => {
      if (name === null) tracker.requestAll()
      else void tracker.fileChanged(name)
    })
    // A watch must not keep the app alive after its windows close.
    watcher.unref()
  } catch (error) {
    log.warn('statusline sessions folder cannot be watched; readings will not update', {
      dir,
      error,
    })
  }
  return () => {
    stopChanges()
    stopSnapshots()
    watcher?.close()
  }
}
