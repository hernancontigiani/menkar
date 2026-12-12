// The one table of Menkar's keys (decision 1.37): each row's chords find that row and no other in
// its group, and the list shows them as keycaps.
import { expect, test } from 'vitest'
import { en } from '../../src/core/i18n/en'
import { es } from '../../src/core/i18n/es'
import {
  type Chord,
  chordsOf,
  commandHeld,
  commandKeyName,
  type KeyEventLike,
  type KeySystem,
  keycaps,
  matchShortcut as matchOn,
  SHORTCUTS,
  type ShortcutGroup,
  type ShortcutOf,
  shortcutLabel,
  shownChords as shownOn,
} from '../../src/core/shortcuts'

// Linux's keys unless a test names the system.
const matchShortcut = <G extends ShortcutGroup>(
  group: G,
  event: KeyEventLike,
  system: KeySystem = 'linux',
): ShortcutOf<G> | null => matchOn(group, event, system)
const shownChords = (row: (typeof SHORTCUTS)[number], system: KeySystem = 'linux') =>
  shownOn(row, system)

const ctrlOn = (key: string, code: string, layout?: string): KeyEventLike => ({
  key,
  code,
  ctrlKey: true,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  layout,
})

const press = (chord: Chord): KeyEventLike => {
  if (chord.char === '`')
    return { ...ctrlOn('Process', 'BracketLeft'), layout: '`', ctrlKey: chord.ctrl ?? false }
  const key = chord.key ?? (chord.code === 'Backquote' ? '`' : '')
  return {
    key: (chord.ctrl || chord.meta) && chord.shift && key.length === 1 ? key.toUpperCase() : key,
    code: chord.code ?? '',
    ctrlKey: chord.ctrl ?? false,
    shiftKey: chord.shift ?? false,
    altKey: false,
    metaKey: chord.meta ?? false,
  }
}

test('every chord of the table finds its own row in its group, and no two rows share one', () => {
  expect(SHORTCUTS.length).toBeGreaterThanOrEqual(45)
  for (const row of SHORTCUTS)
    for (const chord of row.chords)
      expect(matchShortcut(row.group, press(chord)), `${row.id} ${JSON.stringify(chord)}`).toBe(
        row.id,
      )
  const ids = SHORTCUTS.map((row) => row.id)
  expect(new Set(ids).size).toBe(ids.length)
})

test('a key with other modifiers is not the row: Ctrl+S is not Ctrl+Shift+S, Ctrl+Alt+T is nothing', () => {
  const event = (key: string, mods: Partial<KeyEventLike>): KeyEventLike => ({
    key,
    code: '',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ...mods,
  })
  expect(matchShortcut('file', event('S', { ctrlKey: true, shiftKey: true }))).toBeNull()
  expect(
    matchShortcut('window', event('T', { ctrlKey: true, shiftKey: true, altKey: true })),
  ).toBeNull()
  expect(matchShortcut('window', event('t', { ctrlKey: true }))).toBeNull()
  // After the prefix the key alone counts, Shift included: N and % are their own.
  expect(matchShortcut('prefix', event('N', { shiftKey: true }))).toBe('prefixAddExisting')
  expect(matchShortcut('prefix', event('n', {}))).toBe('prefixNextTab')
  expect(matchShortcut('prefix', event('%', { shiftKey: true }))).toBe('splitRight')
  // Away or here (decision 1.167); A with Shift is not it.
  expect(matchShortcut('prefix', event('a', {}))).toBe('away')
  expect(matchShortcut('prefix', event('A', { shiftKey: true }))).toBeNull()
  // Ctrl+` by its place, on any layout.
  expect(matchShortcut('window', { ...event('º', { ctrlKey: true }), code: 'Backquote' })).toBe(
    'drawer',
  )
})

test('every row has its description in English and Spanish', () => {
  for (const row of SHORTCUTS) {
    expect(en[row.description], row.id).toBeTruthy()
    expect(es[row.description], row.id).toBeTruthy()
  }
})

