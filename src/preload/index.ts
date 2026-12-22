import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron'
import type {
  EventChannel,
  EventChannels,
  MenkarApi,
  SendChannel,
  SendChannels,
} from '../shared/ipc'

function send<C extends SendChannel>(channel: C, payload: SendChannels[C]): void {
  ipcRenderer.send(channel, payload)
}

function subscribe<C extends EventChannel>(
  channel: C,
  listener: (payload: EventChannels[C]) => void,
): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: EventChannels[C]) => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => ipcRenderer.off(channel, wrapped)
}

const api: MenkarApi = {
  system: process.platform === 'darwin' ? 'mac' : 'linux',
  i18n: {
    catalog: () => ipcRenderer.invoke('i18n:catalog'),
  },
  projects: {
    get: () => ipcRenderer.invoke('projects:get'),
    roleSkills: (session) => ipcRenderer.invoke('skills:list', { session }),
  },
  sessions: {
    list: () => ipcRenderer.invoke('sessions:list'),
    setHidden: (ids, hidden) => ipcRenderer.invoke('sessions:set-hidden', { ids, hidden }),
    onChanged: (listener) => subscribe('sessions:changed', listener),
  },
  window: {
    state: () => ipcRenderer.invoke('window:state'),
    act: (action) => ipcRenderer.invoke('window:action', action),
    onState: (listener) => subscribe('window:state', listener),
    onConfirmClose: (listener) => subscribe('window:confirm-close', listener),
    onConfirmUnsaved: (listener) => subscribe('window:confirm-unsaved', listener),
    onConfirmQuitUnsaved: (listener) => subscribe('window:confirm-quit-unsaved', listener),
  },
  files: {
    onUpdate: (listener) => subscribe('file:update', listener),
    onWhichWindow: (listener) => subscribe('files:which-window', listener),
    onRefused: (listener) => subscribe('files:refused', listener),
  },
  panes: {
    attach: (pane) => ipcRenderer.invoke('pty:attach', { pane }),
    input: (pane, data) => send('pty:input', { pane, data }),
    typed: (pane, data) => send('pty:typed', { pane, data }),
    resize: (pane, cols, rows) => send('pty:resize', { pane, cols, rows }),
    reveal: (paneId) => send('panes:reveal', { paneId }),
    pathsExist: (paths) => ipcRenderer.invoke('terminal:paths-exist', { paths }),
    onData: (listener) => subscribe('pty:data', listener),
  },
  activity: {
    present: () => send('activity:present', {}),
  },
  agentState: {
    onChanged: (listener) => subscribe('agentState:changed', listener),
    onToast: (listener) => subscribe('agentState:toast', listener),
    onTopicToast: (listener) => subscribe('topics:toast', listener),
    onPreparedToast: (listener) => subscribe('prepared:toast', listener),
    onTopicUnfold: (listener) => subscribe('topics:unfold', listener),
  },
  context: {
    onReading: (listener) => subscribe('context:reading', listener),
  },
  preferences: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (key, value) => ipcRenderer.invoke('settings:set', { key, value }),
    chooseFolder: (key) => ipcRenderer.invoke('settings:choose-folder', { key }),
    restart: (unsaved = 'ask') => ipcRenderer.invoke('app:restart', { unsaved }),
    openLink: (link) => ipcRenderer.invoke('app:open-link', { link }),
    onSettings: (listener) => subscribe('settings:changed', listener),
    statusline: () => ipcRenderer.invoke('integrations:statusline'),
    setStatusline: (on) => ipcRenderer.invoke('integrations:set-statusline', { on }),
    retention: () => ipcRenderer.invoke('integrations:retention'),
    setRetention: (on) => ipcRenderer.invoke('integrations:set-retention', { on }),
    agentItems: () => ipcRenderer.invoke('integrations:agent-items'),
    setAgentItem: (agent, key, on) =>
      ipcRenderer.invoke('integrations:set-agent-item', { agent, key, on }),
    onSection: (listener) => subscribe('settings:section', listener),
  },
  agents: {
    versions: () => ipcRenderer.invoke('agents:versions'),
    hideVersion: (agent) => ipcRenderer.invoke('agents:hide-version', { agent }),
    onVersions: (listener) => subscribe('agents:versions', listener),
  },
  chat: {
    agents: () => ipcRenderer.invoke('chat:agents'),
    info: (chatId) => ipcRenderer.invoke('chat:info', { chatId }),
    send: (chatId, text) => ipcRenderer.invoke('chat:send', { chatId, text }),
    reply: (chatId, reply, declined) =>
      ipcRenderer.invoke('chat:reply', { chatId, reply, declined }),
    stop: (chatId) => ipcRenderer.invoke('chat:stop', { chatId }),
    onEvent: (listener) => subscribe('chat:event', listener),
    mcpSections: () => ipcRenderer.invoke('mcp:sections'),
  },
  usage: {
    view: (which, allProjects) => ipcRenderer.invoke('usage:view', { which, allProjects }),
    activity: (which, allProjects) => ipcRenderer.invoke('usage:activity', { which, allProjects }),
    flow: (period, allProjects) => ipcRenderer.invoke('usage:flow', { period, allProjects }),
  },
  classifier: {
    status: () => ipcRenderer.invoke('classifier:status'),
    set: (on) => ipcRenderer.invoke('classifier:set', { on }),
    estimate: (day) => ipcRenderer.invoke('classifier:estimate', { day }),
    classifyEarlier: (day) => ipcRenderer.invoke('classifier:classify-earlier', { day }),
    stop: () => ipcRenderer.invoke('classifier:stop'),
  },
}

contextBridge.exposeInMainWorld('menkar', api)
