import { workCounts } from '../core/orchestration/counts'
import { OUTSIDE_WAITS, type OutsideWait, type TaskState } from '../core/orchestration/taskState'
import type { ProjectInfo } from '../core/projects/info'
import type { DoneView, TaskView, WindowState } from '../shared/workspace'
import { act, sessionState, stateDot } from './app'
import { toggleBoard } from './board'
import { el } from './dom'
import { t } from './i18n'
import { topicsSection } from './orchestration'
import { showMenu } from './ui'

function stateLabel(state: TaskState): string {
  switch (state) {
    case 'queued':
      return t('task.queued')
    case 'in progress':
      return t('task.inProgress')
    case 'waiting':
      return t('task.waiting')
    case 'to review':
      return t('task.toReview')
    case 'done':
      return t('task.done')
    case 'dropped':
      return t('task.dropped')
  }
}

// A worker's name, `<project>-t<N>`, cut in the middle when it does not fit: its task's number
// stays whole however long the project's name (decided 2026-12-16). Null for any other name.
export function workerNameParts(name: string): HTMLElement | null {
  const parts = /^(.+)(-t\d+)$/.exec(name)
  if (!parts) return null
  const head = el('span', { class: 'cut-head' }, parts[1])
  const node = el('span', { class: 'cut-name' }, head, el('span', { class: 'cut-tail' }, parts[2]))
  cutHeads.set(node, parts[1] ?? '')
  // The line it sits in, not the name itself: the name's width follows the text fitted into it.
  queueMicrotask(() => {
    if (node.parentElement) cutLines.observe(node.parentElement)
  })
  return node
}

const cutHeads = new WeakMap<HTMLElement, string>()

// The CSS ellipsis stops at the last whole glyph and leaves the rest of the box blank before the
// task's number; the head is given the longest prefix and "…" that fits instead, so its box ends
// where its text does.
const cutLines = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const line = entry.target as HTMLElement
    const node = line.querySelector<HTMLElement>(':scope > .cut-name')
    const full = node ? cutHeads.get(node) : undefined
    if (!line.isConnected || !node || full === undefined) {
      cutLines.unobserve(line)
      continue
    }
    fitHead(node.firstElementChild as HTMLElement, full)
  }
})

function fitHead(head: HTMLElement, full: string): void {
  const fits = () => head.scrollWidth <= head.clientWidth
  head.textContent = full
  if (fits()) return
  let low = 0
  let high = full.length - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    head.textContent = `${full.slice(0, mid)}…`
    if (fits()) low = mid
    else high = mid - 1
  }
  head.textContent = `${full.slice(0, low)}…`
}

// The top of the sidebar in the mode (decision 1.177), fixed above the rows: the three count
// tiles, then what waits on the human.
export function modeTop(s: WindowState, project: ProjectInfo): HTMLElement[] {
  const counts = workCounts(s.topics, s.tasks.open)
  return [
    el(
      'div',
      { class: 'work-tiles' },
      tile(counts.forYou, t('work.tileTopics'), 'topics'),
      tile(counts.working, t('work.tileWorking'), 'working'),
      tile(counts.waiting, t('work.tileWaiting'), 'waiting'),
    ),
    ...topicsSection(s, project.topicsCollapsed),
  ]
}

function tile(n: number, label: string, kind: string): HTMLElement {
  return el(
    'div',
    { class: `work-tile ${kind}`, 'data-tile': kind },
    el('span', { class: 'tile-n' }, String(n)),
    el('span', { class: 'tile-label dim' }, label),
  )
}

// A worker rarely reports its last step before the task is closed, so a done task is shown
// complete; a dropped one keeps the step it stopped at.
function shownStep(task: TaskView): { step: number; complete: boolean } {
  return task.state === 'done'
    ? { step: task.steps.length, complete: true }
    : { step: task.step, complete: false }
}

export function stepSegments(task: TaskView): HTMLElement {
  const { step, complete } = shownStep(task)
  return el(
    'span',
    { class: 'step-segments', 'aria-hidden': 'true' },
    ...task.steps.map((_, i) =>
      el('span', {
        class: `segment${complete || i + 1 < step ? ' done' : i + 1 === step ? ' current' : ''}`,
      }),
    ),
  )
}

// "3/5", or the state when the task has no steps yet.
export function progressText(task: TaskView): string {
  return task.steps.length > 0 && task.state !== 'queued'
    ? t('work.steps', { step: shownStep(task).step, steps: task.steps.length })
    : stateLabel(task.state)
}

