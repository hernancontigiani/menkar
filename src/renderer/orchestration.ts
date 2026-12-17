import { descriptorOf } from '../core/agents/descriptors'
import { AGENT_IDS, type AgentId, DEFAULT_AGENT } from '../core/agents/ids'
import { membersFolders, type ProjectFolder, presentFolders } from '../core/orchestration/folders'
import { awaitingRows, prNamed, topicsFolded } from '../core/orchestration/rows'
import type { ProjectInfo } from '../core/projects/info'
import { recentFolders } from '../core/sessions/history'
import type { SessionInfo } from '../core/sessions/info'
import { tilde } from '../core/tilde'
import type { TaskView, TopicView, WindowState } from '../shared/workspace'
import { act, currentState, onRender, render } from './app'
import { el, icon } from './dom'
import { t, translate } from './i18n'
import { dialogClosed, dialogOpened, type MenuEntry, showDialog, toast } from './ui'

// The orchestration mode in the window (decisions 1.77, 1.89, 1.91): the header's switch, the
// project popover's team icon and the row menu's block.

// The switch beside Usage, for the project the window shows.
export function modeSwitch(): HTMLElement {
  onRender(watchGuide)
  window.menkar.agentState.onTopicToast(({ project, number, text }) =>
    toast(text, {
      action: {
        label: t('toast.show'),
        run: () => void act({ type: 'showTopic', project, number }),
      },
    }),
  )
  window.menkar.agentState.onTopicUnfold(({ number }) => {
    unfoldedTopics.add(number)
    const s = currentState()
    if (s) render(s)
  })
  const node = el(
    'button',
    {
      id: 'orchestration-switch',
      class: 'header-text',
      role: 'switch',
      'aria-checked': 'false',
      title: t('orch.switchTooltip'),
      'aria-label': t('orch.switch'),
    },
    el('span', { class: 'switch-track' }, el('span', { class: 'switch-knob' })),
    el('span', { class: 'header-word switch-word' }, t('orch.switch')),
  )
  node.addEventListener('click', () => {
    const s = currentState()
    const project = s?.projects.find((p) => p.id === s.shown)
    if (project) void switchMode(project, !project.orchestration.on)
  })
  return node
}

export function syncModeSwitch(project: ProjectInfo | undefined): void {
  const node = document.getElementById('orchestration-switch')
  node?.setAttribute('aria-checked', String(project?.orchestration.on ?? false))
}

// The popover's icon per project, lit while the mode is on.
export function teamButton(p: ProjectInfo, closePopover: () => void): HTMLElement {
  const on = p.orchestration.on
  const node = el(
    'button',
    {
      class: `team-button${on ? ' lit' : ''}`,
      'aria-pressed': String(on),
      title: on ? t('orch.teamOff') : t('orch.teamOn'),
    },
    icon('team'),
  )
  node.addEventListener('click', (event) => {
    event.stopPropagation()
    closePopover()
    void switchMode(p, !on)
  })
  return node
}

// Beside the mode icon while the project's mode is on (decision 1.122): its orchestration settings.
export function settingsButton(p: ProjectInfo, closePopover: () => void): HTMLElement | null {
  if (!p.orchestration.on) return null
  const node = el(
    'button',
    { class: 'orch-settings-button', title: t('orch.settingsTooltip') },
    icon('gear'),
  )
  node.addEventListener('click', (event) => {
    event.stopPropagation()
    closePopover()
    void settingsDialog(p)
  })
  return node
}

// "Workers at once" (decisions 1.118, 1.121): a number, empty for any number.
function capField(cap: number | null): {
  readonly node: HTMLElement
  readonly read: () => number | null | 'wrong'
} {
  const input = el('input', {
    type: 'number',
    min: '1',
    step: '1',
    class: 'workers-cap',
    placeholder: t('orch.workersCapUnlimited'),
  })
  input.value = cap === null ? '' : String(cap)
  const read = (): number | null | 'wrong' => {
    const text = input.value.trim()
    if (text === '') return null
    const n = Number(text)
    return Number.isInteger(n) && n >= 1 ? n : 'wrong'
  }
  const node = el(
    'label',
    { class: 'cap-field' },
    el('span', { class: 'cap-label' }, t('orch.workersCap')),
    input,
    el('span', { class: 'cap-hint dim' }, t('orch.workersCapHint')),
  )
  return { node, read }
}

