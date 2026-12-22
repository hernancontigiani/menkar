import { app, BrowserWindow, Notification, shell, type WebContents } from 'electron'
import { descriptorOf } from '../core/agents/descriptors'
import { AGENT_IDS } from '../core/agents/ids'
import { notifySettings, plan } from '../core/agentstate/notify'
import {
  type AgentStates,
  afterSeen,
  blockedCounts,
  nextShown,
  notifies,
  type ShownState,
} from '../core/agentstate/shown'
import { NotificationTray } from '../core/agentstate/tray'
import { PaneWatcher, type WatchedPane } from '../core/agentstate/watch'
import { t, translate } from '../core/i18n'
import { log } from '../core/log'
import { mutedList } from '../core/mute'
import { closeStaleTopicNotices, topicKey } from '../core/orchestration/notices'
import { notifiesFor } from '../core/orchestration/notifies'
import type { Topics } from '../core/orchestration/topics'
import { projectOf } from '../core/projects/model'
import { loadState } from '../core/state'
import type { EventChannel, EventChannels } from '../shared/ipc'
import { mainKitOf } from './agents/registry'
import { snapshotsChanged } from './control'
import { type AgentPane, agentPanes, onAgentPane } from './panes'
import { platform } from './platform'
import { currentProjects } from './projects'
import { remoteLive, remoteLiveSoon, startRemoteLive } from './remote-live'

function broadcast<C extends EventChannel>(channel: C, payload: EventChannels[C]): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload)
  }
}

interface Tracked {
  readonly pane: AgentPane
  readonly watcher: PaneWatcher
  state: ShownState
}

const tracked = new Map<string, Tracked>()
// One desktop notification per session (or unjoined tab): a newer one replaces it, and looking at
// the pane closes it, so the dock's count of unread notifications goes down.
const tray = new NotificationTray<Notification>()
// The key each pane's notification was filed under: a session can join after it was shown.
const notifiedAs = new Map<string, string>()

function withdraw(paneId: string): void {
  const identity = notifiedAs.get(paneId)
  if (identity === undefined) return
  tray.seen(identity)
  notifiedAs.delete(paneId)
}

export function paneShown(paneId: string): ShownState | undefined {
  return tracked.get(paneId)?.state
}

export function agentStates(): AgentStates {
  const panes = [...tracked.values()].map(({ pane, state }) => ({
    paneId: pane.id,
    sessionId: pane.sessionId(),
    state,
    remoteLive: remoteLive(pane.id),
  }))
  const projects = currentProjects()
  const blocked = blockedCounts(panes, (sessionId) =>
    projects ? projectOf(projects, sessionId)?.id : undefined,
  )
  return { panes, blocked }
}

// Every window learns of any change: the blocked count spans them all.
export function refreshAgentStates(): void {
  broadcast('agentState:changed', agentStates())
  snapshotsChanged()
}

function playSound(file: string): void {
  log.info('a notification sound played', { file })
  platform().playSound(file, () => shell.beep())
}

let failureLogged = false

// A notification the system did not show (macOS reports it): said once in the log, and the Dock's
// icon bounces in its place.
function shown(notification: Notification): void {
  notification.on('failed', (_event, error) => {
    if (!failureLogged) log.warn('a desktop notification was not shown', { error })
    failureLogged = true
    app.dock?.bounce('informational')
  })
  notification.show()
}

async function notify(pane: AgentPane, state: 'blocked' | 'done'): Promise<void> {
  const saved = await loadState()
  const session = pane.sessionId()
  const projects = currentProjects()
  if (
    session !== null &&
    !notifiesFor(session, projects ? projectOf(projects, session) : undefined, mutedList(saved))
  )
    return
  const settings = notifySettings(saved.rest)
  const what = plan(state, pane.windowFocused(), settings, platform().sounds)
  if (what.sound !== null) playSound(what.sound)
  if (what.show === null) return
  const agent = translate(descriptorOf(pane.provider).label)
  const text =
    state === 'blocked'
      ? t('agentState.needsInput', { agent })
      : t('agentState.finished', { agent })
  if (what.show === 'toast') {
    broadcast('agentState:toast', {
      paneId: pane.id,
      text: t('agentState.toast', { tab: pane.tabTitle(), text }),
    })
    return
  }
  if (!Notification.isSupported()) return
  const identity = pane.sessionId() ?? pane.tabTitle()
  const notification = new Notification({ title: pane.tabTitle(), body: text })
  notification.on('click', () => pane.reveal())
  tray.show(identity, notification)
  notifiedAs.set(pane.id, identity)
  shown(notification)
}

export interface TopicNotice {
  readonly project: string
  readonly number: number
  readonly title: string
  // False while the human is discussing another topic of the project.
  readonly sound: boolean
  // The focused window showing the topic's project, if any: the notice is a toast there.
  readonly focused: WebContents | null
  readonly onClick: () => void
}

// What Menkar itself tells the human about a project: no session raised it, so no session's mute
// applies (decision 1.103).
interface ProjectNotice {
  // Whose sound it plays.
  readonly like: 'blocked' | 'done'
  readonly sound: boolean
  readonly focused: WebContents | null
  readonly toast: (window: WebContents) => void
  readonly title: string
  readonly body: string
  // Its place in the tray.
  readonly key: string
  readonly onClick: () => void
}

