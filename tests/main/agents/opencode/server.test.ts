// Menkar's one `opencode serve --stdio`: started with the first OpenCode tab on a random port with a
// password of its own, its routes checked, stopped with the last tab and on quit, gone when main is
// killed, and started again once per 30 s when it dies while tabs use it. Driven with the stand-in
// `opencode`, which records its environment and PIDs in HOME.
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { opencodeStandIn } from '../../../../e2e/standins/opencode'
import { addSink } from '../../../../src/core/log'
import { SESSION_ENV } from '../../../../src/core/sessionenv'
import {
  basicAuth,
  OpenCodeServer,
  RETRY_EVERY_MS,
  type Running,
  START_TRIES,
} from '../../../../src/main/agents/opencode/server'
import { serversGone } from '../../../factories/opencode'

const root = join(process.env.MENKAR_TEST_ROOT ?? '', 'opencode-server')
const home = join(root, 'home')
const bin = join(root, 'bin')
const command = join(bin, 'opencode')
const IDENTITY = Object.values(SESSION_ENV).flat()[0] ?? ''

let servers: OpenCodeServer[] = []
let lines: string[] = []
let removeSink = () => {}
let holders: Server[] = []
beforeEach(() => {
  rmSync(root, { recursive: true, force: true })
  opencodeStandIn(bin)
  mkdirSync(home, { recursive: true })
  vi.stubEnv('HOME', home)
  vi.stubEnv('OPENCODE_DB', join(home, 'opencode.db'))
  vi.stubEnv('MENKAR_PANE', 'outer-pane')
  vi.stubEnv('MENKAR_FILES', '/outer/files')
  vi.stubEnv('MENKAR_PRIVATE', '/outer/private')
  vi.stubEnv(IDENTITY, 'outer-session')
  vi.stubEnv('R10_USER_VARIABLE', 'kept')
  lines = []
  removeSink = addSink((line) => lines.push(line))
})
afterEach(async () => {
  for (const server of servers) server.stop()
  servers = []
  for (const holder of holders) holder.close()
  holders = []
  await serversGone(home)
  removeSink()
  vi.unstubAllEnvs()
})

function server(retryEveryMs?: number): OpenCodeServer {
  const made = new OpenCodeServer({ command, ...(retryEveryMs ? { retryEveryMs } : {}) })
  servers.push(made)
  return made
}

const pids = (): number[] => {
  const file = join(home, 'opencode-serve-pids.txt')
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map(Number) : []
}

// Each launch's arguments: one whose port another process had taken is here and not in pids().
const launchArgs = (): string[] =>
  readFileSync(join(home, 'opencode-args.txt'), 'utf8').trim().split('\n')

function alive(pid: number): boolean {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    return stat.slice(stat.lastIndexOf(')') + 2)[0] !== 'Z'
  } catch {
    return false
  }
}

const gone = (pid: number) => vi.waitFor(() => expect(alive(pid)).toBe(false), { timeout: 5_000 })

async function answers(running: Running, password = running.password): Promise<number> {
  try {
    const response = await fetch(`${running.url}/api/info`, {
      headers: { authorization: basicAuth(password) },
    })
    return response.status
  } catch {
    return 0
  }
}

test('nothing runs before the first acquire; it starts one stdio server on a free port with a password, without the pane or session variables', async () => {
  const made = server()
  expect(made.pid()).toBeNull()
  expect(pids()).toEqual([])
  const running = await made.acquire('pane-1')
  const args = launchArgs().at(-1) ?? ''
  expect(args).toMatch(/^serve --stdio --port \d+$/)
  const port = Number(args.split(' ').pop())
  expect(port).toBeGreaterThan(0)
  expect(running.url).toBe(`http://127.0.0.1:${port}`)
  expect(running.password.length).toBeGreaterThanOrEqual(24)
  expect(await answers(running)).toBe(200)
  expect(await answers(running, 'wrong')).toBe(401)
  expect(running.features).toEqual({ entries: true, mcp: true })

  const env = JSON.parse(readFileSync(join(home, 'opencode-serve-env.json'), 'utf8'))
  expect(env.OPENCODE_PASSWORD).toBe(running.password)
  expect(env.MENKAR_PANE).toBeUndefined()
  expect(env.MENKAR_FILES).toBeUndefined()
  expect(env.MENKAR_PRIVATE).toBeUndefined()
  expect(env[IDENTITY]).toBeUndefined()
  expect(env.OPENCODE_CONFIG_CONTENT).toBeUndefined()
  expect(env.R10_USER_VARIABLE).toBe('kept')

  expect(await made.acquire('pane-2')).toBe(running)
  expect(pids()).toHaveLength(1)
})

