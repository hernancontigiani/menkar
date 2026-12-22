// What a window shows and what it may ask for: the protocol between main's workspace and a
// window's renderer. Types only.

import type { AgentId } from '../core/agents/ids'
import type { Reading } from '../core/context/types'
import type { Key } from '../core/i18n'
import type { Params } from '../core/i18n/interpolate'
import type { QuitLine } from '../core/orchestration/quit-view'
import type { ReviewWait, TaskState } from '../core/orchestration/taskState'
import type { SettingsSection } from '../core/preferences'
import type { PresenceView } from '../core/presence'
import type { ActiveProject, Notice, ProjectInfo } from '../core/projects/info'
import type { TabPlace } from '../core/projects/place'
import type { Details } from '../core/sessions/details'
import type { SessionInfo } from '../core/sessions/info'
import type { Settings } from '../core/settings'

export type PaneAgent = AgentId | 'shell'

export interface PaneView {
  readonly id: string
  readonly agent: PaneAgent
  readonly sessionId: string | null
  readonly remote?: boolean
  // The folder the pane's process started in, when known.
  readonly cwd?: string | null
}

export interface TabView {
  readonly id: string
  readonly project: string
  readonly kind: 'session' | 'file' | 'transient'
  readonly title: string
  readonly tooltip: string
  readonly panes: readonly PaneView[]
  readonly orientation: 'horizontal' | 'vertical'
  // The group's color when every session in the tab is in that one group.
  readonly groupColor: string | null
  // A file tab's resolved path, whether it is the Markdown preview, and whether an editor tab's
  // buffer has unsaved edits.
  readonly file?: { readonly path: string; readonly preview: boolean; readonly unsaved: boolean }
  // A chat tab's chat id (plan 14): never saved, never a member, no confirmation.
  readonly chat?: string
  // The shell under the tab's panes (decision 1.29), while it runs: its id on the pty channels,
  // whether it is shown, and its label. Never saved.
  readonly drawer?: { readonly id: string; readonly shown: boolean; readonly label: string }
  // An orchestrator's worker's tab out of the strip, or in its project's one peek; absent, an
  // ordinary tab (decision 1.176).
  readonly place?: TabPlace
}

// A file in a project's files folder (decision 1.51), newest first.
export interface ProjectFile {
  readonly name: string
  readonly mtimeMs: number
}

export interface IncomingFile extends ProjectFile {
  readonly path: string
}

// An open topic of the shown project, in the order the Topics section shows it.
export interface TopicView {
  readonly number: number
  readonly title: string
  readonly context: string
  // The name of the session that raised it.
  readonly from: string
  readonly blocking: boolean
  readonly status: 'open' | 'discussing'
  // It belongs to a task with the ★.
  readonly star: boolean
}

// A task of the shown project (decision 1.113).
export interface TaskView {
  readonly number: number
  readonly title: string
  // null until a worker is started for it.
  readonly assignee: string | null
  readonly assigneeName: string
  readonly star: boolean
  readonly state: TaskState
  readonly steps: readonly string[]
  readonly step: number
  readonly note: string
  readonly waitingOn?: string
  readonly waitingNote?: string
  readonly reviewWait?: ReviewWait
}

// "Done today" (decision 1.115): a topic closed or a task done since local midnight.
export interface DoneView {
  readonly kind: 'topic' | 'task'
  readonly number: number
  readonly title: string
}

export interface TasksView {
  // ★ first, then by number.
  readonly open: readonly TaskView[]
  // Closed since local midnight, newest first; `closedBefore` the older ones, newest first.
  readonly closedToday: readonly TaskView[]
  readonly closedBefore: readonly TaskView[]
  // Each session's current task, by number.
  readonly current: Readonly<Record<string, number>>
}

