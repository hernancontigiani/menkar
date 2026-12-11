// On macOS a watch can miss a change, so a folder is read again with no event: shortly after any
// watch starts or ends, and every so often. Here no event is ever delivered, and each thing Menkar
// follows by a watch still gets to what changed. Runs on every system.
import { mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { now } from '../../../src/core/clock'
import { sessionStartsDir } from '../../../src/core/context/statusline'
import { agentPaths } from '../../../src/core/paths'
import { SessionsService } from '../../../src/core/sessions/service'
import { parseSettings } from '../../../src/core/settings'
import { REREAD_MS, rereading, SETTLE_MS } from '../../../src/main/platform/reread'
import type { WatchFolder } from '../../../src/main/platform/types'
import { ID, jsonl, user } from '../../factories/transcript'

// The watched folders, and what each would be told by an event.
const deaf = vi.hoisted(() => ({
  watched: new Map<string, (name: string | null) => void>(),
  sent: [] as unknown[],
}))
const silent: WatchFolder = (folder, _options, changed) => {
  deaf.watched.set(folder, changed)
  return { close: () => deaf.watched.delete(folder), on: () => {}, unref: () => {} }
}

vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => '/nowhere' },
  BrowserWindow: {
    getAllWindows: () => [
      {
        isDestroyed: () => false,
        webContents: { send: (_channel: string, payload: unknown) => deaf.sent.push(payload) },
      },
    ],
  },
  dialog: {},
  shell: {},
}))
vi.mock('../../../src/main/platform', () => ({ platform: () => ({ watch: silent }) }))

const { watchPaneStarts } = await import('../../../src/main/pane-starts')
const { bufferState, openBuffer, releaseBuffersExcept } = await import('../../../src/main/files')
const { filesOf, startProjectFiles, syncShown } = await import('../../../src/main/project-files')
const { sessions } = await import('../../../src/main/sessions')
const { startContextReadings, trackContext } = await import('../../../src/main/context')

const root = join(process.env.MENKAR_TEST_ROOT ?? '', 'missed')
// What a system that reads the folder again calls.
const reread = (folder: string) => deaf.watched.get(folder)?.(null)
const settled = (check: () => void) => vi.waitFor(check, { timeout: 2000, interval: 5 })

beforeEach(() => {
  deaf.watched.clear()
  deaf.sent = []
  rmSync(root, { recursive: true, force: true })
  mkdirSync(root, { recursive: true })
})

describe('a folder read again', () => {
  afterEach(() => vi.useRealTimers())

  const setUp = () => {
    vi.useFakeTimers()
    const calls: string[] = []
    const watch = rereading(silent)
    const start = (folder: string, options = {}) =>
      watch(folder, options, (name) => calls.push(`${folder} ${name}`))
    return { calls, start }
  }

  test('soon after any watch of the process starts or ends, every one of them', () => {
    const { calls, start } = setUp()
    start('/a')
    vi.advanceTimersByTime(SETTLE_MS)
    expect(calls).toEqual(['/a null'])
    const b = start('/b')
    vi.advanceTimersByTime(SETTLE_MS)
    expect(calls.slice(1)).toEqual(['/a null', '/b null'])
    b.close()
    vi.advanceTimersByTime(SETTLE_MS)
    expect(calls.slice(3)).toEqual(['/a null'])
  })

  test('every so often, at its own pace, until it is closed', () => {
    const { calls, start } = setUp()
    start('/slow', { rereadMs: 60_000 })
    const a = start('/a')
    vi.advanceTimersByTime(SETTLE_MS)
    calls.length = 0
    vi.advanceTimersByTime(REREAD_MS * 3)
    expect(calls).toEqual(['/a null', '/a null', '/a null'])
    a.close()
    vi.advanceTimersByTime(60_000)
    expect(calls.filter((c) => c.startsWith('/a'))).toHaveLength(3)
    expect(calls).toContain('/slow null')
  })

  test('one its caller looks at by itself is not, but starting it has the others read', () => {
    const { calls, start } = setUp()
    start('/a')
    vi.advanceTimersByTime(SETTLE_MS)
    start('/polled', { polled: true })
    vi.advanceTimersByTime(SETTLE_MS)
    expect(calls).toEqual(['/a null', '/a null'])
    vi.advanceTimersByTime(REREAD_MS * 2)
    expect(calls.some((c) => c.startsWith('/polled'))).toBe(false)
  })
})

