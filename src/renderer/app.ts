import { descriptorOf } from '../core/agents/descriptors'
import {
  type AgentVersionView,
  type Standing,
  bannerOf as versionBannerOf,
} from '../core/agents/versions'
import type { AgentStates } from '../core/agentstate/shown'
import { faceBadge, groupState, rollup, type ShownState } from '../core/agentstate/shown'
import { now } from '../core/clock'
import { fullestOf } from '../core/context/levels'
import type { Reading } from '../core/context/types'
import { formatClock, formatTime } from '../core/format'
import type { Key } from '../core/i18n'
import { presentFolders } from '../core/orchestration/folders'
import {
  type CloseCardVariant,
  QUIT_LINE_KEYS,
  type QuitLineState,
  waitedParts,
} from '../core/orchestration/quit-view'
import { bannerOf } from '../core/orchestration/readonly'
import { type ModeRow, modeRows, type RowWeight, rowWeight } from '../core/orchestration/rows'
import { backgroundable } from '../core/orchestration/team'
import { chipShown } from '../core/presence'
import type { ProjectInfo } from '../core/projects/info'
import { RING_RADIUS, RING_SIZE, RING_STROKE, ringOf } from '../core/ring'
import { relativeTime } from '../core/sessions/history'
import type { SessionInfo } from '../core/sessions/info'
import { withStarting } from '../core/sessions/starting'
import { DEFAULT_SETTINGS, SIDEBAR_MIN_WIDTH } from '../core/settings'
import { shortcutLabel } from '../core/shortcuts'
import type {
  Action,
  ActionResult,
  ProjectPrepView,
  TabView,
  TaskView,
  WindowState,
} from '../shared/workspace'
import { appName } from './about'
import { openAddSession } from './addsession'
import { boardFrame, renderBoard, sizeBoard } from './board'
import { mountChat } from './chat'
import { el, icon, replaceChanged } from './dom'
import { fileElement, forgetFilesExcept, setFileTheme } from './editor'
import { openFileDialog } from './fileopen'
import { t, translate } from './i18n'
import { applyLook } from './look'
import {
  modeSwitch,
  orchestrationItems,
  projectFolderList,
  settingsButton,
  syncModeSwitch,
  teamButton,
} from './orchestration'
import { confirmRemove, infoItems } from './sessionmenus'
import { STAR_SVG } from './star'
import { folderPicker } from './switcher'
import {
  applyTerminalLook,
  focusPane,
  forgetPanesExcept,
  type PaneBanner,
  paneBannerButton,
  paneElement,
  setPaneBanner,
  showPanes,
} from './terminals'
import {
  closePopover,
  type MenuEntry,
  type MenuItem,
  showDialog,
  showError,
  showMenu,
  showPopover,
  toast,
  unsavedQuestion,
} from './ui'
import {
  boardButton,
  doneSection,
  modeTop,
  syncBoardButton,
  teamTaskLine,
  teamTopicLine,
  waitsOn,
  workerNameParts,
} from './work'

let state: WindowState | undefined
// Per tab: the pane that had the focus last, and whether it is zoomed (neither is saved).
export const focusedPane = new Map<string, string>()
export const zoomedTabs = new Set<string>()
// The drawers' height in this window, once dragged (decision 1.29: kept while the app runs, not
// saved); until then 30 % of the tab. And which tabs showed theirs at the last render.
let drawerHeight: number | null = null
const drawerWasShown = new Set<string>()
let prefixPill = false
export function setPrefixPill(shown: boolean): void {
  prefixPill = shown
  document.getElementById('prefix-pill')?.toggleAttribute('hidden', !shown)
}
let agentStates: AgentStates | null = null
const liveReadings = new Map<string, Reading | null>()

let agentVersions: readonly AgentVersionView[] = []
window.menkar.agents.onVersions((views) => {
  agentVersions = views
  renderVersions()
})
void window.menkar.agents.versions().then((views) => {
  agentVersions = views
  renderVersions()
})

window.menkar.agentState.onChanged((states) => {
  agentStates = states
  if (state) render(state)
})
window.menkar.agentState.onToast(({ paneId, text }) => {
  toast(text, { action: { label: t('toast.show'), run: () => window.menkar.panes.reveal(paneId) } })
})
window.menkar.context.onReading(({ sessionId, reading }) => {
  liveReadings.set(sessionId, reading)
  if (state) render(state)
})

export type DotState = ShownState | 'stopped'

// A session with a pane shows its agent's state (idle until one is known); without one, stopped.
export function sessionState(id: string): DotState {
  const panes = agentStates?.panes.filter((p) => p.sessionId === id) ?? []
  if (panes.length > 0) return rollup(panes.map((p) => p.state))
  return state?.open.includes(id) ? 'idle' : 'stopped'
}

export const sessionDotState: Record<DotState, Key> = {
  idle: 'state.idle',
  working: 'state.working',
  blocked: 'state.blocked',
  done: 'state.done',
  stopped: 'state.stopped',
}

export function stateDot(dotState: DotState): HTMLElement {
  return el('span', { class: `dot ${dotState}`, title: translate(sessionDotState[dotState]) })
}

const contextMax = (): number => state?.settings.context_max ?? 0

function readingOf(id: string): Reading | null {
  return liveReadings.has(id) ? (liveReadings.get(id) ?? null) : (state?.readings[id] ?? null)
}

// A track at 25 % and an arc from 12 o'clock over the percentage.
function ring(reading: Reading | null): HTMLElement | null {
  if (!reading) return null
  const r = ringOf(
    reading,
    state ? { warn: state.settings.ring_warn, full: state.settings.ring_full } : undefined,
    contextMax(),
  )
  const c = RING_SIZE / 2
  const length = 2 * Math.PI * RING_RADIUS
  const node = el('span', { class: 'ring', title: translate(r.title.key, r.title.values) })
  const circle = (opacity: number, extra: string) =>
    `<circle cx="${c}" cy="${c}" r="${RING_RADIUS}" fill="none" stroke="${r.color}" stroke-width="${RING_STROKE}" opacity="${opacity}"${extra}/>`
  const centre =
    r.centre > 0
      ? `<circle class="ring-centre" cx="${c}" cy="${c}" r="${r.centre}" fill="${r.color}" opacity="${r.arcOpacity}"/>`
      : ''
  node.innerHTML = `<svg width="${RING_SIZE}" height="${RING_SIZE}" viewBox="0 0 ${RING_SIZE} ${RING_SIZE}">${circle(r.trackOpacity, '')}${circle(r.arcOpacity, ` stroke-dasharray="${length * r.fraction} ${length}" transform="rotate(-90 ${c} ${c})"`)}${centre}</svg>`
  return node
}

function blockedPill(count: number): HTMLElement | null {
  return count > 0
    ? el('span', { class: 'blocked-pill', title: t('projects.waiting') }, String(count))
    : null
}

// The logo at the empty states' size, in the theme's dim foreground.
function titleStar(): HTMLElement {
  const node = el('span', { class: 'title-star' })
  node.innerHTML = STAR_SVG
  return node
}

export function logo(size: 'big' | 'compact'): HTMLElement {
  const node = el('span', { class: `logo ${size}` })
  node.innerHTML = STAR_SVG
  return node
}
let sidebarShown = true
let lastSelected: string | null = null
const SIDEBAR_SAVE_DELAY_MS = 600
const TITLE_CHARS = 28

// Every close the human makes may send a worker to the background: the toast says so the first
// time ever, whichever close it was.
export async function act(action: Action): Promise<ActionResult> {
  const result = await window.menkar.window.act(action)
  const name = result.backgrounded?.first ? result.backgrounded.names[0] : undefined
  if (name !== undefined)
    toast(t('toast.background', { name }), {
      action: { label: t('toast.show'), run: () => showBackground(name) },
    })
  return result
}

// The toast carries a name only; by Show, the tab it hid is found among the background ones.
function showBackground(name: string): void {
  const session = state?.tabs
    .filter((tab) => tab.place === 'background')
    .flatMap((tab) => tab.panes.map((p) => p.sessionId))
    .find((id) => (state ? sessionsById(state).get(id ?? '')?.name : undefined) === name)
  if (session) void act({ type: 'selectSessionTab', session })
}
export const currentState = () => state

// The session's current task: in progress or waiting, else its oldest queued one.
export function currentTaskOf(sessionId: string): TaskView | undefined {
  const n = state?.tasks.current[sessionId]
  return n === undefined ? undefined : state?.tasks.open.find((x) => x.number === n)
}

const $ = (id: string) => document.getElementById(id) as HTMLElement

// ---------------------------------------------------------------- the frame, built once

export function buildFrame(): void {
  const toggle = el(
    'button',
    { id: 'toggle-sidebar', title: t('header.toggleSidebar'), 'aria-pressed': 'true' },
    icon('sidebar'),
  )
  toggle.addEventListener('click', () => toggleSidebar())
  const newMenu = el(
    'button',
    { id: 'new-menu', class: 'header-text', title: t('header.newTooltip') },
    icon('plus'),
    t('header.new'),
  )
  newMenu.addEventListener('click', () => {
    const r = newMenu.getBoundingClientRect()
    newMenuAt({ x: r.left, y: r.bottom + 4 })
  })

  const projectButton = el(
    'button',
    { id: 'project-button', title: t('projects.dropdown') },
    el('span', { class: 'project-name' }),
    icon('down'),
  )
  projectButton.addEventListener('click', () => openProjectPopover(projectButton))
  const settings = el(
    'button',
    {
      id: 'settings-button',
      class: 'header-text',
      title: t('header.settingsTooltip', { key: shortcutLabel('settings', window.menkar.system) }),
    },
    icon('gear'),
    t('header.settings'),
  )
  settings.addEventListener('click', () => void act({ type: 'openSettings' }))
  const usage = el(
    'button',
    {
      id: 'usage-button',
      class: 'header-text',
      title: t('header.usageTooltip'),
      'aria-label': t('header.usage'),
    },
    icon('chart'),
    el('span', { class: 'header-word usage-word' }, t('header.usage')),
  )
  usage.addEventListener('click', () => void act({ type: 'openUsage' }))
  const presenceChip = el('button', { id: 'presence-chip', hidden: '' })
  presenceChip.addEventListener('click', () => {
    if (state) void act({ type: 'setPresence', away: !state.presence.away })
  })
  const addSession = el('button', { id: 'add-session' }, t('sidebar.addSession'))
  addSession.addEventListener('click', () => openAddSession('existing'))

  const divider = el('div', { id: 'divider' })
  dragDivider(divider)
  divider.addEventListener('dblclick', () => {
    const width = DEFAULT_SETTINGS.sidebar_width
    document.documentElement.style.setProperty('--sidebar-width', `${width}px`)
    if (sidebarShown) void act({ type: 'setSidebarWidth', width })
  })

  $('app').replaceChildren(
    el(
      'aside',
      { id: 'sidebar' },
      el('div', { class: 'sidebar-header' }, projectButton, settings),
      el('div', { id: 'away-side', class: 'away-banner', hidden: '' }),
      el('div', { id: 'versions-side', class: 'away-banner versions-banner', hidden: '' }),
      el('div', { id: 'topics-section' }),
      el('div', { id: 'session-list' }),
      el('div', { id: 'files-section' }),
      presenceChip,
      addSession,
    ),
    divider,
    el(
      'main',
      { id: 'content' },
      el(
        'div',
        { class: 'content-header' },
        el('div', { class: 'header-buttons' }, toggle, newMenu, usage, modeSwitch(), boardButton()),
        el('div', { class: 'title' }, titleStar(), el('span', { class: 'title-text' }, appName())),
      ),
      quitStrip(),
      awayBanner(),
      versionsBanner(),
      ...boardFrame(),
      el('div', { id: 'tab-strip' }),
      el('div', { id: 'tab-content' }),
      el('div', { id: 'toasts' }),
    ),
  )
  // A double click on a header's empty space maximizes and restores, as on a title bar.
  for (const header of document.querySelectorAll<HTMLElement>('.sidebar-header, .content-header')) {
    header.addEventListener('dblclick', (event) => {
      const target = event.target as HTMLElement
      if (target.closest('button')) return
      if (target === header || target.closest('.title')) void act({ type: 'toggleMaximize' })
    })
  }
  renderVersions()
}

