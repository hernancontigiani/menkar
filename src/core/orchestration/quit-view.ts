// What the strip and the card show of a preparation to quit, for main and the renderer alike.
// Imports nothing that needs Node.

import type { Key } from '../i18n'

// One name on a line, then "and N more".
export const QUIT_NAMES_MAX = 1

// The close card's variants: today's (a close that does not end the app, or one with nothing to
// prepare), the one that ends the app, and the one shown while preparing.
export const CLOSE_CARD_VARIANTS = ['ordinary', 'endsApp', 'preparing'] as const
export type CloseCardVariant = (typeof CLOSE_CARD_VARIANTS)[number]

export const QUIT_LINE_KINDS = [
  'notPrepared',
  'notRunning',
  'unreachable',
  'blocked',
  'waiting',
  'renewing',
  'working',
  'finishing',
  'nothing',
  'ready',
] as const
export type QuitLineKind = (typeof QUIT_LINE_KINDS)[number]

// The text each state shows, for the renderer to translate.
export const QUIT_LINE_KEYS: Readonly<Record<QuitLineKind, Key>> = {
  notPrepared: 'quit.notPrepared',
  notRunning: 'quit.notRunning',
  unreachable: 'quit.unreachable',
  blocked: 'quit.blocked',
  waiting: 'quit.waiting',
  renewing: 'quit.renewing',
  working: 'quit.working',
  finishing: 'quit.finishing',
  nothing: 'quit.nothing',
  ready: 'quit.ready',
}

export type QuitLineState =
  | { readonly kind: 'notPrepared' | 'notRunning' | 'finishing' | 'nothing' | 'ready' }
  | { readonly kind: 'unreachable'; readonly orchestrator: string }
  | { readonly kind: 'waiting'; readonly orchestrator: string; readonly waitedMs: number }
  | {
      readonly kind: 'blocked' | 'renewing' | 'working'
      readonly name: string
      readonly more: number
    }

export interface QuitLine {
  readonly project: string
  readonly name: string
  readonly state: QuitLineState
}

// The time waited, as hours and minutes, never negative.
export function waitedParts(ms: number): { readonly hours: number; readonly minutes: number } {
  const minutes = Math.floor(Math.max(0, ms) / 60_000)
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 }
}