export interface WindowState {
  readonly windowId: string
  // The user's home folder, for paths shown as ~/…
  readonly home: string
  readonly settings: Settings
  readonly shown: string
  readonly projects: readonly ProjectInfo[]
  // Projects another window holds, with that window's id.
  readonly heldElsewhere: Readonly<Record<string, string>>
  readonly tabs: readonly TabView[]
  readonly selectedTab: string | null
  readonly sessions: readonly SessionInfo[]
  // Sessions with a pane the catalog has no row for yet: no transcript before their first turn.
  readonly starting: readonly SessionInfo[]
  // Sessions whose agent is in the foreground of their pane.
  readonly running: readonly string[]
  // Sessions that have a pane in any window.
  readonly open: readonly string[]
  // Sessions that have a tab in any window: those, and the ones whose saved tab has not started.
  readonly tabbed: readonly string[]
  // The context reading of each member session of the shown project that has one.
  readonly readings: Readonly<Record<string, Reading>>
  readonly notices: readonly Notice[]
  // The agents whose CLI is on the PATH.
  readonly agents: readonly AgentId[]
  // Sessions with Remote Control on.
  readonly remoteControl: readonly string[]
  // Sessions muted by hand: no sound, toast or desktop notice.
  readonly muted: readonly string[]
  readonly ghostty: boolean
  // Projects' folders gone from disk (decision 1.124), checked by main off the UI path.
  readonly missingFolders: readonly string[]
  // Maximized or full screen: the window's edge is the screen's.
  readonly maximized: boolean
  // Full screen alone: a Mac's window buttons are gone from the header then.
  readonly fullScreen: boolean
  // The first scan of the agents' folders has not ended: the list and the saved tabs are coming.
  readonly sessionsLoading: boolean
  // The shown project's files folder: its files, and whether the section is collapsed.
  readonly files: { readonly items: readonly ProjectFile[]; readonly collapsed: boolean }
  readonly topics: readonly TopicView[]
  // The titles of the topics the shown project's sessions were started for, open or closed.
  readonly topicTitles: Readonly<Record<number, string>>
  readonly tasks: TasksView
  // Newest first.
  readonly doneToday: readonly DoneView[]
  // The orchestration mode's guide, shipped with Menkar (decision 1.90).
  readonly guidePath: string
  readonly presence: PresenceView
  // While Menkar prepares to quit: the strip under the header, in every window.
  readonly quitPrep: QuitPrepView | null
  // The projects prepared to close while Menkar goes on, by id.
  readonly projectPreps: Readonly<Record<string, ProjectPrepView>>
}

// One project prepared to close while Menkar goes on (decision 1.270).
export interface ProjectPrepView {
  readonly line: QuitLine
  readonly ready: boolean
  // Ending it now tells no session: it was ready already, or it can never be.
  readonly dismiss: boolean
  // Its sessions at work outside the preparation, by name, which closing would cut.
  readonly working: readonly string[]
}

export interface QuitPrepView {
  readonly lines: readonly QuitLine[]
  // Working sessions outside the watch, which the quit will cut.
  readonly stopped: readonly string[]
  // The first edited file that holds the auto-quit, while its question is open or was cancelled.
  readonly unsaved: string | null
}