let watchedHeader: HTMLElement | undefined
const headerObserver = new ResizeObserver(() => fitHeader())

// Where the header has no room for the title whole beside its buttons, Usage drops its word, then
// the Orchestration switch drops its own (decision 1.265); each keeps its icon, tooltip and name.
// Measured from the words shown, so they come back as soon as they fit again; called after each
// render, as the Board button comes and goes, and on a resize.
function fitHeader(): void {
  const header = document.querySelector<HTMLElement>('.content-header')
  const text = header?.querySelector<HTMLElement>('.title-text')
  if (!header || !text) return
  if (watchedHeader !== header) {
    headerObserver.observe(header)
    // The window buttons' room settles after the window's new size, with no resize of the header.
    const overlay = (navigator as Navigator & { windowControlsOverlay?: EventTarget })
      .windowControlsOverlay
    overlay?.addEventListener('geometrychange', fitHeader)
    watchedHeader = header
  }
  const elided = () => text.scrollWidth > text.clientWidth
  header.classList.remove('crowded', 'more-crowded')
  if (!elided()) return
  header.classList.add('crowded')
  if (elided()) header.classList.add('more-crowded')
}

export function toggleSidebar(): void {
  sidebarShown = !sidebarShown
  $('sidebar').classList.toggle('hidden', !sidebarShown)
  $('divider').classList.toggle('hidden', !sidebarShown)
  $('toggle-sidebar').setAttribute('aria-pressed', String(sidebarShown))
}

function dragDivider(divider: HTMLElement): void {
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  // The moves are followed on the window, so the drag holds wherever the pointer goes.
  divider.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    const move = (e: PointerEvent) => {
      const width = Math.max(SIDEBAR_MIN_WIDTH, Math.min(e.clientX, window.innerWidth - 200))
      document.documentElement.style.setProperty('--sidebar-width', `${width}px`)
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        if (sidebarShown) void act({ type: 'setSidebarWidth', width })
      }, SIDEBAR_SAVE_DELAY_MS)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  })
}

// ---------------------------------------------------------------- render

const stateListeners = new Set<(s: WindowState) => void>()
export function onRender(listener: (s: WindowState) => void): () => void {
  stateListeners.add(listener)
  return () => stateListeners.delete(listener)
}

// Per window, in memory: the session tab last selected in each project.
const lastSessionTab = new Map<string, string>()

// The project's focused agent pane: in the session tab last selected there, else its first one.
export function focusedAgentPane(project: string): string | undefined {
  const tabs = state?.tabs.filter((x) => x.project === project && x.kind === 'session') ?? []
  const tab = tabs.find((x) => x.id === lastSessionTab.get(project)) ?? tabs[0]
  return tab ? (focusedPane.get(tab.id) ?? tab.panes[0]?.id) : undefined
}

export function render(next: WindowState): void {
  const previous = state
  state = next
  const selectedNow = next.tabs.find((x) => x.id === next.selectedTab)
  if (selectedNow?.kind === 'session') lastSessionTab.set(selectedNow.project, selectedNow.id)
  for (const listener of stateListeners) listener(next)
  const look = applyLook(next.settings, (changed) => {
    applyTerminalLook(next.settings, changed)
    setFileTheme(changed.dark)
    syncTitleBar()
  })
  setFileTheme(look.dark)
  if (previous?.settings !== next.settings) applyTerminalLook(next.settings, look)
  // Only on a change: a render in the middle of a drag must not snap the divider back.
  if (!previous || previous.settings.sidebar_width !== next.settings.sidebar_width) {
    document.documentElement.style.setProperty(
      '--sidebar-width',
      `${next.settings.sidebar_width}px`,
    )
  }
  const project = next.projects.find((p) => p.id === next.shown)
  $('project-button')
    .querySelector('.project-name')
    ?.replaceChildren(project?.name ?? '')
  $('project-button').querySelector('.blocked-pill')?.remove()
  const face = blockedPill(faceBadge(agentStates?.blocked ?? {}, next.shown))
  if (face) $('project-button').querySelector('.project-name')?.after(face)
  document.documentElement.classList.toggle('maximized', next.maximized)
  document.documentElement.classList.toggle('full-screen', next.fullScreen)
  document.documentElement.classList.toggle('mac', window.menkar.system === 'mac')
  syncModeSwitch(project)
  syncBoardButton(project)
  fitHeader()
  renderBoard(next)
  renderSessionList(next, project)
  renderStrip(next)
  renderContent(next)
  renderNotices(next)
  renderAway(next)
  renderQuit(next)
  syncTitleBar()
}

// While Menkar prepares to quit: an amber strip under the header, above the away and versions
// strips, in every window, with what each project still waits on and the two ways out.
function quitStrip(): HTMLElement {
  const cancel = el('button', { class: 'bar-button', id: 'quit-cancel' }, t('dialog.cancel'))
  cancel.addEventListener('click', () => {
    const project = $('quit-strip').dataset.project
    void act(project ? { type: 'endProjectPrep', project } : { type: 'cancelPrepare' })
  })
  const now = el('button', { class: 'bar-button', id: 'quit-now' }, t('quit.now'))
  now.addEventListener('click', () => void quitNowAsking())
  return el(
    'div',
    { id: 'quit-strip', role: 'status', hidden: '' },
    el(
      'div',
      { class: 'quit-body' },
      el('div', { class: 'quit-heading' }),
      el('div', { class: 'quit-lines' }),
      el('div', { class: 'quit-stopped' }),
    ),
    el('div', { class: 'quit-buttons' }, cancel, now),
  )
}

const quitNames = (name: string, more: number): string =>
  more > 0 ? t('quit.andMore', { name, n: more }) : name

function quitLineText(state: QuitLineState): string {
  const key = QUIT_LINE_KEYS[state.kind]
  switch (state.kind) {
    case 'unreachable':
      return translate(key, { name: state.orchestrator })
    case 'waiting': {
      const { hours, minutes } = waitedParts(state.waitedMs)
      const time =
        hours > 0
          ? t('quit.hoursMinutes', { h: hours, m: minutes })
          : t('quit.minutes', { m: minutes })
      return translate(key, { name: state.orchestrator, time })
    }
    case 'blocked':
    case 'renewing':
    case 'working':
      return translate(key, { name: quitNames(state.name, state.more) })
    default:
      return translate(key)
  }
}

// The project this window shows, prepared to close while Menkar goes on (decision 1.270): the
// quit's own strip, with its one state and one button.
function renderProjectPrep(strip: HTMLElement, prep: ProjectPrepView): void {
  const { line, ready } = prep
  strip
    .querySelector('.quit-heading')
    ?.replaceChildren(
      ready ? t('prep.ready', { name: line.name }) : t('prep.heading', { name: line.name }),
    )
  strip
    .querySelector('.quit-lines')
    ?.replaceChildren(
      el(
        'div',
        { class: 'quit-line', 'data-state': ready ? 'ready' : line.state.kind },
        el('span', { class: 'quit-state' }, ready ? t('prep.closeTabs') : quitLineText(line.state)),
      ),
    )
  const working = strip.querySelector<HTMLElement>('.quit-stopped')
  if (!working) return
  working.hidden = prep.working.length === 0
  working.textContent = working.hidden
    ? ''
    : t('prep.stillWorking', { list: prep.working.join(', ') })
}

function renderQuit(s: WindowState): void {
  const strip = $('quit-strip')
  const prep = s.quitPrep
  const alone = prep === null ? s.projectPreps[s.shown] : undefined
  strip.hidden = prep === null && !alone
  if (alone) strip.dataset.project = s.shown
  else delete strip.dataset.project
  strip.classList.toggle('ready', alone?.ready === true)
  $('quit-now').hidden = alone !== undefined
  $('quit-cancel').textContent = alone?.dismiss ? t('toast.dismiss') : t('dialog.cancel')
  if (alone) renderProjectPrep(strip, alone)
  if (prep === null) return
  strip
    .querySelector('.quit-heading')
    ?.replaceChildren(
      prep.unsaved === null
        ? t('quit.stripHeading')
        : t('quit.unsavedHeading', { file: prep.unsaved }),
    )
  strip
    .querySelector('.quit-lines')
    ?.replaceChildren(
      ...prep.lines.map((line) =>
        el(
          'div',
          { class: 'quit-line', 'data-state': line.state.kind },
          el('span', { class: 'quit-project' }, line.name),
          el('span', { class: 'quit-state' }, quitLineText(line.state)),
        ),
      ),
    )
  const stopped = strip.querySelector<HTMLElement>('.quit-stopped')
  if (stopped) {
    stopped.hidden = prep.stopped.length === 0
    stopped.textContent =
      prep.stopped.length === 0
        ? ''
        : t('quit.willStop', {
            list: prep.stopped.map((name) => t('quit.working', { name })).join(', '),
          })
  }
}

// Quit now, from the card or the strip: every window's edited files are asked about first, in
// one question.
async function quitNowAsking(): Promise<void> {
  const result = await act({ type: 'quitNow' })
  if (!result.unsaved || !result.paths) return
  if (await askUnsaved(result.paths, result.unsaved)) await act({ type: 'quitNow', force: true })
}

window.menkar.agentState.onPreparedToast(({ project, text }) =>
  toast(text, {
    action: {
      label: t('toast.show'),
      run: () => void act({ type: 'switchProject', project }),
    },
  }),
)

window.menkar.window.onConfirmQuitUnsaved(({ paths, names }) => {
  void askUnsaved(paths, names).then((go) => act({ type: 'quitUnsavedAnswered', go }))
})

// While the human is away, an amber strip under the header, across the sidebar and the content.
// Used while away, it asks whether the human is back, in every window at once.
function awayBanner(): HTMLElement {
  const notYet = el('button', { id: 'away-not-yet', hidden: '' }, t('presence.notYet'))
  notYet.addEventListener('click', () => void act({ type: 'presenceNotYet' }))
  const back = el('button', { id: 'away-back' }, t('presence.back'))
  back.addEventListener('click', () => void act({ type: 'setPresence', away: false }))
  return el(
    'div',
    { id: 'away-banner', class: 'away-banner', role: 'status', hidden: '' },
    icon('moon'),
    el('span', { class: 'bar-text' }),
    notYet,
    back,
  )
}

function renderAway(s: WindowState): void {
  const { away, since, asking } = s.presence
  const banner = $('away-banner')
  banner.hidden = !away
  $('away-side').hidden = !away
  const question = away && asking
  banner.classList.toggle('asking', question)
  $('away-side').classList.toggle('asking', question)
  $('away-not-yet').hidden = !question
  const time = away && since !== null ? t('presence.awaySince', { time: formatClock(since) }) : ''
  const text = question
    ? [el('strong', {}, t('presence.asking')), el('span', { class: 'away-since' }, ` · ${time}`)]
    : [time]
  banner.querySelector('.bar-text')?.replaceChildren(...text)
  const chip = $('presence-chip')
  chip.hidden = !chipShown(s.presence)
  chip.classList.toggle('away', away)
  chip.replaceChildren(
    el('span', { class: 'presence-dot' }),
    el('span', { class: 'presence-state' }, away ? t('presence.away') : t('presence.here')),
    el('span', { class: 'presence-action' }, away ? t('presence.back') : t('presence.setAway')),
  )
}