// Decision 1.124: its sessions' folders, earlier conversations included, and the ones added by
// hand; `added` stands in for the project's own while the settings dialog edits them.
export function projectFolderList(
  s: WindowState,
  p: ProjectInfo,
  added: readonly string[] = p.orchestration.folders,
): ProjectFolder[] {
  const paneCwds = new Map<string, string>()
  for (const pane of s.tabs.flatMap((tab) => tab.panes))
    if (pane.sessionId && pane.cwd) paneCwds.set(pane.sessionId, pane.cwd)
  return membersFolders(p.members, s.sessions, paneCwds, added)
}

// "Folders": every folder of the project, the sessions' own marked and kept; an added one is
// removed, and "Add folder…" opens the system's chooser. Both apply at once, not on Save.
function foldersField(p: ProjectInfo): HTMLElement {
  let added = [...p.orchestration.folders]
  const list = el('div', { class: 'orch-folder-list' })
  const draw = () => {
    const s = currentState()
    if (!s) return
    list.replaceChildren(
      ...projectFolderList(s, p, added).map((f) =>
        el(
          'div',
          { class: 'orch-folder-row', 'data-folder': f.path },
          el('span', { class: 'orch-folder-path', title: f.path }, tilde(f.path, s.home)),
          s.missingFolders.includes(f.path)
            ? el('span', { class: 'orch-folder-missing' }, t('orch.folderMissing'))
            : null,
          f.added
            ? removeButton(f.path)
            : el('span', { class: 'dim orch-folder-auto' }, t('orch.folderAuto')),
        ),
      ),
    )
  }
  const removeButton = (path: string) => {
    const node = el(
      'button',
      { class: 'orch-folder-remove', title: t('orch.folderRemove') },
      icon('trash'),
    )
    node.addEventListener('click', () => {
      added = added.filter((x) => x !== path)
      draw()
      void act({ type: 'removeProjectFolder', project: p.id, folder: path })
    })
    return node
  }
  const add = el('button', { class: 'orch-folder-add' }, t('orch.folderAdd'))
  add.addEventListener('click', async () => {
    const { value } = await act({ type: 'pickFolder' })
    if (typeof value !== 'string') return
    added = [...added.filter((x) => x !== value), value]
    draw()
    await act({ type: 'addProjectFolder', project: p.id, folder: value })
  })
  draw()
  return el(
    'div',
    { class: 'folders-field' },
    el('div', { class: 'orch-folders-label' }, t('orch.folders')),
    list,
    add,
    el('div', { class: 'orch-folders-hint dim' }, t('orch.foldersHint')),
  )
}

// The project's own orchestration settings (decision 1.122): not the app's, so not in Settings.
async function settingsDialog(p: ProjectInfo): Promise<void> {
  const field = capField(p.orchestration.workersCap)
  const answer = await showDialog({
    heading: t('orch.settingsHeading', { name: p.name }),
    extra: el('div', { class: 'orch-settings' }, field.node, foldersField(p)),
    buttons: [
      { label: t('dialog.cancel'), value: 'cancel' },
      { label: t('dialog.save'), value: 'save', style: 'suggested' },
    ],
    defaultValue: 'save',
  })
  if (answer.value !== 'save') return
  const cap = field.read()
  if (cap === 'wrong') return toast(t('orch.workersCapWrong'))
  await act({ type: 'setWorkersCap', project: p.id, cap })
}

// Switching on a project with no orchestrator marked opens the first-time card instead (1.90).
export async function switchMode(p: ProjectInfo, on: boolean): Promise<void> {
  if (on && !p.orchestration.orchestrator) return firstTimeCard(p)
  await act({ type: 'setOrchestrationMode', project: p.id, on })
}

const NEW = '#new'

// Decisions 1.90–1.91, mock F1: what the mode is, who orchestrates — one of the project's sessions
// or a new one —, the guide, and a prompt to hand the guide to another session.
// Per window, in memory (decision 1.94): the card hidden while its guide is open, with what had
// been chosen; `guideTab` is the guide's tab once it shows.
interface HiddenCard {
  readonly project: string
  readonly pick: string
  readonly name: string
  readonly folder: string
  readonly agent: AgentId
  guideTab: string | null
}
let hiddenCard: HiddenCard | null = null

