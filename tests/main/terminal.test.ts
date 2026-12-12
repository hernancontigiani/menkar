// A line of Menkar's own in a pane's terminal: shown and kept for a replay as the program's output
// is, with the offsets a window replays from still right, and never written to the program. At a
// start it waits for the program's first screen. The pty is the one thing faked, so each test decides
// what the program prints and when.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  data: (_: string) => {},
  written: [] as string[],
  resize: (_cols: number, _rows: number) => {},
  args: [] as readonly string[],
}))

vi.mock('node-pty', () => ({
  spawn: (_shell: string, args: readonly string[]) => {
    fake.args = args
    return {
      pid: 1,
      process: 'bash',
      onData: (listener: (data: string) => void) => {
        fake.data = listener
      },
      onExit: () => {},
      write: (data: string) => fake.written.push(data),
      resize: (cols: number, rows: number) => fake.resize(cols, rows),
    }
  },
}))

const { Terminal } = await import('../../src/main/terminal')

let chunks: { data: string; end: number }[] = []
const make = () =>
  new Terminal(
    { cwd: null, cols: 80, rows: 24 },
    { data: (data, end) => chunks.push({ data, end }), exit: () => {} },
  )

beforeEach(() => {
  chunks = []
  fake.written = []
  fake.resize = () => {}
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

test('a said line is in the display and the replay, its offsets follow on, and the program never gets it', () => {
  const terminal = make()
  fake.data('hello ')
  terminal.say('[Menkar] a line')
  fake.data('world')
  expect(chunks).toEqual([
    { data: 'hello ', end: 6 },
    { data: '[Menkar] a line', end: 21 },
    { data: 'world', end: 26 },
  ])
  expect(terminal.buffer).toBe('hello [Menkar] a lineworld')
  expect(terminal.end).toBe(26)
  expect(fake.written).toEqual([])
})

test("at a start the line waits until the program's output has been quiet, or until the latest", () => {
  const terminal = make()
  terminal.sayWhenQuiet('LINE', 1_000, 30_000)
  fake.data('first screen')
  vi.advanceTimersByTime(900)
  fake.data('more of it')
  vi.advanceTimersByTime(900)
  expect(terminal.buffer).toBe('first screenmore of it')
  vi.advanceTimersByTime(100)
  expect(terminal.buffer).toBe('first screenmore of itLINE')
  // shown once
  vi.advanceTimersByTime(60_000)
  expect(terminal.buffer).toBe('first screenmore of itLINE')

  const busy = make()
  busy.sayWhenQuiet('LATE', 1_000, 3_000)
  for (let n = 0; n < 5; n += 1) {
    fake.data('.')
    vi.advanceTimersByTime(700)
  }
  expect(busy.buffer).toBe('.....LATE')
  expect(fake.written).toEqual([])
})

test('a resize while the terminal closes, before its exit is reported, is no error', () => {
  const terminal = make()
  const sizes: string[] = []
  fake.resize = (cols, rows) => {
    sizes.push(`${cols}x${rows}`)
    throw new Error('ioctl(2) failed, EBADF')
  }
  expect(() => terminal.resize(100, 30)).not.toThrow()
  expect(sizes).toEqual(['100x30'])
})

test('the shell starts with its system’s arguments: a login shell on macOS, none on Linux', async () => {
  const { platform } = await import('../../src/main/platform')
  make()
  expect(fake.args).toEqual(platform().shellArgs)
  expect(fake.args).toEqual(process.platform === 'darwin' ? ['-l'] : [])
})