export type Action =
  // With `ask`, a project another window holds is not brought forward: the answer is 'held'.
  | { readonly type: 'switchProject'; readonly project: string; readonly ask?: boolean }
  | { readonly type: 'bringProject'; readonly project: string }
  // The human away or here; without `away`, the other one (Ctrl+B a).
  | { readonly type: 'setPresence'; readonly away?: boolean }
  // Away, asked whether back: not yet. Away stays.
  | { readonly type: 'presenceNotYet' }
  | { readonly type: 'createProject'; readonly name: string }
  | { readonly type: 'renameProject'; readonly project: string; readonly name: string }
  | { readonly type: 'deleteProject'; readonly project: string }
  // `pin`: a worker's background tab or peek opens as an ordinary tab instead of the peek.
  | { readonly type: 'openSession'; readonly session: string; readonly pin?: true }
  | { readonly type: 'openBeside'; readonly session: string }
  | { readonly type: 'stopSession'; readonly session: string }
  | {
      readonly type: 'setGroup'
      readonly session: string
      readonly group: { readonly name: string; readonly color: string } | null
    }
  | { readonly type: 'newGroup'; readonly session: string; readonly name: string }
  // The shown project's files folder (decision 1.51). Without paths, bringing in opens the
  // system's file chooser; with them (from newestIncoming), each must be where shared files arrive.
  | { readonly type: 'bringFiles'; readonly paths?: readonly string[] }
  | { readonly type: 'newestIncoming' }
  | { readonly type: 'undoBring'; readonly undo: string }
  | { readonly type: 'openFilesFolder' }
  // `menkar`: a file tab, or the refusal; `system`: the system's app; neither: a tab when the file
  // check allows one, else the system's app.
  | {
      readonly type: 'openProjectFile'
      readonly name: string
      readonly with?: 'menkar' | 'system'
    }
  | { readonly type: 'checkProjectFile'; readonly name: string }
  | { readonly type: 'dragProjectFile'; readonly name: string }
  | { readonly type: 'copyProjectFilePath'; readonly name: string }
  // To the system's trash, closing the file's tabs in every window; without `force`, unsaved edits
  // in them come back as `unsaved` to ask first.
  | { readonly type: 'trashProjectFile'; readonly name: string; readonly force?: boolean }
  | { readonly type: 'collapseFiles'; readonly collapsed: boolean }
  // The orchestration mode (decisions 1.77, 1.89): its switch per project, a session's marks, and
  // the shown project's Topics section.
  | { readonly type: 'setOrchestrationMode'; readonly project: string; readonly on: boolean }
  // null: any number of workers at once.
  | { readonly type: 'setWorkersCap'; readonly project: string; readonly cap: number | null }
  // A folder the human adds by hand to the project's folders, or removes (decision 1.124).
  | { readonly type: 'addProjectFolder'; readonly project: string; readonly folder: string }
  | { readonly type: 'removeProjectFolder'; readonly project: string; readonly folder: string }
  | { readonly type: 'setOrchestrator'; readonly session: string; readonly on: boolean }
  | { readonly type: 'setRole'; readonly session: string; readonly label: string }
  // "Configure role…" (decision 1.154): the label and the stored skills, saved together.
  | {
      readonly type: 'configureRole'
      readonly session: string
      readonly label: string
      readonly skills: readonly RoleSkillChoice[]
    }
  | { readonly type: 'setTaskStar'; readonly number: number; readonly on: boolean }
  | { readonly type: 'setWithYou'; readonly session: string; readonly on: boolean }
  | { readonly type: 'setTopicsCollapsed'; readonly collapsed: boolean }
  // The sidebar's folds in the mode (decisions 1.115, 1.171, 1.177), saved per project.
  | { readonly type: 'setConsultantsCollapsed'; readonly collapsed: boolean }
  | { readonly type: 'setOrchestratorCollapsed'; readonly collapsed: boolean }
  | { readonly type: 'setOthersCollapsed'; readonly collapsed: boolean }
  | { readonly type: 'setDoneTodayOpen'; readonly open: boolean }
  // The shown project's Board panel (decision 1.126): `height` null goes back to the default.
  | { readonly type: 'setBoard'; readonly open?: boolean; readonly height?: number | null }
  // Selects the session's tab if it has one; starts nothing.
  | { readonly type: 'selectSessionTab'; readonly session: string }
  | { readonly type: 'discussTopic'; readonly number: number }
  // The focused pane's working folder (the drawer's), or a session's, in the file manager.
  | { readonly type: 'openPaneFolder'; readonly tab: string; readonly pane: string | null }
  | { readonly type: 'openSessionFolder'; readonly session: string }
  | {
      readonly type: 'collapseGroup'
      readonly project: string
      readonly group: string
      readonly collapsed: boolean
    }
  | {
      readonly type: 'moveSession'
      readonly session: string
      readonly target: string
      readonly place: 'before' | 'after'
    }
  | { readonly type: 'removeMember'; readonly session: string }
  | { readonly type: 'hideSession'; readonly session: string }
  | { readonly type: 'showSession'; readonly session: string }
  | { readonly type: 'renameSession'; readonly session: string; readonly name: string }
  | { readonly type: 'renameTab'; readonly tab: string; readonly title: string }
  | { readonly type: 'selectTab'; readonly tab: string }
  | { readonly type: 'moveTab'; readonly tab: string; readonly before: string | null }
  | { readonly type: 'closeTab'; readonly tab: string; readonly force?: boolean }
  | { readonly type: 'closeAllTabs' }
  | { readonly type: 'closeOtherTabs'; readonly tab: string }
  | { readonly type: 'pinTab'; readonly tab: string }
  // Shows or hides the selected tab's drawer, starting its shell in the folder of `pane` (the
  // focused one) when it has none.
  // With `folder` (the orchestrator's tab, decision 1.78), a drawer started now starts there.
  | { readonly type: 'toggleDrawer'; readonly pane?: string; readonly folder?: string }
  | { readonly type: 'stepTab'; readonly direction: 1 | -1 }
  | { readonly type: 'nthTab'; readonly n: number }
  | { readonly type: 'newWindow' }
  | { readonly type: 'newWindowWithProject'; readonly name: string }
  | { readonly type: 'setSidebarWidth'; readonly width: number }
  | {
      readonly type: 'startNew'
      readonly agent: AgentId
      readonly folder: string
      readonly name: string
      readonly remoteControl?: boolean
      // Its first prompt, as start_session passes one.
      readonly prompt?: string
      // Marked as the shown project's orchestrator as it starts (the first-time card), with its
      // agent's first prompt for an orchestrator instead of `prompt`.
      readonly orchestrator?: boolean
    }
  // "Ask an agent" on a Markdown file tab (decision 1.95); `pane` is the project's focused agent
  // pane, whose folder the session starts in.
  | { readonly type: 'askAboutFile'; readonly tab: string; readonly pane?: string }
  | { readonly type: 'forkSession'; readonly session: string }
  | { readonly type: 'pickFolder' }
  | { readonly type: 'dismissNotice'; readonly index: number }
  | { readonly type: 'confirmClose' }
  | { readonly type: 'cancelClose' }
  // The quit card and the strip (decision 1.258).
  | { readonly type: 'prepareQuit' }
  | { readonly type: 'keepPreparing' }
  | { readonly type: 'cancelPrepare' }
  // One project prepared to close (decision 1.270); ending it is its strip's Cancel or Dismiss.
  | { readonly type: 'prepareProject'; readonly project: string }
  | { readonly type: 'endProjectPrep'; readonly project: string }
  // Without `force`, edited files anywhere are answered as `unsaved` and `paths`, to ask first.
  | { readonly type: 'quitNow'; readonly force?: boolean }
  // The auto-quit's question about edited files: saved or discarded, or cancelled.
  | { readonly type: 'quitUnsavedAnswered'; readonly go: boolean }
  | { readonly type: 'openFile'; readonly input: string }
  | { readonly type: 'openFilePath'; readonly path: string }
  | { readonly type: 'pickFile' }
  | { readonly type: 'fileState'; readonly path: string }
  | {
      readonly type: 'fileEdit'
      readonly path: string
      readonly base: number
      readonly changes: unknown
      readonly tab: string
    }
  | { readonly type: 'saveFile'; readonly path: string }
  | { readonly type: 'reloadFile'; readonly path: string }
  | { readonly type: 'keepMine'; readonly path: string }
  | { readonly type: 'saveFiles'; readonly paths: readonly string[] }
  | { readonly type: 'discardFiles'; readonly paths: readonly string[] }
  | { readonly type: 'closeWindowNow' }
  | { readonly type: 'togglePreview'; readonly tab: string }
  | { readonly type: 'openFilesIn'; readonly window: string; readonly paths: readonly string[] }
  | { readonly type: 'setRemoteControl'; readonly session: string; readonly on: boolean }
  // Whether checking Remote control asks first (decision 1.209): 'idle' or 'busy' for a session
  // running without the flag, null otherwise.
  | { readonly type: 'remoteControlAsks'; readonly session: string }
  // Remote control's Restart now: an idle session hung up and resumed in its tab.
  | { readonly type: 'restartSession'; readonly session: string }
  | { readonly type: 'setMuted'; readonly session: string; readonly on: boolean }
  // The human unfolded a topic of the shown project; a notice's Show, for any project.
  | { readonly type: 'seeTopic'; readonly number: number }
  // A read-only tab's banner: the session becomes "with you", or goes back to the orchestrator.
  | { readonly type: 'takeControl'; readonly session: string }
  // Decision 1.102: these sessions become the shown project's orchestrator's children, or leave it.
  | { readonly type: 'setManaged'; readonly sessions: readonly string[]; readonly on: boolean }
  | { readonly type: 'handBack'; readonly session: string }
  | { readonly type: 'showTopic'; readonly project: string; readonly number: number }
  | {
      readonly type: 'continueInChat'
      readonly session: string
      readonly key: 'default' | 'ask' | 'trusted'
    }
  | { readonly type: 'openInGhostty'; readonly session: string }
  // `system`: Shift was held, so a file: link goes to the system's app, never to a file tab.
  | { readonly type: 'openExternal'; readonly url: string; readonly system: boolean }
  // A plain path a terminal printed, as printed (`~/…` included); `system` as above.
  | { readonly type: 'openTerminalPath'; readonly path: string; readonly system: boolean }
  | { readonly type: 'copyText'; readonly text: string }
  | {
      readonly type: 'splitPane'
      readonly tab: string
      readonly orientation: 'horizontal' | 'vertical'
    }
  | { readonly type: 'closePane'; readonly pane: string }
  | { readonly type: 'swapOrientation'; readonly tab: string }
  | { readonly type: 'listTabs' }
  | { readonly type: 'listActiveProjects' }
  | { readonly type: 'pickSession'; readonly session: string }
  | { readonly type: 'checkFolder'; readonly folder: string }
  | { readonly type: 'refreshSessions' }
  | { readonly type: 'sessionDetails'; readonly session: string }
  | { readonly type: 'exportSession'; readonly session: string }
  | { readonly type: 'revealTranscript'; readonly session: string }
  | { readonly type: 'trashSession'; readonly session: string }
  | { readonly type: 'deleteSession'; readonly session: string }
  | { readonly type: 'revealTab'; readonly tab: string }
  | {
      readonly type: 'titleBar'
      readonly color: string
      readonly symbolColor: string
      readonly height: number
    }
  | { readonly type: 'toggleMaximize' }
  | { readonly type: 'openSettings'; readonly section?: SettingsSection }
  | { readonly type: 'openUsage' }

