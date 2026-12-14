import type { Project } from '../projects/model'
import { isCap, orchestrationInfo } from '../projects/orchestration'
import { keptParents } from '../projects/parents'
import { waitsOnPr } from './taskState'
import { isOpen, type Task } from './tasks'
import { isTopicSession, isWorker, type WorkerTeam } from './team'

// Per project, so two projects' `t42` never collide: cross-session messages go by name across the
// whole machine.
export function workerName(project: string, task: number): string {
  const slug = project
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'project'}-t${task}`
}

// start_session's name: with a task, Menkar's; a name given beside it must be that one.
export function startName(
  args: Readonly<Record<string, unknown>>,
  project: string,
): { readonly name: string; readonly task?: number } | { readonly refusal: string } {
  const task = args.task
  const given = typeof args.name === 'string' ? args.name.trim() : ''
  if (task === undefined) return given ? { name: given } : { refusal: NO_NAME }
  if (typeof task !== 'number' || !Number.isInteger(task) || task < 1)
    return { refusal: "task must be the task's number." }
  const name = workerName(project, task)
  if (given && given !== name)
    return {
      refusal: `A worker for task ${task} is called "${name}"; omit the name or give that one.`,
    }
  return { name, task }
}

const NO_NAME = 'A name is needed to start a session: give name, or task.'

export { backgroundable, isTopicSession, isWorker, type WorkerTeam } from './team'

// With the mode off nothing is a worker: off is the ordinary Menkar.
export function workerTeam(p: Project): WorkerTeam {
  const o = orchestrationInfo(p)
  const cap = p.orchestration?.workersCap
  return {
    orchestrator: o.on ? o.orchestrator : null,
    parents: keptParents(p),
    roles: o.roles,
    topicSessions: o.topicSessions,
    ...(cap !== undefined ? { cap } : {}),
  }
}

// Whether a session start_session is about to start would count against the cap.
export const startsWorker = (
  team: WorkerTeam,
  caller: string,
  placement: { readonly loose: boolean; readonly role: string; readonly topic?: number },
): boolean =>
  team.orchestrator === caller &&
  !placement.loose &&
  placement.role === '' &&
  placement.topic === undefined

// `running`: the sessions with a tab. Parked and stopped ones have none.
export function runningWorkers(team: WorkerTeam, running: ReadonlySet<string>): number {
  let n = 0
  for (const id of running) if (isWorker(team, id)) n++
  return n
}

export function atCap(team: WorkerTeam, running: ReadonlySet<string>): boolean {
  return team.cap !== undefined && runningWorkers(team, running) >= team.cap
}

// The refusal for a start or resume of a session that would count, written for the agent.
export function capRefusal(team: WorkerTeam, running: ReadonlySet<string>): string | null {
  if (!atCap(team, running) || team.cap === undefined) return null
  const n = runningWorkers(team, running)
  return `This project runs at most ${team.cap} workers at once; ${n} are running. Leave the task queued and start it when one finishes.`
}

// Parking is for per-task workers whose task waits long (a PR under review), and for topic
// sessions at any time: they have no task to wait on. null when allowed.
export function mayPark(
  team: WorkerTeam,
  caller: string,
  target: string,
  current: Task | undefined,
): string | null {
  if (team.orchestrator === null || caller !== team.orchestrator)
    return "Only this project's orchestrator parks a session."
  if (isTopicSession(team, target)) return null
  if (!isWorker(team, target))
    return 'Only a worker you started, with no role, is parked: experts, consultants and sessions the human started never are.'
  if (current?.state === 'to review')
    return current.reviewWait !== undefined && waitsOnPr(current.reviewWait.on)
      ? null
      : 'Park a worker in To review only while its task waits on a PR: report it with task_review, waiting_on pr-approval or pr-merge.'
  if (current?.state !== 'waiting')
    return 'Park a worker only while its task is waiting: report it waiting first (task_progress with waiting_on).'
  return null
}

// A worker whose tasks are all closed has no work left (decision 1.253): its last close ends it,
// and its saved background tab is not restored. The name does not count, since a worker resumed
// for a second task keeps the first one's; one that never had a task (handed in by the human) is
// not done.
export function workerDone(
  team: WorkerTeam,
  id: string,
  tasks: readonly Pick<Task, 'assignee' | 'state'>[],
): boolean {
  if (!isWorker(team, id)) return false
  const own = tasks.filter((x) => x.assignee === id)
  return own.length > 0 && !own.some(isOpen)
}

// set_workers_cap's answer, for the agent that called; `cap` is what to keep, null unlimited.
export function capTool(
  args: Readonly<Record<string, unknown>>,
  team: WorkerTeam,
  caller: string,
):
  | { readonly ok: true; readonly text: string; readonly cap: number | null }
  | { readonly ok: false; readonly text: string } {
  if (team.orchestrator === null)
    return { ok: false, text: 'The orchestration mode is off in this project.' }
  if (caller !== team.orchestrator)
    return { ok: false, text: "Only this project's orchestrator sets its workers cap." }
  const cap = args.cap
  if (cap === undefined || cap === null)
    return { ok: true, text: 'This project runs any number of workers at once.', cap: null }
  if (!isCap(cap))
    return { ok: false, text: 'cap must be a whole number from 1, or null for unlimited.' }
  return { ok: true, text: `This project runs at most ${cap} workers at once.`, cap }
}