// An agent's installed version Menkar has something to say about: one strip under the away one,
// coloured by how serious it is, until Hide for that version.
let versionsShown: AgentVersionView | null = null
const versionsSize = new ResizeObserver(() => {
  const side = document.getElementById('versions-side')
  const banner = document.getElementById('versions-banner')
  if (side && banner) side.style.height = `${banner.offsetHeight}px`
})

function versionsBanner(): HTMLElement {
  const details = el(
    'button',
    { class: 'bar-button', 'data-key': 'details' },
    t('versions.details'),
  )
  details.addEventListener('click', () => void act({ type: 'openSettings', section: 'about' }))
  const hide = el('button', { class: 'bar-button', 'data-key': 'hide' }, t('versions.hide'))
  hide.addEventListener('click', () => {
    if (versionsShown) void window.menkar.agents.hideVersion(versionsShown.agent)
  })
  const banner = el(
    'div',
    { id: 'versions-banner', class: 'away-banner versions-banner', role: 'status', hidden: '' },
    icon('warning'),
    el('span', { class: 'bar-text' }),
    details,
    hide,
  )
  versionsSize.observe(banner)
  return banner
}

function versionsText(v: AgentVersionView, agent: string): string {
  const params = {
    agent,
    installed: v.installed ?? '',
    validated: v.validated ?? '',
    floor: v.floor ?? '',
  }
  if (v.standing === 'old') return t('versions.old', params)
  return t('versions.muchNewer', params)
}

function renderVersions(): void {
  const banner = document.getElementById('versions-banner')
  const side = document.getElementById('versions-side')
  if (!banner || !side) return
  const shown = versionBannerOf(agentVersions)
  versionsShown = shown
  banner.hidden = !shown
  side.hidden = !shown
  if (!shown) return
  const agent = translate(descriptorOf(shown.agent).label)
  const standing: Standing = shown.standing
  banner.dataset.standing = standing
  side.dataset.standing = standing
  banner.querySelector('.bar-text')?.replaceChildren(versionsText(shown, agent))
  banner
    .querySelector('[data-key=hide]')
    ?.setAttribute('title', t('versions.hideTooltip', { agent }))
}

// The window buttons the system draws over the header take the header's colors and height: as
// drawn, so a translucent header over the window's background comes out as one opaque color.
// Read after the render, from styles only: a layout forced in the middle of a render left the
// terminals of hidden tabs without their rows.
let titleBarSent = ''
let titleBarQueued = false
function syncTitleBar(): void {
  if (titleBarQueued) return
  titleBarQueued = true
  setTimeout(() => {
    titleBarQueued = false
    sendTitleBar()
  })
}

function sendTitleBar(): void {
  const header = document.querySelector<HTMLElement>('.content-header')
  if (!header) return
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  const drawn = (...colors: string[]) => {
    ctx.clearRect(0, 0, 1, 1)
    for (const c of colors) {
      ctx.fillStyle = c
      ctx.fillRect(0, 0, 1, 1)
    }
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return `#${[r, g, b].map((v) => (v ?? 0).toString(16).padStart(2, '0')).join('')}`
  }
  const style = getComputedStyle(header)
  const color = drawn(getComputedStyle(document.body).backgroundColor, style.backgroundColor)
  const symbolColor = drawn(color, style.color)
  // Above the header's bottom line, which stays visible under the window buttons.
  const height = Math.round(
    Number.parseFloat(style.minHeight) - Number.parseFloat(style.borderBottomWidth),
  )
  const key = `${color} ${symbolColor} ${height}`
  if (key === titleBarSent || height === 0) return
  titleBarSent = key
  void act({ type: 'titleBar', color, symbolColor, height })
}

const sessionsById = (s: WindowState) =>
  new Map(withStarting(s.sessions, s.starting).map((x) => [x.id, x]))
const folderOf = (info: SessionInfo) =>
  (info.cwd ?? info.folder).split('/').filter(Boolean).pop() ?? info.cwd ?? ''

function renderSessionList(s: WindowState, project: ProjectInfo | undefined): void {
  const list = $('session-list')
  $('files-section').replaceChildren(...(project ? filesSection(s, project) : []))
  const mode = project?.orchestration.on === true
  replaceChanged($('topics-section'), mode && project ? modeTop(s, project) : [])
  if (!project) {
    list.replaceChildren()
    return
  }
  const byId = sessionsById(s)
  // Earlier conversations (decision 1.63) are members, listed only in their session's menu.
  const earlierHere = new Set(Object.values(project.earlier).flat())
  const known = project.members.filter((id) => byId.has(id) && !earlierHere.has(id))
  if (known.length === 0 && s.sessionsLoading) {
    const star = el('span', { class: 'turning-star' })
    star.innerHTML = STAR_SVG
    list.replaceChildren(
      el('div', { class: 'sessions-loading turning dim' }, star, t('sidebar.loading')),
    )
    return
  }
  if (known.length === 0) {
    const add = el('button', { class: 'pill' }, t('sidebar.addSession'))
    add.addEventListener('click', () => openAddSession('existing'))
    list.replaceChildren(
      el(
        'div',
        { class: 'status-page compact' },
        logo('compact'),
        el('div', { class: 'heading' }, t('empty.projectTitle', { name: project.name })),
        el('div', { class: 'body dim' }, t('empty.projectBody')),
        add,
      ),
    )
    return
  }
  // Hidden in this project (decision 1.25): out of the list unless this window shows them, dimmed.
  const hiddenHere = new Set(project.hidden.filter((id) => byId.has(id) && !earlierHere.has(id)))
  const listed = (id: string) =>
    !earlierHere.has(id) && (!hiddenHere.has(id) || showHiddenInProject)
  const folders = new Set(
    known.map((id) => {
      const info = byId.get(id)
      return info ? folderOf(info) : ''
    }),
  )
  const showFolder = folders.size > 1
  const running = new Set(s.running)
  const grouped = new Set(project.groups.flatMap((g) => g.members))
  const children: HTMLElement[] = []
  const shownGroups = project.groups.filter((g) => g.members.some((m) => byId.has(m) && listed(m)))
  const selected = new Set(
    s.tabs.find((tab) => tab.id === s.selectedTab)?.panes.map((p) => p.sessionId) ?? [],
  )
  if (project.orchestration.on)
    children.push(
      ...modeList(project, {
        byId,
        listed: known.filter(listed),
        running,
        showFolder,
        selected,
      }),
    )
  else {
    for (const group of shownGroups) {
      const members = group.members.filter((id) => byId.has(id) && listed(id))
      if (!group.collapsed) {
        children.push(groupHeading(project.id, group, null))
        for (const id of members) {
          const info = byId.get(id)
          if (info) children.push(row(info, showFolder, running.has(id), project, group.name))
        }
        continue
      }
      const runningMembers = group.members.filter((id) => running.has(id))
      const readings = runningMembers.flatMap((id) => {
        const reading = readingOf(id)
        return reading ? [reading] : []
      })
      children.push(
        groupHeading(project.id, group, {
          count: members.length,
          state: groupState(runningMembers.map(runningState)) ?? 'stopped',
          reading: fullestOf(readings, contextMax()),
          holdsSelected: group.members.some((id) => selected.has(id)),
        }),
      )
    }
    const loose = known.filter((id) => !grouped.has(id) && listed(id))
    if (loose.length > 0 && shownGroups.length > 0)
      children.push(el('div', { class: 'group-heading dim' }, t('sidebar.noGroup')))
    for (const id of loose) {
      const info = byId.get(id)
      if (info) children.push(row(info, showFolder, running.has(id), project, ''))
    }
  }
  if (hiddenHere.size > 0) {
    const foot = el(
      'button',
      { class: 'hidden-foot dim', 'aria-pressed': String(showHiddenInProject) },
      t('sidebar.hiddenCount', { n: hiddenHere.size }),
    )
    foot.addEventListener('click', () => {
      showHiddenInProject = !showHiddenInProject
      if (state) render(state)
    })
    children.push(foot)
  }
  if (project.orchestration.on) children.push(...doneSection(s.doneToday, project.doneTodayOpen))
  list.replaceChildren(...children)
  if (rowDrag) {
    list.append(rowDrag.marker)
    list.querySelector(`.row[data-session="${rowDrag.sessionId}"]`)?.classList.add('dragging')
  }
}

type GroupView = ProjectInfo['groups'][number]

interface Collapsed {
  readonly count: number
  readonly state: DotState
  readonly reading: Reading | null
  readonly holdsSelected: boolean
}

// A running member's state; one whose pane reported nothing yet is idle.
function runningState(id: string): ShownState {
  const panes = agentStates?.panes.filter((p) => p.sessionId === id) ?? []
  return panes.length > 0 ? rollup(panes.map((p) => p.state)) : 'idle'
}

// Collapsed, the heading stands for the rows it hides: nothing expands it but a click on it.
function groupHeading(project: string, group: GroupView, collapsed: Collapsed | null): HTMLElement {
  const node = el(
    'button',
    {
      class: `group-heading dim${collapsed ? ' collapsed' : ''}${collapsed?.holdsSelected ? ' contains-selected' : ''}`,
      'aria-expanded': String(!collapsed),
      'aria-label': collapsed ? t('groups.expand') : t('groups.collapse'),
    },
    groupDot(group.color),
  )
  if (!collapsed) node.append(group.name)
  else {
    const name = el(
      'span',
      { class: 'group-name' },
      t('groups.nameCount', { name: group.name, n: collapsed.count }),
    )
    name.style.color = group.color
    node.append(name)
    node.append(el('span', { class: 'group-fill' }), stateDot(collapsed.state))
    const ringNode = ring(collapsed.reading)
    if (ringNode) node.append(ringNode)
  }
  node.addEventListener('click', () => {
    void act({ type: 'collapseGroup', project, group: group.name, collapsed: !collapsed })
  })
  return node
}

function groupLine(color: string): HTMLElement {
  const line = el('span', { class: 'group-line' })
  line.style.background = color
  return line
}

function groupDot(color: string): HTMLElement {
  const dot = el('span', {}, '●')
  dot.style.color = color
  return dot
}

// Decision 1.62: the newest few, then "N more…".
const FILES_SHOWN = 5

// The project's files folder at the foot of the list (decision 1.51): its heading collapses it,
// ⬇ brings a shared file in, 📂 opens the folder; a row opens on double click and drags out.
function filesSection(s: WindowState, project: ProjectInfo): HTMLElement[] {
  const collapsed = s.files.collapsed
  const toggle = el(
    'button',
    {
      class: `files-toggle dim${collapsed ? ' collapsed' : ''}`,
      'aria-expanded': String(!collapsed),
      'aria-label': collapsed ? t('files.expand') : t('files.collapse'),
      title: t('files.heading', { n: s.files.items.length }),
    },
    el('span', { class: 'files-label' }, t('files.heading', { n: s.files.items.length })),
  )
  toggle.addEventListener('click', () => void act({ type: 'collapseFiles', collapsed: !collapsed }))
  const bring = el(
    'button',
    { class: 'header-text files-add', 'data-key': 'files-bring', title: t('files.bring') },
    icon('trayIn'),
    t('files.add'),
  )
  bring.addEventListener('click', () => void bringFiles(bring, project.name))
  const open = el(
    'button',
    { class: 'files-button', 'data-key': 'files-open', title: t('files.openFolder') },
    '📂',
  )
  open.addEventListener('click', () => void act({ type: 'openFilesFolder' }))
  const head = el(
    'div',
    { class: `files-heading${collapsed ? ' collapsed' : ''}` },
    toggle,
    bring,
    open,
  )
  if (collapsed) return [head]
  const items = s.files.items
  const rows = [head, ...items.slice(0, FILES_SHOWN).map(fileRow)]
  if (items.length > FILES_SHOWN) {
    // The rest are in the folder: the file manager lists them better than a long sidebar.
    const more = el(
      'button',
      { class: 'file-more dim', 'data-key': 'files-more' },
      t('files.more', { n: items.length - FILES_SHOWN }),
    )
    more.addEventListener('click', () => void act({ type: 'openFilesFolder' }))
    rows.push(more)
  }
  return rows
}