// One tab of any window, for Go to agent.
export interface TabEntry {
  readonly window: string
  readonly tab: string
  readonly projectName: string
  readonly title: string
  readonly kind: 'session' | 'file' | 'transient'
  readonly agent: PaneAgent | null
  readonly panes: readonly string[]
}

// A skill stored for a session, as the projects model holds it; spelled here because the renderer
// cannot import that model, which uses Node.
export interface RoleSkillChoice {
  readonly name: string
  readonly maintainer?: true
}

export interface ActionResult {
  readonly refusal?: Key
  readonly refusalParams?: Params
  readonly brought?: { readonly undo: string; readonly names: readonly string[] }
  readonly incoming?: readonly IncomingFile[]
  readonly value?: string | null
  readonly tabs?: readonly TabEntry[]
  readonly active?: readonly ActiveProject[]
  readonly details?: Details
  // The session's tokens from the usage history (deduplicated), when it holds any.
  readonly tokens?: { readonly input: number; readonly output: number; readonly cacheRead: number }
  readonly file?: FileState
  // Closing would lose unsaved edits: the files' names, to ask first.
  readonly unsaved?: readonly string[]
  // Their paths, when there can be several.
  readonly paths?: readonly string[]
  // The workers a close sent to the background instead of ending them; `first`, the first time
  // ever, when the toast says so.
  readonly backgrounded?: { readonly names: readonly string[]; readonly first: boolean }
}

export interface FileState {
  readonly path: string
  readonly text: string
  readonly version: number
  readonly dirty: boolean
  readonly readOnly: Key | null
  readonly bar: 'changed' | 'deleted' | null
}

export interface FileUpdate extends FileState {
  readonly changes?: unknown
  readonly origin?: string
}