test('the list shows keycaps: Ctrl+Shift+T, F9, Ctrl+B then %, Ctrl+B then 1–9', () => {
  const caps = (id: string) => {
    const row = SHORTCUTS.find((r) => r.id === id)
    return row ? shownChords(row) : []
  }
  expect(caps('newSession')).toEqual([['Ctrl', 'Shift', 'T']])
  expect(caps('sidebar')).toEqual([['F9']])
  expect(caps('splitRight')).toEqual([
    ['Ctrl', 'B', 'v'],
    ['Ctrl', 'B', '%'],
  ])
  expect(caps('nthTab')).toEqual([['Ctrl', 'B', '1–9']])
  expect(caps('drawer')).toEqual([['Ctrl', '`']])
  expect(keycaps('window' as ShortcutGroup, { key: 'PageDown', ctrl: true })).toEqual([
    'Ctrl',
    'PgDn',
  ])
})

test('a switcher key works with Ctrl+Shift still held, as in the held project switcher', () => {
  const held = (key: string): KeyEventLike => ({
    key,
    code: '',
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
  })
  expect(matchShortcut('switcher', held('Escape'))).toBe('switcherClose')
  expect(matchShortcut('switcher', held('ArrowDown'))).toBe('switcherMove')
  expect(matchShortcut('chat', { ...held('Enter'), ctrlKey: false })).toBeNull()
})

test('Ctrl+` toggles the shell on Spanish too, where ` is a dead key right of P; Ctrl+[ on US stays the terminal Esc', () => {
  // Spanish with ibus, as observed: keydown "Process", the layout map's "`"; without ibus, "Dead".
  expect(matchShortcut('window', ctrlOn('Process', 'BracketLeft', '`'))).toBe('drawer')
  expect(matchShortcut('window', ctrlOn('Dead', 'BracketLeft', '`'))).toBe('drawer')
  // Spanish º, top left (keydown "Process" too): the key's place is US `.
  expect(matchShortcut('window', ctrlOn('Process', 'Backquote', 'º'))).toBe('drawer')
  // US, Ctrl+`.
  expect(matchShortcut('window', ctrlOn('`', 'Backquote', '`'))).toBe('drawer')
  // US Ctrl+[, also with a layout map still from Spanish after a switch.
  expect(matchShortcut('window', ctrlOn('[', 'BracketLeft', '['))).toBeNull()
  expect(matchShortcut('window', ctrlOn('[', 'BracketLeft', '`'))).toBeNull()
  // Another dead key there (´) is not the shell's, nor a key with no layout read yet.
  expect(matchShortcut('window', ctrlOn('Dead', 'BracketLeft', '´'))).toBeNull()
  expect(matchShortcut('window', ctrlOn('Process', 'BracketLeft'))).toBeNull()
  // Without Ctrl the dead key is typing.
  expect(
    matchShortcut('window', { ...ctrlOn('Process', 'BracketLeft', '`'), ctrlKey: false }),
  ).toBeNull()
})

test('on a Mac every chord of the table finds its own row in its group, and no two rows share one', () => {
  let macOwn = 0
  for (const row of SHORTCUTS) {
    if (chordsOf(row, 'mac') !== row.chords) macOwn += 1
    for (const chord of chordsOf(row, 'mac'))
      expect(
        matchShortcut(row.group, press(chord), 'mac'),
        `${row.id} ${JSON.stringify(chord)}`,
      ).toBe(row.id)
  }
  expect(macOwn).toBeGreaterThanOrEqual(16)
})

test("on a Mac the window's keys are Cmd's, and a Ctrl+letter stays the terminal's but for the prefix", () => {
  const key = (k: string, mods: Partial<KeyEventLike>): KeyEventLike => ({
    key: k,
    code: '',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ...mods,
  })
  expect(matchShortcut('window', key('t', { metaKey: true }), 'mac')).toBe('newSession')
  expect(matchShortcut('window', key('T', { ctrlKey: true, shiftKey: true }), 'mac')).toBeNull()
  expect(matchShortcut('window', key('t', { metaKey: true }), 'linux')).toBeNull()
  expect(matchShortcut('window', key('Tab', { ctrlKey: true }), 'mac')).toBe('nextTab')
  expect(matchShortcut('terminal', key('c', { metaKey: true }), 'mac')).toBe('copy')
  expect(matchShortcut('terminal', key('c', { ctrlKey: true }), 'mac')).toBeNull()
  expect(matchShortcut('terminal', key('f', { metaKey: true }), 'mac')).toBe('find')
  expect(matchShortcut('find', key('G', { metaKey: true, shiftKey: true }), 'mac')).toBe(
    'findPrevious',
  )
  expect(matchShortcut('prefix', key('b', { ctrlKey: true }), 'mac')).toBe('sendCtrlB')
  // After the prefix a key with Cmd is not the key alone.
  expect(matchShortcut('prefix', key('v', { metaKey: true }), 'mac')).toBeNull()
  expect(matchShortcut('prefix', key('v', {}), 'mac')).toBe('splitRight')
  for (const row of SHORTCUTS)
    for (const chord of chordsOf(row, 'mac')) {
      const plainCtrlLetter =
        chord.ctrl === true && /^[a-z]$/i.test(chord.key ?? '') && !(row.id === 'sendCtrlB')
      expect(plainCtrlLetter, `${row.id} ${JSON.stringify(chord)}`).toBe(false)
    }
})

