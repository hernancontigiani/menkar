import { setTimeout as sleep } from 'node:timers/promises'
import { now } from '../../../core/clock'
import { log } from '../../../core/log'
import { answered, call, type Running } from './server'

const ANSWER_WAIT_MS = 5_000
// The first list asked for a folder can be empty, and full a few seconds later.
const EMPTY_RETRY_MS = 1_000
const EMPTY_TRIES = 10
// A model missing from a folder's list is asked for again at most once in this time.
const ASK_EVERY_MS = 30_000

export interface ModelLimitsOptions {
  // The server as it runs or starts; null while none does. Never starts one.
  readonly server: () => Promise<Running> | null
  // Whether a pane shows the session. Asking for a folder makes OpenCode load it, which starts its
  // MCP servers and plugins: only a folder an open session already loaded is asked for.
  readonly open: (sessionId: string) => boolean
  // The session's limit is another than the one last given for it.
  readonly changed: (sessionId: string) => void
  readonly answerWaitMs?: number
  readonly emptyRetryMs?: number
  readonly askEveryMs?: number
}

interface Folder {
  limits: ReadonlyMap<string, number>
  // The server that gave them; one started since is asked again.
  from: Running | null
  asked: { readonly server: Running; readonly at: number } | null
  asking: Running | null
}

// What a session was last given, so a limit learned later is told to the sessions it changes.
interface Given {
  readonly folder: string
  readonly key: string
  limit: number | null
}

const modelsPath = (folder: string) =>
  `/api/model?location%5Bdirectory%5D=${encodeURIComponent(folder)}`

const keyOf = (provider: string, model: string) => JSON.stringify([provider, model])

// Null when the answer has no list of models.
function limitsIn(body: unknown): { limits: Map<string, number>; empty: boolean } | null {
  const data = (body as { data?: unknown } | null)?.data
  if (!Array.isArray(data)) return null
  const limits = new Map<string, number>()
  for (const entry of data as readonly unknown[]) {
    const model = entry as {
      id?: unknown
      providerID?: unknown
      limit?: { context?: unknown } | null
    } | null
    const limit = model?.limit?.context
    if (typeof model?.id !== 'string' || typeof model.providerID !== 'string') continue
    if (typeof limit === 'number' && limit > 0) limits.set(keyOf(model.providerID, model.id), limit)
  }
  return { limits, empty: data.length === 0 }
}

// The models' context limits as Menkar's own server gives them for a folder, the user's
// configuration included. What is known is given at once; the server is asked behind it, and
// `changed` tells of each session its answer gives another limit.
export class ModelLimits {
  private readonly folders = new Map<string, Folder>()
  private readonly given = new Map<string, Given>()

  constructor(private readonly options: ModelLimitsOptions) {}

  limit(sessionId: string, folder: string, provider: string, model: string): number | null {
    const entry = this.entryOf(folder)
    const key = keyOf(provider, model)
    const limit = entry.limits.get(key) ?? null
    this.given.set(sessionId, { folder, key, limit })
    if (this.options.open(sessionId)) void this.refresh(folder, entry, key)
    return limit
  }

  // A pane shows the session from now on: one read before that is looked up now.
  shown(sessionId: string): void {
    const given = this.given.get(sessionId)
    if (given) void this.refresh(given.folder, this.entryOf(given.folder), given.key)
  }

  private entryOf(folder: string): Folder {
    let entry = this.folders.get(folder)
    if (!entry) {
      entry = { limits: new Map(), from: null, asked: null, asking: null }
      this.folders.set(folder, entry)
    }
    return entry
  }

  private async refresh(folder: string, entry: Folder, key: string): Promise<void> {
    const starting = this.options.server()
    if (starting === null) return
    let running: Running
    try {
      running = await starting
    } catch {
      return // the server logs why it did not start
    }
    if (entry.asking === running || (entry.from === running && entry.limits.has(key))) return
    const every = this.options.askEveryMs ?? ASK_EVERY_MS
    if (entry.asked?.server === running && now() - entry.asked.at < every) return
    entry.asking = running
    try {
      const limits = await this.ask(running, folder)
      // Another server started meanwhile and is being asked: its answer is the one that counts.
      if (entry.asking !== running) return
      if (limits !== null) {
        entry.limits = limits
        entry.from = running
      }
    } catch (error) {
      log.warn("OpenCode's model limits could not be read", { error })
    } finally {
      if (entry.asking === running) {
        entry.asked = { server: running, at: now() }
        entry.asking = null
      }
    }
    this.tell(folder, entry)
  }

  private tell(folder: string, entry: Folder): void {
    for (const [sessionId, given] of this.given) {
      if (given.folder !== folder) continue
      const limit = entry.limits.get(given.key) ?? null
      if (limit === given.limit) continue
      given.limit = limit
      this.options.changed(sessionId)
    }
  }

  // Null when the list stayed empty, or the server ended or started again meanwhile.
  private async ask(running: Running, folder: string): Promise<ReadonlyMap<string, number> | null> {
    const wait = this.options.answerWaitMs ?? ANSWER_WAIT_MS
    for (let tries = 1; tries <= EMPTY_TRIES; tries += 1) {
      if (tries > 1) {
        await sleep(this.options.emptyRetryMs ?? EMPTY_RETRY_MS, undefined, { ref: false })
        if ((await this.options.server()) !== running) return null
      }
      const answer = await call(running, 'GET', modelsPath(folder), undefined, wait)
      if (!answered(answer)) throw new Error(`the models answered ${answer.status}`)
      const read = limitsIn(answer.body)
      if (read === null) throw new Error('the models came with no list')
      if (!read.empty) return read.limits
    }
    log.info('OpenCode gave no models for a folder', { tries: EMPTY_TRIES })
    return null
  }
}
