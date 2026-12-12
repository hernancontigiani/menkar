// Run in the window that asks: the installed families whose i and W are as wide, one per line.
// Chromium answers without asking the person. The page must be a secure context, as a file is.
export const MONOSPACE_SCRIPT = `(async () => {
  const fonts = await queryLocalFonts()
  const families = [...new Set(fonts.map((font) => font.family))]
  const context = document.createElement('canvas').getContext('2d')
  const width = (family, text) => {
    context.font = '16px "' + family.replaceAll('"', '') + '"'
    return context.measureText(text).width
  }
  return families.filter((family) => width(family, 'i') === width(family, 'W')).join('\\n')
})()`

export const FONTS_TIMEOUT_MS = 5000

export interface AskingWindow {
  executeJavaScript(code: string): Promise<unknown>
}

export function fontsFromWindow(
  asking: AskingWindow,
  timeoutMs: number = FONTS_TIMEOUT_MS,
): Promise<string> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs} ms`)), timeoutMs)
  })
  const answer = asking.executeJavaScript(MONOSPACE_SCRIPT).then((lines) => {
    if (typeof lines !== 'string') throw new Error('the window answered no list')
    return lines
  })
  return Promise.race([answer, late]).finally(() => clearTimeout(timer))
}
