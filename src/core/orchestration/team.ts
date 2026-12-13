// Imports nothing that needs Node: the renderer reads these too.

// What decides whether Menkar may park, count or hide a session: only the orchestrator's own
// children without a role label and not started for a topic are workers. Experts, consultants
// (loose, no parent), topic sessions and sessions the human started are never counted or hidden by
// Menkar; of them, only topic sessions are parked.
export interface WorkerTeam {
  readonly orchestrator: string | null
  // By child id, as `keptParents` gives them.
  readonly parents: Readonly<Record<string, string>>
  readonly roles: Readonly<Record<string, string>>
  // Sessions started for a topic, by id; absent, none.
  readonly topicSessions?: Readonly<Record<string, number>>
  // Absent: unlimited.
  readonly cap?: number
}

export const isWorker = (team: WorkerTeam, id: string): boolean =>
  team.orchestrator !== null &&
  team.parents[id] === team.orchestrator &&
  team.roles[id] === undefined &&
  !isTopicSession(team, id)

// A topic is paced by the human, not by parallel work: its session is no worker.
export const isTopicSession = (team: WorkerTeam, id: string): boolean =>
  team.orchestrator !== null && team.topicSessions?.[id] !== undefined

// Whether a worker's tab may leave the strip (decision 1.176): a worker the human took "with you"
// keeps an ordinary tab, like experts and every session that is not a worker.
export const backgroundable = (team: WorkerTeam, withYou: readonly string[], id: string): boolean =>
  isWorker(team, id) && !withYou.includes(id)
