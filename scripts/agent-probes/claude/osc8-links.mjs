// Which long addresses Claude Code sends as OSC 8 links, with FORCE_HYPERLINK=1 as Menkar sets it:
// one address longer than two rows of a 100-column pty in each kind of text a reply holds (bare in
// prose, a Markdown link, a list item, a table cell, inline code, a fenced block) and in a tool's
// output. For each: the OSC 8 opens that carry the whole address, those that carry a cut one, their
// ids, how many rows show it and how many of those Claude Code started with its own newline (a row
// xterm did not wrap). Then the pty narrows to 80 columns, and the redraw is read the same way.
// PROBE_CLAUDE_VERSION=<version> runs an older version on disk; --no-force leaves the variable out.
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { bytesOf, keep, makeRun, REPO, report, runClaude, startApi } from './lib.mjs'

const require = createRequire(join(REPO, 'package.json'))
const force = !process.argv.includes('--no-force')
// A tool's output is folded into "Ran 1 shell command" once a reply follows; --expand opens the
// transcript view (Ctrl+O) before the resize, which also redraws every reply above.
const expand = process.argv.includes('--expand')
// Built, not written in a pattern: the linter refuses control characters in a regular expression.
const E = String.fromCharCode(27)
const B = String.fromCharCode(7)
const COLS = 100
const NARROW = 80
const RESIZE_AT = 20
// Tall enough for the whole reply: a reply taller than the screen loses the rows above it.
const ROWS = 90

const KINDS = ['prose', 'mdlink', 'list', 'table', 'inline', 'fence', 'tool', 'ofnc', 'oprs']
// About 260 characters: more than two rows at 100 columns, every piece tagged with its kind so a
// row that shows any part of it can be told apart.
// The `ofnc` and `oprs` kinds are an invented OAuth address of about 650 characters, percent-encoded, as an
// agent's login prints it.
const address = (kind) =>
  kind === 'ofnc' || kind === 'oprs'
    ? `https://auth.example.com/${kind}/authorize?${Array.from({ length: 12 }, (_, i) => `${kind}-${String(i).padStart(2, '0')}=https%3A%2F%2Fexample.com%2Fcb%3Fs%3D${i}`).join('&')}`
    : `https://example.com/${kind}/${Array.from({ length: 12 }, (_, i) => `${kind}-${String(i).padStart(2, '0')}-abcdefgh`).join('/')}`

const reply = [
  'PROBE-REPLY',
  '',
  `Bare in prose: see ${address('prose')} for the details.`,
  '',
  `A Markdown link: [mdlink-label](${address('mdlink')}).`,
  '',
  `- a list item ${address('list')}`,
  '',
  '| name | address |',
  '| --- | --- |',
  `| one | ${address('table')} |`,
  '',
  `Inline code: \`${address('inline')}\``,
  '',
  '```',
  address('fence'),
  '```',
  '',
  '```',
  address('ofnc'),
  '```',
  '',
  `The same login bare: ${address('oprs')}`,
].join('\n')

const call = {
  blocks: [
    {
      type: 'tool_use',
      id: 'toolu_probe_osc8',
      name: 'Bash',
      input: { command: 'sh show.sh', description: 'Probe' },
    },
  ],
  stop: 'tool_use',
}
const say = (t) => ({ blocks: [{ type: 'text', text: t }], stop: 'end_turn' })

// Every OSC 8 in the bytes: its params (`id=…`), its address ('' closes a link) and the visible
// text until the next OSC 8, other escapes removed.
function links(bytes) {
  const s = bytes.toString('utf8')
  const re = new RegExp(`${E}\\]8;([^;${B}${E}]*);([^${B}${E}]*)(?:${B}|${E}\\\\)`, 'g')
  const found = []
  for (let m = re.exec(s); m !== null; m = re.exec(s))
    found.push({ at: m.index, end: re.lastIndex, params: m[1], uri: m[2] })
  return found.map((l, i) => {
    const raw = s.slice(l.end, found[i + 1]?.at ?? l.end)
    const text = raw
      .replace(new RegExp(`${E}\\[[0-9;?]*[ -/]*[@-~]`, 'g'), '')
      .replace(new RegExp(`${E}\\][^${B}]*${B}`, 'g'), '')
    return { ...l, text }
  })
}