function fileAge(mtimeMs: number): string {
  const r = relativeTime(mtimeMs, now())
  return 'date' in r ? r.date : translate(r.key, r.params)
}

function fileRow(file: { readonly name: string; readonly mtimeMs: number }): HTMLElement {
  const node = el(
    'div',
    { class: 'file-row', draggable: 'true', 'data-file': file.name, title: file.name },
    el('span', { class: 'file-name' }, file.name),
    el('span', { class: 'file-age dim' }, fileAge(file.mtimeMs)),
  )
  node.addEventListener('dblclick', () => void act({ type: 'openProjectFile', name: file.name }))
  node.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    void fileMenu(file.name, { x: event.clientX, y: event.clientY })
  })
  // Main starts the drag with the file it resolves itself; the page only names it.
  node.addEventListener('dragstart', (event) => {
    event.preventDefault()
    void act({ type: 'dragProjectFile', name: file.name })
  })
  return node
}

async function fileMenu(name: string, at: { x: number; y: number }): Promise<void> {
  const { refusal } = await act({ type: 'checkProjectFile', name })
  showMenu(
    [
      {
        label: t('files.openInMenkar'),
        ...(refusal ? { disabled: true, title: translate(refusal) } : {}),
        run: () => void openInMenkar(name),
      },
      {
        label: t('files.openWithSystem'),
        run: () => void act({ type: 'openProjectFile', name, with: 'system' }),
      },
      'separator',
      { label: t('files.copyName'), run: () => void act({ type: 'copyText', text: name }) },
      {
        label: t('files.copyPath'),
        run: () => void act({ type: 'copyProjectFilePath', name }),
      },
      'separator',
      { label: t('files.moveToTrash'), run: () => void trashFile(name) },
    ],
    at,
  )
}

// No confirmation: the trash gives it back. Unsaved edits in its tab ask the tab's own question.
async function trashFile(name: string): Promise<void> {
  let result = await act({ type: 'trashProjectFile', name })
  if (result.unsaved && typeof result.value === 'string') {
    if (!(await askUnsaved([result.value], result.unsaved))) return
    result = await act({ type: 'trashProjectFile', name, force: true })
  }
  if (result.refusal) toast(translate(result.refusal))
}

async function openInMenkar(name: string): Promise<void> {
  const { refusal } = await act({ type: 'openProjectFile', name, with: 'menkar' })
  if (refusal) toast(translate(refusal))
}

async function bringFiles(anchor: HTMLElement, projectName: string): Promise<void> {
  if (state?.settings.files_bring !== 'newest')
    return brought(await act({ type: 'bringFiles' }), projectName)
  const { incoming } = await act({ type: 'newestIncoming' })
  const r = anchor.getBoundingClientRect()
  const entries: MenuEntry[] =
    incoming && incoming.length > 0
      ? incoming.map((f) => ({
          label: `${f.name} · ${fileAge(f.mtimeMs)}`,
          run: () =>
            void act({ type: 'bringFiles', paths: [f.path] }).then((result) =>
              brought(result, projectName),
            ),
        }))
      : [{ label: t('files.noneIncoming'), disabled: true, run: () => undefined }]
  showMenu(entries, { x: r.left, y: r.bottom + 4 })
}

const UNDO_MS = 8000

function brought(result: ActionResult, projectName: string): void {
  const done = result.brought
  if (!done) return
  const text =
    done.names.length === 1
      ? t('files.brought', { name: done.names[0] ?? '', project: projectName })
      : t('files.broughtMany', { n: done.names.length, project: projectName })
  toast(text, {
    ms: UNDO_MS,
    action: { label: t('files.undo'), run: () => void act({ type: 'undoBring', undo: done.undo }) },
  })
}

export async function openPaneFolder(tab: string, pane: string | null): Promise<void> {
  const { refusal } = await act({ type: 'openPaneFolder', tab, pane })
  if (refusal) toast(translate(refusal))
}

async function openSessionFolder(session: string): Promise<void> {
  const { refusal } = await act({ type: 'openSessionFolder', session })
  if (refusal) toast(translate(refusal))
}

// Per window and not saved: whether the project's hidden members are listed, dimmed.
let showHiddenInProject = false
// Per window and not saved: the top rows whose "N earlier" children are unfolded.
const unfoldedEarlier = new Set<string>()
// Per window and not saved: the orchestrator's "Parked" row unfolded.
let parkedOpen = false

interface ModeListView {
  readonly byId: ReadonlyMap<string, SessionInfo>
  readonly listed: readonly string[]
  readonly running: ReadonlySet<string>
  readonly showFolder: boolean
  readonly selected: ReadonlySet<string | null>
}

// The list in the orchestration mode (decision 1.89): the team by role, then the others with their
// groups as the ordinary list has them.
function modeList(project: ProjectInfo, v: ModeListView): HTMLElement[] {
  const rows = modeRows(project, {
    listed: v.listed,
    open: new Set(state?.open ?? []),
    unfolded: unfoldedEarlier,
    parkedOpen,
  })
  return rows.flatMap((r) => modeItem(r, project, v))
}

function modeItem(r: ModeRow, project: ProjectInfo, v: ModeListView): HTMLElement[] {
  switch (r.kind) {
    case 'session': {
      const info = v.byId.get(r.id)
      if (!info) return []
      const node = row(info, v.showFolder, v.running.has(r.id), project, r.section ?? '', {
        nested: r.depth === 1,
        dragged: r.section !== null,
      })
      const parkedOn = r.parked
        ? (currentTaskOf(r.id) ??
          state?.tasks.open.find((x) => x.assignee === r.id && x.state === 'to review'))
        : undefined
      const waits = parkedOn ? waitsOn(parkedOn) : ''
      if (waits)
        node
          .querySelector('.text')
          ?.append(el('div', { class: 'parked-on dim' }, t('orch.parkedOn', { on: waits })))
      if (r.fold) teamFold(node, r.fold, v)
      return [node]
    }
    case 'parked': {
      const node = el(
        'button',
        {
          class: `parked-row nested dim${r.open ? ' open' : ''}`,
          'aria-expanded': String(r.open),
        },
        t('orch.parked', { n: r.ids.length }),
      )
      node.addEventListener('click', () => {
        parkedOpen = !r.open
        if (state) render(state)
      })
      return [node]
    }
    case 'earlier': {
      const node = el(
        'button',
        {
          class: `earlier-row nested dim${r.open ? ' open' : ''}`,
          'aria-expanded': String(r.open),
          'data-parent': r.parent,
        },
        t('orch.earlier', { n: r.ids.length }),
      )
      node.addEventListener('click', () => {
        if (r.open) unfoldedEarlier.delete(r.parent)
        else unfoldedEarlier.add(r.parent)
        if (state) render(state)
      })
      return [node]
    }
    case 'heading': {
      const node = el(
        'button',
        {
          class: `group-heading team-heading dim${r.collapsed ? ' folded' : ''}`,
          'data-heading': r.heading,
          'aria-expanded': String(!r.collapsed),
          'aria-label': r.collapsed ? t('orch.sectionExpand') : t('orch.sectionCollapse'),
        },
        r.heading === 'consultants' ? t('orch.consultants') : t('orch.others'),
      )
      node.addEventListener('click', () => {
        const collapsed = !r.collapsed
        void act(
          r.heading === 'consultants'
            ? { type: 'setConsultantsCollapsed', collapsed }
            : { type: 'setOthersCollapsed', collapsed },
        )
      })
      return [node]
    }
    case 'noGroup':
      return [el('div', { class: 'group-heading dim' }, t('sidebar.noGroup'))]
    case 'group': {
      const group = project.groups.find((g) => g.name === r.name)
      if (!group) return []
      if (!r.collapsed) return [groupHeading(project.id, group, null)]
      const members = group.members.filter((id) => v.listed.includes(id))
      const runningMembers = group.members.filter((id) => v.running.has(id))
      const readings = runningMembers.flatMap((id) => {
        const reading = readingOf(id)
        return reading ? [reading] : []
      })
      return [
        groupHeading(project.id, group, {
          count: members.length,
          state: groupState(runningMembers.map(runningState)) ?? 'stopped',
          reading: fullestOf(readings, contextMax()),
          holdsSelected: group.members.some((id) => v.selected.has(id)),
        }),
      ]
    }
  }
}

// The orchestrator's triangle (decision 1.171); folded, its row stands for everyone under it: how
// many, and the most urgent state among those running, red when one waits at a prompt.
function teamFold(
  node: HTMLElement,
  fold: { readonly ids: readonly string[]; readonly folded: boolean },
  v: ModeListView,
): void {
  const toggle = el(
    'button',
    {
      class: `team-fold${fold.folded ? ' folded' : ''}`,
      'aria-expanded': String(!fold.folded),
      'aria-label': fold.folded ? t('orch.teamUnfold') : t('orch.teamFold'),
    },
    fold.folded ? '▸' : '▾',
  )
  toggle.addEventListener('click', (event) => {
    event.stopPropagation()
    void act({ type: 'setOrchestratorCollapsed', collapsed: !fold.folded })
  })
  toggle.addEventListener('dblclick', (event) => event.stopPropagation())
  node.prepend(toggle)
  if (!fold.folded) return
  node.classList.add('team-folded')
  if (fold.ids.some((id) => v.selected.has(id))) node.classList.add('contains-selected')
  const running = fold.ids.filter((id) => v.running.has(id))
  node
    .querySelector('.text')
    ?.after(
      el(
        'span',
        { class: 'team-count dim', title: t('orch.teamFolded', { n: fold.ids.length }) },
        String(fold.ids.length),
      ),
      stateDot(groupState(running.map(runningState)) ?? 'stopped'),
    )
}

// A row's text in the orchestration mode: ★ and "with you" beside the name, the role label under
// it where the folder goes, before the folder when both show. The orchestrator without a label of
// its own is labelled as the orchestrator.
function teamText(info: SessionInfo, folder: string | null, project: ProjectInfo): HTMLElement {
  const o = project.orchestration
  const task = currentTaskOf(info.id)
  const role = o.roles[info.id] ?? (o.orchestrator === info.id ? t('orch.orchestrator') : undefined)
  const under = [role, folder].filter((x): x is string => Boolean(x)).join(' · ')
  const weight = weightOf(info.id, project)
  const cut = workerNameParts(info.name)
  return el(
    'div',
    { class: 'text' },
    el(
      'div',
      { class: `name${weight ? ` weight-${weight}` : ''}${cut ? ' cut-line' : ''}` },
      task?.star ? el('span', { class: 'priority-star', title: task.title }, '★') : null,
      cut ?? info.name,
      weight === 'pinned'
        ? el('span', { class: 'pin-mark dim', title: t('row.pinned') }, icon('pin'))
        : null,
      mutedIcon(info.id),
      o.withYou.includes(info.id)
        ? el('span', { class: 'with-you' }, t('orch.withYouBadge'))
        : null,
    ),
    teamTaskLine(task),
    teamTopicLine(o.topicSessions[info.id], state?.topicTitles[o.topicSessions[info.id] ?? 0]),
    under ? el('div', { class: `folder dim${role ? ' role' : ''}` }, under) : null,
  )
}

// A worker's name says where its tab is (decision 1.176). Judged by `backgroundable`, not by
// `isWorker`: a worker "with you" keeps an ordinary tab that no close can hide, so a pin there
// would claim a choice the human never made.
function weightOf(sessionId: string, project: ProjectInfo): RowWeight | null {
  const o = project.orchestration
  const team = {
    orchestrator: o.on ? o.orchestrator : null,
    parents: project.parents,
    roles: o.roles,
    topicSessions: o.topicSessions,
  }
  const worker = backgroundable(team, o.withYou, sessionId)
  const tab = state?.tabs.find((tb) => tb.panes.some((p) => p.sessionId === sessionId))
  return rowWeight(worker, tab ? (tab.place ?? 'ordinary') : null)
}

