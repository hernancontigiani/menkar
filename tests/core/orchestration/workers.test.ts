// A worker per task (decision 1.118): named after its project and task, bounded by a per-project
// cap on how many run at once; experts, consultants and sessions the human started are never
// counted.
import { describe, expect, test } from 'vitest'
import type { Task, TaskState } from '../../../src/core/orchestration/tasks'
import {
  atCap,
  backgroundable,
  capRefusal,
  capTool,
  isWorker,
  mayPark,
  startName,
  startsWorker,
  type WorkerTeam,
  workerDone,
  workerName,
} from '../../../src/core/orchestration/workers'

describe('workers', () => {
  // The project's name lowercased, every run of other characters one dash: names are unique across
  // the machine, so two projects' `t42` never collide.
  test.each([
    ['Confidential AI', 42, 'confidential-ai-t42'],
    ['menkar', 7, 'menkar-t7'],
    ['  Two  --  Words!! ', 3, 'two-words-t3'],
  ])('%s, task %i → %s', (project, n, name) => {
    expect(workerName(project, n)).toBe(name)
  })

  // The cap counts the orchestrator's running children without a role label; an expert, a loose
  // consultant, a session the human started and a parked worker do not count.
  test('cap 2; running W1, W2, expert E, consultant C, human H, parked W3 → at cap; W2 stops → not', () => {
    const team: WorkerTeam = {
      orchestrator: 'O',
      parents: { W1: 'O', W2: 'O', W3: 'O', E: 'O' },
      roles: { E: 'Fabric expert' },
      cap: 2,
    }
    const running = new Set(['O', 'W1', 'W2', 'E', 'C', 'H'])
    expect(atCap(team, running)).toBe(true)
    expect(capRefusal(team, running)).toBe(
      'This project runs at most 2 workers at once; 2 are running. Leave the task queued and start it when one finishes.',
    )
    running.delete('W2')
    expect(atCap(team, running)).toBe(false)
    expect(capRefusal(team, running)).toBeNull()
  })

  test('no cap is unlimited', () => {
    const team: WorkerTeam = { orchestrator: 'O', parents: { W1: 'O', W2: 'O' }, roles: {} }
    expect(atCap(team, new Set(['W1', 'W2']))).toBe(false)
  })
})

// Decision 1.123: the orchestrator sets the project's cap when the human asks; nobody else does.
describe('set_workers_cap', () => {
  const team: WorkerTeam = { orchestrator: 'O', parents: {}, roles: {} }

  test('refused: not the orchestrator, the mode off, a cap that is not a positive integer', () => {
    expect(capTool({ cap: 2 }, team, 'W')).toEqual({
      ok: false,
      text: "Only this project's orchestrator sets its workers cap.",
    })
    expect(capTool({ cap: 2 }, { ...team, orchestrator: null }, 'O')).toEqual({
      ok: false,
      text: 'The orchestration mode is off in this project.',
    })
    for (const cap of [0, -1, 2.5, '2', true])
      expect(capTool({ cap }, team, 'O')).toEqual({
        ok: false,
        text: 'cap must be a whole number from 1, or null for unlimited.',
      })
  })

  test('a number sets it; null or absent is unlimited', () => {
    expect(capTool({ cap: 3 }, team, 'O')).toEqual({
      ok: true,
      text: 'This project runs at most 3 workers at once.',
      cap: 3,
    })
    for (const args of [{ cap: null }, {}])
      expect(capTool(args, team, 'O')).toEqual({
        ok: true,
        text: 'This project runs any number of workers at once.',
        cap: null,
      })
  })
})

// Decision 1.118: with a task, Menkar names the worker; without a task, a name is needed.
describe("start_session's name", () => {
  test.each([
    [{ name: ' api ' }, { name: 'api' }],
    [{ task: 42 }, { name: 'confidential-ai-t42', task: 42 }],
    [
      { task: 42, name: 'confidential-ai-t42' },
      { name: 'confidential-ai-t42', task: 42 },
    ],
    [{}, { refusal: 'A name is needed to start a session: give name, or task.' }],
    [{ name: '  ' }, { refusal: 'A name is needed to start a session: give name, or task.' }],
    [
      { task: 42, name: 'b1' },
      {
        refusal:
          'A worker for task 42 is called "confidential-ai-t42"; omit the name or give that one.',
      },
    ],
    [{ task: '42' }, { refusal: "task must be the task's number." }],
    [{ task: 0 }, { refusal: "task must be the task's number." }],
  ])('%j → %j', (args, expected) => {
    expect(startName(args, 'Confidential AI')).toEqual(expected)
  })
})

