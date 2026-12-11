// What OpenCode's server leaves when it has to be ended by force. OpenCode starts each MCP server in
// a process group of its own, so a signal to the server's group does not reach it. The server here
// is a stand-in that starts one child as OpenCode does, and another at each SIGTERM it outlives.
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addSink } from '../../../../src/core/log'
import { READ_WAIT_MS, type System } from '../../../../src/main/agents/opencode/leftovers'
import {
  KILL_AFTER_MS,
  LEFT_WAIT_MS,
  OpenCodeServer,
  TERM_AFTER_MS,
} from '../../../../src/main/agents/opencode/server'
import { platform } from '../../../../src/main/platform'
import { allReaped, reaping } from '../../../../src/main/reap'
import { processAlive as alive } from '../../../factories/processes'

const root = join(process.env.MENKAR_TEST_ROOT ?? '', 'opencode-leftovers')
const command = join(root, 'opencode')
const pidsFile = join(root, 'pids')
const mcpFile = join(root, 'mcp.cjs')

// An MCP server that ignores its input and SIGTERM. Its pid is written once its handler is in place:
// a signal before that would end it. With FAKE_HELPER it starts another such process, in a session
// of its own, once the server is dead.
const MCP = `const parent = process.ppid
process.on('SIGTERM', () => {})
let helped = process.env.FAKE_HELPER !== '1'
setInterval(() => {
  if (helped || process.ppid === parent) return
  helped = true
  require('node:child_process').spawn(process.execPath, [__filename], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, FAKE_HELPER: '' },
  })
}, 50)
require('node:fs').appendFileSync(${JSON.stringify(pidsFile)}, process.pid + '\\n')
`

const SERVER = `#!/usr/bin/env node
const ends = process.env.FAKE_ENDS
const startMcpServer = () =>
  require('node:child_process').spawn(process.execPath, [${JSON.stringify(mcpFile)}], {
    detached: true,
    stdio: 'ignore',
  })
process.stdin.resume()
process.stdin.on('end', () => ends === 'with its input' && process.exit(0))
if (ends !== 'of SIGTERM')
  process.on('SIGTERM', () => (ends === 'on SIGTERM' ? process.exit(0) : startMcpServer()))
startMcpServer()
const port = Number(process.argv[process.argv.indexOf('--port') + 1])
require('node:http')
  .createServer((_request, response) => response.end('{}'))
  .listen(port, '127.0.0.1', () => console.log(JSON.stringify({ url: 'http://127.0.0.1:' + port })))
`

let started: number[] = []
let servers: OpenCodeServer[] = []
let lines: string[] = []
let removeSink = () => {}

beforeEach(() => {
  rmSync(root, { recursive: true, force: true })
  mkdirSync(root, { recursive: true })
  writeFileSync(mcpFile, MCP)
  writeFileSync(command, SERVER)
  chmodSync(command, 0o755)
  lines = []
  removeSink = addSink((line) => lines.push(line))
})
afterEach(async () => {
  for (const pid of [...started, ...written()]) if (alive(pid)) process.kill(pid, 'SIGKILL')
  for (const server of servers) server.stop()
  await allReaped()
  started = []
  servers = []
  removeSink()
  vi.unstubAllEnvs()
}, 20_000)

const written = (): number[] =>
  existsSync(pidsFile) ? readFileSync(pidsFile, 'utf8').split('\n').filter(Boolean).map(Number) : []

async function firstWritten(): Promise<number> {
  await vi.waitFor(() => expect(written()).toHaveLength(1), { timeout: 5_000 })
  return written()[0] ?? 0
}

interface Sent {
  readonly target: number
  readonly signal: string
}

// The real system, with every signal and every reading written down.
function watched(changes: Partial<System> = {}): { system: System; sent: Sent[]; read: number[] } {
  const sent: Sent[] = []
  const read: number[] = []
  const system: System = {
    descendants: (pid, levels) => {
      read.push(pid)
      return platform().descendants(pid, levels)
    },
    starts: (pids) => platform().starts(pids),
    ...changes,
    kill: (target, signal) => {
      sent.push({ target, signal })
      process.kill(target, signal)
    },
  }
  return { system, sent, read }
}

// `on SIGTERM` exits with a code, as OpenCode does; `of SIGTERM` dies of it.
type Ends = 'with its input' | 'on SIGTERM' | 'of SIGTERM' | 'by force'

async function running(ends: Ends, system?: System) {
  vi.stubEnv('FAKE_ENDS', ends)
  const server = new OpenCodeServer({ command, ...(system ? { system } : {}) })
  servers.push(server)
  await server.acquire('pane-1')
  const pid = server.pid() ?? 0
  started.push(pid)
  const mcp = await firstWritten()
  expect(alive(pid)).toBe(true)
  expect(alive(mcp)).toBe(true)
  return { server, pid, mcp }
}

