// list_sessions' answer from a project's snapshot: the running sessions by default, the others on
// request, and the context's facts worded at the moment of the answer, never in the snapshot.
import { describe, expect, test } from 'vitest'
import type { Reading } from '../../../src/core/context/types'
import {
  contextFields,
  listArgs,
  listSessionsText,
  type Snapshot,
  type SnapshotSession,
  sessionsAnswer,
} from '../../../src/core/control/files'

// Local moments, whatever the machine's zone: the answer words them in local time.
const local = (y: number, mo: number, d: number, h: number, mi: number, s = 0) =>
  new Date(y, mo - 1, d, h, mi, s).getTime()
const seconds = (ms: number) => ms / 1000

const session = (name: string, extra: Partial<SnapshotSession> = {}): SnapshotSession => ({
  name,
  id: `${name}-id`,
  state: 'idle',
  context: null,
  parent: null,
  tab: true,
  pane: `${name}-pane`,
  ...extra,
})

const snapshotOf = (sessions: SnapshotSession[]): Snapshot => ({
  project: { id: 'work', name: 'Work' },
  orchestration: true,
  folders: ['/work'],
  sessions,
})

const NOW = local(2026, 12, 13, 15, 0)
const ask = (sessions: SnapshotSession[], at = NOW, args = { all: false, hidden: false }) =>
  JSON.parse(sessionsAnswer(snapshotOf(sessions), at, args)) as {
    sessions: Record<string, unknown>[]
    not_running: number
  }
const only = (sessions: SnapshotSession[], at = NOW) => ask(sessions, at).sessions[0]

describe('the cache nudge floor is in the answer, for the orchestrator to read', () => {
  test('the floor the snapshot carries; none from an older snapshot', () => {
    const answer = (nudgeFloor?: number) =>
      JSON.parse(
        sessionsAnswer(
          { ...snapshotOf([]), ...(nudgeFloor === undefined ? {} : { nudgeFloor }) },
          NOW,
          { all: false, hidden: false },
        ),
      ) as { nudge_floor?: number }
    expect(answer(150_000).nudge_floor).toBe(150_000)
    expect(answer(0).nudge_floor).toBe(0)
    expect(answer().nudge_floor).toBeUndefined()
  })
})

describe('the topic a session was started for', () => {
  test('topic 4 → 4; none, or an older snapshot → null', () => {
    expect(only([session('notes', { topic: 4 })])?.topic).toBe(4)
    expect(only([session('expert', { topic: null })])?.topic).toBeNull()
    expect(only([session('old')])?.topic).toBeNull()
  })
})

describe('the cache is warm or cold at the moment of the answer', () => {
  const until = seconds(local(2026, 12, 13, 15, 4))
  const warm = session('a', { cacheUntil: until, cacheTtl: 3600 })

  test('a second before its moment it is warm until then, at its moment it is cold', () => {
    expect(only([warm], local(2026, 12, 13, 15, 3, 59))?.cache).toBe('warm until 15:04')
    expect(only([warm], local(2026, 12, 13, 15, 4, 0))?.cache).toBe('cold')
  })

  test('a cache that lasts past midnight is warm until the next day’s hour', () => {
    const late = session('a', { cacheUntil: seconds(local(2026, 12, 14, 0, 20)), cacheTtl: 3600 })
    expect(only([late], local(2026, 12, 13, 23, 50))?.cache).toBe('warm until 00:20')
  })

  test.each([
    [300, '5m'],
    [3600, '1h'],
    [1800, '30m'],
  ])('a life of %i seconds reads %s', (ttl, text) => {
    expect(only([session('a', { cacheUntil: 1, cacheTtl: ttl })])?.cache_ttl).toBe(text)
  })
})

test('the tokens, the level and the last reply, with its date', () => {
  const row = only([
    session('a', {
      context: 21,
      contextTokens: 212_000,
      contextLevel: 'ok',
      activeAt: seconds(local(2026, 12, 13, 14, 5)),
    }),
  ])
  expect(row).toMatchObject({
    context: 21,
    context_tokens: 212_000,
    context_level: 'ok',
    last_active: '2026-12-13 14:05',
  })
})

test('a snapshot an older Menkar wrote reads every new key as null', () => {
  expect(only([session('a')])).toMatchObject({
    context_tokens: null,
    context_level: null,
    last_active: null,
    cache: null,
    cache_ttl: null,
  })
})

