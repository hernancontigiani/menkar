import type { State } from '../state'

// A start given a first prompt, kept until the agent has the session: Menkar may close before the
// agent wrote anything, and then only this record knows the session and its prompt. The prompt's
// text is kept, not its file's path: that file is swept after a day.
export interface PendingStart {
  // A new session with the id Menkar chose, or a session that exists, resumed with a prompt.
  readonly kind: 'new' | 'resume'
  // As saved: an agent this build does not know is kept, never taken for another.
  readonly agent: string
  readonly cwd: string | null
  readonly name?: string
  readonly model?: string
  readonly prompt: string
  // Milliseconds, from the clock.
  readonly at: number
}

const KEY = 'pending_starts'

// Older than this, the prompt is likely stale: the session is kept but not started with it.
export const PENDING_START_MS = 24 * 60 * 60 * 1000

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parseOne(value: unknown): PendingStart | null {
  if (!isObject(value)) return null
  const { kind, agent, cwd, name, model, prompt, at } = value
  if (kind !== 'new' && kind !== 'resume') return null
  if (typeof agent !== 'string' || typeof prompt !== 'string' || typeof at !== 'number') return null
  if (cwd !== null && typeof cwd !== 'string') return null
  return {
    kind,
    agent,
    cwd,
    ...(typeof name === 'string' ? { name } : {}),
    ...(typeof model === 'string' ? { model } : {}),
    prompt,
    at,
  }
}

export function pendingStarts(state: State): Readonly<Record<string, PendingStart>> {
  const value = state.rest[KEY]
  if (!isObject(value)) return {}
  const starts: Record<string, PendingStart> = {}
  for (const [id, entry] of Object.entries(value)) {
    const parsed = parseOne(entry)
    if (id && parsed) starts[id] = parsed
  }
  return starts
}

function withStarts(state: State, starts: Readonly<Record<string, PendingStart>>): State {
  const { [KEY]: _old, ...rest } = state.rest
  return { ...state, rest: Object.keys(starts).length > 0 ? { ...rest, [KEY]: starts } : rest }
}

// Null clears the session's entry. The same state when nothing changes, so the caller can skip the
// write.
export function withPendingStart(state: State, id: string, start: PendingStart | null): State {
  const starts = pendingStarts(state)
  if (start === null && !(id in starts)) return state
  const { [id]: _previous, ...others } = starts
  return withStarts(state, start === null ? others : { ...others, [id]: start })
}

// Only the entries whose session is still held somewhere (a saved tab) stay.
export function withoutPendingStarts(state: State, held: (id: string) => boolean): State {
  const starts = pendingStarts(state)
  const kept = Object.fromEntries(Object.entries(starts).filter(([id]) => held(id)))
  return Object.keys(kept).length === Object.keys(starts).length ? state : withStarts(state, kept)
}

export const restartOf = (start: PendingStart, nowMs: number): 'again' | 'lost' =>
  nowMs - start.at > PENDING_START_MS ? 'lost' : 'again'
