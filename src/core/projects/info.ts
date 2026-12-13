import type { Key } from '../i18n'

// What the renderer receives about projects. Types only, with no Node import, because the
// renderer's compile sees this file through the IPC module.
export interface ProjectInfo {
  readonly id: string
  readonly name: string
  readonly members: readonly string[]
  readonly hidden: readonly string[]
  readonly groups: readonly {
    readonly name: string
    readonly color: string
    readonly members: readonly string[]
    readonly collapsed?: true
  }[]
  // Each session's earlier conversations: members kept out of the list and the hidden count.
  readonly earlier: Readonly<Record<string, readonly string[]>>
  // Who started a session through Menkar, by child id.
  readonly parents: Readonly<Record<string, string>>
  // The orchestration mode's marks, all empty when none was ever set.
  readonly orchestration: {
    readonly on: boolean
    readonly orchestrator: string | null
    readonly roles: Readonly<Record<string, string>>
    readonly withYou: readonly string[]
    readonly parked: readonly string[]
    // Workers running at once; null, unlimited.
    readonly workersCap: number | null
    // Folders added by hand; the sessions' own are derived where they are shown.
    readonly folders: readonly string[]
    // Sessions started for a topic, by session id: the topic's number.
    readonly topicSessions: Readonly<Record<string, number>>
  }
  readonly topicsCollapsed: boolean
  readonly consultantsCollapsed: boolean
  readonly orchestratorCollapsed: boolean
  readonly othersCollapsed: boolean
  readonly doneTodayOpen: boolean
  // The Board panel (decision 1.126); a null height is the default one.
  readonly board: { readonly open: boolean; readonly height: number | null }
}

// A message for the user, shown until dismissed: a key of `t()` and its placeholders.
export interface Notice {
  readonly key: Key
  readonly params?: Readonly<Record<string, string>>
}

export interface ProjectsSnapshot {
  readonly current: string
  readonly projects: readonly ProjectInfo[]
  readonly notices: readonly Notice[]
}

// A project the project switcher lists (decision 1.38).
export interface ActiveProject {
  readonly id: string
  readonly name: string
  // The window that holds it: this one, or the one to bring forward.
  readonly window: string
  readonly tabs: number
  readonly here: boolean
}