export function star(task: TaskView): HTMLElement | null {
  return task.star ? el('span', { class: 'priority-star' }, '★') : null
}

export function taskMenu(node: HTMLElement, task: TaskView): void {
  node.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    showMenu(
      [
        {
          label: task.star ? t('work.unstar') : t('work.star'),
          run: () => void act({ type: 'setTaskStar', number: task.number, on: !task.star }),
        },
      ],
      { x: event.clientX, y: event.clientY },
    )
  })
}

function outsideLabel(kind: OutsideWait): string {
  switch (kind) {
    case 'build':
      return t('task.waitsOnBuild')
    case 'ci':
      return t('task.waitsOnCi')
    case 'release':
      return t('task.waitsOnRelease')
    case 'pr-approval':
      return t('task.waitsOnPrApproval')
    case 'pr-merge':
      return t('task.waitsOnPrMerge')
    case 'other':
      return t('task.waitsOnOther')
  }
}

// What a waiting task waits on, or one in To review when not on the orchestrator (decision 1.164).
export function waitsOn(task: TaskView): string {
  if (task.state === 'waiting') {
    const kind = OUTSIDE_WAITS.find((x) => x === task.waitingOn)
    const on = kind ? outsideLabel(kind) : (task.waitingOn ?? '')
    return [on, task.waitingNote].filter(Boolean).join(' ')
  }
  const wait = task.state === 'to review' ? task.reviewWait : undefined
  const label = !wait
    ? ''
    : wait.on === 'human'
      ? t('task.waitsOnHuman')
      : wait.on === 'pr-approval'
        ? t('task.waitsOnPrApproval')
        : wait.on === 'pr-merge'
          ? t('task.waitsOnPrMerge')
          : ''
  return label ? [label, wait?.note].filter(Boolean).join(' ') : ''
}

function foldHeading(
  text: string,
  folded: boolean,
  labels: { readonly expand: string; readonly collapse: string },
  section: string,
  toggle: () => void,
): HTMLElement {
  const node = el(
    'button',
    {
      class: `topics-toggle dim${folded ? ' collapsed' : ''}`,
      'aria-expanded': String(!folded),
      'aria-label': folded ? labels.expand : labels.collapse,
      'data-section': section,
    },
    text,
  )
  node.addEventListener('click', toggle)
  return el('div', { class: `topics-heading${folded ? ' collapsed' : ''}` }, node)
}

export function doneSection(done: readonly DoneView[], open: boolean): HTMLElement[] {
  const head = foldHeading(
    t('work.doneToday', { n: done.length }),
    !open,
    { expand: t('work.doneExpand'), collapse: t('work.doneCollapse') },
    'done',
    () => void act({ type: 'setDoneTodayOpen', open: !open }),
  )
  if (!open) return [head]
  return [
    head,
    ...done.map((x) =>
      el(
        'div',
        { class: 'done-row', 'data-done': `${x.kind}-${x.number}`, title: x.title },
        el('span', { class: 'done-check' }, '✓'),
        el('span', { class: 'done-title' }, x.title),
        el(
          'span',
          { class: 'done-kind dim' },
          x.kind === 'topic'
            ? t('work.doneTopic', { n: x.number })
            : t('work.doneTask', { n: x.number }),
        ),
      ),
    ),
  ]
}

// Under a session's name in the sidebar (decision 1.116): its current task and step.
export function teamTaskLine(task: TaskView | undefined): HTMLElement | null {
  if (!task) return null
  return el(
    'div',
    { class: `team-task dim${task.state === 'waiting' ? ' waiting' : ''}` },
    el('span', { class: 'team-task-title' }, task.title),
    el('span', { class: 'team-task-step' }, ` · ${progressText(task)}`),
  )
}

// Under a topic session's name, where a task shows: the topic it was started for.
export function teamTopicLine(
  topic: number | undefined,
  title: string | undefined,
): HTMLElement | null {
  if (topic === undefined) return null
  const text = t('orch.topicSessionLine', { n: topic, title: title ?? '' })
  return el(
    'div',
    { class: 'team-task team-topic dim', title: text },
    el('span', { class: 'team-task-title' }, text),
  )
}

// Per window, not saved: the Board's "Done before" unfolded.
let doneBeforeOpen = false