// The rows that show a piece of the kind's address, and which of them xterm did not wrap there.
function rows(reads, until, resizeTo) {
  const { Terminal } = require('@xterm/headless')
  const terminal = new Terminal({
    cols: COLS,
    rows: ROWS,
    allowProposedApi: true,
    scrollback: 5000,
  })
  return (async () => {
    for (const r of reads) {
      if (resizeTo && r.at >= until && terminal.cols !== resizeTo) terminal.resize(resizeTo, ROWS)
      if (!resizeTo && r.at >= until) break
      await new Promise((done) => terminal.write(r.chunk, done))
    }
    const buffer = terminal.buffer.active
    const out = {}
    for (const kind of KINDS) {
      const shown = []
      for (let y = 0; y < buffer.length; y += 1) {
        const line = buffer.getLine(y)
        const text = line?.translateToString(true) ?? ''
        if (text.includes(`${kind}-`) || text.includes(`/${kind}/`))
          shown.push({ y, wrapped: line.isWrapped, text })
      }
      // The same address drawn twice (a redraw) counts the last drawing only.
      const groups = []
      for (const r of shown) {
        const last = groups.at(-1)
        if (last && r.y === last.at(-1).y + 1) last.push(r)
        else groups.push([r])
      }
      const group = groups.at(-1) ?? []
      out[kind] = {
        rows: group.length,
        ownBreaks: group.slice(1).filter((r) => !r.wrapped).length,
        drawings: groups.length,
        text: group.map((r) => r.text),
      }
    }
    return out
  })()
}

function judge(found, kind) {
  const whole = address(kind)
  const opens = found.filter((l) => l.uri !== '')
  const full = opens.filter((l) => l.uri === whole)
  const cut = opens.filter((l) => l.uri !== whole && l.uri.includes(`/${kind}/`))
  const ids = [...new Set(full.map((l) => l.params))]
  return { full: full.length, cut: cut.length, ids, cutSample: cut[0]?.uri.slice(-30) }
}

const run = makeRun(
  `osc8-${process.env.PROBE_CLAUDE_VERSION || 'current'}${force ? '' : '-noforce'}${expand ? '-expand' : ''}`,
)
// Through a script: Claude Code folds a plain `cat` into "Read 1 file" and shows no output.
writeFileSync(join(run.work, 'show.sh'), `echo 'Output: ${address('tool')}'\n`)
const settings = join(run.dir, 'settings.json')
writeFileSync(settings, JSON.stringify({ permissions: { allow: ['Bash(sh show.sh)'] } }))
const api = await startApi((body) => {
  if (!(Array.isArray(body.tools) && body.tools.length > 0)) return say('PROBE-SIDE')
  const all = JSON.stringify(body.messages ?? [])
  if (all.includes('tool_result')) return say(reply)
  return call
})
const reads = await runClaude(run, api, ['--settings', settings, 'PROBE-LINKS'], {
  seconds: RESIZE_AT + 8,
  cols: COLS,
  rows: ROWS,
  extraEnv: force ? { FORCE_HYPERLINK: '1' } : {},
  resize: [RESIZE_AT, NARROW],
  keys: expand ? [[14, '\x0f']] : [],
})
await api.close()
keep(run, 'pty.raw', bytesOf(reads))

const before = Buffer.concat(reads.filter((r) => r.at < RESIZE_AT * 1000).map((r) => r.chunk))
const after = Buffer.concat(reads.filter((r) => r.at >= RESIZE_AT * 1000).map((r) => r.chunk))
const shownBefore = await rows(reads, RESIZE_AT * 1000, 0)
const shownAfter = await rows(reads, RESIZE_AT * 1000, NARROW)
const result = {
  version: process.env.PROBE_CLAUDE_VERSION || 'installed',
  force,
  dir: run.dir,
  kinds: Object.fromEntries(
    KINDS.map((k) => [
      k,
      {
        before: { ...judge(links(before), k), ...shownBefore[k] },
        after: { ...judge(links(after), k), ...shownAfter[k] },
      },
    ]),
  ),
}
console.log(`bytes after the resize: ${after.length}`)
keep(run, 'result.json', JSON.stringify(result, null, 2))
console.log(
  `run: ${run.dir}  version: ${result.version}  FORCE_HYPERLINK: ${force ? '1' : 'unset'}`,
)
for (const k of KINDS) {
  for (const phase of ['before', 'after']) {
    const r = result.kinds[k][phase]
    console.log(
      `${k.padEnd(7)} ${phase === 'before' ? `${COLS} cols` : `${NARROW} cols`}  osc8 whole=${r.full} cut=${r.cut} ids=${r.ids.length}  rows=${r.rows} ownBreaks=${r.ownBreaks} drawings=${r.drawings}`,
    )
  }
}

// What Menkar relies on (one link across the rows Claude Code breaks): an address bare in prose is
// an OSC 8 link on every row it takes, all with one id. The fenced block is recorded, not judged.
const bare = (k) => {
  const r = result.kinds[k].before
  return { ok: r.rows > 1 && r.full >= r.rows && r.ids.length === 1, detail: JSON.stringify(r.ids) }
}
report([
  { name: 'a bare address is one OSC 8 link on every row', ...bare('prose') },
  { name: 'a bare 650-character login address too', ...bare('oprs') },
])
