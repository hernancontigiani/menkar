import { basename } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell, type WebContents } from 'electron'
import {
  IntegrationError,
  installRetention,
  installStatusline,
  removeRetention,
  removeStatusline,
  retentionInstalled,
  retentionStatus,
  statuslineInstalled,
} from '../core/context/integrations'
import { thresholdsOf } from '../core/context/levels'
import { log } from '../core/log'
import { filesRoot } from '../core/paths'
import {
  LANGUAGE_NAMES,
  monospaceFamilies,
  type PreferenceKey,
  validSetting,
} from '../core/preferences'
import { type Settings, settingsOf, withSetting } from '../core/settings'
import type { InvokeChannel, InvokeChannels, RestartAnswer, RestartUnsaved } from '../shared/ipc'
import { agentItems, placeRefusal, setAgentItem } from './agent-integrations'
import { saveBuffer } from './files'
import { platform } from './platform'
import { statuslineCommand } from './session-settings'
import { sessions } from './sessions'
import { activityView, flowView, usageView } from './usage'
import { rescaleOwnWindows, usageOpener } from './windows'
import * as workspace from './workspace'
import { setUiZoom, uiZoom } from './zoom'

// The only addresses About opens, and only when the user clicks: the app makes no connection of
// its own.
const LINKS: Readonly<Record<string, string>> = {
  website: 'https://github.com/hernancontigiani/menkar',
  issues: 'https://github.com/hernancontigiani/menkar/issues',
}

// The language the app started in: a change shows only after a restart.
let startLanguage = ''

export function setStartLanguage(language: string): void {
  startLanguage = language
}

function handle<C extends InvokeChannel>(
  channel: C,
  handler: (
    request: InvokeChannels[C]['request'],
    sender: WebContents,
  ) => Promise<InvokeChannels[C]['response']>,
): void {
  ipcMain.handle(channel, (event, request: InvokeChannels[C]['request']) =>
    handler(request, event.sender),
  )
}

async function currentSettings(): Promise<Settings> {
  return settingsOf(await sessions.currentState())
}

// Every window takes a changed setting at once: the main windows through their state, Menkar's own
// windows (Preferences, About, Usage) through `settings:changed`.
function announce(settings: Settings): void {
  const previous = uiZoom()
  setUiZoom(settings.ui_scale)
  if (uiZoom() !== previous) rescaleOwnWindows(previous, uiZoom())
  workspace.applyTitleBars()
  workspace.pushWindowStates()
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('settings:changed', settings)
  }
}

let fonts: Promise<string[]> | null = null

// The installed monospace font families, read once a run; none when they cannot be asked.
function monospaceFonts(asking: WebContents): Promise<string[]> {
  fonts ??= platform()
    .monospaceFonts(asking)
    .then(monospaceFamilies, (error: unknown) => {
      log.warn('installed fonts could not be listed', { error })
      return []
    })
  return fonts
}

// Restart now saves and hangs up as quitting does, with no question for the running sessions;
// unsaved file edits are asked about first, in Settings, and saved or discarded as answered. The
// relaunch is registered before the quit starts: asked for once the quit has run to its end, it
// never happens.
async function restart(unsaved: RestartUnsaved): Promise<RestartAnswer> {
  const paths = workspace.unsavedEverywhere()
  if (paths.length > 0 && unsaved === 'save') {
    for (const path of paths) {
      const refusal = await saveBuffer(path)
      if (refusal) return { restarting: false, notSaved: basename(path), refusal }
    }
  } else if (paths.length > 0 && unsaved !== 'discard') {
    return { restarting: false, unsaved: paths.map((p) => basename(p)) }
  }
  await workspace.cancelQuitPrep()
  app.once('will-quit', () => app.relaunch())
  await workspace.quitApp()
  return { restarting: true }
}

async function save(key: PreferenceKey, valid: string | number | boolean): Promise<Settings> {
  await sessions.updateState((state) => {
    const next = withSetting(state, key, valid)
    // An unsaved red can depend on the yellow: the red on screen must not move with this edit.
    const red = settingsOf(state).ring_full
    return key === 'ring_warn' && settingsOf(next).ring_full !== red
      ? withSetting(next, 'ring_full', red)
      : next
  })
  const settings = await currentSettings()
  announce(settings)
  return settings
}