// The Board's columns (decisions 1.112, 1.116, 1.126): every topic and task of the project by
// state; read only. A column's cards scroll under its fixed heading.
export function boardElement(s: WindowState, rerender: () => void): HTMLElement {
  const by = (state: TaskState) => s.tasks.open.filter((x) => x.state === state)
  const column = (key: string, title: string, cards: HTMLElement[], extra: HTMLElement[] = []) =>
    el(
      'section',
      { class: 'board-column', 'data-column': key },
      el(
        'div',
        { class: 'board-heading' },
        el('span', {}, title),
        el('span', { class: 'dim' }, String(cards.length)),
      ),
      el(
        'div',
        { class: 'board-cards' },
        ...(cards.length === 0 && extra.length === 0
          ? [el('div', { class: 'board-empty dim' }, t('board.empty'))]
          : cards),
        ...extra,
      ),
    )
  const before = s.tasks.closedBefore
  const foldBefore = el(
    'button',
    {
      class: `board-before topics-toggle dim${doneBeforeOpen ? '' : ' collapsed'}`,
      'aria-expanded': String(doneBeforeOpen),
    },
    t('board.doneBefore', { n: before.length }),
  )
  foldBefore.addEventListener('click', () => {
    doneBeforeOpen = !doneBeforeOpen
    rerender()
  })
  return el(
    'div',
    { class: 'board' },
    column(
      'topics',
      t('board.topics'),
      s.topics.map((x) =>
        el(
          'div',
          {
            class: `board-card topic-card${x.blocking ? ' blocking' : ''}`,
            'data-topic': String(x.number),
          },
          el(
            'div',
            { class: 'card-title', title: x.title },
            x.star ? el('span', { class: 'priority-star' }, '★') : null,
            el('span', { class: 'dim' }, `${x.number} `),
            x.title,
          ),
          el('div', { class: 'card-meta dim' }, x.from),
        ),
      ),
    ),
    column('queued', t('board.queued'), by('queued').map(taskCard)),
    column('in-progress', t('board.inProgress'), by('in progress').map(taskCard)),
    column('waiting', t('board.waiting'), by('waiting').map(taskCard)),
    column('to-review', t('board.toReview'), by('to review').map(taskCard)),
    column(
      'done',
      t('board.done'),
      s.tasks.closedToday.map(taskCard),
      before.length > 0 ? [foldBefore, ...(doneBeforeOpen ? before.map(taskCard) : [])] : [],
    ),
  )
}

export function taskCard(task: TaskView): HTMLElement {
  const on = waitsOn(task)
  const note = on ? t('work.waitingOn', { on }) : ''
  const node = el(
    'button',
    {
      class: `board-card task-card${task.state === 'waiting' ? ' waiting' : ''}${task.state === 'dropped' ? ' dropped' : ''}`,
      'data-task': String(task.number),
    },
    el(
      'div',
      { class: 'card-title', title: task.title },
      star(task),
      el('span', { class: 'dim' }, `${task.number} `),
      task.title,
    ),
    el(
      'div',
      { class: 'card-meta' },
      task.assignee === null ? null : stateDot(sessionState(task.assignee)),
      el(
        'span',
        { class: 'card-assignee' },
        workerNameParts(assigneeText(task)) ?? assigneeText(task),
      ),
      el('span', { class: 'card-progress dim' }, progressText(task)),
    ),
    task.steps.length > 0 && task.state !== 'queued' ? stepSegments(task) : null,
    task.note || note
      ? el('div', { class: 'card-note dim' }, [note, task.note].filter(Boolean).join(' · '))
      : null,
  )
  node.addEventListener('click', () => {
    if (task.assignee !== null) void act({ type: 'selectSessionTab', session: task.assignee })
  })
  taskMenu(node, task)
  return node
}

// Right of the header's Orchestration switch, only while the mode is on; pressed while the Board
// is open.
export function boardButton(): HTMLElement {
  const node = el(
    'button',
    {
      id: 'board-button',
      class: 'header-text hidden',
      title: t('board.tooltip'),
      'aria-pressed': 'false',
    },
    t('board.button'),
  )
  node.addEventListener('click', () => toggleBoard())
  return node
}

export function syncBoardButton(project: ProjectInfo | undefined): void {
  const node = document.getElementById('board-button')
  node?.classList.toggle('hidden', project?.orchestration.on !== true)
  node?.setAttribute('aria-pressed', String(project?.board.open === true))
}

const assigneeText = (task: TaskView): string =>
  task.assignee === null ? t('work.unassigned') : task.assigneeName