test("the list shows Cmd on a Mac, and Linux's keys elsewhere", () => {
  const row = (id: string) => SHORTCUTS.find((r) => r.id === id)
  const caps = (id: string, system: KeySystem) => {
    const found = row(id)
    return found ? shownChords(found, system) : []
  }
  expect(caps('newSession', 'mac')).toEqual([['Cmd', 'T']])
  expect(caps('switcher', 'mac')).toEqual([['Cmd', 'Shift', 'K']])
  expect(caps('splitRight', 'mac')).toEqual([
    ['Ctrl', 'B', 'v'],
    ['Ctrl', 'B', '%'],
  ])
  expect(caps('drawer', 'mac')).toEqual([['Ctrl', '`']])
  expect(caps('bottom', 'mac')).toEqual([['Cmd', 'End']])
})

test("a menu's label is the row's first chord: Ctrl+Shift+T, Cmd+T, Ctrl+`", () => {
  expect(shortcutLabel('newSession', 'linux')).toBe('Ctrl+Shift+T')
  expect(shortcutLabel('newSession', 'mac')).toBe('Cmd+T')
  expect(shortcutLabel('drawer', 'mac')).toBe('Ctrl+`')
  expect(shortcutLabel('find', 'linux')).toBe('Ctrl+Shift+G')
  expect(shortcutLabel('find', 'mac')).toBe('Cmd+F')
})

test('a link and a held switcher go with Cmd on a Mac and with Ctrl on Linux', () => {
  expect(commandKeyName('mac')).toBe('Meta')
  expect(commandKeyName('linux')).toBe('Control')
  expect(commandHeld({ ctrlKey: false, metaKey: true }, 'mac')).toBe(true)
  expect(commandHeld({ ctrlKey: true, metaKey: false }, 'mac')).toBe(false)
  expect(commandHeld({ ctrlKey: true, metaKey: false }, 'linux')).toBe(true)
  expect(commandHeld({ ctrlKey: false, metaKey: true }, 'linux')).toBe(false)
})

// A key named in a catalog is Linux's on a Mac too: a tooltip takes its key from the table instead.
// Ctrl+B, the prefix, is the same on both.
test('no catalog string names a Ctrl key but the prefix, Ctrl+B', () => {
  const catalogs = { en, es }
  const named = Object.entries(catalogs).flatMap(([language, messages]) =>
    Object.entries(messages)
      .filter(([, text]) => text.replaceAll('Ctrl+B', '').includes('Ctrl'))
      .map(([key]) => `${language} ${key}`),
  )
  expect(Object.keys(en).length).toBeGreaterThan(100)
  expect(named).toEqual([])
})

// Decision 1.243: Take control and Back to reporting, on one key from anywhere in the window.
test('Ctrl+Shift+D, Cmd+Shift+D on a Mac, toggles control of the focused pane', () => {
  const d = (system: KeySystem, held: Partial<KeyEventLike>) =>
    matchShortcut(
      'window',
      {
        key: 'D',
        code: 'KeyD',
        ctrlKey: false,
        metaKey: false,
        shiftKey: true,
        altKey: false,
        ...held,
      },
      system,
    )
  expect(d('linux', { ctrlKey: true })).toBe('toggleControl')
  expect(d('mac', { metaKey: true })).toBe('toggleControl')
  expect(d('mac', { ctrlKey: true })).toBeNull()
})
