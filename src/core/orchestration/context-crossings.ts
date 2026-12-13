import type { ContextLevel } from '../context/levels'

// How far below yellow a session must fall before a later rise tells again: readings that wobble
// around a threshold between the statusline's report and the agent's own trimming repeat no line.
export const REARM_MARGIN = 10

// A session of a project in the orchestration mode, as its latest reading leaves it.
export interface Watched {
  readonly id: string
  readonly name: string
  readonly parent: string | null
  readonly running: boolean
  // Null without a statusline reading: an estimate can read red at a fraction of the real window.
  readonly level: ContextLevel | null
  readonly percentage: number | null
  readonly tokens: number | null
}

export interface Observation {
  // The orchestrator that has an inbox; null when it has none, and then nobody is told.
  readonly orchestrator: string | null
  readonly warn: number
  readonly sessions: readonly Watched[]
}

export interface Changes {
  readonly add: readonly { readonly key: string; readonly text: string }[]
  readonly retract: readonly string[]
}

type Told = 'yellow' | 'red'

const keyOf = (id: string) => `context:${id}`

const colourOf = (level: ContextLevel): Told | null =>
  level === 'warn' ? 'yellow' : level === 'full' || level === 'over' ? 'red' : null

function lineOf(session: Watched, colour: Told, self: boolean): string {
  const tokens = session.tokens === null ? '' : `, ${Math.round(session.tokens / 1000)}K tokens`
  const figures = `(${Math.round(session.percentage ?? 0)}%${tokens})`
  const when = colour === 'yellow' ? 'at your next natural break' : 'as soon as possible'
  if (self) return `Your context passed ${colour} ${figures}: renew ${when}.`
  const asked = colour === 'yellow' ? 'at its first natural break' : 'as soon as possible'
  return `${session.name}'s context passed ${colour} ${figures}: ask it to renew ${asked}.`
}

// The highest colour each project's orchestrator was told of per session, in memory: a Menkar start
// begins empty, so a running session already past yellow is told once more.
export class ContextCrossings {
  private readonly byProject = new Map<string, Map<string, Told>>()

  observe(projectId: string, observation: Observation): Changes {
    const told = this.toldOf(projectId)
    const { orchestrator } = observation
    const add: { key: string; text: string }[] = []
    const retract: string[] = []
    const watched = new Set<string>()
    for (const session of observation.sessions) {
      const self = session.id === orchestrator
      if (orchestrator === null || !session.running || !(self || session.parent === orchestrator))
        continue
      watched.add(session.id)
      if (session.level === null || session.percentage === null) continue
      const before = told.get(session.id)
      if (session.percentage < observation.warn - REARM_MARGIN) {
        if (before !== undefined) {
          told.delete(session.id)
          retract.push(keyOf(session.id))
        }
        continue
      }
      const colour = colourOf(session.level)
      if (colour === null || before === 'red' || before === colour) continue
      told.set(session.id, colour)
      add.push({ key: keyOf(session.id), text: lineOf(session, colour, self) })
    }
    for (const id of [...told.keys()]) {
      if (watched.has(id)) continue
      told.delete(id)
      retract.push(keyOf(id))
    }
    return { add, retract }
  }

  // The line goes, while the session stays told: no new line until it re-arms.
  taskClosed(projectId: string, sessionId: string): readonly string[] {
    return this.byProject.get(projectId)?.has(sessionId) ? [keyOf(sessionId)] : []
  }

  // The mark went to another session, whose inbox starts empty: it hears of every one again.
  moved(projectId: string): void {
    this.byProject.delete(projectId)
  }

  private toldOf(projectId: string): Map<string, Told> {
    let told = this.byProject.get(projectId)
    if (!told) {
      told = new Map()
      this.byProject.set(projectId, told)
    }
    return told
  }
}