// Closing the guide's tab brings the hidden card back as it was left. Registered when the frame is
// built: app's listeners do not exist yet while this module loads.
const watchGuide = (s: WindowState): void => {
  const hidden = hiddenCard
  if (!hidden) return
  if (hidden.guideTab === null) {
    const tab = s.tabs.find((x) => x.id === s.selectedTab)
    if (tab?.file && !tab.file.preview && tab.file.path.endsWith('/guide/orchestration-mode.md'))
      hidden.guideTab = tab.id
    return
  }
  if (s.tabs.some((x) => x.id === hidden.guideTab)) return
  const project = s.projects.find((p) => p.id === hidden.project)
  if (!project) {
    hiddenCard = null
    return
  }
  queueMicrotask(() => void firstTimeCard(project))
}

function firstTimeCard(p: ProjectInfo): Promise<void> {
  const s = currentState()
  if (!s) return Promise.resolve()
  // What was chosen before the guide opened, when the card comes back for the same project.
  const kept = hiddenCard?.project === p.id ? hiddenCard : null
  hiddenCard = null
  const byId = new Map(s.sessions.map((x) => [x.id, x]))
  const earlier = new Set(Object.values(p.earlier).flat())
  const open = new Set(s.open)
  const candidates = p.members
    .flatMap((id) => {
      const info = byId.get(id)
      return info && !earlier.has(id) && !p.hidden.includes(id) ? [info] : []
    })
    .sort((a, b) => Number(open.has(b.id)) - Number(open.has(a.id)) || a.name.localeCompare(b.name))
  const radio = (value: string, label: string, checked: boolean, refused: string | null = null) => {
    const input = el('input', { type: 'radio', name: 'orchestrator', value })
    input.checked = checked && refused === null
    input.disabled = refused !== null
    const row = el('label', { class: 'card-choice' }, input, el('span', {}, label))
    if (refused !== null) row.title = refused
    return row
  }
  const refusedOf = (info: SessionInfo) =>
    descriptorOf(info.agent).caps.orchestrates
      ? null
      : t('orch.cardAgentNoOrchestrator', { agent: translate(descriptorOf(info.agent).label) })
  // The first session that may orchestrate is chosen, or a new one when none may.
  const first = candidates.find((info) => refusedOf(info) === null)
  const name = el('input', { type: 'text', class: 'card-name', placeholder: t('dialog.name') })
  name.value = kept?.name ?? 'orchestrator'
  const folders = cardFolders(s, p)
  const folder = el(
    'select',
    { class: 'card-folder' },
    ...folders.map((f) => el('option', { value: f }, tilde(f, s.home))),
  )
  if (kept && folders.includes(kept.folder)) folder.value = kept.folder
  // Decision 1.155 Q2, and the human's of 2026-11-20 (mock-up A): with two or more agents
  // installed, the new session's agent is chosen on a line of its own, defaulting to the agent last
  // started; only an agent whose sessions can use Menkar's tools and that may orchestrate can be
  // chosen (decision 1.216). Each listed session names its agent.
  const several = s.agents.length >= 2
  const orchestrates = (a: AgentId) => descriptorOf(a).caps.orchestrates
  const team = s.agents.filter((a) => descriptorOf(a).caps.tools && orchestrates(a))
  let agent: AgentId =
    kept?.agent ??
    team.find((a) => a === s.settings.last_agent) ??
    (team.includes(DEFAULT_AGENT) ? DEFAULT_AGENT : team[0]) ??
    DEFAULT_AGENT
  const agentName = (info: SessionInfo) =>
    several
      ? el('span', { class: 'dim card-agent-name' }, translate(descriptorOf(info.agent).label))
      : null
  const picker = el('div', { class: 'segmented agent-picker', 'data-picker': 'agent' })
  for (const a of AGENT_IDS) {
    const label = translate(descriptorOf(a).label)
    const button = el('button', { 'data-agent': a, 'aria-pressed': String(a === agent) }, label)
    if (!s.agents.includes(a)) {
      button.disabled = true
      button.title = t('add.agentMissing', { command: descriptorOf(a).command })
    } else if (!descriptorOf(a).caps.tools) {
      button.disabled = true
      button.title = t('orch.cardAgentNoTools', { agent: label })
    } else if (!orchestrates(a)) {
      button.disabled = true
      button.title = t('orch.cardAgentNoOrchestrator', { agent: label })
    }
    button.addEventListener('click', () => {
      agent = a
      for (const b of picker.children) b.setAttribute('aria-pressed', String(b === button))
      syncLimits()
    })
    picker.append(button)
  }
  const agentRow = several
    ? el('div', { class: 'card-agent' }, el('span', { class: 'dim' }, t('orch.cardAgent')), picker)
    : null
  const choices = el(
    'div',
    { class: 'card-choices' },
    ...candidates.map((info) => {
      const row = radio(
        info.id,
        info.name,
        kept ? kept.pick === info.id : info === first,
        refusedOf(info),
      )
      const tag = agentName(info)
      if (tag) row.append(tag)
      return row
    }),
    radio(NEW, t('orch.cardNew'), kept ? kept.pick === NEW : first === undefined),
    el('div', { class: 'card-new' }, name, folder),
    agentRow,
  )
  // An agent that orchestrates or works with limits is said so under what chose it; nothing is
  // forbidden (the multi-agent design's "Mixed projects").
  const orchestratorLimits = el('div', { class: 'card-limits', 'data-limits': 'orchestrator' })
  const workerLimits = el('div', { class: 'card-choices' })
  const chosen = () =>
    choices.querySelector<HTMLInputElement>('input[name="orchestrator"]:checked')?.value ?? NEW
  // Decision 1.102: the sessions the orchestrator manages, all checked; the one chosen to
  // orchestrate is not listed.
  const boxes = candidates.map((info) => {
    const box = el('input', { type: 'checkbox', value: info.id })
    box.checked = true
    return el(
      'label',
      { class: 'card-managed', 'data-session': info.id },
      box,
      el('span', {}, info.name),
      agentName(info),
    )
  })
  const managedList = el('div', { class: 'card-choices' }, ...boxes)
  const syncLimits = () => {
    const pick = chosen()
    const orchestrating = pick === NEW ? agent : byId.get(pick)?.agent
    const said = orchestrating ? descriptorOf(orchestrating).teamLimits : null
    const orchestratorSaid = said?.orchestrator ?? null
    orchestratorLimits.hidden = orchestratorSaid === null
    orchestratorLimits.textContent = orchestratorSaid ? translate(orchestratorSaid) : ''
    workerLimits.replaceChildren(
      ...candidates.flatMap((info) => {
        const row = boxes.find((b) => b.dataset.session === info.id)
        const limits = descriptorOf(info.agent).teamLimits
        if (!limits || !row || row.hidden || !row.querySelector('input')?.checked) return []
        return [
          el(
            'div',
            { class: 'card-limits', 'data-limits': info.id },
            translate(limits.worker, { name: info.name }),
          ),
        ]
      }),
    )
  }
  const syncManaged = () => {
    const pick = chosen()
    for (const row of boxes) row.hidden = row.dataset.session === pick
    syncLimits()
  }
  choices.addEventListener('change', syncManaged)
  managedList.addEventListener('change', syncLimits)
  syncManaged()
  const cap = capField(p.orchestration.workersCap)
  const managed = () =>
    boxes
      .filter((row) => !row.hidden && row.querySelector('input')?.checked)
      .flatMap((row) => (row.dataset.session ? [row.dataset.session] : []))

  return new Promise((resolve) => {
    dialogOpened()
    const close = () => {
      dialogClosed()
      scrim.remove()
      resolve()
    }
    const button = (label: string, value: string, style = '') => {
      const node = el('button', { class: style, 'data-value': value }, label)
      return node
    }
    const guide = button(t('orch.cardGuide'), 'guide')
    const copy = button(t('orch.cardCopy'), 'copy')
    const later = button(t('orch.cardNotNow'), 'later')
    const start = button(t('orch.cardStart'), 'start', 'suggested-text')
    // The card hides while the guide is read; the mode does not move (decision 1.94).
    guide.addEventListener('click', () => {
      hiddenCard = {
        project: p.id,
        pick: chosen(),
        name: name.value,
        folder: folder.value,
        agent,
        guideTab: null,
      }
      close()
      void act({ type: 'openFilePath', path: s.guidePath })
    })
    copy.addEventListener('click', () => {
      void navigator.clipboard
        .writeText(t('orch.cardPrompt', { path: s.guidePath }))
        .then(() => toast(t('orch.cardCopied')))
    })
    later.addEventListener('click', close)
    start.addEventListener('click', () => {
      const workers = cap.read()
      if (workers === 'wrong') return toast(t('orch.workersCapWrong'))
      const pick = chosen()
      const sessions = managed()
      close()
      void startTeam(
        p,
        pick,
        agent,
        name.value.trim() || 'orchestrator',
        folder.value,
        sessions,
        workers,
      )
    })
    const card = el(
      'div',
      { class: 'dialog orch-card', role: 'alertdialog' },
      el(
        'div',
        { class: 'message' },
        el('div', { class: 'heading' }, t('orch.cardTitle', { name: p.name })),
        el('div', { class: 'body' }, t('orch.cardWhat')),
        el('div', { class: 'body dim' }, t('orch.cardOrchestrator')),
        el('div', { class: 'card-question' }, t('orch.cardWho')),
        choices,
        orchestratorLimits,
        candidates.length > 0 ? el('div', { class: 'card-question' }, t('orch.cardManaged')) : null,
        candidates.length > 0 ? managedList : null,
        workerLimits,
        el('div', { class: 'card-question' }, t('orch.workersCap')),
        cap.node,
      ),
      el('div', { class: 'responses' }, guide, copy, later, start),
    )
    const scrim = el('div', { class: 'scrim' }, card)
    scrim.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    })
    document.body.append(scrim)
    start.focus()
  })
}

