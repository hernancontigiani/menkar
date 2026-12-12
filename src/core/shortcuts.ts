// Every key Menkar handles, in one table: the handlers find their command here, and Settings and
// the prefix help list it, so what is shown is what the keys do. No Node or DOM import: the
// renderer uses it.
import type { Key } from './i18n'

export type ShortcutGroup = 'window' | 'file' | 'terminal' | 'find' | 'prefix' | 'switcher' | 'chat'

// One key with its modifiers. `key` is compared without case when Ctrl is held (Shift changes it),
// exactly after the prefix (N is not n); `code` names a key by its place, whatever the layout;
// `char` names the key the active layout types that character with, for a key the event does not
// name: on Spanish the ` is a dead key right of P, and with ibus its keydown is key "Process".
export interface Chord {
  readonly key?: string
  readonly code?: string
  readonly char?: string
  readonly ctrl?: boolean
  // Cmd on a Mac.
  readonly meta?: boolean
  readonly shift?: boolean
}

// Which keyboard the table is read for: a Mac's own keys, or Linux's.
export type KeySystem = 'linux' | 'mac'

interface Row {
  readonly id: string
  readonly group: ShortcutGroup
  readonly chords: readonly Chord[]
  // On a Mac, when its keys differ there.
  readonly mac?: readonly Chord[]
  readonly description: Key
  // What the list shows when the chords would read worse one by one (1–9).
  readonly shown?: readonly (readonly string[])[]
}

const ctrl = (key: string, shift = false): Chord => ({ key, ctrl: true, shift })
const cmd = (key: string, shift = false): Chord => ({ key, meta: true, shift })
const after = (...keys: string[]): Chord[] => keys.map((key) => ({ key }))

