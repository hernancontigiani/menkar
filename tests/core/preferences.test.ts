import { describe, expect, test } from 'vitest'
import { monospaceFamilies, validSetting } from '../../src/core/preferences'
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/settings'

describe('the monospace families Settings offers', () => {
  test('one per family, its aliases dropped, sorted', () => {
    expect(
      monospaceFamilies('Ubuntu Mono\nDejaVu Sans Mono,DejaVu Sans Mono Book\nUbuntu Mono\n\n'),
    ).toEqual(['DejaVu Sans Mono', 'Ubuntu Mono'])
  })

  test('emoji, SignWriting, symbol and dingbat fonts that claim to be monospace are left out', () => {
    const listed = [
      'Noto Color Emoji',
      'Noto Sans SignWriting',
      'Standard Symbols PS',
      'Wingdings 2',
      'Webdings',
      'Zapf Dingbats',
      'Menlo',
    ]
    expect(monospaceFamilies(listed.join('\n'))).toEqual(['Menlo'])
  })
})

describe('the maximum context wanted is whole tokens, none or from 100K to 2M', () => {
  test.each([
    [0, 0],
    [400_000, 400_000],
    [100_000, 100_000],
    [2_000_000, 2_000_000],
    [50_000, null],
    [99_999, null],
    [2_000_001, null],
    [400_000.5, null],
    ['x', null],
    ['400000', null],
  ])('%j saves as %j', (value, expected) => {
    expect(validSetting('context_max', value)).toBe(expected)
  })

  test('none by default, and a saved value out of range reads as none', () => {
    expect(DEFAULT_SETTINGS.context_max).toBe(0)
    expect(parseSettings({ context_max: 400_000 }).context_max).toBe(400_000)
    expect(parseSettings({ context_max: 50_000 }).context_max).toBe(0)
    expect(parseSettings({ context_max: 'big' }).context_max).toBe(0)
  })
})

describe('the cache nudge floor is whole tokens, 0 for never or from 50K to 2M', () => {
  test.each([
    [0, 0],
    [150_000, 150_000],
    [50_000, 50_000],
    [2_000_000, 2_000_000],
    [49_999, null],
    [2_000_001, null],
    ['x', null],
    ['150000', null],
  ])('%j saves as %j', (value, expected) => {
    expect(validSetting('nudge_floor', value)).toBe(expected)
  })

  test('150,000 by default, and a saved value out of range reads as the default', () => {
    expect(DEFAULT_SETTINGS.nudge_floor).toBe(150_000)
    expect(parseSettings({}).nudge_floor).toBe(150_000)
    expect(parseSettings({ nudge_floor: 0 }).nudge_floor).toBe(0)
    expect(parseSettings({ nudge_floor: 300_000 }).nudge_floor).toBe(300_000)
    expect(parseSettings({ nudge_floor: 49_999 }).nudge_floor).toBe(150_000)
  })
})