// The project's folders, as Ctrl+` offers them; with none, the recent folders Add session offers.
function cardFolders(s: WindowState, p: ProjectInfo): string[] {
  const own = presentFolders(projectFolderList(s, p), s.missingFolders)
  return own.length > 0 ? own : recentFolders(s.sessions)
}

async function startTeam(
  p: ProjectInfo,
  pick: string,
  agent: AgentId,
  name: string,
  folder: string,
  managed: readonly string[],
  cap: number | null,
): Promise<void> {
  if (pick === NEW && !folder) return
  // On first, so a new orchestrator starts with its team block, and a running session chosen hears
  // of the whole change in one post.
  await act({ type: 'setOrchestrationMode', project: p.id, on: true })
  if (pick === NEW) {
    const { refusal } = await act({
      type: 'startNew',
      agent,
      folder,
      name,
      orchestrator: true,
    })
    if (refusal) {
      await act({ type: 'setOrchestrationMode', project: p.id, on: false })
      return toast(translate(refusal))
    }
  } else await act({ type: 'setOrchestrator', session: pick, on: true })
  // A new orchestrator is marked as it starts, so it exists by now.
  if (managed.length > 0) await act({ type: 'setManaged', sessions: managed, on: true })
  if (cap !== p.orchestration.workersCap) await act({ type: 'setWorkersCap', project: p.id, cap })
}

