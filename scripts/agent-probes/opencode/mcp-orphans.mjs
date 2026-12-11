// Which of OpenCode's MCP servers outlive its server, for each way the server can end. It runs the
// real `opencode serve --stdio` alone, with no Menkar, in a throwaway home, with no model request.
//   node scripts/agent-probes/opencode/mcp-orphans.mjs
// OPENCODE_BIN names another binary. Each server gets three MCP servers: `polite` ends with its
// stdin, `deaf` ends only on SIGTERM, `stubborn` on neither.
import { execFileSync, spawn } from 'node:child_process'
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const KINDS = ['polite', 'deaf', 'stubborn']
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function mcpServer(kind, log) {
  setInterval(() => {}, 1000)
  appendFileSync(log, `${kind} ${process.pid}\n`)
  process.stdout.on('error', () => {}) // its reader is gone once the server was killed
  process.stdin.on('end', () => kind === 'polite' && process.exit(0))
  process.on('SIGTERM', () => kind !== 'stubborn' && process.exit(0))
  createInterface({ input: process.stdin }).on('line', (line) => {
    const { id, method, params } = JSON.parse(line)
    if (id === undefined) return
    const results = {
      initialize: {
        protocolVersion: params?.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: kind, version: '1' },
      },
      'tools/list': { tools: [{ name: 'x', inputSchema: { type: 'object' } }] },
    }
    const result = results[method]
    const reply = result ? { result } : { error: { code: -32601, message: 'no such method' } }
    console.log(JSON.stringify({ jsonrpc: '2.0', id, ...reply }))
  })
}

const freePort = () =>
  new Promise((done, fail) => {
    const probe = createServer().once('error', fail)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => done(port))
    })
  })

// "gone", or the process's parent and group.
function seen(pid) {
  try {
    const out = execFileSync('ps', ['-o', 'ppid=,pgid=,stat=', '-p', pid]).toString().trim()
    const [parent, group, state] = out.split(/\s+/)
    return state.startsWith('Z') ? 'gone' : `alive (parent ${parent}, group ${group})`
  } catch {
    return 'gone' // ps exits 1 when the process is not there
  }
}

async function measure(command, how, end) {
  const root = mkdtempSync(join(tmpdir(), 'menkar-probe-opencode-orphans-'))
  const dir = (name) => {
    const path = join(root, name)
    mkdirSync(path)
    return path
  }
  const log = join(root, 'started')
  writeFileSync(log, '')
  const self = fileURLToPath(import.meta.url)
  const servers = Object.fromEntries(
    KINDS.map((kind) => [
      kind,
      { type: 'local', command: [process.execPath, self, '--mcp', kind, log] },
    ]),
  )
  const work = dir('work')
  const port = await freePort()
  const server = spawn(command, ['serve', '--stdio', '--port', String(port)], {
    cwd: work,
    detached: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: {
      PATH: '/usr/bin:/bin',
      HOME: dir('home'),
      XDG_CONFIG_HOME: dir('config'),
      XDG_DATA_HOME: dir('data'),
      XDG_STATE_HOME: dir('state'),
      XDG_CACHE_HOME: dir('cache'),
      TMPDIR: dir('tmp'),
      OPENCODE_PASSWORD: 'probe',
      OPENCODE_CONFIG_CONTENT: JSON.stringify({ autoupdate: false, mcp: { servers } }),
    },
  })
  let ended = null
  server.once('exit', () => {
    ended = Date.now()
  })
  const started = () =>
    readFileSync(log, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split(' '))
  try {
    let out = ''
    server.stdout.on('data', (data) => {
      out += data
    })
    for (let i = 0; i < 120 && !out.includes('"url"'); i++) await sleep(250)
    // Asking for a folder's models loads the folder, which starts its MCP servers.
    const authorization = `Basic ${Buffer.from('opencode:probe').toString('base64')}`
    const folder = encodeURIComponent(work)
    await fetch(`http://127.0.0.1:${port}/api/model?location%5Bdirectory%5D=${folder}`, {
      headers: { authorization },
    })
    for (let i = 0; i < 60 && started().length < KINDS.length; i++) await sleep(250)
    if (started().length < KINDS.length) throw new Error(`MCP servers started: ${started().length}`)
    await sleep(2000)
    const from = Date.now()
    end(server)
    await sleep(10_000)
    console.log(`${how}: the server ${ended ? `ended in ${ended - from} ms` : 'is still running'}`)
    for (const [kind, pid] of started().sort()) console.log(`  ${kind}: ${seen(pid)}`)
  } finally {
    if (ended === null) server.kill('SIGKILL')
    for (const [, pid] of started()) if (seen(pid) !== 'gone') process.kill(Number(pid), 'SIGKILL')
    await sleep(500)
    rmSync(root, { recursive: true, force: true })
  }
}

if (process.argv[2] === '--mcp') mcpServer(process.argv[3], process.argv[4])
else {
  const command =
    process.env.OPENCODE_BIN ?? execFileSync('sh', ['-c', 'command -v opencode']).toString().trim()
  console.log(
    execFileSync(command, ['--version'], { env: { ...process.env, NO_COLOR: '1' } })
      .toString()
      .trim(),
  )
  await measure(command, 'stdin closed', (server) => server.stdin.end())
  await measure(command, 'SIGTERM', (server) => server.kill('SIGTERM'))
  await measure(command, 'SIGKILL', (server) => server.kill('SIGKILL'))
  await measure(command, 'SIGKILL of its group', (server) => process.kill(-server.pid, 'SIGKILL'))
}
