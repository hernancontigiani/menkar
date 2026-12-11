import { homedir } from 'node:os'
import { join } from 'node:path'
import { flavorFacts } from './flavor.ts'

export interface AppDirs {
  readonly config: string
  readonly cache: string
  readonly data: string
}

let programs: string | undefined

// The folder of main's entry, where the programs and worker threads Menkar builds sit beside it:
// the main process hands it over at startup. A module bundled into a shared chunk cannot find it
// from its own file, which lands in a folder of its own.
export function useProgramsFolder(dir: string): void {
  programs = dir
}

export function programsFolder(): string {
  if (programs === undefined) throw new Error('the programs folder is set by main at startup')
  return programs
}

function xdg(variable: string, fallback: string): string {
  const value = process.env[variable]
  // The XDG spec says a relative value is invalid and must be ignored.
  const base = value?.startsWith('/') ? value : join(homedir(), fallback)
  return join(base, flavorFacts().dirName)
}

// Where a test on macOS puts the three directories, each under its own name. It is forwarded where
// the XDG names are: an agent that clears its MCP server's environment would lose it.
export const DIRS_ROOT_ENV = 'MENKAR_DIRS_ROOT'

// What an agent that gives a program only a few variables must be told to pass, so that the program
// finds the app's directories.
export const DIRS_ENV: readonly string[] =
  process.platform === 'darwin'
    ? [DIRS_ROOT_ENV]
    : ['XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME']

// From the home alone, not from Electron's app.getPath(): the statusline, the hooks and the MCP
// server run as plain Node and must reach the same folders. No XDG name is read: one exported in the
// user's shell files would reach those programs and not an app opened from the Dock.
function macDirs(): AppDirs {
  const name = flavorFacts().dirName
  const root = process.env[DIRS_ROOT_ENV]
  if (root?.startsWith('/'))
    return {
      config: join(root, 'config', name),
      cache: join(root, 'cache', name),
      data: join(root, 'data', name),
    }
  const library = join(homedir(), 'Library')
  const config = join(library, 'Application Support', name)
  return { config, cache: join(library, 'Caches', name), data: join(config, 'data') }
}

export function appDirs(system: string = process.platform): AppDirs {
  if (system === 'darwin') return macDirs()
  return {
    config: xdg('XDG_CONFIG_HOME', '.config'),
    cache: xdg('XDG_CACHE_HOME', '.cache'),
    data: xdg('XDG_DATA_HOME', '.local/share'),
  }
}

// The topics the orchestrators keep for the human, apart from projects.json: agents write them
// often, and a broken one must never move the projects aside.
export function topicsPath(): string {
  return join(appDirs().config, 'topics.json')
}

// The tasks the orchestrators delegate, apart for the same reason as the topics.
export function tasksPath(): string {
  return join(appDirs().config, 'tasks.json')
}

export function logFile(): string {
  return join(appDirs().cache, 'menkar.log')
}

// Chromium's own data (caches, Crashpad, local storage) is rebuildable, so it lives in the cache and
// the config directory holds only the app's state.
export function electronUserData(): string {
  return join(appDirs().cache, 'electron')
}

// The Menkar folder (decision 1.58): the user's own files, one folder per project, outside every
// repository. Not the app's state, which stays in appDirs(). `setting` is files_root, '' = default.
export function filesRoot(setting: string): string {
  return setting === '' ? join(homedir(), flavorFacts().filesFolder) : setting
}

// The folder a project's files live in, given the name it took under the root.
export function projectFilesFolder(root: string, folderName: string): string {
  return join(root, folderName, 'files')
}

// Beside it, what the project keeps unversioned and must not lose: the human deletes from the
// files folder freely, and its trash timer never looks here.
export function projectPrivateFolder(root: string, folderName: string): string {
  return join(root, folderName, 'private')
}

// The `--settings` file of a project's Claude sessions: the shared one plus the project's files
// folder. Rebuilt before each start, so it lives in the cache.
export function projectSessionSettingsFile(projectId: string): string {
  return join(appDirs().cache, 'claude-settings', `${projectId}.json`)
}

// Menkar's skills plugin: an extra resource beside app.asar when packaged, since `claude` cannot
// read inside the archive; the repository's own folder in development.
export function pluginFolder(app: {
  readonly packaged: boolean
  readonly resourcesPath: string
  readonly appPath: string
}): string {
  return join(app.packaged ? app.resourcesPath : app.appPath, 'plugin')
}

// What the agents own: read only, never written by Menkar except where a user
// action confirms it.
export interface AgentPaths {
  readonly claudeProjects: string
  readonly claudeConfig: string
  // Claude Code's per-process registry: `<pid>.json` for each running claude, read only.
  readonly claudeSessions: string
  // Claude Code's user settings: written only by an integration the user turns on or off.
  readonly claudeSettings: string
  // The user's own skills, listed by "Configure role…" and never written.
  readonly claudeSkills: string
  readonly cursorProjects: string
}

export function agentPaths(): AgentPaths {
  const home = homedir()
  return {
    claudeProjects: join(home, '.claude', 'projects'),
    claudeConfig: join(home, '.claude.json'),
    claudeSessions: join(home, '.claude', 'sessions'),
    claudeSettings: join(home, '.claude', 'settings.json'),
    claudeSkills: join(home, '.claude', 'skills'),
    cursorProjects: join(home, '.cursor', 'projects'),
  }
}