const checked = (on: boolean, label: string) => `${on ? '✓ ' : ''}${label}`

// After "Group ▸", only while the mode is on: Orchestrator, Configure role…, With you.
export function orchestrationItems(info: SessionInfo, project: ProjectInfo): MenuEntry[] {
  const o = project.orchestration
  if (!o.on) return []
  const isOrchestrator = o.orchestrator === info.id
  const withYou = o.withYou.includes(info.id)
  const managed = o.orchestrator !== null && project.parents[info.id] === o.orchestrator
  const hand: MenuEntry[] =
    o.orchestrator && !isOrchestrator
      ? [
          {
            label: managed ? t('orch.takeBack') : t('orch.handTo'),
            run: () => void act({ type: 'setManaged', sessions: [info.id], on: !managed }),
          },
        ]
      : []
  return [
    'separator',
    // An orchestrator marked before its agent lost the role can still be unmarked (decision 1.216).
    isOrchestrator || descriptorOf(info.agent).caps.orchestrates
      ? {
          label: checked(isOrchestrator, t('orch.orchestrator')),
          run: () => void act({ type: 'setOrchestrator', session: info.id, on: !isOrchestrator }),
        }
      : {
          label: t('orch.orchestrator'),
          disabled: true,
          title: t('orch.cardAgentNoOrchestrator', {
            agent: translate(descriptorOf(info.agent).label),
          }),
        },
    { label: t('orch.configureRole'), run: () => void roleWindow(info) },
    {
      label: checked(withYou, t('orch.withYou')),
      run: () => void act({ type: 'setWithYou', session: info.id, on: !withYou }),
    },
    ...hand,
  ]
}

