import { open } from 'node:fs/promises'
import { CACHE_MARKER, TOPIC_SESSION_MARKER } from '../orchestration/nudge'
import { QUIT_MARKER } from '../orchestration/quit'
import { TEAM_MARKER } from '../team/posts'
import { REWRITE_SHARE } from '../usage/rewrites'
import { type Line, messageText, parseLine } from './lines'

// A session's last reply (1.73): its transcript read backwards from the end in chunks,
// lines split on bytes so a character cut by a chunk is whole again, opened read only. A
// transcript runs to tens of MB, and the reply is near its end.

const CHUNK = 64 * 1024
// Further back than this, the session's reply is not the one an orchestrator asks for.
const MAX_BACK = 8 * 1024 * 1024

async function* backwards(file: string): AsyncGenerator<Line> {
  const handle = await open(file, 'r')
  try {
    const { size } = await handle.stat()
    let end = size
    let carry = Buffer.alloc(0)
    while (end > 0 && size - end < MAX_BACK) {
      const start = Math.max(0, end - CHUNK)
      const chunk = Buffer.alloc(end - start)
      await handle.read(chunk, 0, chunk.length, start)
      let bytes = Buffer.concat([chunk, carry])
      end = start
      // Complete lines are those after the first newline, unless the chunk starts the file.
      for (let nl = bytes.lastIndexOf(0x0a); ; nl = bytes.lastIndexOf(0x0a)) {
        if (nl === -1 && start > 0) break
        const raw = bytes.subarray(nl + 1).toString('utf8')
        bytes = nl === -1 ? Buffer.alloc(0) : bytes.subarray(0, nl)
        const line = raw ? parseLine(raw) : null
        if (line) yield line
        if (nl === -1) break
      }
      carry = bytes
    }
  } finally {
    await handle.close()
  }
}

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined

const blocks = (line: Line): unknown[] => {
  const content = field(line.message, 'content')
  return Array.isArray(content) ? content : []
}

// A message that starts a turn: the human's, or one another session (or Menkar) sent. Tool
// results, and the meta lines Claude Code adds itself (a loaded skill, a caveat), are the turn's.
function opener(line: Line): boolean {
  if (line.type !== 'user') return false
  if (blocks(line).some((b) => field(b, 'type') === 'tool_result')) return false
  return line.isMeta !== true || field(line.origin, 'kind') === 'peer'
}

// What Menkar itself sent, as a session's transcript records it, or null for anyone else's message.
// Claude Code delivers a peer's text after one line of its own.
function menkarSent(line: Line): string | null {
  if (field(line.origin, 'kind') !== 'peer' || field(line.origin, 'from') !== 'menkar') return null
  const text = messageText(line) ?? ''
  return text.startsWith('[Menkar]') ? text : text.slice(text.indexOf('\n') + 1)
}

const CACHE_POST = `[Menkar] ${CACHE_MARKER}`
const TOPIC_SESSION_POST = `[Menkar] ${TOPIC_SESSION_MARKER}`
const QUIT_POST = `[Menkar] ${QUIT_MARKER}`

// A post that is Menkar's own doing, not news the session acts on: a team update, a cache post, the
// orchestrator's news of a topic session near its expiry, or a post about quitting.
function ownPost(line: Line): boolean {
  const sent = menkarSent(line)
  return (
    sent !== null &&
    (sent.startsWith(TEAM_MARKER) ||
      sent.startsWith(CACHE_POST) ||
      sent.startsWith(TOPIC_SESSION_POST) ||
      sent.startsWith(QUIT_POST))
  )
}

const cachePost = (line: Line) => menkarSent(line)?.startsWith(CACHE_POST) === true

const isMessage = (line: Line) => line.type === 'user' || line.type === 'assistant'

// Reads back to the start of the turn the reader is in: the messages that opened it, from any
// that arrived during it to the first, which follows the previous turn's last assistant line.
// That line is left unread, for the caller.
class Reader {
  private held: Line | null = null
  constructor(private readonly lines: AsyncGenerator<Line>) {}

  async next(): Promise<Line | null> {
    if (this.held) {
      const line = this.held
      this.held = null
      return line
    }
    const { value, done } = await this.lines.next()
    return done ? null : value
  }