// `section` is the row's group name, or '' in "No group". `nested` and a row that is not dragged
// exist only in the orchestration mode.
function row(
  info: SessionInfo,
  showFolder: boolean,
  running: boolean,
  project: ProjectInfo,
  section: string,
  mode: { readonly nested: boolean; readonly dragged: boolean } = {
    nested: false,
    dragged: true,
  },
): HTMLElement {
  const dot = stateDot(sessionState(info.id))
  const phone = phoneIcon(info.id)
  if (phone) queueMicrotask(() => dot.after(phone))
  const more = el(
    'button',
    { class: 'more', title: t('sidebar.actionsFor', { name: info.name }) },
    icon('more'),
  )
  const node = el(
    'div',
    {
      class: `row${project.hidden.includes(info.id) ? ' hidden-member' : ''}`,
      'data-session': info.id,
      'data-section': section,
    },
    dot,
    project.orchestration.on
      ? teamText(info, showFolder ? folderOf(info) : null, project)
      : el(
          'div',
          { class: 'text' },
          el('div', { class: 'name' }, info.name, mutedIcon(info.id)),
          showFolder ? el('div', { class: 'folder dim' }, folderOf(info)) : null,
        ),
    more,
  )
  if (mode.nested) node.classList.add('nested')
  // Only while its agent runs (decision 1.21): a stopped session's estimate is too often wrong.
  const ringNode = running ? ring(readingOf(info.id)) : null
  if (ringNode) more.before(ringNode)
  const menu = (x: number, y: number) => showMenu(rowMenu(info, running, project), { x, y })
  more.addEventListener('click', (event) => {
    event.stopPropagation()
    const r = more.getBoundingClientRect()
    menu(r.left, r.bottom + 4)
  })
  node.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    menu(event.clientX, event.clientY)
  })
  if (mode.dragged)
    dragToReorder({
      node,
      id: info.id,
      container: () => $('session-list'),
      // Only its own section's rows: a drop never changes a row's group.
      items: () =>
        [...$('session-list').querySelectorAll<HTMLElement>('.row')].filter(
          (r) => r.dataset.section === section,
        ),
      idOf: (item) => item.dataset.session,
      axis: 'y',
      markerClass: 'row-marker',
      ignore: '.more',
      started: (drag) => {
        rowDrag = drag ? { sessionId: info.id, marker: drag.marker } : null
      },
      dropped: ({ next, last }) => {
        const target = next ?? last
        if (target)
          void act({
            type: 'moveSession',
            session: info.id,
            target,
            place: next ? 'before' : 'after',
          })
      },
    })
  node.addEventListener('click', () => {
    if (justDragged) return
    const tab = state?.tabs.find((tb) => tb.panes.some((p) => p.sessionId === info.id))
    if (tab?.place !== undefined) void act({ type: 'selectSessionTab', session: info.id })
    else if (tab) void act({ type: 'selectTab', tab: tab.id })
  })
  node.addEventListener('dblclick', () => {
    if (!justDragged) void act({ type: 'openSession', session: info.id, pin: true })
  })
  return node
}

function rowMenu(info: SessionInfo, running: boolean, project: ProjectInfo): MenuEntry[] {
  const groups = project.groups.map((g) => ({
    label: g.name,
    run: () =>
      void act({ type: 'setGroup', session: info.id, group: { name: g.name, color: g.color } }),
  }))
  const entries: MenuEntry[] = [
    {
      label: t('row.open'),
      run: () => void act({ type: 'openSession', session: info.id, pin: true }),
    },
    {
      label: t('row.openBeside'),
      run: () => void openBeside(info.id),
    },
    { label: t('row.openFolder'), run: () => void openSessionFolder(info.id) },
  ]
  const earlier = earlierMenu(info.id, project)
  if (earlier) entries.push(earlier)
  // Stop applies to a session with a tab, whatever its agent is doing right now.
  if (running || state?.open.includes(info.id))
    entries.push({
      label: t('row.stop'),
      run: () => void act({ type: 'stopSession', session: info.id }),
    })
  if (descriptorOf(info.agent).caps.remote) entries.push(remoteItem(info.id))
  const muted = state?.muted.includes(info.id) ?? false
  entries.push({
    label: muted ? t('row.unmute') : t('row.mute'),
    run: () => void act({ type: 'setMuted', session: info.id, on: !muted }),
  })
  entries.push({
    label: t('row.group'),
    submenu: [
      ...groups,
      {
        label: t('row.noGroup'),
        run: () => void act({ type: 'setGroup', session: info.id, group: null }),
      },
      { label: t('row.newGroup'), run: () => void newGroupDialog(info.id) },
    ],
  })
  entries.push(...orchestrationItems(info, project))
  entries.push('separator')
  entries.push({ label: t('row.rename'), run: () => void renameSessionDialog(info) })
  if (descriptorOf(info.agent).caps.fork)
    entries.push({
      label: t('row.fork'),
      run: () => void act({ type: 'forkSession', session: info.id }),
    })
  entries.push(...infoItems(info))
  entries.push('separator')
  if (project.hidden.includes(info.id))
    entries.push({
      label: t('row.showInProject'),
      run: () => void act({ type: 'showSession', session: info.id }),
    })
  else {
    // Only a session without a tab: a tab is never without its row.
    const hasTab = state?.tabbed.includes(info.id) ?? false
    entries.push({
      label: t('row.hideInProject'),
      disabled: hasTab,
      ...(hasTab ? { title: t('projects.hideRunning') } : {}),
      run: () => void act({ type: 'hideSession', session: info.id }),
    })
  }
  entries.push({ label: t('row.remove'), run: () => void removeFromProject(info, running) })
  // Never a session with a tab: a running agent is not removed under it.
  if (!running && !state?.tabbed.includes(info.id)) {
    const earlier = earlierOf(info.id, project).map((e) => e.id)
    entries.push(
      { label: t('row.trash'), run: () => void confirmRemove(info, 'trash', earlier) },
      { label: t('row.delete'), run: () => void confirmRemove(info, 'delete', earlier) },
    )
  }
  return entries
}