interface Choice {
  readonly name: string
  maintainer: boolean
}

// "Configure role…", mock-up C (decisions 1.154, 1.157): one checklist of the skills the session
// can load, grouped by where they are, with a filter. Ticking adds a skill read only and shows its
// switch on its line; a stored skill not found stays first, flagged, until removed. Nothing is
// saved before Save.
async function roleWindow(info: SessionInfo): Promise<void> {
  const offer = await window.menkar.projects.roleSkills(info.id)
  if (!offer) return
  const chosen: Choice[] = offer.stored.map((s) => ({ name: s.name, maintainer: !!s.maintainer }))
  const groups = [
    ...(offer.folder
      ? [{ name: offer.folder.name, place: '.claude/skills/', skills: offer.folder.skills }]
      : []),
    { name: t('orch.roleYours'), place: '~/.claude/skills/', skills: offer.user },
  ]
  const found = new Set(groups.flatMap((g) => g.skills.map((s) => s.name)))
  const choiceOf = (name: string) => chosen.find((c) => c.name === name)

  const label = el('input', {
    type: 'text',
    class: 'role-label',
    placeholder: t('orch.rolePlaceholder'),
    'aria-label': t('orch.roleLabel'),
  })
  label.value = offer.label
  const filter = el('input', {
    type: 'text',
    class: 'skill-filter',
    placeholder: t('orch.roleFilter'),
    'aria-label': t('orch.roleFilter'),
  })
  const sum = el('span', { class: 'chosen-sum dim' })
  const list = el('div', { class: 'skill-list' })

  const toggle = (name: string, on: boolean) => {
    const i = chosen.findIndex((c) => c.name === name)
    if (on && i < 0) chosen.push({ name, maintainer: false })
    if (!on && i >= 0) chosen.splice(i, 1)
    draw()
  }
  const modeSwitch = (choice: Choice, lockedBy: string | undefined) => {
    const option = (text: string, maintainer: boolean) => {
      const node = el('button', { 'aria-pressed': String(choice.maintainer === maintainer) }, text)
      if (maintainer && lockedBy) node.disabled = true
      node.addEventListener('click', () => {
        choice.maintainer = maintainer
        draw()
      })
      return node
    }
    return el(
      'div',
      { class: 'segmented skill-mode', role: 'group' },
      option(t('orch.roleMaintainer'), true),
      option(t('orch.roleReadOnly'), false),
    )
  }
  const skillLine = (skill: { name: string; description: string }) => {
    const choice = choiceOf(skill.name)
    const by = offer.maintainedBy[skill.name]
    const box = el('input', { type: 'checkbox' })
    box.checked = !!choice
    box.addEventListener('change', () => toggle(skill.name, box.checked))
    const note = !by
      ? null
      : choice
        ? el('span', { class: 'skill-lock' }, t('orch.roleMaintainedBy', { name: by }))
        : el('span', { class: 'skill-note dim' }, t('orch.roleMaintainedByNote', { name: by }))
    return el(
      'div',
      {
        class: `skill-row${choice ? ' on' : ''}`,
        'data-skill': skill.name,
        title: skill.description || undefined,
      },
      el(
        'label',
        { class: 'skill-check' },
        box,
        el('span', { class: 'skill-info' }, el('span', { class: 'skill-name' }, skill.name), note),
      ),
      choice ? modeSwitch(choice, by) : null,
    )
  }
  const missingLine = (choice: Choice) => {
    const remove = el('button', { class: 'skill-remove' }, t('orch.roleRemove'))
    remove.addEventListener('click', () => toggle(choice.name, false))
    return el(
      'div',
      { class: 'skill-row missing', 'data-skill': choice.name },
      el(
        'span',
        { class: 'skill-info' },
        el('span', { class: 'skill-name' }, choice.name),
        el('span', { class: 'skill-note' }, t('orch.roleNotFoundNote')),
      ),
      remove,
    )
  }
  const groupHead = (name: string, place?: string) =>
    el(
      'div',
      { class: `skill-group${place ? '' : ' missing'}` },
      el('span', { class: 'skill-group-name' }, name),
      place ? el('span', { class: 'skill-group-place' }, place) : null,
    )

  const controls = (row: Element) => [...row.querySelectorAll<HTMLElement>('input, button')]
  const focusedControl = () => {
    const focused = document.activeElement
    const row =
      focused instanceof HTMLElement && list.contains(focused) && focused.closest('.skill-row')
    if (!row || !(focused instanceof HTMLElement)) return null
    return {
      row: [...list.querySelectorAll('.skill-row')].indexOf(row),
      control: controls(row).indexOf(focused),
    }
  }
  const controlAt = (at: { row: number; control: number }) => {
    const row = list.querySelectorAll('.skill-row')[at.row]
    const node = row ? controls(row)[at.control] : undefined
    return node && !(node as HTMLButtonElement).disabled ? node : undefined
  }

  function draw(): void {
    const names = chosen.filter((c) => found.has(c.name)).map((c) => c.name)
    sum.textContent = t('orch.roleChosen', {
      n: names.length,
      names: names.length > 0 ? names.join(', ') : t('orch.roleChosenNone'),
    })
    const q = filter.value.trim().toLowerCase()
    const rows: HTMLElement[] = []
    // The filter never hides what is not found: it waits for the human to remove it.
    const missing = chosen.filter((c) => !found.has(c.name))
    if (missing.length > 0)
      rows.push(groupHead(t('orch.roleNotFound')), ...missing.map(missingLine))
    let shown = 0
    for (const g of groups) {
      const skills = g.skills.filter((s) => s.name.toLowerCase().includes(q))
      if (skills.length === 0) continue
      shown += skills.length
      rows.push(groupHead(g.name, g.place), ...skills.map(skillLine))
    }
    if (shown === 0) rows.push(el('div', { class: 'skill-none dim' }, t('orch.roleNoMatch')))
    // Redrawing replaces the control that had focus; the same one in the new list takes it, so the
    // keys (Escape among them) still reach the window.
    const at = focusedControl()
    list.replaceChildren(...rows)
    if (at) (controlAt(at) ?? filter).focus()
  }
  filter.addEventListener('input', draw)
  draw()

  const [before, after] = t('orch.roleHeading', { name: '\u0000' }).split('\u0000')
  return new Promise((resolve) => {
    dialogOpened()
    const close = () => {
      dialogClosed()
      scrim.remove()
      resolve()
    }
    const cancel = el('button', {}, t('dialog.cancel'))
    const save = el('button', { class: 'suggested-text' }, t('dialog.save'))
    cancel.addEventListener('click', close)
    save.addEventListener('click', async () => {
      const { refusal, refusalParams } = await act({
        type: 'configureRole',
        session: info.id,
        label: label.value,
        skills: chosen.map((c) =>
          c.maintainer ? { name: c.name, maintainer: true } : { name: c.name },
        ),
      })
      if (refusal) return toast(translate(refusal, refusalParams))
      close()
    })
    const dialog = el(
      'div',
      { class: 'dialog role-window', role: 'alertdialog' },
      el(
        'div',
        { class: 'message' },
        el(
          'div',
          { class: 'heading' },
          before ?? '',
          el('span', { class: 'who' }, info.name),
          after ?? '',
        ),
        el(
          'label',
          { class: 'role-field' },
          el('span', { class: 'role-field-label' }, t('orch.roleLabel')),
          label,
          el('span', { class: 'role-hint dim' }, t('orch.roleBody')),
        ),
        el(
          'div',
          { class: 'role-field' },
          el(
            'div',
            { class: 'role-skills-head' },
            el('span', { class: 'role-field-label' }, t('orch.roleSkills')),
            sum,
          ),
          el(
            'div',
            { class: 'skill-picker' },
            el('div', { class: 'skill-filter-box' }, filter),
            list,
          ),
          el(
            'div',
            { class: 'role-legend dim' },
            el('span', {}, t('orch.roleLegendMaintainer')),
            el('span', {}, t('orch.roleLegendReadOnly')),
          ),
        ),
      ),
      el('div', { class: 'responses' }, cancel, save),
    )
    const scrim = el('div', { class: 'scrim' }, dialog)
    scrim.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    })
    document.body.append(scrim)
    label.focus()
  })
}

