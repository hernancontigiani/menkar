// What the windows receive about a session's context: shared with the renderer, so nothing here
// imports Node.
export interface Reading {
  readonly percentage: number
  readonly window: number
  readonly source: 'statusline' | 'estimate'
  // The context in tokens, the figure the agent's own percentage is computed from.
  readonly tokens?: number
  // The tokens the agent's percentage leaves out of both sides.
  readonly baseline?: number
  // Unix seconds of the session's last reply.
  readonly activeAt?: number
  // Seconds: until when the prompt cache is taken for warm, margin already off, and its life. Null
  // when the agent reads a cache but has none to give; absent when the agent reads none.
  readonly cache?: { readonly until: number; readonly ttl: number } | null
}

// How long Claude Code keeps transcripts now: absent (its own default applies), a number of days
// from its settings, or a file that could not be read.
export type RetentionStatus =
  | { kind: 'unset'; defaultDays: number }
  | { kind: 'days'; days: number; by: 'user' | 'menkar'; on: boolean }
  | { kind: 'unreadable'; path: string }
