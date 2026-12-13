// The topics the orchestrator keeps for the human: numbered per project and never reused, shown
// open first by the ★ of the task they belong to, and kept with their decision once closed.
process.env.TZ = 'America/Argentina/Buenos_Aires'

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { TOPICS_SHOWN, topicsFolded } from '../../../src/core/orchestration/rows'
import {
  addTopic,
  closedTopicsToday,
  closeTopic,
  emptyTopics,
  loadTopics,
  markSeen,
  parseTopics,
  saveTopics,
  serializeTopics,
  shownTopics,
  type Topics,
  topicNotice,
  topicsOf,
  topicTool,
  unseenTopics,
  updateTopic,
} from '../../../src/core/orchestration/topics'
import { topicsPath } from '../../../src/core/paths'

const AT = '2026-11-12T23:59:30.000-03:00'
const LATER = '2026-11-13T00:00:10.000-03:00'

const add = (
  t: Topics,
  from: string,
  title: string,
  blocking = false,
  project = 'p1',
  task?: number,
) =>
  addTopic(
    t,
    project,
    { title, context: `about ${title}`, from, blocking, ...(task ? { task } : {}) },
    AT,
  ).topics

const none = new Set<number>()

beforeEach(async () => {
  await rm(dirname(topicsPath()), { recursive: true, force: true })
  await mkdir(dirname(topicsPath()), { recursive: true })
})