// Per window and not saved: the topics whose context is unfolded, and whether "N more" was.
const unfoldedTopics = new Set<number>()
let allTopicsShown = false

// At the top of the sidebar while the mode is on (decision 1.89, mock A1): read only, the
// discussion happens in the orchestrator's chat (1.86).
export function topicsSection(s: WindowState, collapsed: boolean): HTMLElement[] {
  const awaiting = awaitingRows(s.topics, s.tasks.open)
  const toggle = el(
    'button',
    {
      class: `topics-toggle dim${collapsed ? ' collapsed' : ''}`,
      'aria-expanded': String(!collapsed),
      'aria-label': collapsed ? t('orch.topicsExpand') : t('orch.topicsCollapse'),
    },
    t('orch.topics', { n: awaiting.length }),
  )
  toggle.addEventListener(
    'click',
    () => void act({ type: 'setTopicsCollapsed', collapsed: !collapsed }),
  )
  const head = el('div', { class: `topics-heading${collapsed ? ' collapsed' : ''}` }, toggle)
  if (collapsed) return [head]
  if (awaiting.length === 0)
    return [head, el('div', { class: 'topics-empty dim' }, t('orch.noTopics'))]
  const { rows, more } = topicsFolded(awaiting, allTopicsShown)
  const shown = rows.map((x) => (x.kind === 'topic' ? topicRow(x.topic) : prRow(x.task)))
  if (more === 0) return [head, ...shown]
  const moreRow = el(
    'button',
    { class: 'topic-more dim', 'data-key': 'topics-more' },
    t('orch.topicsMore', { n: more }),
  )
  moreRow.addEventListener('click', () => {
    allTopicsShown = true
    const now = currentState()
    if (now) render(now)
  })
  return [head, ...shown, moreRow]
}