test('its configuration goes in OPENCODE_CONFIG_CONTENT', async () => {
  const made = new OpenCodeServer({ command, config: () => '{"skills":{"paths":["/s"]}}' })
  servers.push(made)
  await made.acquire('pane-1')
  const env = JSON.parse(readFileSync(join(home, 'opencode-serve-env.json'), 'utf8'))
  expect(env.OPENCODE_CONFIG_CONTENT).toBe('{"skills":{"paths":["/s"]}}')
})

test('an OpenCode without the instruction route or the per-folder MCP route is told by its routes, and logged', async () => {
  vi.stubEnv('FAKE_OPENCODE_NO_ENTRIES', '1')
  expect((await server().acquire('p')).features).toEqual({ entries: false, mcp: true })
  expect(lines.some((l) => l.includes('no instruction-entry route'))).toBe(true)
  servers[0]?.stop()
  vi.stubEnv('FAKE_OPENCODE_NO_ENTRIES', '')
  vi.stubEnv('FAKE_OPENCODE_NO_MCP_ROUTE', '1')
  expect((await server().acquire('p')).features).toEqual({ entries: true, mcp: false })
  expect(lines.some((l) => l.includes('no per-folder MCP route'))).toBe(true)
})

test('it stops with the last pane released, not before, and starts afresh with the next', async () => {
  const made = server()
  const first = await made.acquire('pane-1')
  await made.acquire('pane-2')
  const [pid] = pids()
  if (pid === undefined) throw new Error('no server')
  made.release('pane-1')
  expect(alive(pid)).toBe(true)
  made.release('pane-2')
  await gone(pid)
  expect(made.pid()).toBeNull()
  expect(made.restarts()).toBe(0)
  const second = await made.acquire('pane-3')
  expect(pids()).toHaveLength(2)
  expect(second.password).not.toBe(first.password)
})

test('on quit it stops', async () => {
  const made = server()
  await made.acquire('pane-1')
  const [pid] = pids()
  if (pid === undefined) throw new Error('no server')
  made.stop()
  await gone(pid)
})

test('a server that dies while tabs use it is started again on its port with its password, once per period, and each restart is counted and logged', async () => {
  const every = 1_500
  const made = server(every)
  const running = await made.acquire('pane-1')
  const first = pids()[0] ?? 0
  process.kill(first, 'SIGKILL')
  await vi.waitFor(() => expect(pids()).toHaveLength(2), { timeout: 5_000 })
  await vi.waitFor(async () => expect(await answers(running)).toBe(200), { timeout: 5_000 })
  expect(made.restarts()).toBe(1)
  expect(lines.some((l) => l.includes('started again'))).toBe(true)

  const killedAt = performance.now()
  process.kill(pids()[1] ?? 0, 'SIGKILL')
  await vi.waitFor(() => expect(pids()).toHaveLength(3), { timeout: 5_000 })
  expect(performance.now() - killedAt).toBeGreaterThanOrEqual(every - 200)
  await vi.waitFor(async () => expect(await answers(running)).toBe(200), { timeout: 5_000 })
  expect(made.restarts()).toBe(2)
})

test('a restart is at most once per 30 s', () => {
  expect(RETRY_EVERY_MS).toBe(30_000)
})

test('a server that dies with no tab left is not started again', async () => {
  const made = server(100)
  await made.acquire('pane-1')
  const [pid] = pids()
  made.release('pane-1')
  await gone(pid ?? 0)
  await new Promise((done) => setTimeout(done, 500))
  expect(pids()).toHaveLength(1)
  expect(made.restarts()).toBe(0)
})

// An `opencode` whose nth launch waits, its port recorded, until `go(n)`: what happens between
// Menkar's choice of a port and the server taking it happens there.
function gated(): string {
  const path = join(bin, 'gated-opencode')
  writeFileSync(
    path,
    `#!/bin/bash
echo "$4" >> "$HOME/launches"
n=$(wc -l < "$HOME/launches")
until [ -e "$HOME/go-$n" ]; do sleep 0.02; done
exec "${command}" "$@"
`,
  )
  chmodSync(path, 0o755)
  return path
}

const launches = (): number[] => {
  const file = join(home, 'launches')
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map(Number) : []
}

async function launched(n: number): Promise<number> {
  await vi.waitFor(() => expect(launches()).toHaveLength(n), { timeout: 5_000, interval: 20 })
  return launches()[n - 1] ?? 0
}

const go = (n: number) => writeFileSync(join(home, `go-${n}`), '')

// Taken by this test, or already by another process.
async function hold(port: number): Promise<void> {
  const holder = createServer()
  holders.push(holder)
  await new Promise<void>((done, fail) => {
    holder.once('error', (error: NodeJS.ErrnoException) =>
      error.code === 'EADDRINUSE' ? done() : fail(error),
    )
    holder.listen(port, '127.0.0.1', done)
  })
}

