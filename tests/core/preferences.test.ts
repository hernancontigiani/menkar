import { describe, expect, test } from 'vitest'
import { monospaceFamilies } from '../../src/core/preferences'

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
