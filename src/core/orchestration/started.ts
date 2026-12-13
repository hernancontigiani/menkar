import type { Projects } from '../projects/model'
import { setRole, setTopicSession } from '../projects/orchestration'
import { clearParent, setParent } from '../projects/parents'
import type { Topic } from './topics'

export interface Placement {
  // No parent: a consultant in the mode, never woken for and never read only (decision 1.111).
  readonly loose: boolean
  // The label it is born with; '' for none.
  readonly role: string
  // The topic it is started for: it reports to the orchestrator, and is no worker.
  readonly topic?: number
}

// start_session's loose, role and topic, in English for the agent that called. `topics` are the
// project's: a topic session is started only for one still open or discussing.
export function readPlacement(
  args: Readonly<Record<string, unknown>>,
  topics: readonly Topic[] = [],
): Placement | { readonly refusal: string } {
  if (args.loose !== undefined && typeof args.loose !== 'boolean')
    return { refusal: 'loose must be true or false.' }
  if (args.role !== undefined && typeof args.role !== 'string')
    return { refusal: 'The role must be text.' }
  const placement = {
    loose: args.loose === true,
    role: typeof args.role === 'string' ? args.role.trim() : '',
  }
  const topic = args.topic
  if (topic === undefined) return placement
  if (args.task !== undefined)
    return { refusal: 'A session is started for a task or for a topic, not both.' }
  if (placement.loose)
    return { refusal: 'A topic session reports to the orchestrator; it cannot be loose.' }
  const found =
    typeof topic === 'number'
      ? topics.find((x) => x.number === topic && x.status !== 'closed')
      : undefined
  if (!found) return { refusal: `Topic ${String(topic)} is not open in this project.` }
  return { ...placement, topic: found.number }
}

// Where a session start_session started sits: under its caller unless loose, with its label.
export function placeStarted(
  state: Projects,
  projectId: string,
  id: string,
  caller: string,
  placement: Placement,
): Projects {
  const placed = placement.loose ? clearParent(state, id) : setParent(state, id, caller)
  const labelled = placement.role ? setRole(placed, projectId, id, placement.role) : placed
  return placement.topic === undefined
    ? labelled
    : setTopicSession(labelled, projectId, id, placement.topic)
}