test('a server that ignores its input and SIGTERM is killed, and so are its MCP servers, which ignore both too, one started after the SIGTERM included; a quit waits for that, and what was not under the server is left alone', async () => {
  const apart = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], {
    detached: true,
    stdio: 'ignore',
  })
  started.push(apart.pid ?? 0)
  const { server, pid } = await running('by force')
  server.release('pane-1')
  expect(reaping()).toBe(true)
  await allReaped()
  expect(written()).toHaveLength(2)
  await vi.waitFor(() => expect([pid, ...written()].filter(alive)).toEqual([]), { timeout: 2_000 })
  expect(alive(apart.pid ?? 0)).toBe(true)
  expect(reaping()).toBe(false)
  const logged = lines.filter((l) => l.includes("outlived OpenCode's server"))
  for (const mcp of written())
    expect(logged.filter((l) => l.includes(`pid=${mcp} `))).toHaveLength(2)
}, 25_000)

test('a server that dies of SIGTERM and leaves its MCP server: that one is ended too', async () => {
  const { system, sent } = watched()
  const { server, pid, mcp } = await running('of SIGTERM', system)
  server.stop()
  await allReaped()
  await vi.waitFor(() => expect([pid, mcp].filter(alive)).toEqual([]), { timeout: 2_000 })
  expect(sent).toEqual([
    { target: -pid, signal: 'SIGTERM' },
    { target: mcp, signal: 'SIGTERM' },
    { target: mcp, signal: 'SIGKILL' },
  ])
}, 25_000)

test('a server that ends with its input is not read and gets no signal, nor does anything it started', async () => {
  const { system, sent, read } = watched()
  const { server, pid, mcp } = await running('with its input', system)
  server.stop()
  await allReaped()
  expect(alive(pid)).toBe(false)
  await new Promise((done) => setTimeout(done, KILL_AFTER_MS + 500))
  expect(read).toEqual([])
  expect(sent).toEqual([])
  expect(alive(mcp)).toBe(true)
}, 25_000)

test('a server that exits by itself on SIGTERM has ended its own: what it leaves gets no signal', async () => {
  const { system, sent } = watched()
  const { server, pid, mcp } = await running('on SIGTERM', system)
  server.stop()
  await allReaped()
  expect(alive(pid)).toBe(false)
  expect(sent).toEqual([{ target: -pid, signal: 'SIGTERM' }])
  expect(alive(mcp)).toBe(true)
}, 25_000)

test('what an MCP server starts once the server is dead is ended with it', async () => {
  vi.stubEnv('FAKE_HELPER', '1')
  const { server, mcp } = await running('of SIGTERM')
  server.stop()
  await allReaped()
  expect(written()).toHaveLength(2)
  expect(written()).toContain(mcp)
  await vi.waitFor(() => expect(written().filter(alive)).toEqual([]), { timeout: 2_000 })
}, 25_000)

test('a recorded pid that has another start time by then gets no signal', async () => {
  const { system, sent } = watched({
    starts: async (pids) => new Map(pids.map((pid) => [pid, 'another start'])),
  })
  const { server, pid, mcp } = await running('by force', system)
  server.stop()
  await allReaped()
  expect(sent).toEqual([
    { target: -pid, signal: 'SIGTERM' },
    { target: -pid, signal: 'SIGKILL' },
  ])
  expect(alive(mcp)).toBe(true)
}, 25_000)

test.each<[string, Partial<System>]>([
  ['fails', { starts: () => Promise.reject(new Error('ps did not run')) }],
  ['never answers', { starts: () => new Promise(() => {}) }],
])(
  'when the reading of what is left %s, nothing of it is signalled, that is logged, and the quit goes on',
  async (_how, changes) => {
    const { system, sent } = watched(changes)
    const { server, mcp } = await running('of SIGTERM', system)
    server.stop()
    await allReaped()
    expect(sent.map((s) => s.target)).not.toContain(mcp)
    expect(lines.some((l) => l.includes('could not be read') && l.includes(String(mcp)))).toBe(true)
  },
  25_000,
)

test('readings that are slow one after another do not hold a quit past its limit', async () => {
  const { system } = watched({
    starts: async (pids) => {
      await new Promise((done) => setTimeout(done, READ_WAIT_MS - 200))
      return platform().starts(pids)
    },
  })
  const { server } = await running('of SIGTERM', system)
  const from = performance.now()
  server.stop()
  await allReaped()
  const waited = performance.now() - from
  expect(waited).toBeGreaterThan(TERM_AFTER_MS + LEFT_WAIT_MS - 200)
  expect(waited).toBeLessThan(TERM_AFTER_MS + LEFT_WAIT_MS + 1_000)
}, 40_000)

test('when what runs under the server cannot be read, the server is ended all the same', async () => {
  const { system } = watched({ descendants: () => new Promise(() => {}) })
  const { server, pid } = await running('by force', system)
  server.stop()
  await allReaped()
  expect(alive(pid)).toBe(false)
  expect(lines.filter((l) => l.includes('could not be read'))).toHaveLength(2)
}, 25_000)