  // Stops reading: the file is closed, though the reader did not reach its start.
  async close(): Promise<void> {
    await this.lines.return(undefined)
  }

  async openers(): Promise<Line[]> {
    const found: Line[] = []
    let afterOpener = false
    for (let line = await this.next(); line; line = await this.next()) {
      if (!isMessage(line)) continue
      if (line.type === 'assistant' && afterOpener) {
        this.held = line
        break
      }
      afterOpener = opener(line)
      if (afterOpener) found.push(line)
    }
    return found
  }
}

const onlyOwn = (openers: Line[]) => openers.length > 0 && openers.every(ownPost)

// The last reply, passing over a turn that only answered Menkar's own posts: a worker's report
// stays its last reply after a team update or a "stay".
export async function lastReply(file: string): Promise<string | null> {
  const reader = new Reader(backwards(file))
  try {
    for (let line = await reader.next(); line; line = await reader.next()) {
      if (line.type !== 'assistant') continue
      const text = messageText(line)?.trim()
      if (!text) continue
      if (!onlyOwn(await reader.openers())) return text
    }
    return null
  } finally {
    await reader.close()
  }
}

// Whether every message that opened the transcript's last turn is Menkar's own post: such a turn
// is Menkar's doing, and wakes no parent.
export async function onlyOwnPosts(file: string): Promise<boolean> {
  const reader = new Reader(backwards(file))
  try {
    return onlyOwn(await reader.openers())
  } finally {
    await reader.close()
  }
}

// Whether the idle stretch the transcript ends in was already asked about its cache: among the
// last turns opened only by Menkar's own posts, one a cache post opened. A turn anyone else opened
// starts the stretch; further back than the reader goes, it was not asked.
export async function stretchNudged(file: string): Promise<boolean> {
  const reader = new Reader(backwards(file))
  try {
    for (;;) {
      const openers = await reader.openers()
      if (!onlyOwn(openers)) return false
      if (openers.some(cachePost)) return true
    }
  } finally {
    await reader.close()
  }
}

const count = (value: unknown) => (typeof value === 'number' && value > 0 ? value : 0)

// Whether the transcript's last turn began by writing its prompt whole rather than reading it: its
// first main-chain request wrote at least the share a rewrite after idle writes. Null when the turn
// made no request.
export async function lastTurnRewrote(file: string): Promise<boolean | null> {
  let first: unknown = null
  for await (const line of backwards(file)) {
    if (opener(line)) break
    if (line.type !== 'assistant' || line.isSidechain === true) continue
    const usage = field(line.message, 'usage')
    if (usage !== undefined) first = usage
  }
  if (first === null) return null
  const written = count(field(first, 'cache_creation_input_tokens'))
  const prompt =
    count(field(first, 'input_tokens')) + written + count(field(first, 'cache_read_input_tokens'))
  return written > 0 && written >= REWRITE_SHARE * prompt
}

// A peer's name as the model typed it, "set" or "set [15c83e]".
const bareName = (to: unknown) =>
  typeof to === 'string' ? to.replace(/\s*\[[^\]]*\]\s*$/, '').trim() : null

// Whether the transcript's last turn closed with a report to the parent: among the SendMessage
// calls after the turn's last other tool call, one to `parent` that Claude Code says was sent. A
// message sent earlier in the turn ("may I…?") is followed by more work, whose end the parent
// still needs to hear of. Claude Code records `to` as typed and no resolved session, so the parent
// is known only by the name it has now.
export async function reportClosedTurn(file: string, parent: string): Promise<boolean> {
  const sent = new Set<string>()
  for await (const line of backwards(file)) {
    if (opener(line)) return false
    for (const block of [...blocks(line)].reverse()) {
      const type = field(block, 'type')
      if (type === 'tool_result' && field(line.toolUseResult, 'success') === true) {
        const id = field(block, 'tool_use_id')
        if (typeof id === 'string') sent.add(id)
      }
      if (type !== 'tool_use') continue
      if (field(block, 'name') !== 'SendMessage') return false
      const id = field(block, 'id')
      const to = bareName(field(field(block, 'input'), 'to'))
      if (to === parent && typeof id === 'string' && sent.has(id)) return true
    }
  }
  return false
}