describe('which sessions are listed', () => {
  // Three running, five not: one of them has a saved tab and no process.
  const team = [
    session('orch', { role: null }),
    session('expert', { role: 'Fabric expert' }),
    session('worker'),
    session('saved', { pane: null, running: false, tab: true }),
    session('labelled', { pane: null, running: false, role: 'Docs expert' }),
    session('parked', { pane: null, running: false, parked: true }),
    session('loose', { pane: null, running: false, context: 41, contextTokens: 82_000 }),
    session('closed', { pane: null, running: false, hidden: true, role: 'Old expert' }),
  ]
  const names = (rows: Record<string, unknown>[]) => rows.map((r) => r.name)

  test('by default only the sessions with a pane, and how many were left out', () => {
    const answer = ask(team)
    expect(names(answer.sessions)).toEqual(['orch', 'expert', 'worker'])
    expect(answer.not_running).toBe(5)
  })

  test('a snapshot without the running mark reads it from the pane', () => {
    const answer = ask([session('a'), session('b', { pane: null })])
    expect(names(answer.sessions)).toEqual(['a'])
    expect(answer.not_running).toBe(1)
  })

  // Decision 1.249: every stopped session that is not hidden, with its context.
  test('all adds every stopped session as a short row with its context, never the hidden', () => {
    const answer = ask(team, NOW, { all: true, hidden: false })
    expect(names(answer.sessions)).toEqual([
      'orch',
      'expert',
      'worker',
      'saved',
      'labelled',
      'parked',
      'loose',
    ])
    expect(answer.sessions[4]).toEqual({
      name: 'labelled',
      role: 'Docs expert',
      parent: null,
      parked: false,
      context: null,
      context_tokens: null,
      folder: null,
    })
    expect(answer.sessions[5]).toMatchObject({ name: 'parked', parked: true })
    expect(answer.sessions[6]).toMatchObject({ name: 'loose', context: 41, context_tokens: 82_000 })
    expect(answer.not_running).toBe(1)
  })

  test('hidden adds the hidden ones in full, and what all adds', () => {
    const answer = ask(team, NOW, { all: false, hidden: true })
    expect(names(answer.sessions)).toEqual([
      'orch',
      'expert',
      'worker',
      'saved',
      'labelled',
      'parked',
      'loose',
      'closed',
    ])
    expect(answer.sessions[7]).toMatchObject({ name: 'closed', role: 'Old expert', cache: null })
    expect(answer.sessions[4]).not.toHaveProperty('cache')
    expect(answer.not_running).toBe(0)
  })

  test('only a true asks for more; the answer is compact JSON with the folders', () => {
    expect(listArgs({ all: 'yes', hidden: 1 })).toEqual({ all: false, hidden: false })
    expect(listArgs(undefined)).toEqual({ all: false, hidden: false })
    const text = listSessionsText(snapshotOf(team), { all: true }, NOW)
    expect(text).toBe(sessionsAnswer(snapshotOf(team), NOW, { all: true, hidden: false }))
    expect(text).not.toContain('\n')
    expect(JSON.parse(text)).toMatchObject({ project: 'Work', folders: ['/work'] })
  })
})

describe("the snapshot's context facts, computed in main", () => {
  const reading = (percentage: number): Reading => ({
    percentage,
    window: 400_000,
    source: 'statusline',
    tokens: 248_000,
    activeAt: 100,
    cache: { until: 3640, ttl: 3600 },
  })

  test.each([
    [62, { warn: 60, full: 80 }, 'warn'],
    [80, { warn: 60, full: 80 }, 'full'],
    [59, { warn: 60, full: 80 }, 'ok'],
    [62, { warn: 70, full: 90 }, 'ok'],
  ])('%i percent against %o reads %s', (percentage, thresholds, expected) => {
    expect(contextFields(reading(percentage), thresholds).contextLevel).toBe(expected)
  })

  test('a reading gives its numbers; no reading gives nulls', () => {
    expect(contextFields(reading(62), { warn: 60, full: 80 })).toEqual({
      context: 62,
      contextTokens: 248_000,
      activeAt: 100,
      cacheUntil: 3640,
      cacheTtl: 3600,
      contextLevel: 'warn',
    })
    expect(contextFields(null, { warn: 60, full: 80 })).toEqual({
      context: null,
      contextTokens: null,
      activeAt: null,
      cacheUntil: null,
      cacheTtl: null,
      contextLevel: null,
    })
  })

  test('under a maximum the context and its level count against it, unclamped', () => {
    // 480K tokens of a 400K maximum, on a 1M window where Claude Code says 48%.
    const over: Reading = { ...reading(48), window: 1_000_000, tokens: 480_000 }
    expect(contextFields(over, { warn: 60, full: 80 }, 400_000)).toMatchObject({
      context: 120,
      contextTokens: 480_000,
      contextLevel: 'over',
    })
    expect(contextFields(over, { warn: 60, full: 80 }, 0)).toMatchObject({
      context: 48,
      contextLevel: 'ok',
    })
  })
})