export function registerPreferencesIpc(): void {
  handle('settings:get', async (_request, sender) => ({
    settings: await currentSettings(),
    startLanguage,
    languages: Object.entries(LANGUAGE_NAMES).map(([code, name]) => ({ code, name })),
    fonts: await monospaceFonts(sender),
    version: app.getVersion(),
    filesDefaults: { root: filesRoot(''), incoming: app.getPath('downloads') },
  }))
  handle('settings:set', async ({ key, value }) => {
    const valid = validSetting(key, value)
    if (valid === null) return currentSettings()
    if (key === 'ring_warn' || key === 'ring_full') {
      // The two edges are one setting: a value that breaks the pair is not saved.
      const now = await currentSettings()
      const warn = key === 'ring_warn' ? valid : now.ring_warn
      const full = key === 'ring_full' ? valid : now.ring_full
      const kept = thresholdsOf(warn, full)
      if (kept.warn !== warn || kept.full !== full) return now
    }
    return save(key, valid)
  })
  ipcMain.handle(
    'settings:choose-folder',
    async (event, { key }: InvokeChannels['settings:choose-folder']['request']) => {
      const now = await currentSettings()
      const window = BrowserWindow.fromWebContents(event.sender)
      const options = {
        defaultPath: now[key] || (key === 'files_root' ? filesRoot('') : app.getPath('downloads')),
        properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[],
      }
      const chosen = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options)
      const path = chosen.canceled ? undefined : chosen.filePaths[0]
      const valid = path === undefined ? null : validSetting(key, path)
      return valid === null ? now : save(key, valid)
    },
  )
  handle('app:restart', ({ unsaved }) => restart(unsaved))
  // The opener window's project scopes the figures; a Usage window with no opener has none.
  const openerProject = (sender: Electron.WebContents): string | null => {
    const opener = usageOpener(sender)
    return (opener ? workspace.windowState(opener.webContents)?.shown : null) || null
  }
  ipcMain.handle(
    'usage:view',
    (event, { which, allProjects }: InvokeChannels['usage:view']['request']) =>
      usageView(which, openerProject(event.sender), allProjects),
  )
  ipcMain.handle(
    'usage:activity',
    (event, { which, allProjects }: InvokeChannels['usage:activity']['request']) =>
      activityView(which, openerProject(event.sender), allProjects),
  )
  ipcMain.handle(
    'usage:flow',
    (event, { period, allProjects }: InvokeChannels['usage:flow']['request']) =>
      flowView(period, openerProject(event.sender), allProjects),
  )
  handle('app:open-link', async ({ link }) => {
    const url = LINKS[link]
    if (url) await shell.openExternal(url)
    return undefined
  })
  handle('integrations:statusline', async () => ({ on: await statuslineInstalled() }))
  handle('integrations:set-statusline', async ({ on }) => {
    const refusal = on ? placeRefusal() : null
    if (refusal) return { on: await statuslineInstalled(), error: refusal }
    try {
      if (on) await installStatusline(statuslineCommand())
      else await removeStatusline(statuslineCommand())
      return { on: await statuslineInstalled(), error: null }
    } catch (error) {
      if (!(error instanceof IntegrationError)) throw error
      return { on: await statuslineInstalled(), error: error.message }
    }
  })
  handle('integrations:retention', async () => ({
    on: await retentionInstalled(),
    status: await retentionStatus(),
  }))
  handle('integrations:set-retention', async ({ on }) => {
    try {
      if (on) await installRetention()
      else await removeRetention()
      return { on: await retentionInstalled(), error: null }
    } catch (error) {
      if (!(error instanceof IntegrationError)) throw error
      return { on: await retentionInstalled(), error: error.message }
    }
  })
  handle('integrations:agent-items', agentItems)
  handle('integrations:set-agent-item', ({ agent, key, on }) => setAgentItem(agent, key, on))
}
