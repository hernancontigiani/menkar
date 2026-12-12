import { spawn, spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join, resolve as resolvePath } from 'node:path'
import { app, type IpcMainEvent, type IpcMainInvokeEvent, ipcMain, Menu } from 'electron'
import { terminalPathExists } from '../core/files/exists'
import { catalog, chooseLanguage, setLanguage, t } from '../core/i18n'
import { asksVersion, cliArguments, DETACHED, shouldDetach } from '../core/launch'
import { addSink, log, openFileSink } from '../core/log'
import { LOGIN_ENV_WAIT_MS, takesLoginEnvironment, withLoginEnvironment } from '../core/loginenv'
import { electronUserData, logFile, useProgramsFolder } from '../core/paths'
import { settingsOf } from '../core/settings'
import { loadState } from '../core/state'
import type { InvokeChannel, InvokeChannels, SendChannel, SendChannels } from '../shared/ipc'
import { importActivity, recordPresent, startActivity, writeQuit } from './activity'
import { setAppPlaced } from './agent-integrations'
import { startAgentVersions } from './agent-versions'
import { startAgentState } from './agentstate'
import { closeAllChats, registerChatIpc } from './chat'
import { classifyAfterUsagePass, registerClassifierIpc } from './classifier'
import { closing } from './closing'
import { startContextReadings } from './context'
import { startControl, stopControl } from './control'
import { readLoginEnvironment } from './loginenv'
import { watchPaneStarts } from './pane-starts'
import { platform } from './platform'
import { registerPreferencesIpc, setStartLanguage } from './preferences'
import { projectsSnapshot, startProjects } from './projects'
import { allReaped, reaping } from './reap'
import { broadcastSessions, sessions, sessionsForWindows } from './sessions'
import { startPhase } from './startup'
import { currentTasks, startTasks } from './tasks'
import { userShell } from './terminal'
import { startTopics } from './topics'
import { currentMemberships, startUsagePasses } from './usage'
import { openSettings } from './windows'
import {
  controlHandlers,
  deliverFiles,
  followPaneStart,
  noticeActivity,
  openFirstWindowIfNone,
  paneBuffer,
  paneInput,
  paneResize,
  paneTyped,
  quitAgentServers,
  revealPane,
  roleSkills,
  runAction,
  startWorkspace,
  windowState,
} from './workspace'
import { setUiZoom } from './zoom'

// This file is main's entry, never a shared chunk: its folder is where the built programs are.
useProgramsFolder(import.meta.dirname)

const LOG_FILE_MAX_BYTES = 1024 * 1024
// A terminal row is at most a few hundred columns: more paths than this in one ask is not a row.
const MAX_PATHS_ASKED = 64

function handle<C extends InvokeChannel>(
  channel: C,
  handler: (
    event: IpcMainInvokeEvent,
    request: InvokeChannels[C]['request'],
  ) => Promise<InvokeChannels[C]['response']> | InvokeChannels[C]['response'],
): void {
  ipcMain.handle(channel, handler)
}

function on<C extends SendChannel>(
  channel: C,
  listener: (event: IpcMainEvent, payload: SendChannels[C]) => void,
): void {
  ipcMain.on(channel, listener)
}

handle('window:state', (event) => windowState(event.sender) ?? null)
handle('window:action', (event, action) => runAction(event.sender, action))
handle('pty:attach', (_event, { pane }) => paneBuffer(pane))
handle('terminal:paths-exist', (_event, { paths }) => {
  const home = homedir()
  return Promise.all(
    paths
      .slice(0, MAX_PATHS_ASKED)
      .map(async (path) => (await terminalPathExists(path, home)) !== null),
  )
})
on('pty:input', (_event, { pane, data }) => paneInput(pane, data))
on('pty:typed', (_event, { pane, data }) => paneTyped(pane, data))
on('pty:resize', (_event, { pane, cols, rows }) => paneResize(pane, cols, rows))
on('panes:reveal', (_event, { paneId }) => revealPane(paneId))
on('activity:present', (event) => {
  noticeActivity()
  recordPresent(() => windowState(event.sender)?.shown)
})

let language = chooseLanguage(undefined, [])

handle('i18n:catalog', () => ({ language, messages: catalog(language) }))
handle('sessions:list', () => sessionsForWindows())
handle('sessions:set-hidden', async (_event, { ids, hidden }) => {
  await sessions.setHidden(ids, hidden)
  return undefined
})
handle('projects:get', () => projectsSnapshot())
handle('skills:list', (_event, { session }) => roleSkills(session))

// Before `ready`: Chromium opens its profile at startup.
app.setPath('userData', electronUserData())

