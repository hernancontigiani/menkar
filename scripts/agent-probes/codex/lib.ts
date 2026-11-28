// The Codex probes' harness: a packaged Menkar build under xvfb (e2e's launchApp, every HOME and
// XDG folder throwaway), the real `codex` behind a wrapper in the run's own bin folder that logs
// each call's arguments, a throwaway CODEX_HOME, and responses-standin.mjs as the model.
import { type ChildProcess, execFileSync, spawn } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { launchApp } from '../../../e2e/app'
import { prepare, SESSION } from '../../../e2e/fixtures'

export { SESSION }

// The folder this run's notes, logs and screenshots go to; kept for reading.
export const RUN = mkdtempSync(
  join(process.env.MENKAR_PROBE_ROOT ?? tmpdir(), 'menkar-probe-codex-'),
)

// The files of RUN that are safe to publish with a release's results: notes and screenshots. The
// request bodies, Codex's arguments and its home stay in RUN, unpublished.
export const RESULT_FILES: readonly string[] = [
  'worker.txt',
  'worker-reported.png',
  'orchestrator.txt',
  'orchestrator-started.png',
]

// The packaged build these probes check, never the tree's own `out/`.
const executable = process.env.MENKAR_E2E_EXECUTABLE
if (!executable) throw new Error('set MENKAR_E2E_EXECUTABLE to an extracted build (see README.md)')
export const EXECUTABLE = executable

// The plugin folder the build ships, whose SKILL.md paths Menkar's prompts name.
export const PLUGIN = join(dirname(realpathSync(executable)), 'resources', 'plugin')

// The versioned binary, not a launcher symlink into the user's home.
function codexBinary(): string {
  const named = process.env.CODEX_BIN
  if (named) return realpathSync(named)
  try {
    return realpathSync(execFileSync('sh', ['-c', 'command -v codex']).toString().trim())
  } catch {
    throw new Error('codex is not on the PATH; set CODEX_BIN')
  }
}
export const CODEX = codexBinary()

// A defect to put in on purpose, to see a probe fail (README.md): the wrapper changes Codex's
// arguments the way a regression in Menkar's start of Codex would.
const DEFECT = process.env.MENKAR_PROBE_DEFECT ?? ''

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0))
    })
  })
}

// One request the stand-in saw, as Codex sent it.
export interface ModelRequest {
  readonly model?: string
  readonly input?: readonly {
    readonly type?: string
    readonly role?: string
    readonly name?: string
    readonly tools?: readonly {
      readonly name?: string
      readonly tools?: readonly { readonly name?: string; readonly parameters?: unknown }[]
    }[]
    readonly content?: readonly { readonly text?: string }[]
  }[]
}

export interface Model {
  readonly port: number
  readonly process: ChildProcess
  // Rewrites the stand-in's script; it is read again at each request.
  script(value: unknown): void
  requests(): ModelRequest[]
}

export async function startModel(name: string, script: unknown): Promise<Model> {
  const port = await freePort()
  const log = join(RUN, `${name}-api-log`)
  const file = join(RUN, `${name}-script.json`)
  const write = (value: unknown) => writeFileSync(file, JSON.stringify(value))
  write(script)
  const child = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('./responses-standin.mjs', import.meta.url)),
      '--port',
      String(port),
      '--log',
      log,
      '--script',
      file,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  let failure = ''
  child.stderr?.on('data', (d) => {
    failure += d
  })
  await sleep(500)
  // A stand-in that did not start leaves Codex with no model: say why, instead of a timeout later.
  if (child.exitCode !== null) throw new Error(`the stand-in model exited: ${failure.trim()}`)
  return {
    port,
    process: child,
    script: write,
    requests: () =>
      existsSync(log)
        ? readdirSync(log)
            .filter((f) => /^\d+\.json$/.test(f))
            .sort()
            .map((f) => JSON.parse(readFileSync(join(log, f), 'utf8')))
        : [],
  }
}

export const userTexts = (request: ModelRequest): string[] =>
  (request.input ?? [])
    .filter((item) => item.type === 'message' && item.role === 'user')
    .map((item) => (item.content ?? []).map((c) => c.text ?? '').join(''))

const developerMessages = (request: ModelRequest) =>
  (request.input ?? []).filter((item) => item.type === 'message' && item.role === 'developer')

// The first text of the request's second developer message, where developer_instructions sits.
export const developerInstructions = (request: ModelRequest): string =>
  developerMessages(request)[1]?.content?.[0]?.text ?? ''

// The tools of a namespace sent directly in the request's additional_tools, by name.
export function directTools(request: ModelRequest, namespace: string) {
  for (const item of request.input ?? []) {
    if (item.type !== 'additional_tools') continue
    const found = item.tools?.find((t) => t.name === namespace)
    if (found) return found.tools ?? []
  }
  return []
}

