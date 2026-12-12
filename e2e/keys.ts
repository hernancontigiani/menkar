// A shortcut pressed by its action, as the keys table has it on the system the suite runs on, so one
// spec runs on Linux and on a Mac.
import type { Page } from '@playwright/test'
import { chordsOf, type KeySystem, SHORTCUTS, type ShortcutId } from '../src/core/shortcuts'
import { MAC } from './system'

export const KEYS: KeySystem = MAC ? 'mac' : 'linux'

// The modifier a link is clicked with and a switcher is held with: Ctrl, or Cmd.
export const COMMAND = MAC ? 'Meta' : 'Control'

// Playwright's name for the row's first chord: Control+Shift+T on Linux, Meta+T on a Mac.
export function chord(id: ShortcutId): string {
  const row = SHORTCUTS.find((candidate) => candidate.id === id)
  const first = row ? chordsOf(row, KEYS)[0] : undefined
  if (!first) throw new Error(`no chord for ${id}`)
  const key = first.code ?? first.key ?? ''
  return [
    ...(first.ctrl ? ['Control'] : []),
    ...(first.meta ? ['Meta'] : []),
    ...(first.shift ? ['Shift'] : []),
    key === ',' ? 'Comma' : key.length === 1 && first.shift ? key.toUpperCase() : key,
  ].join('+')
}

export async function press(page: Page, id: ShortcutId): Promise<void> {
  await page.keyboard.press(chord(id))
}