describe('topics', () => {
  test('numbers are never reused: add 1, 2; close 2; add → 3', () => {
    let t = add(add(emptyTopics(), 'A', 'one'), 'A', 'two')
    t = closeTopic(t, 'p1', 2, 'done', LATER)?.topics ?? t
    const third = addTopic(t, 'p1', { title: 'three', context: '', from: 'A', blocking: false }, AT)
    expect(third.number).toBe(3)
    expect(topicsOf(third.topics, 'p1').map((x) => x.number)).toEqual([1, 2, 3])
    expect(
      addTopic(t, 'p2', { title: 'x', context: '', from: 'A', blocking: false }, AT).number,
    ).toBe(1)
  })

  test('shown: open and discussing only, topics of ★ tasks first, then by number', () => {
    let t = add(emptyTopics(), 'A', 'one')
    t = add(t, 'B', 'two', false, 'p1', 7)
    t = add(t, 'A', 'three')
    t = closeTopic(t, 'p1', 3, 'trash', LATER)?.topics ?? t
    expect(shownTopics(new Set([7]), topicsOf(t, 'p1')).map((x) => x.number)).toEqual([2, 1])
    t = add(t, 'A', 'four')
    expect(shownTopics(none, topicsOf(t, 'p1')).map((x) => x.number)).toEqual([1, 2, 4])
  })

  // Decision 1.114, amending 1.100: the ★ belongs to a task; a topic of a ★ task comes first, then
  // blocking ones, then the rest by number.
  test('★ on tasks orders topics: topic 1 (task 2 ★), topic 2 (blocking), topic 3 → [1, 2, 3]', () => {
    let t = add(emptyTopics(), 'A', 'one', false, 'p1', 2)
    t = add(t, 'A', 'two', true)
    t = add(t, 'B', 'three')
    expect(shownTopics(new Set([2]), topicsOf(t, 'p1')).map((x) => x.number)).toEqual([1, 2, 3])
    expect(shownTopics(none, topicsOf(t, 'p1')).map((x) => x.number)).toEqual([2, 1, 3])
  })

  // Decision 1.100, as amended by 1.114: the top topic is the one to take — ★ tasks' first, then
  // blocking ones, then the rest by number.
  test('shown: open and discussing only; 1 (A), 2 (★ task), 3 (A, blocking), 4 (A) → 2, 3, 1, 4', () => {
    let t = add(emptyTopics(), 'A', 'one')
    t = add(t, 'B', 'two', false, 'p1', 5)
    t = add(t, 'A', 'three', true)
    t = add(t, 'A', 'four')
    expect(shownTopics(new Set([5]), topicsOf(t, 'p1')).map((x) => x.number)).toEqual([2, 3, 1, 4])
    t = add(t, 'A', 'five')
    t = closeTopic(t, 'p1', 5, 'trash', LATER)?.topics ?? t
    expect(shownTopics(none, topicsOf(t, 'p1')).map((x) => x.number)).toEqual([3, 1, 2, 4])
  })

  // Decision 1.169: the topic being discussed is the current one and comes first, before a ★
  // task's topic and a blocking one, in the section and in topic_list alike.
  test('the discussing topic comes first: 1 (★ task), 2 (blocking), 3 discussing → 3, 1, 2', () => {
    let t = add(emptyTopics(), 'A', 'one', false, 'p1', 5)
    t = add(t, 'A', 'two', true)
    t = add(t, 'A', 'three')
    t = updateTopic(t, 'p1', 3, { status: 'discussing' }, LATER)?.topics ?? t
    expect(shownTopics(new Set([5]), topicsOf(t, 'p1')).map((x) => x.number)).toEqual([3, 1, 2])
  })

  // Decision 1.171: at most 5 topics, then "N more" unfolding the rest; the current one is first,
  // so it is always among the 5.
  test('8 topics, 7 discussing: folded shows 7, 1, 2, 3, 4 and "3 more"; unfolded, all 8', () => {
    let t = emptyTopics()
    for (let i = 1; i <= 8; i++) t = add(t, 'A', `t${i}`)
    t = updateTopic(t, 'p1', 7, { status: 'discussing' }, LATER)?.topics ?? t
    const shown = shownTopics(none, topicsOf(t, 'p1'))
    expect(TOPICS_SHOWN).toBe(5)
    const folded = topicsFolded(shown, false)
    expect(folded.rows.map((x) => x.number)).toEqual([7, 1, 2, 3, 4])
    expect(folded.more).toBe(3)
    expect(topicsFolded(shown, true)).toEqual({ rows: shown, more: 0 })
    expect(topicsFolded(shown.slice(0, 5), false)).toEqual({ rows: shown.slice(0, 5), more: 0 })
  })

  // Decision 1.103: a new topic notifies as a blocked session does, without sound while another is
  // being discussed; a change notifies only when the topic becomes blocking.
  test('which topic events notify: new → sound; new while one is discussing → notice, no sound; text change → none; becomes blocking → notice', () => {
    const t = add(emptyTopics(), 'A', 'one')
    const one = topicsOf(t, 'p1')[0]
    if (!one) throw new Error('no topic')
    expect(topicNotice(undefined, one, false)).toEqual({ sound: true })
    expect(topicNotice(undefined, one, true)).toEqual({ sound: false })
    expect(topicNotice(one, { ...one, title: 'renamed', context: 'more' }, false)).toBeNull()
    expect(topicNotice(one, { ...one, blocking: true }, false)).toEqual({ sound: true })
    const blocking = { ...one, blocking: true }
    expect(topicNotice(blocking, { ...blocking, title: 'again' }, false)).toBeNull()
    expect(topicNotice(one, { ...one, status: 'closed' }, false)).toBeNull()
  })

  test('the unseen count: 3 open, 1 of them seen, 1 closed unseen → 2, over every project', () => {
    let t = add(add(add(emptyTopics(), 'A', 'one'), 'A', 'two'), 'A', 'three')
    t = add(t, 'A', 'four')
    t = closeTopic(t, 'p1', 4, 'done', LATER)?.topics ?? t
    t = markSeen(t, 'p1', 2)
    expect(unseenTopics(t)).toBe(2)
    expect(unseenTopics(add(t, 'A', 'other', false, 'p2'))).toBe(3)
  })

  test('seen is kept through a write and read back; a topic written without it reads as not seen', () => {
    const t = markSeen(add(add(emptyTopics(), 'A', 'one'), 'A', 'two'), 'p1', 1)
    const read = parseTopics(JSON.parse(JSON.stringify(serializeTopics(t))))
    expect(topicsOf(read, 'p1').map((x) => x.seen === true)).toEqual([true, false])
    expect(markSeen(read, 'p1', 9)).toBe(read)
  })

  // Decision 1.115: "Done today" holds the topics closed since local midnight, newest first.
  test('closed today at midnight: closed at 23:58 → today at 23:59, not at 00:01; newest first', () => {
    let t = add(add(add(emptyTopics(), 'A', 'one'), 'A', 'two'), 'A', 'three')
    t = closeTopic(t, 'p1', 1, 'x', '2026-11-13T23:58:00.000-03:00')?.topics ?? t
    t = closeTopic(t, 'p1', 2, 'y', '2026-11-13T23:58:30.000-03:00')?.topics ?? t
    const list = topicsOf(t, 'p1')
    expect(
      closedTopicsToday(list, Date.parse('2026-11-13T23:59:00.000-03:00')).map((x) => x.number),
    ).toEqual([2, 1])
    expect(closedTopicsToday(list, Date.parse('2026-11-14T00:01:00.000-03:00'))).toEqual([])
  })

  test('a closed topic keeps its decision, and `all` lists it', () => {
    let t = add(add(add(emptyTopics(), 'A', 'one'), 'A', 'two'), 'A', 'three')
    t = closeTopic(t, 'p1', 3, 'trash', LATER)?.topics ?? t
    const all = shownTopics(none, topicsOf(t, 'p1'), true)
    expect(all.map((x) => [x.number, x.status, x.decision])).toEqual([
      [1, 'open', undefined],
      [2, 'open', undefined],
      [3, 'closed', 'trash'],
    ])
    expect(all[2]?.updated).toBe(LATER)
    expect(all[2]?.created).toBe(AT)
  })

  test('update changes only what it is given; a number another project has is not found', () => {
    const t = add(emptyTopics(), 'A', 'one')
    const u = updateTopic(t, 'p1', 1, { status: 'discussing', blocking: true }, LATER)
    expect(topicsOf(u?.topics ?? t, 'p1')[0]).toMatchObject({
      title: 'one',
      status: 'discussing',
      blocking: true,
      updated: LATER,
    })
    expect(updateTopic(t, 'p2', 1, { title: 'x' }, LATER)).toBeNull()
    expect(closeTopic(t, 'p1', 9, 'x', LATER)).toBeNull()
  })

  test('the file round-trips; a topic of the wrong shape is dropped, and next never goes back', async () => {
    const t = add(add(emptyTopics(), 'A', 'one'), 'B', 'two', true)
    await saveTopics(t)
    expect((await loadTopics()).topics).toEqual(t)
    const raw = serializeTopics(t) as {
      projects: Record<string, { next: number; topics: unknown[] }>
    }
    const p1 = raw.projects.p1
    if (!p1) throw new Error('no p1')
    const read = parseTopics({
      ...raw,
      projects: { p1: { next: 1, topics: [...p1.topics, { number: 'x' }, 7] } },
    })
    expect(topicsOf(read, 'p1').map((x) => x.number)).toEqual([1, 2])
    expect(
      addTopic(read, 'p1', { title: 'n', context: '', from: 'A', blocking: false }, AT).number,
    ).toBe(3)
  })

  test('an unreadable file is moved aside, never deleted, and an empty store starts', async () => {
    await writeFile(topicsPath(), '{ broken')
    const loaded = await loadTopics()
    expect(loaded.topics).toEqual(emptyTopics())
    expect(loaded.movedTo).toMatch(/^topics\.json\.broken-/)
    expect(await readFile(`${dirname(topicsPath())}/${loaded.movedTo}`, 'utf8')).toBe('{ broken')
    expect(await readdir(dirname(topicsPath()))).toEqual([loaded.movedTo])
  })
})