// The `<tools>` block that lists the namespaces Codex defers.
export const deferredList = (request: ModelRequest): string =>
  developerMessages(request)
    .flatMap((m) => m.content ?? [])
    .map((c) => c.text ?? '')
    .find((t) => t.startsWith('<tools>')) ?? ''

// Codex's throwaway home: the stand-in as provider `stub`, a real catalog model so Codex applies
// its real tool rules, and the work folder trusted so no first-start prompt stands in the way.
function codexConfig(port: number, trusted: readonly string[]): string {
  return [
    'model = "gpt-6.1-sol"',
    'model_reasoning_effort = "low"',
    'model_provider = "stub"',
    '[model_providers.stub]',
    'name = "stub"',
    `base_url = "http://127.0.0.1:${port}/v1"`,
    'wire_api = "responses"',
    'env_key = "STUB_KEY"',
    ...trusted.flatMap((dir) => [`[projects.${JSON.stringify(dir)}]`, 'trust_level = "trusted"']),
    '',
  ].join('\n')
}

// The run's `codex`: logs its arguments as one JSON line, applies the defect if any, then runs
// the real binary.
function codexWrapper(log: string): string {
  const defects: Record<string, string> = {
    'no-direct': 'drop -c features.code_mode.direct_only_tool_namespaces',
    'no-team': 'drop -c developer_instructions',
    'no-notify': 'drop -c notify',
    plugins: 'drop --disable plugins',
    'no-name': 'make app-server exit at once',
    'queue-text': 'append a character to --message',
    window: 'add -c model_context_window=128000',
  }
  if (DEFECT && !defects[DEFECT]) {
    throw new Error(
      `unknown MENKAR_PROBE_DEFECT ${DEFECT}; one of ${Object.keys(defects).join(', ')}`,
    )
  }
  return `#!/usr/bin/python3 -I
# The probe's codex: ${defects[DEFECT] ?? 'no defect'}.
import json, os, sys
args = sys.argv[1:]
with open(${JSON.stringify(log)}, 'a') as f:
    f.write(json.dumps(args) + '\\n')
defect = ${JSON.stringify(DEFECT)}
def drop_c(prefix):
    out, i = [], 0
    while i < len(args):
        if args[i] == '-c' and i + 1 < len(args) and args[i + 1].startswith(prefix):
            i += 2
            continue
        out.append(args[i]); i += 1
    return out
if defect == 'no-direct': args = drop_c('features.code_mode.direct_only_tool_namespaces=')
if defect == 'no-team': args = drop_c('developer_instructions=')
if defect == 'no-notify': args = drop_c('notify=')
if defect == 'plugins' and args[:1] in (['app-server'], ['queue']):
    args = [a for i, a in enumerate(args) if not (a == '--disable' and args[i + 1:i + 2] == ['plugins']) and not (a == 'plugins' and args[i - 1:i] == ['--disable'])]
if defect == 'no-name' and args[:1] == ['app-server']: sys.exit(1)
if defect == 'queue-text' and args[:1] == ['queue'] and '--message' in args:
    i = args.index('--message'); args[i + 1] += '~'
if defect == 'window' and '--' in args:
    args = ['-c', 'model_context_window=128000'] + args
os.execv(${JSON.stringify(CODEX)}, [${JSON.stringify(CODEX)}] + args)
`
}

export interface Shown {
  readonly tabs: readonly { readonly panes: readonly { readonly sessionId: string | null }[] }[]
  readonly readings: Readonly<Record<string, { percentage: number; window: number }>>
}

interface MenkarGlobal {
  readonly menkar: {
    readonly window: { act(a: unknown): Promise<unknown>; state(): Promise<unknown> }
    readonly usage: { view(which: unknown, all: boolean): Promise<unknown> }
  }
}

export const act = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as MenkarGlobal).menkar.window.act(a), action)
export const state = (page: Page) =>
  page.evaluate(() =>
    (globalThis as unknown as MenkarGlobal).menkar.window.state(),
  ) as Promise<Shown>
export const usageToday = (page: Page) =>
  page.evaluate(() =>
    (globalThis as unknown as MenkarGlobal).menkar.usage.view(
      { kind: 'period', period: 'today' },
      true,
    ),
  )