// A task in To review whose PR waits on the human: it names the PR and selects the assignee, as a
// task row does.
function prRow(task: TaskView): HTMLElement {
  const pr = prNamed(task.reviewWait?.note ?? '')
  const line = el(
    'button',
    {
      class: 'topic-row pr-row',
      'data-pr-task': String(task.number),
      'data-assignee': task.assignee ?? '',
      title: task.title,
    },
    task.star ? el('span', { class: 'priority-star' }, '★') : null,
    el(
      'span',
      { class: 'topic-title' },
      [
        pr ? t('orch.pr', { pr }) : t('orch.prNone'),
        task.reviewWait?.on === 'pr-merge' ? t('orch.prMerge') : t('orch.prApprove'),
      ].join(' · '),
    ),
    el('span', { class: 'pr-assignee dim' }, task.assigneeName),
  )
  line.addEventListener('click', () => {
    if (task.assignee !== null) void act({ type: 'selectSessionTab', session: task.assignee })
  })
  return el('div', { class: 'topic' }, line)
}

function topicRow(topic: TopicView): HTMLElement {
  const open = unfoldedTopics.has(topic.number)
  const line = el(
    'button',
    {
      class: `topic-row${open ? ' open' : ''}`,
      'data-topic': String(topic.number),
      'aria-expanded': String(open),
      title: topic.title,
    },
    topic.star ? el('span', { class: 'priority-star' }, '★') : null,
    el('span', { class: 'topic-number dim' }, String(topic.number)),
    el('span', { class: 'topic-title' }, topic.title),
    topic.status === 'discussing'
      ? el('span', { class: 'topic-current', title: t('orch.discussing') })
      : null,
    topic.blocking ? el('span', { class: 'topic-blocking', title: t('orch.blocking') }) : null,
  )
  const node = el('div', { class: 'topic' }, line)
  if (open)
    node.append(
      el(
        'div',
        { class: 'topic-detail' },
        topic.context ? el('div', { class: 'topic-context' }, topic.context) : null,
        el(
          'div',
          { class: 'topic-meta dim' },
          t('orch.topicMeta', {
            from: topic.from,
            status: topic.status === 'discussing' ? t('orch.discussing') : t('orch.open'),
          }),
          topic.blocking ? ` · ${t('orch.blocking')}` : '',
        ),
      ),
    )
  line.addEventListener('click', () => {
    if (open) unfoldedTopics.delete(topic.number)
    else {
      unfoldedTopics.add(topic.number)
      void act({ type: 'seeTopic', number: topic.number })
    }
    const s = currentState()
    if (s) render(s)
  })
  line.addEventListener('dblclick', () => void act({ type: 'discussTopic', number: topic.number }))
  return node
}