describe('a cleared or resumed tab', () => {
  const dir = sessionStartsDir()
  let followed: string[] = []
  let stop = () => {}
  let seconds = 0
  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    followed = []
  })
  afterEach(() => stop())
  const start = () => {
    stop = watchPaneStarts((pane, id, source) => followed.push(`${pane} ${id} ${source}`), silent)
  }
  const record = (pane: string, id: string, source = 'clear') => {
    seconds += 1
    const at = now() + seconds * 1000
    const path = join(dir, `${id}.json`)
    writeFileSync(
      path,
      JSON.stringify({ session_id: id, source, at: new Date(at).toISOString(), pane }),
    )
    utimesSync(path, at / 1000, at / 1000)
    utimesSync(dir, at / 1000, at / 1000)
  }

  test('its record written with no event is followed, once', async () => {
    start()
    record('p1', 's1')
    reread(dir)
    await settled(() => expect(followed).toEqual(['p1 s1 clear']))
    record('p2', 's2', 'resume')
    await settled(() => {
      reread(dir)
      expect(followed).toContain('p2 s2 resume')
    })
    expect(followed).toEqual(['p1 s1 clear', 'p2 s2 resume'])
  })

  test('several missed ones are followed in their order', async () => {
    start()
    record('p1', 'z-first')
    record('p1', 'a-second')
    reread(dir)
    await settled(() => expect(followed).toEqual(['p1 z-first clear', 'p1 a-second clear']))
  })

  test('one missed is not followed once a later one was: the tab is not taken back', async () => {
    start()
    record('p1', 'missed')
    record('p1', 'later')
    deaf.watched.get(dir)?.('later.json')
    await settled(() => expect(followed).toEqual(['p1 later clear']))
    record('p2', 'other')
    await settled(() => {
      reread(dir)
      expect(followed).toContain('p2 other clear')
    })
    expect(followed).toEqual(['p1 later clear', 'p2 other clear'])
  })

  test('a compaction told twice, by its event and by the reading, is told once; a second one is', async () => {
    start()
    record('p1', 's1', 'compact')
    reread(dir)
    await settled(() => expect(followed).toHaveLength(1))
    deaf.watched.get(dir)?.('s1.json')
    record('p1', 's1', 'compact')
    deaf.watched.get(dir)?.('s1.json')
    await settled(() => expect(followed).toHaveLength(2))
    await new Promise((done) => setTimeout(done, 50))
    expect(followed).toHaveLength(2)
  })

  test.each([
    ['the folder’s reading', null],
    ['an event', 's1.json'],
  ])('nothing is followed once it is stopped, even a record %s was already at', async (_, name) => {
    start()
    record('p1', 's1')
    deaf.watched.get(dir)?.(name)
    stop()
    await new Promise((done) => setTimeout(done, 50))
    expect(followed).toEqual([])
  })

  test('a record an earlier run left is not followed', async () => {
    const path = join(dir, 'old.json')
    writeFileSync(
      path,
      JSON.stringify({ session_id: 'old', source: 'clear', at: '2026-01-01T00:00:00', pane: 'p9' }),
    )
    utimesSync(path, 1_700_000_000, 1_700_000_000)
    start()
    record('p1', 's1')
    reread(dir)
    await settled(() => expect(followed).toEqual(['p1 s1 clear']))
  })
})

test('an open file changed with no event shows its new text', async () => {
  const path = join(root, 'notes.md')
  writeFileSync(path, 'one')
  expect(await openBuffer(path)).toEqual({ path })
  writeFileSync(path, 'two')
  reread(dirname(path))
  await settled(() => expect(bufferState(path)?.text).toBe('two'))
  releaseBuffersExcept(new Set())
  expect(deaf.watched.size).toBe(0)
})

test("a project's new file appears with no event, and nothing is told when nothing changed", async () => {
  const listed = vi.fn()
  startProjectFiles({
    projects: () => [{ id: 'p', name: 'shop', filesFolder: 'shop' }] as never,
    settings: () => ({ ...parseSettings({}), files_root: root }),
    named: () => {},
    openFiles: () => new Set(),
    listed,
  })
  const folder = join(root, 'shop', 'files')
  mkdirSync(folder, { recursive: true })
  syncShown(new Set(['p']))
  await settled(() => expect(listed).toHaveBeenCalledOnce())
  reread(folder)
  await new Promise((done) => setTimeout(done, 50))
  expect(listed).toHaveBeenCalledOnce()
  writeFileSync(join(folder, 'a.txt'), 'a')
  reread(folder)
  await settled(() => expect(filesOf('p').map((f) => f.name)).toEqual(['a.txt']))
  expect(listed).toHaveBeenCalledTimes(2)
  syncShown(new Set())
})

test("a session's context read again with no event reaches the windows", async () => {
  let percentage = 10
  const stop = startContextReadings()
  trackContext('s1', '/t.jsonl', {
    read: async () => ({ percentage, window: 200_000, exact: true }) as never,
  } as never)
  await settled(() => expect(deaf.sent).toHaveLength(1))
  percentage = 60
  const [folder] = [...deaf.watched.keys()]
  reread(folder ?? '')
  await settled(() =>
    expect(deaf.sent.at(-1)).toMatchObject({ sessionId: 's1', reading: { percentage: 60 } }),
  )
  stop()
})

test('a session written with no event is listed', async () => {
  const projects = join(root, 'claude')
  const folder = join(projects, '-home-demo-api')
  mkdirSync(folder, { recursive: true })
  const service = new SessionsService({
    roots: () => ({ claudeProjects: projects }),
    installed: async () => ({ claude: true }),
    debounceMs: 5,
    watch: silent,
  })
  expect(await service.list()).toEqual([])
  expect([...deaf.watched.keys()]).toContain(folder)
  writeFileSync(join(folder, `${ID}.jsonl`), jsonl([user('hi', { cwd: '/home/demo/api' })]))
  reread(folder)
  await settled(() => expect(service.listNow().map((s) => s.id)).toEqual([ID]))
  service.stop()
})

test("the app's own sessions are followed by the system's watch", async () => {
  mkdirSync(agentPaths().claudeProjects, { recursive: true })
  await sessions.list()
  expect([...deaf.watched.keys()]).toContain(agentPaths().claudeProjects)
  sessions.stop()
})