// The sessions this one's tab left (decision 1.63), newest first by their last activity.
function earlierOf(session: string, project: ProjectInfo): SessionInfo[] {
  const byId = state ? sessionsById(state) : new Map<string, SessionInfo>()
  return (project.earlier[session] ?? [])
    .flatMap((id) => {
      const info = byId.get(id)
      return info ? [info] : []
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
}

// Opening an earlier conversation makes it a row of the list again.
function earlierMenu(session: string, project: ProjectInfo): MenuEntry | null {
  const earlier = earlierOf(session, project)
  if (earlier.length === 0) return null
  return {
    label: t('row.earlier'),
    submenu: earlier.map((info) => ({
      label: `${info.name} · ${formatTime(info.mtimeMs)}`,
      run: () => void act({ type: 'openSession', session: info.id }),
    })),
  }
}

async function openBeside(session: string): Promise<void> {
  const { refusal, value } = await act({ type: 'openBeside', session })
  if (refusal) return toast(translate(refusal))
  const tab = state?.selectedTab
  if (typeof value === 'string' && tab) {
    focusedPane.set(tab, value)
    requestAnimationFrame(() => focusPane(value))
  }
}

function renderStrip(s: WindowState): void {
  const strip = $('tab-strip')
  const tabs = s.tabs.filter((tab) => tab.project === s.shown && tab.place !== 'background')
  const nodes = tabs.map((tab) => tabButton(tab, tab.id === s.selectedTab))
  const plus = el('button', { id: 'strip-plus', title: t('tab.newInProject') }, '+')
  plus.addEventListener('click', () => openAddSession('new'))
  const pill = el('span', { id: 'prefix-pill' }, 'PREFIX')
  pill.toggleAttribute('hidden', !prefixPill)
  strip.replaceChildren(...nodes, plus, ...workerPills(s), pill)
  if (tabDrag) {
    strip.append(tabDrag.marker)
    strip.querySelector(`.tab[data-tab="${tabDrag.tabId}"]`)?.classList.add('dragging')
  }
}

// A worker waiting at a permission prompt out of sight: one pill each, in the tabs' order. In the
// peek or pinned, its tab's dot says it.
function workerPills(s: WindowState): HTMLElement[] {
  const blocked = new Set(
    agentStates?.panes.filter((p) => p.state === 'blocked').map((p) => p.paneId) ?? [],
  )
  return s.tabs
    .filter(
      (tab) =>
        tab.project === s.shown &&
        tab.place === 'background' &&
        tab.panes.some((p) => blocked.has(p.id)),
    )
    .map((tab) => {
      const node = el(
        'button',
        { class: 'blocked-pill worker-pill', 'data-tab': tab.id },
        t('tab.blockedWorker', { name: tab.title }),
      )
      node.addEventListener('click', () => void act({ type: 'selectTab', tab: tab.id }))
      return node
    })
}

function shortTitle(title: string): string {
  return title.length > TITLE_CHARS ? `${title.slice(0, TITLE_CHARS)}…` : title
}

// The rolled-up state of a set of panes; idle when none is known.
export function tabStateOf(paneIds: readonly string[]): DotState {
  const states =
    agentStates?.panes.filter((p) => paneIds.includes(p.paneId)).map((p) => p.state) ?? []
  return states.length > 0 ? rollup(states) : 'idle'
}

let showHidden = false
export const showHiddenSessions = () => showHidden
export function toggleShowHidden(): void {
  showHidden = !showHidden
  if (state) render(state)
}

// A tab shows its state unless idle, and the fullest of its sessions' rings.
function tabDot(tab: TabView): HTMLElement | null {
  const states =
    agentStates?.panes
      .filter((p) => tab.panes.some((pane) => pane.id === p.paneId))
      .map((p) => p.state) ?? []
  if (states.length === 0) return null
  const rolled = rollup(states)
  return rolled === 'idle' ? null : stateDot(rolled)
}

function tabRing(tab: TabView): HTMLElement | null {
  if (tab.file?.unsaved) return el('span', { class: 'unsaved-dot', title: t('files.unsavedDot') })
  const readings = tab.panes.flatMap((p) => {
    const reading = p.sessionId ? readingOf(p.sessionId) : null
    return reading ? [reading] : []
  })
  return ring(fullestOf(readings, contextMax()))
}

// Reordering by dragging (decision 1.23 for tabs, 2026-11-10 for the session rows): past a few
// pixels it is a drag, shown by a marker in the gap it would drop into; let go outside the
// container and nothing moves. The drop lands before `next`, or after `last` when no item follows.
const DRAG_THRESHOLD_PX = 5
interface Drop {
  readonly next: string | null
  readonly last: string | null
}
interface ReorderDrag {
  readonly node: HTMLElement
  readonly id: string
  readonly container: () => HTMLElement
  // The items it can drop among, itself included, in order.
  readonly items: () => HTMLElement[]
  readonly idOf: (item: HTMLElement) => string | undefined
  readonly axis: 'x' | 'y'
  readonly markerClass: string
  readonly ignore?: string
  readonly started: (drag: { readonly marker: HTMLElement } | null) => void
  readonly dropped: (drop: Drop) => void
}
// Set by the pointerup that ends a drag, so the click that follows is not a click.
let justDragged = false

function dragToReorder(options: ReorderDrag): void {
  const { node, id, axis } = options
  node.addEventListener('pointerdown', (down) => {
    if (down.button !== 0) return
    if (options.ignore && (down.target as HTMLElement).closest(options.ignore)) return
    const container = options.container()
    let marker: HTMLElement | null = null
    let drop: Drop = { next: null, last: null }
    const place = (at: number) => {
      const others = options.items().filter((item) => options.idOf(item) !== id)
      const next = others.find((item) => {
        const r = item.getBoundingClientRect()
        return axis === 'x' ? at < r.left + r.width / 2 : at < r.top + r.height / 2
      })
      const last = others[others.length - 1]
      drop = {
        next: next ? (options.idOf(next) ?? null) : null,
        last: last ? (options.idOf(last) ?? null) : null,
      }
      const anchor = next ?? last
      if (!anchor || !marker) return
      const r = anchor.getBoundingClientRect()
      const c = container.getBoundingClientRect()
      if (axis === 'x')
        marker.style.left = `${(next ? r.left - 2 : r.right + 1) - c.left + container.scrollLeft}px`
      else marker.style.top = `${(next ? r.top - 1 : r.bottom - 1) - c.top + container.scrollTop}px`
    }
    const move = (event: PointerEvent) => {
      if (!marker) {
        if (
          Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < DRAG_THRESHOLD_PX
        )
          return
        // Alone in its container there is nowhere else to drop.
        if (!options.items().some((item) => options.idOf(item) !== id)) return
        marker = el('span', { class: options.markerClass })
        container.append(marker)
        node.classList.add('dragging')
        options.started({ marker })
      }
      place(axis === 'x' ? event.clientX : event.clientY)
    }
    // A cancelled pointer (the system took it) ends the drag with nothing moved.
    const up = (event: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!marker) return
      marker.remove()
      options.started(null)
      for (const item of options.items()) item.classList.remove('dragging')
      justDragged = true
      setTimeout(() => {
        justDragged = false
      })
      const c = container.getBoundingClientRect()
      const inside =
        event.clientX >= c.left &&
        event.clientX <= c.right &&
        event.clientY >= c.top &&
        event.clientY <= c.bottom
      if (event.type === 'pointerup' && inside && (drop.next ?? drop.last)) options.dropped(drop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  })
}

// The drags in progress, kept across renders: the strip and the list are rebuilt on every state.
let tabDrag: { tabId: string; marker: HTMLElement } | null = null
let rowDrag: { sessionId: string; marker: HTMLElement } | null = null

function tabButton(tab: TabView, selected: boolean): HTMLElement {
  const close = el('span', { class: 'close', role: 'button', title: t('tab.close') }, icon('close'))
  const peek = tab.place === 'peek'
  const pin = peek
    ? el('span', { class: 'pin', role: 'button', title: t('tab.pin') }, icon('pin'))
    : null
  const node = el(
    'button',
    {
      class: `tab${selected ? ' selected' : ''}${peek ? ' peek' : ''}`,
      'data-tab': tab.id,
      title: tab.tooltip,
    },
    tabDot(tab),
    el('span', { class: 'title' }, shortTitle(tab.title)),
    tabRing(tab),
    pin,
    close,
    tab.groupColor ? groupLine(tab.groupColor) : null,
  )
  close.addEventListener('click', (event) => {
    event.stopPropagation()
    void closeTabAsking(tab.id)
  })
  pin?.addEventListener('click', (event) => {
    event.stopPropagation()
    void act({ type: 'pinTab', tab: tab.id })
  })
  if (peek) node.addEventListener('dblclick', () => void act({ type: 'pinTab', tab: tab.id }))
  dragToReorder({
    node,
    id: tab.id,
    container: () => $('tab-strip'),
    items: () => [...$('tab-strip').querySelectorAll<HTMLElement>('.tab')],
    idOf: (item) => item.dataset.tab,
    axis: 'x',
    markerClass: 'tab-marker',
    ignore: '.close, .pin',
    started: (drag) => {
      tabDrag = drag ? { tabId: tab.id, marker: drag.marker } : null
    },
    dropped: ({ next }) => void act({ type: 'moveTab', tab: tab.id, before: next }),
  })
  node.addEventListener('click', () => {
    if (justDragged) justDragged = false
    else void act({ type: 'selectTab', tab: tab.id })
  })
  node.addEventListener('auxclick', (event) => {
    if (event.button === 1) void closeTabAsking(tab.id)
  })
  node.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    const r = node.getBoundingClientRect()
    const first = tab.panes[0]?.sessionId
    showMenu(
      [
        { label: t('tab.menuRename'), run: () => void renameTab(tab) },
        {
          label: t('tab.menuCopyId'),
          run: () => first && void act({ type: 'copyText', text: first }),
        },
        { label: t('tab.menuSwap'), run: () => void act({ type: 'swapOrientation', tab: tab.id }) },
        {
          label: t('row.openFolder'),
          run: () => void openPaneFolder(tab.id, focusedPane.get(tab.id) ?? null),
        },
        { label: t('tab.menuClose'), run: () => void closeTabAsking(tab.id) },
        {
          label: t('tab.menuCloseOthers'),
          run: () => void act({ type: 'closeOtherTabs', tab: tab.id }),
        },
        { label: t('tab.menuCloseAll'), run: () => void act({ type: 'closeAllTabs' }) },
        ...remoteTabItems(tab),
      ],
      { x: r.left, y: r.bottom + 2 },
    )
  })
  return node
}

const tabBodies = new Map<string, HTMLElement>()
let loadingContent: HTMLElement | undefined
let emptyContent: HTMLElement | null = null

// Only when they differ, in nodes or order.
function setChildren(parent: HTMLElement, children: readonly HTMLElement[]): void {
  const now = parent.children
  if (now.length === children.length && children.every((c, i) => now[i] === c)) return
  parent.replaceChildren(...children)
}

function renderContent(s: WindowState): void {
  // Re-attaching the kept nodes below takes the focus away from an editor or terminal in them.
  const active = document.activeElement
  const content = $('tab-content')
  const live = new Set(
    s.tabs.flatMap((tab) => [
      ...tab.panes.map((p) => p.id),
      ...(tab.drawer ? [tab.drawer.id] : []),
    ]),
  )
  forgetPanesExcept(live)
  forgetFilesExcept(new Set(s.tabs.filter((tab) => tab.file).map((tab) => tab.id)))
  forgetChatsExcept(new Set(s.tabs.filter((tab) => tab.chat !== undefined).map((tab) => tab.id)))
  // Patched in place: a node moved in the DOM loses a click in progress on it (a find bar's
  // button, a terminal) and its focus, and states arrive often while agents start and stop.
  const bodies: HTMLElement[] = []
  for (const tab of s.tabs) {
    const visible = tab.id === s.selectedTab && tab.project === s.shown
    let body = tabBodies.get(tab.id)
    if (!body) {
      body = el('div', { 'data-tab-body': tab.id })
      tabBodies.set(tab.id, body)
    }
    body.className = `tab-body ${tab.orientation}${visible ? '' : ' hidden'}`
    const zoomed = zoomedTabs.has(tab.id) && tab.panes.length === 2
    const focused = focusedPane.get(tab.id)
    const children: HTMLElement[] = []
    if (tab.file) children.push(fileElement(tab))
    if (tab.chat !== undefined) children.push(chatElement(tab.id, tab.chat))
    const project = s.projects.find((p) => p.id === tab.project)
    for (const pane of tab.panes) {
      const node = paneElement(pane)
      syncBanner(pane.id, pane.sessionId, project)
      node.classList.toggle('hidden', zoomed && pane.id !== focused)
      children.push(node)
    }
    if (tab.drawer) {
      const node = drawerElement(tab.drawer)
      node.classList.toggle('hidden', !tab.drawer.shown)
      children.push(node)
    }
    body.classList.toggle('with-drawer', tab.drawer?.shown === true)
    if (tab.drawer?.shown) body.style.setProperty('--drawer-height', `${drawerPixels()}px`)
    setChildren(body, children)
    if (tab.panes.length < 2) zoomedTabs.delete(tab.id)
    bodies.push(body)
  }
  for (const id of tabBodies.keys()) if (!s.tabs.some((tab) => tab.id === id)) tabBodies.delete(id)
  if (s.sessionsLoading && !s.tabs.some((tab) => tab.project === s.shown)) {
    loadingContent ??= el(
      'div',
      { class: 'status-page turning', id: 'loading-content' },
      logo('big'),
    )
    bodies.push(loadingContent)
  } else if (!s.tabs.some((tab) => tab.id === s.selectedTab && tab.project === s.shown)) {
    emptyContent ??= el(
      'div',
      { class: 'status-page', id: 'empty-content' },
      logo('big'),
      el('div', { class: 'heading' }, t('empty.noSessionTitle')),
      el('div', { class: 'body dim' }, t('empty.noSessionBody')),
    )
    bodies.push(emptyContent)
  }
  setChildren(content, bodies)
  if (active instanceof HTMLElement && active.isConnected && document.activeElement !== active)
    active.focus()
  const selected = s.tabs.find((tab) => tab.id === s.selectedTab)
  if (selected)
    showPanes(
      [
        ...[...selected.panes.map((p) => p.id)].sort((a) =>
          a === focusedPane.get(selected.id) ? -1 : 1,
        ),
        ...(selected.drawer?.shown ? [selected.drawer.id] : []),
      ],
      lastSelected !== selected.id,
    )
  lastSelected = selected?.id ?? null
  drawerFocus(s)
}

// Decision 1.101: a session under the orchestrator is read only until the human takes control.
function syncBanner(paneId: string, sessionId: string | null, project: ProjectInfo | undefined) {
  const shown = agentStates?.panes.find((p) => p.paneId === paneId)?.state
  const kind = bannerOf(sessionId, project, shown)
  if (!kind || !sessionId) {
    setPaneBanner(paneId, null, false)
    return
  }
  const take = () => void act({ type: 'takeControl', session: sessionId })
  const banners: Record<typeof kind, PaneBanner> = {
    reports: {
      kind,
      session: sessionId,
      tone: 'warning',
      text: t('orch.bannerReports'),
      button: t('orch.takeControl'),
      run: take,
    },
    permission: {
      kind,
      session: sessionId,
      tone: 'warning',
      text: t('orch.bannerPermission'),
      button: t('orch.takeControl'),
      run: take,
    },
    withYou: {
      kind,
      session: sessionId,
      tone: 'info',
      text: t('orch.bannerWithYou'),
      button: t('orch.handBack'),
      run: () => void act({ type: 'handBack', session: sessionId }),
    },
  }
  setPaneBanner(paneId, banners[kind], kind === 'reports')
}

// Opening a drawer focuses it; hiding it, or its shell ending, gives the focus back to the pane
// that had it.
function drawerFocus(s: WindowState): void {
  for (const tab of s.tabs) {
    const shown = tab.drawer?.shown === true
    const was = drawerWasShown.has(tab.id)
    if (shown) drawerWasShown.add(tab.id)
    else drawerWasShown.delete(tab.id)
    if (tab.id !== s.selectedTab || shown === was) continue
    const target = shown
      ? tab.drawer?.id
      : tab.panes.some((p) => p.id === focusedPane.get(tab.id))
        ? focusedPane.get(tab.id)
        : tab.panes[0]?.id
    if (target) requestAnimationFrame(() => focusPane(target))
  }
  for (const id of drawerWasShown)
    if (!s.tabs.some((tab) => tab.id === id)) drawerWasShown.delete(id)
}

// The default is a share of the tab's area as if the Board were closed: opening it never changes
// the drawer's height.
function drawerPixels(): number {
  const board = ['board-panel', 'board-divider']
    .map((id) => document.getElementById(id))
    .reduce((sum, node) => sum + (node?.offsetHeight ?? 0), 0)
  return Math.round(drawerHeight ?? ($('tab-content').clientHeight + board) * 0.3)
}

// The selected tab's drawer, 0 when it shows none.
export function shownDrawerPixels(): number {
  const tab = state?.tabs.find((x) => x.id === state?.selectedTab)
  return tab?.drawer?.shown ? drawerPixels() : 0
}

// The shell under the tab's panes: a pane's terminal, with a divider on top to resize it.
function drawerElement(drawer: NonNullable<TabView['drawer']>): HTMLElement {
  const node = paneElement({ id: drawer.id, agent: 'shell', sessionId: null }, drawer.label)
  if (node.classList.contains('drawer')) return node
  node.classList.add('drawer')
  const divider = el('div', {
    class: 'drawer-divider',
    title: t('drawer.divider', { key: shortcutLabel('drawer', window.menkar.system) }),
  })
  divider.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    divider.setPointerCapture(event.pointerId)
    const move = (e: PointerEvent) => {
      const area = $('tab-content').getBoundingClientRect()
      drawerHeight = Math.min(Math.max(area.bottom - e.clientY, 60), Math.max(area.height - 60, 60))
      for (const body of tabBodies.values())
        if (body.classList.contains('with-drawer'))
          body.style.setProperty('--drawer-height', `${drawerHeight}px`)
      sizeBoard()
    }
    divider.addEventListener('pointermove', move)
    divider.addEventListener('pointerup', () => divider.removeEventListener('pointermove', move), {
      once: true,
    })
  })
  const hide = el(
    'button',
    {
      class: 'drawer-hide',
      title: t('drawer.hide', { key: shortcutLabel('drawer', window.menkar.system) }),
    },
    icon('down'),
  )
  // Pressing it must not move the focus first: hiding gives it back to the pane that had it.
  hide.addEventListener('pointerdown', (event) => event.preventDefault())
  hide.addEventListener('click', () => toggleDrawer())
  node.prepend(divider)
  node.append(hide)
  return node
}

