// Rewrites after idle: a session's main-chain request that writes most of its context into the
// cache again because the cache its previous request left has outlived its life. Read per request
// from an agent's cache and stored in the history, which has no statusline report for the past, so
// the life is inferred from the writes themselves.
import { cost, requestModel } from './prices'

// The share of a request's prompt written, not "nothing read": a cold session can still read a
// prefix (tools, system prompt) another session cached, and that read must not hide the rewrite.
export const REWRITE_SHARE = 0.5
// The transcript's timestamps are the responses', not the requests': a request sent just before
// the life ended can carry a timestamp a little after it.
export const GAP_SLACK_S = 30

const LIFE_5M = 300
const LIFE_1H = 3600

// One main-chain request of a session, as an agent's cache keeps it.
export interface MainRequest {
  readonly messageId: string
  readonly requestId: string
  readonly at: number
  readonly model: string
  readonly input: number
  readonly output: number
  readonly cacheWrite: number
  readonly cacheWrite1h: number
  readonly cacheRead: number
}

export interface IdleRewrite {
  readonly messageId: string
  readonly requestId: string
  readonly at: number
  // the request's price key, Haiku 5.5's long prompts marked as such
  readonly model: string
  // its cache write, and the 1-hour part of it
  readonly tokens: number
  readonly tokens1h: number
  // seconds since the session's previous main-chain request
  readonly gap: number
}

// A write with a 1-hour part and no 5-minute part lives an hour; any 5-minute part governs, so a
// cache is never taken for warm longer than it is.
export function lifeOf(write: Pick<MainRequest, 'cacheWrite' | 'cacheWrite1h'>): number {
  return write.cacheWrite1h > 0 && write.cacheWrite - write.cacheWrite1h <= 0 ? LIFE_1H : LIFE_5M
}

// The rewrites among `requests`, a session's main-chain requests in order. `before` is the
// session's request just before the first of them, with the life of the last write at or before
// it (null when it wrote nothing yet); without it the first request has no previous one.
export function findIdleRewrites(
  requests: readonly MainRequest[],
  before: { readonly at: number; readonly life: number | null } | null = null,
): IdleRewrite[] {
  const found: IdleRewrite[] = []
  let previous = before?.at ?? null
  let life = before?.life ?? null
  for (const r of requests) {
    const gap = previous === null ? null : r.at - previous
    const prompt = r.input + r.cacheWrite + r.cacheRead
    if (
      gap !== null &&
      life !== null &&
      gap >= life - GAP_SLACK_S &&
      r.cacheWrite > 0 &&
      r.cacheWrite >= REWRITE_SHARE * prompt
    ) {
      found.push({
        messageId: r.messageId,
        requestId: r.requestId,
        at: r.at,
        model: requestModel(r.model, r),
        tokens: r.cacheWrite,
        tokens1h: r.cacheWrite1h,
        gap,
      })
    }
    previous = r.at
    if (r.cacheWrite > 0) life = lifeOf(r)
  }
  return found
}

// A rewrite's list-price cost at the row in force on its day; null for a model with no price.
export function rewriteCost(
  rewrite: Pick<IdleRewrite, 'model' | 'at' | 'tokens' | 'tokens1h'>,
): number | null {
  return cost(rewrite.model, rewrite.at, {
    input: 0,
    output: 0,
    cacheWrite: rewrite.tokens,
    cacheWrite1h: rewrite.tokens1h,
    cacheRead: 0,
  })
}
