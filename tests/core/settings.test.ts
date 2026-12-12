import { describe, expect, test } from 'vitest'
import { validSetting } from '../../src/core/preferences'
import {
  DEFAULT_SETTINGS,
  parseSettings,
  SIDEBAR_MIN_WIDTH,
  settingsOf,
  UI_SCALES,
  withSetting,
} from '../../src/core/settings'
import { parseState } from '../../src/core/state'

describe('settings', () => {
  test('absent settings are the defaults', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS).toMatchObject({
      ui_style: 'classic',
      terminal_theme: 'VS Code',
      terminal_colors: 'ubuntu',
      scrollback: 10_000,
      sidebar_width: 300,
      reopen_tabs: true,
      last_agent: '',
    })
  })

  test('decision 1.31 the remembered agent is read as a string, anything else as none', () => {
    expect(parseSettings({ last_agent: 'cursor' }).last_agent).toBe('cursor')
    expect(parseSettings({ last_agent: 7 }).last_agent).toBe('')
  })

  test('TRM-56 a scrollback that is not a number keeps 10 000; a wrong-typed value takes its default', () => {
    expect(parseSettings({ scrollback: 'abc', reopen_tabs: 'no', font: 'Mono 12' })).toMatchObject({
      scrollback: 10_000,
      reopen_tabs: true,
      font: 'Mono 12',
    })
  })

  test('LOOK-8 a saved sidebar width is read back; the other settings and keys stay as they were', () => {
    const state = withSetting(
      parseState({ settings: { ui_style: 'classic', zoom: 2 }, x: 1 }),
      'sidebar_width',
      420,
    )
    expect(settingsOf(state)).toMatchObject({ sidebar_width: 420, ui_style: 'classic' })
    expect(state.rest).toEqual({
      settings: { ui_style: 'classic', zoom: 2, sidebar_width: 420 },
      x: 1,
    })
  })

  // Decision 1.172: the sidebar stops at 270 px, and a width saved below it opens at 270.
  test('a saved sidebar width of 150, 180 or 250 opens at 270; 270 and 420 are kept', () => {
    expect(SIDEBAR_MIN_WIDTH).toBe(270)
    for (const saved of [150, 180, 250, 269])
      expect(parseSettings({ sidebar_width: saved }).sidebar_width).toBe(270)
    for (const saved of [270, 420])
      expect(parseSettings({ sidebar_width: saved }).sidebar_width).toBe(saved)
  })

  test("PRF-3 the language is the system's and both notifications are on until set", () => {
    expect(parseSettings({})).toMatchObject({ language: '', notify_idle: true, notify_sound: true })
    expect(parseSettings({ language: 'es', notify_idle: false, notify_sound: 'no' })).toMatchObject(
      {
        language: 'es',
        notify_idle: false,
        notify_sound: true,
      },
    )
  })
})

test('decision 1.22: the ring edges are 60 and 80 by default, kept as a valid pair, else both defaults', () => {
  expect(parseSettings({})).toMatchObject({ ring_warn: 60, ring_full: 80 })
  expect(parseSettings({ ring_warn: 50, ring_full: 70 })).toMatchObject({
    ring_warn: 50,
    ring_full: 70,
  })
  // One edge saved, the other at its default: Preferences saves a row at a time.
  expect(parseSettings({ ring_full: 75 })).toMatchObject({ ring_warn: 60, ring_full: 75 })
  expect(parseSettings({ ring_warn: 30 })).toMatchObject({ ring_warn: 30, ring_full: 80 })
  expect(parseSettings({ ring_full: 50 })).toMatchObject({ ring_warn: 60, ring_full: 80 })
  expect(parseSettings({ ring_warn: 95, ring_full: 90 })).toMatchObject({
    ring_warn: 60,
    ring_full: 80,
  })
  expect(parseSettings({ ring_warn: 50, ring_full: 'red' })).toMatchObject({
    ring_warn: 60,
    ring_full: 80,
  })
})

// Preferences saves one row, so a yellow from 80 to 89 was saved alone while red was 90.
test.each([
  [{ ring_warn: 79 }, 79, 80],
  [{ ring_warn: 80 }, 80, 90],
  [{ ring_warn: 85 }, 85, 90],
  [{ ring_warn: 89 }, 89, 90],
  [{ ring_warn: 90 }, 60, 80],
  [{ ring_warn: 95 }, 60, 80],
  [{ ring_warn: 85.5 }, 60, 80],
  [{ ring_warn: '85' }, 60, 80],
  [{ ring_warn: 85, ring_full: 88 }, 85, 88],
  [{ ring_warn: 85, ring_full: 80 }, 60, 80],
])(
  'a yellow saved alone against the earlier red of 90 is kept: %j reads as %d and %d',
  (saved, warn, full) => {
    expect(parseSettings(saved)).toMatchObject({ ring_warn: warn, ring_full: full })
  },
)

test('decision 1.36: Interface size is one of its steps, 100 by default and for anything else; Settings saves only a step', () => {
  expect(UI_SCALES).toEqual([90, 100, 110, 125, 150])
  expect(parseSettings({}).ui_scale).toBe(100)
  expect(parseSettings({ ui_scale: 125 }).ui_scale).toBe(125)
  for (const bad of [133, '125', 0, null, 1.25])
    expect(parseSettings({ ui_scale: bad }).ui_scale).toBe(100)
  expect(validSetting('ui_scale', 150)).toBe(150)
  expect(validSetting('ui_scale', 133)).toBeNull()
  expect(validSetting('ui_scale', '110')).toBeNull()
})

test('decision 1.60: the files settings read as their defaults when absent or invalid; Settings saves only a valid one', () => {
  const defaults = settingsOf(parseState({}))
  expect([
    defaults.files_root,
    defaults.files_incoming,
    defaults.files_bring,
    defaults.files_trash_days,
  ]).toEqual(['', '', 'chooser', 30])
  const wrong = settingsOf(
    parseState({
      settings: {
        files_root: 3,
        files_incoming: null,
        files_bring: 'other',
        files_trash_days: 400,
      },
    }),
  )
  expect([
    wrong.files_root,
    wrong.files_incoming,
    wrong.files_bring,
    wrong.files_trash_days,
  ]).toEqual(['', '', 'chooser', 30])
  for (const days of [400, -1, 'x', 1.5]) expect(validSetting('files_trash_days', days)).toBeNull()
  expect(validSetting('files_trash_days', 0)).toBe(0)
  expect(validSetting('files_trash_days', 365)).toBe(365)
  expect(validSetting('files_bring', 'other')).toBeNull()
  expect(validSetting('files_bring', 'newest')).toBe('newest')
  expect(validSetting('files_root', 'relative/dir')).toBeNull()
  expect(validSetting('files_root', '/home/ana/Shared')).toBe('/home/ana/Shared')
  expect(validSetting('files_incoming', '')).toBe('')
})

// On a Mac, Option types its characters (@, [ on Spanish) unless the person makes it Alt.
test('Option as Alt is off by default, read only from a boolean, and saved as one', () => {
  expect(DEFAULT_SETTINGS.option_as_alt).toBe(false)
  expect(parseSettings({ option_as_alt: true }).option_as_alt).toBe(true)
  expect(parseSettings({ option_as_alt: 'yes' }).option_as_alt).toBe(false)
  expect(validSetting('option_as_alt', true)).toBe(true)
  expect(validSetting('option_as_alt', 1)).toBeNull()
})