// The header's New ▾: what can be started, each with the key that does the same.
function newMenuAt(anchor: { x: number; y: number }): void {
  const tab = selectedTabView()
  const drawerOff = !tab
  showMenu(
    [
      {
        label: t('menu.newSession'),
        shortcut: shortcutLabel('newSession', window.menkar.system),
        run: () => openAddSession('new'),
      },
      {
        label: t('menu.drawer'),
        shortcut: shortcutLabel('drawer', window.menkar.system),
        run: () => toggleDrawer(),
        ...(drawerOff ? { disabled: true, title: t('menu.drawerNone') } : {}),
      },
      {
        label: t('menu.openFile'),
        shortcut: shortcutLabel('openFile', window.menkar.system),
        run: () => openFileDialog(),
      },
      {
        label: t('menu.newWindow'),
        shortcut: shortcutLabel('newWindow', window.menkar.system),
        run: () => void newWindow(),
      },
    ],
    anchor,
  )
}

// Ctrl+` (and the New menu): shows or hides the selected tab's drawer.
// The focused pane's Take control or Back to reporting, from the keyboard; a pane with no banner
// (the orchestrator, a loose session, the mode off) does nothing.
export function toggleControl(): void {
  const tab = selectedTabView()
  const pane = tab ? (focusedPane.get(tab.id) ?? tab.panes[0]?.id) : undefined
  if (pane) paneBannerButton(pane)?.click()
}

export function toggleDrawer(): void {
  const tab = selectedTabView()
  if (!tab) return
  const pane = focusedPane.get(tab.id) ?? tab.panes[0]?.id
  const folders = tab.drawer?.shown ? [] : orchestratorFolders(tab)
  if (folders.length > 1) {
    const key = tab.project
    const last = folders.indexOf(lastDrawerFolder.get(key) ?? '')
    folderPicker(folders, Math.max(0, last), state?.home ?? '', (folder) => {
      lastDrawerFolder.set(key, folder)
      void act({ type: 'toggleDrawer', folder, ...(pane ? { pane } : {}) })
    })
    return
  }
  void act({ type: 'toggleDrawer', ...(pane ? { pane } : {}) })
}

// Per window and project, in memory: the folder last chosen for the orchestrator's drawer.
const lastDrawerFolder = new Map<string, string>()

// In the orchestrator's tab, with the mode on: the project's folders (decision 1.124).
function orchestratorFolders(tab: TabView): string[] {
  const s = state
  const project = s?.projects.find((p) => p.id === tab.project)
  const orchestrator = project?.orchestration.on ? project.orchestration.orchestrator : null
  if (!s || !project || !orchestrator || !tab.panes.some((p) => p.sessionId === orchestrator))
    return []
  return presentFolders(projectFolderList(s, project), s.missingFolders)
}

let shownNotices = 0
function renderNotices(s: WindowState): void {
  s.notices.slice(shownNotices).forEach((notice, i) => {
    toast(translate(notice.key, notice.params), {
      sticky: true,
      action: {
        label: t('toast.dismiss'),
        run: () => void act({ type: 'dismissNotice', index: shownNotices + i }),
      },
    })
  })
  shownNotices = s.notices.length
}

// ---------------------------------------------------------------- dialogs

// In the row of a project in the mode with a session running (decision 1.270): its orchestrator
// gets it ready to close while Menkar goes on. Already under way, it shows the project, where the
// strip is.
function prepareButton(p: ProjectInfo, s: WindowState): HTMLElement | null {
  const running = (id: string) => s.running.includes(id)
  if (!p.orchestration.on || !p.members.some(running)) return null
  const prep = s.projectPreps[p.id]
  const { orchestrator } = p.orchestration
  const blocked = prep
    ? null
    : s.quitPrep
      ? t('prep.quitting')
      : orchestrator === null || !running(orchestrator)
        ? t('prep.orchestratorNotRunning')
        : null
  const tooltip = prep
    ? prep.ready
      ? t('prep.readyTooltip')
      : t('prep.preparingTooltip')
    : (blocked ?? t('prep.tooltip'))
  const node = el('button', { class: 'prepare-button', title: tooltip }, icon('exit'))
  if (prep) node.dataset.state = prep.ready ? 'ready' : 'preparing'
  node.disabled = blocked !== null
  node.addEventListener('click', (event) => {
    event.stopPropagation()
    closePopover()
    if (prep) void act({ type: 'switchProject', project: p.id })
    else void prepareProjectDialog(p)
  })
  return node
}

async function prepareProjectDialog(p: ProjectInfo): Promise<void> {
  const answer = await showDialog({
    heading: t('prep.question', { name: p.name }),
    body: t('prep.body'),
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('prep.prepare'), value: 'prepare', style: 'suggested' },
    ],
    defaultValue: 'prepare',
  })
  if (answer.value !== 'prepare') return
  const { refusal } = await act({ type: 'prepareProject', project: p.id })
  if (refusal) toast(translate(refusal))
}

function openProjectPopover(anchor: HTMLElement): void {
  const s = state
  if (!s) return
  const content = el('div', {})
  for (const p of s.projects) {
    const rename = el('button', { title: t('projects.rename') }, icon('edit'))
    const remove = el('button', { title: t('projects.delete') }, icon('trash'))
    const node = el(
      'div',
      { class: 'project-row', 'data-project': p.id },
      el('span', { class: 'check' }, p.id === s.shown ? icon('check') : ''),
      el('span', { class: 'name' }, p.name),
      blockedPill(agentStates?.blocked[p.id] ?? 0),
      s.heldElsewhere[p.id] ? el('span', { class: 'dim' }, t('projects.openElsewhere')) : null,
      el(
        'span',
        { class: 'dim', title: t('projects.memberCount') },
        String(p.members.length - Object.values(p.earlier).flat().length),
      ),
      prepareButton(p, s),
      rename,
      remove,
      teamButton(p, closePopover),
      settingsButton(p, closePopover),
    )
    node.addEventListener('click', () => {
      closePopover()
      void pickProject(p)
    })
    rename.addEventListener('click', (event) => {
      event.stopPropagation()
      closePopover()
      void renameProjectDialog(p)
    })
    remove.addEventListener('click', (event) => {
      event.stopPropagation()
      closePopover()
      void deleteProjectDialog(p)
    })
    content.append(node)
  }
  const entry = el('input', { type: 'text', placeholder: t('projects.newName') })
  const create = el('button', { class: 'suggested' }, t('projects.create'))
  const error = el('div', { class: 'error-line', hidden: '' })
  const submit = async () => {
    const { refusal } = await act({ type: 'createProject', name: entry.value })
    if (refusal) {
      error.textContent = translate(refusal)
      error.hidden = false
      return
    }
    closePopover()
  }
  create.addEventListener('click', () => void submit())
  entry.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') void submit()
  })
  content.append(
    el('div', { class: 'menu-sep' }),
    el('div', { class: 'create-row' }, entry, create),
    error,
  )
  const r = anchor.getBoundingClientRect()
  showPopover(content, { x: r.left, y: r.bottom + 4 }, 'projects')
  entry.focus()
}

// A project another window holds: brought here with its tabs and running sessions, or that window
// brought forward.
async function pickProject(p: ProjectInfo): Promise<void> {
  const { value } = await act({ type: 'switchProject', project: p.id, ask: true })
  if (value !== 'held') return
  const answer = await showDialog({
    heading: t('projects.heldHeading', { name: p.name }),
    body: t('projects.heldBody'),
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('projects.goThere'), value: 'go' },
      { label: t('projects.bringHere'), value: 'bring', style: 'suggested' },
    ],
    defaultValue: 'bring',
  })
  if (answer.value === 'go') await act({ type: 'switchProject', project: p.id })
  if (answer.value !== 'bring') return
  const { refusal } = await act({ type: 'bringProject', project: p.id })
  if (refusal) toast(translate(refusal))
}

async function renameProjectDialog(p: ProjectInfo): Promise<void> {
  const answer = await showDialog({
    heading: t('projects.renameHeading'),
    entry: { value: p.name, placeholder: t('dialog.name') },
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('dialog.save'), value: 'save', style: 'suggested' },
    ],
    defaultValue: 'save',
  })
  if (answer.value !== 'save') return
  const { refusal } = await act({ type: 'renameProject', project: p.id, name: answer.text })
  if (refusal) await showError(t('projects.notRenamed'), refusal)
}

async function deleteProjectDialog(p: ProjectInfo): Promise<void> {
  const s = state
  if (!s) return
  if (s.projects.length <= 1) {
    await showError(t('projects.notDeleted'), 'projects.lastProject')
    return
  }
  // Asked now: a session running in another window changes no state this window was sent.
  const fresh = await window.menkar.window.state()
  const running = p.members.filter((id) => (fresh ?? s).running.includes(id)).length
  const body =
    running > 0
      ? `${t('projects.deleteBody')} ${t('projects.deleteRunning', { n: running })}`
      : t('projects.deleteBody')
  const answer = await showDialog({
    heading: t('projects.deleteHeading', { name: p.name }),
    body,
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('projects.deleteButton'), value: 'delete', style: 'destructive' },
    ],
    defaultValue: 'cancel',
  })
  if (answer.value === 'delete') await act({ type: 'deleteProject', project: p.id })
}

async function newGroupDialog(session: string): Promise<void> {
  const answer = await showDialog({
    heading: t('groups.newHeading'),
    body: t('groups.newBody'),
    entry: { value: '', placeholder: t('dialog.name') },
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('dialog.save'), value: 'save', style: 'suggested' },
    ],
    defaultValue: 'save',
  })
  if (answer.value !== 'save') return
  const { refusal } = await act({ type: 'newGroup', session, name: answer.text })
  if (refusal) await showError(t('groups.notCreated'), refusal)
}

export async function renameSessionDialog(info: SessionInfo): Promise<void> {
  if (info.claudeNamed) {
    await showDialog({
      heading: t('row.claudeNameHeading'),
      body: t('row.claudeNameBody'),
      buttons: [{ label: t('dialog.ok'), value: 'ok' }],
      defaultValue: 'ok',
    })
    return
  }
  const current = info.name !== info.preview && info.name !== info.id.slice(0, 8) ? info.name : ''
  const answer = await showDialog({
    heading: t('row.renameHeading'),
    body: info.preview || info.id,
    entry: { value: current, placeholder: t('row.renamePlaceholder') },
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('dialog.save'), value: 'save', style: 'suggested' },
    ],
    defaultValue: 'save',
  })
  if (answer.value === 'save')
    await act({ type: 'renameSession', session: info.id, name: answer.text })
}

