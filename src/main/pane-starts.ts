import { mkdirSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { now } from '../core/clock'
import { type PaneStartSource, paneStart, sessionStartsDir } from '../core/context/statusline'
import { log } from '../core/log'
import { platform } from './platform'
import type { FolderWatch, WatchFolder } from './platform/types'

// A record's file may carry a time slightly before the one the folder was last read at.
const SLACK_MS = 2000

const gone = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

// The SessionStart hook of every claude Menkar starts writes a record naming the pane it runs in.
// A clear or an in-session resume gives that pane's session another id, which the pane follows; a
// compaction leaves the id and rebuilds the session's team block from its start text.
export function watchPaneStarts(
  follow: (pane: string, sessionId: string, source: PaneStartSource) => void,
  watch: WatchFolder = platform().watch,
): () => void {
  const dir = sessionStartsDir()
  mkdirSync(dir, { recursive: true })
  // The time of each pane's last record acted on, as the record tells it.
  const last = new Map<string, string>()
  // A reading still running when the watch is closed must act on nothing.
  let stopped = false
  const act = (text: string, missed: boolean) => {
    if (stopped) return
    const start = paneStart(text)
    if (!start) return
    const { at } = JSON.parse(text) as { at?: unknown }
    if (typeof at === 'string') {
      const before = last.get(start.pane)
      // One the folder's reading finds is acted on only when no later one was: a pane that went on
      // to another session must not be taken back.
      if (before !== undefined && (missed ? at <= before : at === before)) return
      last.set(start.pane, at)
    } else if (missed) return
    follow(start.pane, start.sessionId, start.source)
  }
  const read = async (name: string) => {
    let text: string
    try {
      text = await readFile(join(dir, name), 'utf8')
    } catch {
      return // renamed over or removed in between: the next event reads it
    }
    act(text, false)
  }

  // Records are never removed, so only the ones written since the last reading are opened, and
  // none when the folder itself is as it was. The ones an earlier run left name panes that are gone.
  let since = now()
  let folderTime = 0
  let reading = false
  const readMissed = async () => {
    if (reading) return
    reading = true
    try {
      const { mtimeMs } = await stat(dir)
      if (mtimeMs === folderTime) return
      const recent: { at: number; text: string }[] = []
      for (const name of await readdir(dir)) {
        if (!name.endsWith('.json') || name.startsWith('.')) continue
        try {
          const at = (await stat(join(dir, name))).mtimeMs
          if (at >= since) recent.push({ at, text: await readFile(join(dir, name), 'utf8') })
        } catch (error) {
          if (!gone(error)) throw error
        }
      }
      folderTime = mtimeMs
      since = Math.max(since, mtimeMs - SLACK_MS)
      for (const { text } of recent.sort((a, b) => a.at - b.at)) act(text, true)
    } finally {
      reading = false
    }
  }

  let watcher: FolderWatch | null = null
  try {
    watcher = watch(dir, {}, (name) => {
      if (name === null)
        readMissed().catch((error: unknown) =>
          log.warn('session starts folder could not be read', { dir, error }),
        )
      else if (name.endsWith('.json')) void read(name)
    })
    // A watch must not keep the app alive after its windows close.
    watcher.unref()
  } catch (error) {
    log.warn(
      'session starts folder cannot be watched; a cleared or resumed tab keeps its old session',
      {
        dir,
        error,
      },
    )
  }
  return () => {
    stopped = true
    watcher?.close()
  }
}