const retries = () => lines.filter((l) => l.includes('tried on another port')).length

test('a port another process takes before the server does is left for another one, and logged', async () => {
  const made = new OpenCodeServer({ command: gated() })
  servers.push(made)
  const starting = made.acquire('pane-1')
  const taken = await launched(1)
  await hold(taken)
  for (let n = 1; n <= START_TRIES; n += 1) go(n)
  const running = await starting
  expect(launches().length).toBeGreaterThan(1)
  expect(running.url).toBe(`http://127.0.0.1:${launches().at(-1)}`)
  expect(launches().at(-1)).not.toBe(taken)
  expect(await answers(running)).toBe(200)
  expect(retries()).toBe(launches().length - 1)
  expect(made.restarts()).toBe(0)
})

test('with every try’s port taken the start fails, and the next start takes a port of its own', async () => {
  const made = new OpenCodeServer({ command: gated() })
  servers.push(made)
  const failing = expect(made.acquire('pane-1')).rejects.toThrow('it ended before its address')
  for (let n = 1; n <= START_TRIES; n += 1) {
    await hold(await launched(n))
    go(n)
  }
  await failing
  expect(launches()).toHaveLength(START_TRIES)
  expect(retries()).toBe(START_TRIES - 1)
  for (let n = 1; n <= START_TRIES; n += 1) go(START_TRIES + n)
  const running = await made.acquire('pane-1')
  expect(launches().slice(0, START_TRIES)).not.toContain(launches().at(-1))
  expect(await answers(running)).toBe(200)
})

test('a server stopped while it starts is not started again', async () => {
  const made = new OpenCodeServer({ command: gated() })
  servers.push(made)
  const failing = expect(made.acquire('pane-1')).rejects.toThrow()
  await hold(await launched(1))
  made.stop()
  go(1)
  go(2)
  await failing
  // Stopped before its port was chosen, it is not launched at all.
  const early = expect(made.acquire('pane-1')).rejects.toThrow('stopped while starting')
  made.stop()
  await early
  await new Promise((done) => setTimeout(done, 300))
  expect(launches()).toHaveLength(1)
  expect(retries()).toBe(0)
})

test('a missing command is not tried again', async () => {
  const made = new OpenCodeServer({ command: join(bin, 'no-opencode') })
  servers.push(made)
  await expect(made.acquire('pane-1')).rejects.toThrow('ENOENT')
  expect(lines.filter((l) => l.includes('did not start'))).toHaveLength(1)
  expect(retries()).toBe(0)
})

test('a restart whose port is taken keeps asking for that port: its TUIs know no other', async () => {
  const made = new OpenCodeServer({ command: gated(), retryEveryMs: 200 })
  servers.push(made)
  for (let n = 1; n <= START_TRIES; n += 1) go(n)
  const running = await made.acquire('pane-1')
  const up = launches().length
  const port = launches()[up - 1] ?? 0
  const tried = retries()
  for (let n = up + 1; n <= START_TRIES; n += 1) rmSync(join(home, `go-${n}`))
  process.kill(pids()[0] ?? 0, 'SIGKILL')
  expect(await launched(up + 1)).toBe(port)
  await hold(port)
  go(up + 1)
  expect(await launched(up + 2)).toBe(port)
  await new Promise((done) => holders[0]?.close(done))
  for (let n = up + 2; n <= up + 20; n += 1) go(n)
  await vi.waitFor(async () => expect(await answers(running)).toBe(200), { timeout: 5_000 })
  expect(new Set(launches().slice(up))).toEqual(new Set([port]))
  expect(retries()).toBe(tried)
})

test('with main killed, the server is gone', async () => {
  const out = join(root, 'bundle')
  mkdirSync(out, { recursive: true })
  const entry = join(out, 'main.ts')
  writeFileSync(
    entry,
    `import { OpenCodeServer } from ${JSON.stringify(resolve('src/main/agents/opencode/server.ts'))}
new OpenCodeServer({ command: ${JSON.stringify(command)} }).acquire('pane-1').then(() => process.stdout.write('up\\n'))
`,
  )
  await build({
    configFile: false,
    logLevel: 'silent',
    // Bundled whole: the bundle runs outside the repository, where its packages do not resolve.
    ssr: { noExternal: true },
    build: { ssr: entry, outDir: out, emptyOutDir: false, minify: false },
  })
  const main = spawn(process.execPath, [join(out, 'main.js')], {
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  await new Promise<void>((done, fail) => {
    main.stdout.on('data', (chunk: Buffer) => chunk.toString().includes('up') && done())
    main.on('exit', () => fail(new Error('main ended before the server was up')))
  })
  const [pid] = pids()
  if (pid === undefined) throw new Error('no server')
  expect(alive(pid)).toBe(true)
  main.kill('SIGKILL')
  await gone(pid)
}, 30_000)
