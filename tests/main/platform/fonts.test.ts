import { describe, expect, test } from 'vitest'
import { fontsFromWindow, MONOSPACE_SCRIPT } from '../../../src/main/platform/fonts'

describe("the Mac's monospace fonts, read in the asking window", () => {
  test('the script is the same text every time: nothing is put into it', () => {
    expect(MONOSPACE_SCRIPT).not.toContain('${')
    expect(MONOSPACE_SCRIPT).toContain('queryLocalFonts()')
  })

  test('the families the window answers, one per line', async () => {
    const asked: string[] = []
    const lines = await fontsFromWindow({
      executeJavaScript: async (code) => {
        asked.push(code)
        return 'Menlo\nMonaco'
      },
    })
    expect(lines).toBe('Menlo\nMonaco')
    expect(asked).toEqual([MONOSPACE_SCRIPT])
  })

  test('a window that does not answer in time is refused', async () => {
    await expect(
      fontsFromWindow({ executeJavaScript: () => new Promise(() => {}) }, 50),
    ).rejects.toThrow('no answer within 50 ms')
  })

  test('an answer that is not a list is refused', async () => {
    await expect(fontsFromWindow({ executeJavaScript: async () => undefined })).rejects.toThrow(
      'the window answered no list',
    )
  })
})