// A toast in the focused window that shows the project, else a desktop notification, under the
// human's two notification settings.
async function notifyProject(notice: ProjectNotice): Promise<void> {
  const settings = notifySettings((await loadState()).rest)
  const what = plan(notice.like, notice.focused !== null, settings, platform().sounds)
  if (what.sound !== null && notice.sound) playSound(what.sound)
  if (what.show === 'toast' && notice.focused) {
    notice.toast(notice.focused)
    return
  }
  if (what.show === null || !Notification.isSupported()) return
  const notification = new Notification({ title: notice.title, body: notice.body })
  notification.on('click', notice.onClick)
  tray.show(notice.key, notification)
  shown(notification)
}

export function notifyTopic(notice: TopicNotice): Promise<void> {
  const { project, number, sound, focused, onClick } = notice
  const title = t('topics.noticeTitle', { n: String(number) })
  return notifyProject({
    like: 'blocked',
    sound,
    focused,
    toast: (window) =>
      window.send('topics:toast', { project, number, text: `${title}: ${notice.title}` }),
    title,
    body: notice.title,
    key: topicKey(project, number),
    onClick,
  })
}

const preparedKey = (project: string) => `prepared:${project}`

// A project prepared to close is ready (decision 1.270).
export function notifyPrepared(notice: {
  readonly project: string
  readonly name: string
  readonly focused: WebContents | null
  readonly onClick: () => void
}): Promise<void> {
  const { project, focused, onClick } = notice
  const title = t('prep.ready', { name: notice.name })
  return notifyProject({
    like: 'done',
    sound: true,
    focused,
    toast: (window) => window.send('prepared:toast', { project, text: title }),
    title,
    body: t('prep.closeTabs'),
    key: preparedKey(project),
    onClick,
  })
}

// Its preparation ended: the notice leads nowhere any more.
export const withdrawPrepared = (project: string): void => tray.seen(preparedKey(project))

// After any change: a notice whose topic was seen, closed, or left the mode leaves the tray.
export function syncTopicNotices(topics: Topics, on: (projectId: string) => boolean): void {
  closeStaleTopicNotices(tray, topics, on)
}

type ShownChange = (
  paneId: string,
  sessionId: string | null,
  previous: ShownState,
  next: ShownState,
) => void
const shownChanges = new Set<ShownChange>()

// A pane's shown state changed: what wakes a parent session listens here.
export function onShownChange(listener: ShownChange): () => void {
  shownChanges.add(listener)
  return () => shownChanges.delete(listener)
}

function setState(entry: Tracked, next: ShownState): void {
  if (next === entry.state) return
  const previous = entry.state
  entry.state = next
  for (const listener of shownChanges)
    listener(entry.pane.id, entry.pane.sessionId(), previous, next)
  refreshAgentStates()
}

// An agent whose sessions run in its own server says so beside its screen.
function withServer(pane: AgentPane): WatchedPane {
  const runs = mainKitOf(pane.provider).runs
  return runs ? { ...pane, serverRunning: () => runs.running(pane.id) } : pane
}

// Whether a pane's turn that just ended may be Menkar's own doing: null when Menkar posted nothing
// of its own to it since its last turn end, else whether only those posts opened the turn.
type QuietCheck = (paneId: string) => Promise<boolean> | null
let quietCheck: QuietCheck = () => null

export function setQuietCheck(check: QuietCheck): void {
  quietCheck = check
}

// A turn only Menkar's own posts opened stays idle and raises no notice; any other turn ending
// unseen turns done, late by the read.
function settleQuiet(entry: Tracked, own: Promise<boolean>): void {
  void own
    .catch((error: unknown) => {
      log.warn('a quiet turn end could not be read; it shows done', { pane: entry.pane.id, error })
      return false
    })
    .then((isOwn) => {
      if (isOwn || entry.state !== 'idle' || entry.pane.seen()) return
      setState(entry, 'done')
      notify(entry.pane, 'done').catch((error: unknown) =>
        log.warn('agent notification failed', { error }),
      )
    })
}

function track(pane: AgentPane): void {
  if (tracked.has(pane.id)) return
  const entry: Tracked = {
    pane,
    state: 'idle',
    watcher: new PaneWatcher(withServer(pane), (raw) => {
      const seen = pane.seen()
      const previous = entry.state
      const quiet = raw === 'idle' && previous === 'working' && !seen ? quietCheck(pane.id) : null
      const next = nextShown(previous, raw, seen, quiet !== null)
      setState(entry, next)
      if (quiet) settleQuiet(entry, quiet)
      if (notifies(previous, next, seen) && (next === 'done' || next === 'blocked')) {
        notify(pane, next).catch((error: unknown) =>
          log.warn('agent notification failed', { error }),
        )
      }
    }),
  }
  tracked.set(pane.id, entry)
  remoteLiveSoon(refreshAgentStates)
  const stopSeen = pane.onSeen(() => {
    if (!pane.seen()) return
    setState(entry, afterSeen(entry.state))
    withdraw(pane.id)
  })
  pane.onClose(() => {
    withdraw(pane.id)
    entry.watcher.dispose()
    stopSeen()
    tracked.delete(pane.id)
    refreshAgentStates()
  })
}

export function startAgentState(): () => void {
  for (const pane of agentPanes()) track(pane)
  const stopTracking = onAgentPane(track)
  const stopRemote = startRemoteLive(refreshAgentStates)
  const stopRuns = AGENT_IDS.map(
    (id) =>
      mainKitOf(id).runs?.onChange((pane) => tracked.get(pane)?.watcher.schedule()) ?? (() => {}),
  )
  return () => {
    stopTracking()
    stopRemote()
    for (const stop of stopRuns) stop()
    tray.closeAll()
    notifiedAs.clear()
  }
}