export const SHORTCUTS = [
  // The window, whatever has the focus but a dialog.
  {
    id: 'newSession',
    group: 'window',
    chords: [ctrl('t', true)],
    mac: [cmd('t')],
    description: 'shortcut.newSession',
  },
  {
    id: 'addExisting',
    group: 'window',
    chords: [ctrl('f', true)],
    mac: [cmd('f', true)],
    description: 'shortcut.addExisting',
  },
  {
    id: 'openFile',
    group: 'window',
    chords: [ctrl('o', true)],
    mac: [cmd('o')],
    description: 'shortcut.openFile',
  },
  {
    id: 'closeTab',
    group: 'window',
    chords: [ctrl('w', true)],
    mac: [cmd('w')],
    description: 'shortcut.closeTab',
  },
  {
    id: 'nextTab',
    group: 'window',
    chords: [ctrl('Tab'), ctrl('PageDown')],
    description: 'shortcut.nextTab',
  },
  {
    id: 'previousTab',
    group: 'window',
    chords: [ctrl('Tab', true), ctrl('PageUp')],
    description: 'shortcut.previousTab',
  },
  {
    id: 'settings',
    group: 'window',
    chords: [ctrl(',')],
    mac: [cmd(',')],
    description: 'shortcut.settings',
  },
  {
    id: 'switcher',
    group: 'window',
    chords: [ctrl('k', true)],
    mac: [cmd('k', true)],
    description: 'shortcut.switcher',
  },
  {
    id: 'projectSwitcher',
    group: 'window',
    chords: [ctrl('e', true)],
    mac: [cmd('e', true)],
    description: 'shortcut.projectSwitcher',
  },
  { id: 'sidebar', group: 'window', chords: [{ key: 'F9' }], description: 'shortcut.sidebar' },
  {
    id: 'newWindow',
    group: 'window',
    chords: [ctrl('n', true)],
    mac: [cmd('n')],
    description: 'shortcut.newWindow',
  },
  {
    id: 'drawer',
    group: 'window',
    chords: [
      { code: 'Backquote', ctrl: true },
      { key: '`', ctrl: true },
      { char: '`', ctrl: true },
    ],
    description: 'shortcut.drawer',
    shown: [['Ctrl', '`']],
  },
  {
    id: 'toggleControl',
    group: 'window',
    chords: [ctrl('d', true)],
    mac: [cmd('d', true)],
    description: 'shortcut.toggleControl',
  },
  // A file tab shown: the same keys are the terminal's in a terminal tab.
  { id: 'save', group: 'file', chords: [ctrl('s')], mac: [cmd('s')], description: 'shortcut.save' },
  {
    id: 'preview',
    group: 'file',
    chords: [ctrl('v', true)],
    mac: [cmd('v', true)],
    description: 'shortcut.preview',
  },
  // A terminal with the focus.
  {
    id: 'newline',
    group: 'terminal',
    chords: [{ key: 'Enter', shift: true }],
    description: 'shortcut.newline',
  },
  {
    id: 'copy',
    group: 'terminal',
    chords: [ctrl('c', true)],
    mac: [cmd('c')],
    description: 'shortcut.copy',
  },
  {
    id: 'paste',
    group: 'terminal',
    chords: [ctrl('v', true)],
    mac: [cmd('v')],
    description: 'shortcut.paste',
  },
  {
    id: 'find',
    group: 'terminal',
    chords: [ctrl('g', true)],
    mac: [cmd('f')],
    description: 'shortcut.find',
  },
  {
    id: 'bottom',
    group: 'terminal',
    chords: [ctrl('End', true)],
    mac: [cmd('End')],
    description: 'shortcut.bottom',
  },
  // The terminal's find bar.
  {
    id: 'findPrevious',
    group: 'find',
    chords: [{ key: 'Enter' }, ctrl('g', true)],
    mac: [{ key: 'Enter' }, cmd('g', true)],
    description: 'shortcut.findPrevious',
  },
  {
    id: 'findNext',
    group: 'find',
    chords: [ctrl('g')],
    mac: [cmd('g')],
    description: 'shortcut.findNext',
  },
  {
    id: 'findClose',
    group: 'find',
    chords: [{ key: 'Escape' }],
    description: 'shortcut.findClose',
  },
  // After Ctrl+B: the next key alone.
  {
    id: 'splitRight',
    group: 'prefix',
    chords: after('v', '%'),
    description: 'shortcut.splitRight',
  },
  { id: 'splitDown', group: 'prefix', chords: after('-', '"'), description: 'shortcut.splitDown' },
  {
    id: 'paneLeft',
    group: 'prefix',
    chords: after('h', 'ArrowLeft'),
    description: 'shortcut.paneLeft',
  },
  {
    id: 'paneDown',
    group: 'prefix',
    chords: after('j', 'ArrowDown'),
    description: 'shortcut.paneDown',
  },
  { id: 'paneUp', group: 'prefix', chords: after('k', 'ArrowUp'), description: 'shortcut.paneUp' },
  {
    id: 'paneRight',
    group: 'prefix',
    chords: after('l', 'ArrowRight'),
    description: 'shortcut.paneRight',
  },
  { id: 'nextPane', group: 'prefix', chords: after('Tab'), description: 'shortcut.nextPane' },
  { id: 'zoom', group: 'prefix', chords: after('z'), description: 'shortcut.zoom' },
  { id: 'closePane', group: 'prefix', chords: after('x'), description: 'shortcut.closePane' },
  {
    id: 'prefixNewSession',
    group: 'prefix',
    chords: after('c'),
    description: 'shortcut.newSession',
  },
  { id: 'prefixNextTab', group: 'prefix', chords: after('n'), description: 'shortcut.nextTab' },
  {
    id: 'prefixPreviousTab',
    group: 'prefix',
    chords: after('p'),
    description: 'shortcut.previousTab',
  },
  {
    id: 'nthTab',
    group: 'prefix',
    chords: after('1', '2', '3', '4', '5', '6', '7', '8', '9'),
    description: 'shortcut.nthTab',
    shown: [['1–9']],
  },
  {
    id: 'prefixAddExisting',
    group: 'prefix',
    chords: after('N'),
    description: 'shortcut.addExisting',
  },
  { id: 'renameTab', group: 'prefix', chords: after('T'), description: 'shortcut.renameTab' },
  { id: 'prefixCloseTab', group: 'prefix', chords: after('X'), description: 'shortcut.closeTab' },
  { id: 'goToAgent', group: 'prefix', chords: after('g'), description: 'shortcut.goToAgent' },
  {
    id: 'openFilesFolder',
    group: 'prefix',
    chords: after('f'),
    description: 'shortcut.openFilesFolder',
  },
  {
    id: 'openPaneFolder',
    group: 'prefix',
    chords: after('o'),
    description: 'shortcut.openPaneFolder',
  },
  { id: 'prefixSidebar', group: 'prefix', chords: after('b'), description: 'shortcut.sidebar' },
  { id: 'prefixSettings', group: 'prefix', chords: after('s'), description: 'shortcut.settings' },
  { id: 'away', group: 'prefix', chords: after('a'), description: 'shortcut.away' },
  { id: 'help', group: 'prefix', chords: after('?'), description: 'shortcut.help' },
  { id: 'sendCtrlB', group: 'prefix', chords: [ctrl('b')], description: 'shortcut.sendCtrlB' },
  // The quick switcher and Go to agent.
  {
    id: 'switcherMove',
    group: 'switcher',
    chords: after('ArrowDown', 'ArrowUp'),
    description: 'shortcut.switcherMove',
  },
  {
    id: 'switcherOpen',
    group: 'switcher',
    chords: after('Enter'),
    description: 'shortcut.switcherOpen',
  },
  {
    id: 'switcherClose',
    group: 'switcher',
    chords: after('Escape'),
    description: 'shortcut.switcherClose',
  },
  // A chat tab's message field.
  { id: 'chatSend', group: 'chat', chords: after('Enter'), description: 'shortcut.chatSend' },
] as const satisfies readonly Row[]