export async function launch(model: Model, options: { orchestration?: boolean } = {}) {
  let root = ''
  let home = ''
  const argvLog = join(RUN, `codex-argv-${model.port}.jsonl`)
  const launched = await launchApp({
    prepare: (dirs) => {
      root = dirs.root
      home = dirs.home
      const env = prepare(dirs)
      const wrapper = join(dirs.root, 'bin', 'codex')
      writeFileSync(wrapper, codexWrapper(argvLog))
      chmodSync(wrapper, 0o755)
      const codexHome = join(dirs.home, '.codex')
      mkdirSync(codexHome, { recursive: true })
      writeFileSync(
        join(codexHome, 'config.toml'),
        codexConfig(model.port, [join(dirs.home, 'work'), dirs.home]),
      )
      const projects = [
        {
          id: 'aaaaaaaaaaaa',
          name: 'Client work',
          members: [SESSION],
          groups: [],
          ...(options.orchestration ? { orchestration: { on: true, orchestrator: SESSION } } : {}),
        },
      ]
      // A sandbox build keeps its state in its own folder, `menkar-sandbox`.
      for (const folder of ['menkar', 'menkar-sandbox']) {
        const dir = join(dirs.root, 'config', folder)
        mkdirSync(dir, { recursive: true })
        writeFileSync(
          join(dir, 'projects.json'),
          JSON.stringify({ version: 1, current: 'aaaaaaaaaaaa', projects, windows: [] }),
        )
        if (folder !== 'menkar')
          writeFileSync(
            join(dir, 'state.json'),
            readFileSync(join(dirs.root, 'config', 'menkar', 'state.json')),
          )
      }
      return {
        ...env,
        CODEX_HOME: codexHome,
        STUB_KEY: 'stand-in',
        MENKAR_LOG: 'info',
        FAKE_CLAUDE_SOCKET: '1',
        XDG_STATE_HOME: join(dirs.root, 'state'),
      }
    },
  })
  const page = launched.window
  const codexHome = () => join(home, '.codex')
  const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '')
  return {
    launched,
    page,
    root: () => root,
    home: () => home,
    codexHome,
    // Every call of `codex` the app made, its arguments in order.
    calls: (): string[][] =>
      read(argvLog)
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l)),
    // The posts the Claude stand-in received on its messaging socket.
    posts: (): string[] =>
      read(join(home, 'claude-posts.jsonl'))
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l).content),
    // The names Codex recorded, one line per rename.
    names: (): { id: string; thread_name: string }[] =>
      read(join(codexHome(), 'session_index.jsonl'))
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l)),
    // Each thread's rollout records, by thread id.
    rollouts: () => rollouts(join(codexHome(), 'sessions')),
    // The `.tmp/git-*` folders Codex's plugin sync left in its home.
    tmpGit: () => {
      const dir = join(codexHome(), '.tmp')
      return existsSync(dir) ? readdirSync(dir).filter((n) => n.startsWith('git-')) : []
    },
  }
}

export type Record_ = { type: string; payload?: Record<string, unknown> }

function rollouts(dir: string): Map<string, Record_[]> {
  const out = new Map<string, Record_[]>()
  const walk = (at: string) => {
    if (!existsSync(at)) return
    for (const item of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, item.name)
      if (item.isDirectory()) walk(path)
      const id = /-([0-9a-f-]{36})\.jsonl$/.exec(item.name)?.[1]
      if (id)
        out.set(
          id,
          readFileSync(path, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((l) => JSON.parse(l)),
        )
    }
  }
  walk(dir)
  return out
}

// A rollout's user messages, as Codex recorded them.
export function userMessages(records: readonly Record_[]): string[] {
  const texts: string[] = []
  for (const r of records) {
    const item = r.payload?.item as
      | { type?: string; content?: readonly { text?: string }[] }
      | undefined
    if (r.type === 'event_msg' && item?.type === 'UserMessage')
      texts.push(item.content?.[0]?.text ?? '')
  }
  return texts
}

// A line of the run's notes, also kept on disk.
export function noter(name: string) {
  const lines: string[] = []
  return (s: string) => {
    lines.push(`${new Date().toISOString()} ${s}`)
    writeFileSync(join(RUN, `${name}.txt`), lines.join('\n'))
  }
}

// A tool of Menkar's called as the Claude stand-in calls it, through its --mcp-config server.
export function callAsClaude(
  home: string,
  tool: string,
  args: Record<string, unknown>,
): Promise<string> {
  const line = readFileSync(join(home, 'claude-args.txt'), 'utf8').trim().split('\n')[0] ?? ''
  const config = /--mcp-config (\{.*?\}\}\}\})/.exec(line)?.[1] ?? '{}'
  const server = JSON.parse(config).mcpServers.menkar
  const env = JSON.parse(readFileSync(join(home, 'claude-env.json'), 'utf8'))
  const child = spawn(server.command, server.args, {
    env: { ...env, ...server.env },
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  return new Promise((resolve, reject) => {
    let out = ''
    child.on('error', reject)
    child.stdout.on('data', (d) => {
      out += d
      for (const text of out.split('\n')) {
        if (!text.trim()) continue
        const reply = JSON.parse(text)
        if (reply.id !== 2) continue
        child.kill()
        resolve(reply.result.content[0].text)
      }
    })
    const send = (o: unknown) => child.stdin.write(`${JSON.stringify(o)}\n`)
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } })
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: args } })
  })
}