async function start(): Promise<void> {
  // Read while Electron gets ready, and in place before anything looks for an agent.
  const login = takesLoginEnvironment({
    platform: process.platform,
    stdoutIsTTY: process.stdout.isTTY === true,
    env: process.env,
  })
    ? readLoginEnvironment(userShell(), LOGIN_ENV_WAIT_MS)
    : null
  await app.whenReady()
  startPhase('app ready')
  if (login) {
    Object.assign(process.env, withLoginEnvironment(process.env, await login))
    startPhase('login shell’s environment')
  }
  // The language setting is read once, before any window opens; a change waits for a restart.
  const startSettings = settingsOf(await loadState())
  setUiZoom(startSettings.ui_scale)
  const chosen = startSettings.language
  language = chooseLanguage(chosen || undefined, app.getPreferredSystemLanguages())
  setStartLanguage(chosen)
  setLanguage(language)
  const menu = platform().menu({ label: t('menu.settings'), open: () => openSettings() })
  Menu.setApplicationMenu(menu ? Menu.buildFromTemplate(menu) : null)
  // A packaged app alone: one run from the repository's own Electron stays where it is.
  if (platform().appMovable && app.isPackaged) setAppPlaced(() => app.isInApplicationsFolder())
  startPhase('state read')
  try {
    const file = await openFileSink(logFile(), LOG_FILE_MAX_BYTES)
    addSink(file.sink)
    app.on('will-quit', () => void file.close())
  } catch (error) {
    log.error('log file could not be opened; logging to stderr only', { path: logFile(), error })
  }
  startPhase('log opened')
  await startProjects()
  await startTopics()
  await startTasks()
  startPhase('projects read and import')
  broadcastSessions()
  void sessions
    .start()
    .catch((error: unknown) => log.error('the first sessions scan failed', { error }))
  app.on('will-quit', () => sessions.stop())
  registerClassifierIpc()
  registerPreferencesIpc()
  registerChatIpc()
  startAgentVersions()
  app.on('will-quit', () => closeAllChats())
  // The activity journal goes into the history after each pass, on start and hourly, never beside
  // one: both open the history, and the first open after an upgrade migrates it.
  const usage = startUsagePasses(currentMemberships, async () => {
    await importActivity()
    await classifyAfterUsagePass()
  })
  app.on('will-quit', () => usage.stop())
  // Agent state and context (plan 09): the panes' states and the statusline's readings.
  const stopAgentState = startAgentState()
  const stopActivity = startActivity(currentTasks())
  const stopContext = startContextReadings()
  const stopPaneStarts = watchPaneStarts(followPaneStart)
  app.on('will-quit', () => {
    stopAgentState()
    writeQuit()
    stopActivity()
    stopContext()
    stopPaneStarts()
  })
  startPhase('services started')
  await startWorkspace()
  app.on('will-quit', () => void quitAgentServers())
  // Menkar's MCP server talks to this process through files once the window state exists.
  await startControl(controlHandlers).catch((error: unknown) =>
    log.error('Menkar’s MCP tools could not start', { error }),
  )
  app.on('will-quit', () => void stopControl())
  openFirstWindowIfNone()
  startPhase('windows created')
}

// From a terminal, the app runs as a copy of this process in a session of its own, with no tie to
// the terminal (closing it sends that copy no SIGHUP), and the command returns at once.
function startedDetached(): boolean {
  const context = {
    argv: process.argv,
    packaged: app.isPackaged,
    stdoutIsTTY: process.stdout.isTTY === true,
    env: process.env,
    platform: process.platform,
  }
  if (!shouldDetach(context)) return false
  try {
    spawn(process.execPath, [DETACHED, ...process.argv.slice(1)], {
      detached: true,
      stdio: 'ignore',
    }).unref()
    return true
  } catch (error) {
    log.warn('could not leave the terminal; running in it', { error })
    return false
  }
}

const command = cliArguments(process.argv, app.isPackaged)
// `menkar open <file>…`: relative paths are made absolute here, in the caller's folder, before
// they travel to the running app.
const openFiles =
  command[0] === 'open' ? command.slice(1).map((file) => resolvePath(process.cwd(), file)) : []

// A command that prints and ends runs as a copy of this binary in Node's mode, writing straight
// to the caller's streams: Chromium's platform start needs a display and, without one (ssh, cron,
// a service), ends the process while its output is still draining. The call is synchronous, so
// this process never gets as far as that start, and it ends with the copy's code; a copy that did
// not run or was killed is a failure, never a 0.
function runAsNode(args: readonly string[]): never {
  const ran = spawnSync(process.execPath, [join(import.meta.dirname, 'cli.js'), ...args], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'inherit',
  })
  if (ran.error) log.error('the command could not run', { error: ran.error })
  process.exit(ran.status ?? 1)
}

if (asksVersion(process.argv, app.isPackaged)) runAsNode(['--version'])
else if (startedDetached()) app.exit(0)
else if (command[0] === 'usage') runAsNode(command)
else if (command[0] === 'open' && openFiles.length === 0) runAsNode(['open'])
else if (!app.requestSingleInstanceLock({ files: openFiles })) {
  // Another Menkar runs: it got the files (or comes forward); this one ends.
  app.exit(0)
} else {
  app.on('second-instance', (_event, _argv, _cwd, data) => {
    const files = (data as { files?: unknown } | null)?.files
    deliverFiles(
      Array.isArray(files) ? files.filter((f): f is string => typeof f === 'string') : [],
    )
  })
  void start().then(() => {
    if (openFiles.length > 0) deliverFiles(openFiles)
  })
}

// The quit waits for every hung-up pty's session to be empty (at most the reaper's two graces),
// so an agent that outlives its hang-up is ended while the app can still end it.
app.on('before-quit', (event) => {
  closing.quitAsked()
  if (!reaping()) return
  event.preventDefault()
  void allReaped().then(() => app.quit())
})

app.on('window-all-closed', () => {
  if (closing.quitsWithLastWindow(process.platform)) app.quit()
})

app.on('activate', () => openFirstWindowIfNone())