export type ShortcutId = (typeof SHORTCUTS)[number]['id']
export type ShortcutOf<G extends ShortcutGroup> = Extract<
  (typeof SHORTCUTS)[number],
  { group: G }
>['id']

export interface KeyEventLike {
  readonly key: string
  readonly code: string
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
  // The active layout's character for `code`, unmodified (a dead key gives its own character).
  readonly layout?: string | undefined
}

// Only a key the event leaves unnamed: the layout read may lag a layout switch, and on US the same
// key is Ctrl+[, the terminal's Esc, which arrives named.
const UNNAMED: ReadonlySet<string> = new Set(['Dead', 'Process'])
function typedOnLayout(char: string, event: KeyEventLike): boolean {
  return UNNAMED.has(event.key) && event.layout === char
}

// Ctrl, or Cmd, held alone among the command modifiers, as the window has always read Ctrl.
const ctrlOf = (event: KeyEventLike) => event.ctrlKey && !event.altKey && !event.metaKey
const metaOf = (event: KeyEventLike) => event.metaKey && !event.altKey && !event.ctrlKey

function matches(
  group: ShortcutGroup,
  chord: Chord,
  event: KeyEventLike,
  system: KeySystem,
): boolean {
  if (chord.char !== undefined) {
    if (!typedOnLayout(chord.char, event)) return false
  } else if (chord.code !== undefined) {
    if (event.code !== chord.code) return false
  } else if (chord.ctrl || chord.meta) {
    if (event.key.toLowerCase() !== chord.key?.toLowerCase()) return false
  } else if (event.key !== chord.key) return false
  // After the prefix a key stands alone: `%` and `N` come with Shift.
  if (group === 'prefix' && !chord.ctrl)
    return !ctrlOf(event) && !(system === 'mac' && metaOf(event))
  // A switcher's keys work with any modifier held: the project switcher is open while its keys are.
  if (group === 'switcher') return true
  if (group === 'chat') return !event.shiftKey || chord.shift === true
  return (
    (chord.ctrl ?? false) === ctrlOf(event) &&
    (chord.meta ?? false) === metaOf(event) &&
    (chord.shift ?? false) === event.shiftKey
  )
}

// A row's chords on this system.
export function chordsOf(row: (typeof SHORTCUTS)[number], system: KeySystem): readonly Chord[] {
  const own = row as Row
  return system === 'mac' && own.mac ? own.mac : own.chords
}

function rowOf(group: ShortcutGroup, event: KeyEventLike, system: KeySystem): string | null {
  for (const row of SHORTCUTS) {
    if (row.group !== group) continue
    if (chordsOf(row, system).some((chord) => matches(group, chord, event, system))) return row.id
  }
  return null
}

// The command of a group that this key is, if any.
export function matchShortcut<G extends ShortcutGroup>(
  group: G,
  event: KeyEventLike,
  system: KeySystem,
): ShortcutOf<G> | null {
  return rowOf(group, event, system) as ShortcutOf<G> | null
}

const NAMES: Readonly<Record<string, string>> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Escape: 'Esc',
  Backquote: '`',
}

// A chord as the keycaps it is pressed with; after the prefix, Ctrl+B comes first.
export function keycaps(group: ShortcutGroup, chord: Chord): string[] {
  const name = chord.code ?? chord.key ?? chord.char ?? ''
  const cap = NAMES[name] ?? (name.length === 1 ? name.toUpperCase() : name)
  const shown = group === 'prefix' && !chord.ctrl ? (NAMES[name] ?? name) : cap
  return [
    ...(group === 'prefix' ? ['Ctrl', 'B'] : []),
    ...(chord.ctrl ? ['Ctrl'] : []),
    ...(chord.meta ? ['Cmd'] : []),
    ...(chord.shift ? ['Shift'] : []),
    shown,
  ]
}

// Each row's ways to press it, as keycaps: the list in Settings and the prefix help read these.
export function shownChords(row: (typeof SHORTCUTS)[number], system: KeySystem): string[][] {
  const custom = (row as Row).shown
  if (custom)
    return custom.map((caps) => [...(row.group === 'prefix' ? ['Ctrl', 'B'] : []), ...caps])
  return chordsOf(row, system).map((chord) => keycaps(row.group, chord))
}

// A row's first way to press it, as a menu shows beside its item: Ctrl+Shift+T, Cmd+T.
export function shortcutLabel(id: ShortcutId, system: KeySystem): string {
  const row = SHORTCUTS.find((candidate) => candidate.id === id)
  return row ? (shownChords(row, system)[0]?.join('+') ?? '') : ''
}

// The modifier the table's own keys are held with: a link opens with it held, and a switcher
// opened with it held chooses when it is let go.
export function commandKeyName(system: KeySystem): 'Control' | 'Meta' {
  return system === 'mac' ? 'Meta' : 'Control'
}

export function commandHeld(
  event: { readonly ctrlKey: boolean; readonly metaKey: boolean },
  system: KeySystem,
): boolean {
  return system === 'mac' ? event.metaKey : event.ctrlKey
}