// Decisions 1.118 and 1.120: only a per-task worker the orchestrator started is parked, and only
// while its task waits; experts, consultants and sessions the human started never are.
describe('parking', () => {
  const team: WorkerTeam = {
    orchestrator: 'O',
    parents: { W: 'O', E: 'O' },
    roles: { E: 'Fabric expert' },
  }
  const task = (state: Task['state'], assignee = 'W'): Task => ({
    number: 1,
    title: 't',
    assignee,
    star: false,
    state,
    steps: ['a', 'b', 'c'],
    step: 1,
    note: '',
    created: '',
    updated: '',
  })

  test('in progress → refused; waiting → allowed; caller not orchestrator → refused', () => {
    expect(mayPark(team, 'O', 'W', task('in progress'))).toBe(
      'Park a worker only while its task is waiting: report it waiting first (task_progress with waiting_on).',
    )
    expect(mayPark(team, 'O', 'W', task('waiting'))).toBeNull()
    expect(mayPark(team, 'W', 'W', task('waiting'))).toBe(
      "Only this project's orchestrator parks a session.",
    )
    expect(mayPark({ ...team, orchestrator: null }, 'O', 'W', task('waiting'))).not.toBeNull()
  })

  // Decision 1.164: a task in To review waiting on a PR parks its worker; one waiting on the
  // orchestrator or the human does not.
  test.each([
    ['pr-approval', null],
    ['pr-merge', null],
    [
      'human',
      'Park a worker in To review only while its task waits on a PR: report it with task_review, waiting_on pr-approval or pr-merge.',
    ],
    [
      'orchestrator',
      'Park a worker in To review only while its task waits on a PR: report it with task_review, waiting_on pr-approval or pr-merge.',
    ],
  ] as const)('to review waiting on %s → %j', (on, expected) => {
    expect(
      mayPark(team, 'O', 'W', { ...task('to review'), reviewWait: { on, note: '#436' } }),
    ).toBe(expected)
  })

  test('an expert, a consultant and a session the human started are never parked', () => {
    for (const id of ['E', 'C', 'H'])
      expect(mayPark(team, 'O', id, task('waiting', id))).toBe(
        'Only a worker you started, with no role, is parked: experts, consultants and sessions the human started never are.',
      )
  })
})

// Decision 1.253: a worker's work is over when every task it has had is closed, whatever its name;
// closing its last one ends it, and its saved background tab is not restored.
describe('a worker with no work left', () => {
  const team: WorkerTeam = {
    orchestrator: 'O',
    parents: { w: 'O', e: 'O', t: 'O' },
    roles: { e: 'Fabric expert' },
    topicSessions: { t: 4 },
  }
  const task = (assignee: string, state: TaskState) => ({ assignee, state })

  test.each([
    // The case of task 341: resumed for a second task after the first closed, then that closed.
    ['a worker whose two tasks are done', 'w', [task('w', 'done'), task('w', 'done')], true],
    [
      'a worker with one done and one dropped',
      'w',
      [task('w', 'done'), task('w', 'dropped')],
      true,
    ],
    ['a worker still holding an open task', 'w', [task('w', 'done'), task('w', 'queued')], false],
    ['a worker whose only task is to review', 'w', [task('w', 'to review')], false],
    ['a worker that never had a task (handed in)', 'w', [task('x', 'done')], false],
    ['an expert whose tasks are done', 'e', [task('e', 'done')], false],
    ['a topic session whose tasks are done', 't', [task('t', 'done')], false],
    ['a session the human started', 'h', [task('h', 'done')], false],
  ])('%s → %s', (_what, id, tasks, done) => {
    expect(workerDone(team, id, tasks)).toBe(done)
  })

  test('with the mode off nothing is a worker', () => {
    expect(workerDone({ ...team, orchestrator: null }, 'w', [task('w', 'done')])).toBe(false)
  })
})

describe('who goes to the background', () => {
  // Decision 1.176 (Q2, the human, 2026-11-18): only workers (the orchestrator's children with no
  // role) go to the background; one "with you" keeps an ordinary tab, experts keep theirs, and
  // with the mode off nothing does.
  const team: WorkerTeam = {
    orchestrator: 'O',
    parents: { W: 'O', Y: 'O', E: 'O' },
    roles: { E: 'Fabric expert' },
  }
  test.each([
    ['a worker', team, 'W', true],
    ['a worker with you', team, 'Y', false],
    ['an expert', team, 'E', false],
    ['the orchestrator', team, 'O', false],
    ['a session the human started', team, 'H', false],
    ['a worker, with the mode off', { ...team, orchestrator: null }, 'W', false],
  ])('%s → %s', (_what, t, id, expected) => {
    expect(backgroundable(t, ['Y'], id)).toBe(expected)
  })
})

// A session started for a topic is not a worker (D8): not counted by the cap, not hidden by a
// task's close, kept in an ordinary tab, parked by the orchestrator at any time.
describe('a topic session', () => {
  const team: WorkerTeam = {
    orchestrator: 'O',
    parents: { T: 'O', W: 'O' },
    roles: {},
    topicSessions: { T: 4 },
    cap: 1,
  }

  test('a start with topic is no worker; one without is', () => {
    expect(startsWorker(team, 'O', { loose: false, role: '', topic: 4 })).toBe(false)
    expect(startsWorker(team, 'O', { loose: false, role: '' })).toBe(true)
  })

  test('not a worker, not backgroundable, not counted by the cap', () => {
    expect(isWorker(team, 'T')).toBe(false)
    expect(backgroundable(team, [], 'T')).toBe(false)
    expect(atCap(team, new Set(['O', 'T']))).toBe(false)
    expect(atCap(team, new Set(['O', 'T', 'W']))).toBe(true)
  })

  test('not put away when its tasks are closed', () => {
    expect(workerDone(team, 'T', [{ assignee: 'T', state: 'done' }])).toBe(false)
  })

  test('parked by the orchestrator with no task; by nobody else', () => {
    expect(mayPark(team, 'O', 'T', undefined)).toBeNull()
    expect(mayPark(team, 'W', 'T', undefined)).toBe(
      "Only this project's orchestrator parks a session.",
    )
  })
})
