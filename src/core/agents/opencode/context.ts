import type { Reading } from '../../context/types'
import { log } from '../../log'
import { UNREADABLE } from '../shared/db'
import type { ContextSource } from '../types'
import { parse } from './catalog'
import { dbReads } from './reads'

// The model's context limit as Menkar's OpenCode server last gave it; null while it is not known.
export type LimitOf = (
  sessionId: string,
  folder: string,
  provider: string,
  model: string,
) => number | null

let limitOf: LimitOf = () => null
let changed: (sessionId: string) => void = () => {}

// Main gives where the limits come from: the server runs there.
export function useLimits(chosen: LimitOf): void {
  limitOf = chosen
}

// The session's limit became known, or is another one.
export function limitChanged(sessionId: string): void {
  changed(sessionId)
}

// In whole percent, as OpenCode's footer shows it; with no limit known it shows none, nor does
// Menkar.
export function readingOf(
  use: {
    readonly tokens: number
    readonly limit: number | null
    readonly at?: number | null
  } | null,
): Reading | null {
  if (use === null || use.limit === null) return null
  return {
    percentage: Math.round((use.tokens / use.limit) * 100),
    window: use.limit,
    source: 'statusline',
    tokens: use.tokens,
    baseline: 0,
    ...(typeof use.at === 'number' ? { activeAt: use.at / 1000 } : {}),
  }
}

// The tokens are read on the catalog's thread, as every read of OpenCode's database is.
export const context: ContextSource = {
  read: async (sessionId, locator) => {
    try {
      const use = await dbReads().ask({ op: 'context', ...parse(locator) })
      if (use === UNREADABLE || use === null) return null
      const { tokens, at, folder, provider, model } = use
      if (!folder || !provider || !model) return null
      return readingOf({ tokens, at, limit: limitOf(sessionId, folder, provider, model) })
    } catch (error) {
      log.warn("an OpenCode session's context could not be read", { error })
      return null
    }
  },
  onChange: (listener) => {
    changed = listener
  },
}