describe('the topic tools', () => {
  const call = (topics: Topics, caller = 'A') => ({
    topics,
    projectId: 'p1',
    caller,
    tasks: [1, 2],
    starred: [2],
    nameOf: (id: string) => ({ A: 'api', B: 'fabric' })[id] ?? id,
    at: AT,
  })

  test('add, list, update, close: each answers in a sentence and returns the topics to keep', () => {
    const one = topicTool(
      'topic_add',
      { title: 'Schema', context: 'Which one?' },
      call(emptyTopics()),
    )
    expect(one.text).toBe('Topic 1 added.')
    const two = topicTool(
      'topic_add',
      { title: 'Deploy', context: 'Now?', blocking: true, task: 2 },
      call(one.topics ?? emptyTopics(), 'B'),
    )
    const t = two.topics ?? emptyTopics()
    expect(topicTool('topic_list', {}, call(t)).text).toBe(
      '2. ★ Deploy · from fabric · blocking · task 2 · open\n   Now?\n1. Schema · from api · open\n   Which one?',
    )
    const u = topicTool('topic_update', { number: 1, status: 'discussing' }, call(t))
    expect(u.text).toBe('Topic 1 updated.')
    const c = topicTool('topic_close', { number: 2, decision: 'tomorrow' }, call(u.topics ?? t))
    expect(topicTool('topic_list', { all: true }, call(c.topics ?? t)).text).toContain(
      'closed · decision: tomorrow',
    )
  })

  // A topic closed while the session started for it still runs: the reply reminds the caller.
  test('topic_close with its session running → the reply carries the sentence; with none → plain', () => {
    const t =
      topicTool('topic_add', { title: 'Notes', context: '' }, call(emptyTopics())).topics ??
      emptyTopics()
    const running = { ...call(t), runningFor: (n: number) => (n === 1 ? ['notes'] : []) }
    expect(topicTool('topic_close', { number: 1, decision: 'd' }, running).text).toBe(
      'Topic 1 closed. notes was started for this topic and still runs: park it, or tell it to renew.',
    )
    expect(topicTool('topic_close', { number: 1, decision: 'd' }, call(t)).text).toBe(
      'Topic 1 closed.',
    )
  })

  test('topic_list puts the discussing topic first: 1 (★ task 2), 2 (blocking), 3 discussing → 3, 1, 2', () => {
    let t = add(emptyTopics(), 'A', 'one', false, 'p1', 2)
    t = add(t, 'A', 'two', true)
    t = add(t, 'A', 'three')
    t = updateTopic(t, 'p1', 3, { status: 'discussing' }, LATER)?.topics ?? t
    const heads = topicTool('topic_list', {}, call(t))
      .text.split('\n')
      .flatMap((line) => line.match(/^(\d+)\. /)?.[1] ?? [])
    expect(heads).toEqual(['3', '1', '2'])
  })

  // A topic may name the task it belongs to (decision 1.114), so a ★ task's topics come first.
  test('topic_add with a task: kept and listed with it; a task the project lacks → refused', () => {
    const one = topicTool(
      'topic_add',
      { title: 'Name', context: 'Which?', task: 2 },
      call(emptyTopics()),
    )
    const t = one.topics ?? emptyTopics()
    expect(topicsOf(t, 'p1')[0]?.task).toBe(2)
    expect(topicTool('topic_list', {}, call(t)).text).toBe(
      '1. ★ Name · from api · task 2 · open\n   Which?',
    )
    expect(parseTopics(JSON.parse(JSON.stringify(serializeTopics(t))))).toEqual(t)
    expect(topicTool('topic_add', { title: 'x', context: '', task: 9 }, call(t))).toEqual({
      ok: false,
      text: 'This project has no task 9.',
    })
    expect(topicTool('topic_add', { title: 'x', context: '', task: '2' }, call(t)).ok).toBe(false)
  })

  test('refusals: no title, no number, a status it cannot set, a number of another project', () => {
    const t =
      topicTool('topic_add', { title: 'x', context: '' }, call(emptyTopics())).topics ??
      emptyTopics()
    expect(topicTool('topic_add', { context: 'c' }, call(t)).ok).toBe(false)
    expect(topicTool('topic_update', { title: 'y' }, call(t)).ok).toBe(false)
    expect(topicTool('topic_update', { number: 1, status: 'closed' }, call(t)).ok).toBe(false)
    expect(topicTool('topic_close', { number: 1 }, call(t)).ok).toBe(false)
    const other = { ...call(t), projectId: 'p2' }
    expect(topicTool('topic_close', { number: 1, decision: 'd' }, other)).toEqual({
      ok: false,
      text: 'This project has no topic 1.',
    })
  })
})