async function removeFromProject(info: SessionInfo, running: boolean): Promise<void> {
  if (running) {
    const answer = await showDialog({
      heading: t('row.removeHeading', { name: info.name }),
      body: t('row.removeBody'),
      buttons: [
        { label: t('dialog.cancel'), value: 'cancel' },
        { label: t('row.removeButton'), value: 'remove', style: 'destructive' },
      ],
      defaultValue: 'cancel',
    })
    if (answer.value !== 'remove') return
  }
  await act({ type: 'removeMember', session: info.id })
}

async function renameTab(tab: TabView): Promise<void> {
  const first = tab.panes[0]?.sessionId
  const info = first ? state?.sessions.find((x) => x.id === first) : undefined
  if (tab.kind === 'session' && info) {
    await renameSessionDialog(info)
    return
  }
  const answer = await showDialog({
    heading: t('tab.renameHeading'),
    body: t('tab.renameBody'),
    entry: { value: tab.title },
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('dialog.save'), value: 'save', style: 'suggested' },
    ],
    defaultValue: 'save',
  })
  if (answer.value === 'save') await act({ type: 'renameTab', tab: tab.id, title: answer.text })
}

export async function newWindow(): Promise<void> {
  const result = await act({ type: 'newWindow' })
  if (result.value !== 'needsProject') return
  const answer = await showDialog({
    heading: t('window.newProjectHeading'),
    body: t('window.newProjectBody'),
    entry: { value: '', placeholder: t('dialog.name') },
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('dialog.save'), value: 'save', style: 'suggested' },
    ],
    defaultValue: 'save',
  })
  if (answer.value !== 'save') return
  const { refusal } = await act({ type: 'newWindowWithProject', name: answer.text })
  if (refusal) await showError(t('window.noNewWindow'), refusal)
}

export async function confirmClose({
  names,
  variant,
}: {
  readonly names: readonly string[]
  readonly variant: CloseCardVariant
}): Promise<void> {
  if (variant === 'endsApp') {
    const [first = ''] = names
    const running =
      names.length === 1
        ? t('quit.runningOne', { name: first })
        : t('quit.runningMany', { n: names.length, name: first, more: names.length - 1 })
    const answer = await showDialog({
      heading: t('quit.heading'),
      body: `${running}\n${t('quit.prepareBody')}`,
      buttons: [
        { label: t('dialog.cancel'), value: 'cancel' },
        { label: t('quit.prepare'), value: 'prepare' },
        { label: t('quit.now'), value: 'quit', style: 'destructive' },
      ],
      defaultValue: 'cancel',
    })
    if (answer.value === 'prepare') await act({ type: 'prepareQuit' })
    else if (answer.value === 'quit') await quitNowAsking()
    else await act({ type: 'cancelClose' })
    return
  }
  if (variant === 'preparing') {
    const answer = await showDialog({
      heading: t('quit.preparingHeading'),
      body: t('quit.preparingBody'),
      buttons: [
        { label: t('quit.keepPreparing'), value: 'keep' },
        { label: t('quit.now'), value: 'quit', style: 'destructive' },
      ],
      defaultValue: 'keep',
    })
    if (answer.value === 'quit') await quitNowAsking()
    else await act({ type: 'keepPreparing' })
    return
  }
  const answer = await showDialog({
    heading: t('window.stopHeading', { n: names.length }),
    body: `${names.join(', ')}\n\n${t('window.stopBody')}`,
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('window.stopButton'), value: 'stop', style: 'destructive' },
    ],
    defaultValue: 'cancel',
  })
  await act({ type: answer.value === 'stop' ? 'confirmClose' : 'cancelClose' })
}

export function selectedTabView(): TabView | undefined {
  const s = state
  return s?.tabs.find((tab) => tab.id === s.selectedTab && tab.project === s.shown)
}

async function saveAsking(paths: readonly string[]): Promise<boolean> {
  const { refusal, value } = await act({ type: 'saveFiles', paths })
  if (!refusal) return true
  const name = (value ?? '').split('/').pop() ?? ''
  await showDialog({
    heading: t('files.notSaved', { name }),
    body: translate(refusal),
    buttons: [{ label: t('dialog.ok'), value: 'ok' }],
    defaultValue: 'ok',
  })
  return false
}

// True when the close may go on.
async function askUnsaved(paths: readonly string[], names: readonly string[]): Promise<boolean> {
  const answer = await unsavedQuestion(names)
  if (answer.value === 'cancel') return false
  if (answer.value === 'discard') {
    await act({ type: 'discardFiles', paths })
    return true
  }
  return saveAsking(paths)
}

// Closing a file's last editor tab with unsaved edits asks first; every other close goes through.
export async function closeTabAsking(tab: string): Promise<void> {
  const result = await act({ type: 'closeTab', tab })
  if (!result.unsaved || typeof result.value !== 'string') return
  if (await askUnsaved([result.value], result.unsaved))
    await act({ type: 'closeTab', tab, force: true })
}

window.menkar.window.onConfirmUnsaved(({ paths, names }) => {
  void askUnsaved(paths, names).then((go) => {
    void act({ type: go ? 'closeWindowNow' : 'cancelClose' })
  })
})

export async function saveSelectedFile(): Promise<void> {
  const tab = selectedTabView()
  if (!tab?.file || tab.file.preview) return
  await saveFile(tab.file.path)
}

export async function saveFile(path: string): Promise<void> {
  const name = path.split('/').pop() ?? ''
  const { refusal } = await act({ type: 'saveFile', path })
  if (refusal)
    await showDialog({
      heading: t('files.notSaved', { name }),
      body: translate(refusal),
      buttons: [{ label: t('dialog.ok'), value: 'ok' }],
      defaultValue: 'ok',
    })
}

// The "Remote control" check of a session row's menu and of a one-session tab's menu. Checked on a
// session running without it, it asks first: it connects only when the session starts again.
function remoteItem(sessionId: string): MenuItem {
  const on = state?.remoteControl.includes(sessionId) ?? false
  return {
    label: `${on ? '✓ ' : ''}${t('rc.item')}`,
    run: async () => {
      const set = () => act({ type: 'setRemoteControl', session: sessionId, on: !on })
      const { value: asks } = on
        ? { value: null }
        : await act({ type: 'remoteControlAsks', session: sessionId })
      if (asks !== 'idle' && asks !== 'busy') {
        await set()
        return
      }
      const answer = await remoteQuestion(sessionId, asks === 'idle')
      if (answer === 'cancel') return
      await set()
      if (answer !== 'restart') return
      const { refusal } = await act({ type: 'restartSession', session: sessionId })
      if (refusal) await showError(t('rc.notRestarted'), refusal)
    },
  }
}

function remoteQuestion(sessionId: string, idle: boolean): Promise<string> {
  const name = [...(state?.sessions ?? []), ...(state?.starting ?? [])].find(
    (s) => s.id === sessionId,
  )?.name
  return showDialog({
    heading: t('rc.heading', { name: name ?? sessionId.slice(0, 8) }),
    body: `${t('rc.what')}\n\n${idle ? t('rc.idleBody') : t('rc.busyBody')}`,
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('rc.later'), value: 'later' },
      ...(idle
        ? [{ label: t('rc.restartNow'), value: 'restart', style: 'suggested' as const }]
        : []),
    ],
    defaultValue: idle ? 'restart' : 'later',
  }).then((r) => r.value)
}

function remoteTabItems(tab: TabView): MenuEntry[] {
  const sessions = tab.panes.filter((p) => p.sessionId !== null)
  const only = sessions.length === 1 ? sessions[0] : undefined
  if (tab.kind !== 'session' || !only?.sessionId || only.agent === 'shell') return []
  if (!descriptorOf(only.agent).caps.remote) return []
  return ['separator', remoteItem(only.sessionId)]
}

// The phone on a session row: on in the list or live in a pane started with it.
function phoneIcon(sessionId: string): HTMLElement | null {
  const panes = state?.tabs.flatMap((tab) => tab.panes).filter((p) => p.sessionId === sessionId)
  return phoneFor(panes ?? [])
}

// The phone shows a bridge connected now, as Claude Code reports it for the pane's process. Where
// that cannot be read, a running session started with Remote Control, or in the app's list, keeps
// it: an unreadable state never hides the phone. A session with no running pane shows none.
function phoneFor(panes: readonly TabView['panes'][number][]): HTMLElement | null {
  const s = state
  if (!s) return null
  let tip: Key | null = null
  for (const pane of panes) {
    const live = agentStates?.panes.find((p) => p.paneId === pane.id)?.remoteLive ?? 'unknown'
    if (live === 'on') {
      tip = 'rc.connected'
      break
    }
    const session = pane.sessionId
    const running = session !== null && s.running.includes(session)
    if (live === 'unknown' && running && (pane.remote || s.remoteControl.includes(session)))
      tip = 'rc.fallback'
  }
  return tip ? el('span', { class: 'phone dim', title: translate(tip) }, phoneGlyph()) : null
}

// A phone's outline in the text color: an emoji has too much detail and color at this size.
function phoneGlyph(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const attrs = (node: Element, values: Record<string, string>) => {
    for (const [key, value] of Object.entries(values)) node.setAttribute(key, value)
  }
  attrs(svg, {
    viewBox: '0 0 9 13',
    width: '9',
    height: '13',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'aria-hidden': 'true',
  })
  const body = document.createElementNS(ns, 'rect')
  attrs(body, { x: '.75', y: '.75', width: '7.5', height: '11.5', rx: '1.6' })
  const speaker = document.createElementNS(ns, 'line')
  attrs(speaker, { x1: '3.4', y1: '10.1', x2: '5.6', y2: '10.1', 'stroke-linecap': 'round' })
  svg.append(body, speaker)
  return svg
}

// A muted session's row (decision 1.104): a speaker struck through, after the name.
function mutedIcon(sessionId: string): HTMLElement | null {
  if (!state?.muted.includes(sessionId)) return null
  return el('span', { class: 'muted-icon', title: t('row.muted') }, mutedGlyph())
}

// The phone's size and stroke, so the two read as one family.
function mutedGlyph(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const attrs = (node: Element, values: Record<string, string>) => {
    for (const [key, value] of Object.entries(values)) node.setAttribute(key, value)
  }
  attrs(svg, {
    viewBox: '0 0 9 13',
    width: '9',
    height: '13',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.3',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  const speaker = document.createElementNS(ns, 'path')
  attrs(speaker, { d: 'M1 5h2l3-2.5v8L3 8H1z' })
  const slash = document.createElementNS(ns, 'line')
  attrs(slash, { x1: '.8', y1: '1.5', x2: '8.2', y2: '11.5', 'stroke-linecap': 'round' })
  svg.append(speaker, slash)
  return svg
}

// A chat tab's body: b2's view mounted once per tab, unmounted when the tab goes.
const chatBodies = new Map<string, { root: HTMLElement; unmount: Promise<() => void> }>()

function chatElement(tabId: string, chatId: string): HTMLElement {
  const existing = chatBodies.get(tabId)
  if (existing) return existing.root
  const root = el('div', { class: 'chat-host' })
  chatBodies.set(tabId, { root, unmount: mountChat(root, chatId) })
  return root
}

function forgetChatsExcept(live: ReadonlySet<string>): void {
  for (const [id, body] of chatBodies) {
    if (live.has(id)) continue
    chatBodies.delete(id)
    void body.unmount.then((unmount) => unmount())
  }
}
