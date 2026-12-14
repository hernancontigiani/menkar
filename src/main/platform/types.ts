import type { BrowserWindow, MenuItemConstructorOptions, TitleBarOverlay } from 'electron'
import type { AskingWindow } from './fonts'
import type { MenuSettings } from './menu'

export interface Process {
  readonly pid: number
  readonly parent: number
  // The program and its first arguments, the program as it was started. An argument with a space in
  // it may come in pieces.
  readonly argv: readonly string[]
  // When it started, as Claude Code's registry writes it on this system; two processes that shared
  // a pid differ in it. Null when it ended while it was read.
  readonly start: string | null
}

// What a watched folder gives: node's watcher, or one that also has it read again.
export interface FolderWatch {
  close(): void
  on(event: 'error', listener: (error: Error) => void): unknown
  unref(): unknown
}

export interface WatchOptions {
  readonly persistent?: boolean
  // How often the folder is read again on a system whose watches can miss a change.
  readonly rereadMs?: number
  // The caller looks at the folder on a timer of its own, on every system: it needs no other.
  readonly polled?: boolean
}

export type WatchFolder = (
  folder: string,
  options: WatchOptions,
  // `name` is null when which file changed is not known: the whole folder is read then.
  changed: (name: string | null) => void,
) => FolderWatch

export interface TitleBar {
  readonly color: string
  readonly symbolColor: string
  readonly height: number
}

// What differs per operating system, one implementation each. The folders (src/core/paths.ts) and
// the keys (src/core/shortcuts.ts) are apart: code outside main uses them too.
export interface Platform {
  // The processes under `root`, nearest first, at most `levels` down.
  descendants(root: number, levels: number): Promise<readonly Process[]>
  // The start of each of these that still runs, as `descendants` gives it. One that ended, or that
  // cannot be read, is not in it.
  starts(pids: readonly number[]): Promise<ReadonlyMap<number, string>>
  // The files these processes hold open, by their resolved paths.
  openFiles(pids: readonly number[]): Promise<readonly string[]>
  // Hangs up a terminal's shell and its foreground job, then ends what outlives that. `reaping()`
  // (src/main/reap.ts) is true from the call itself.
  hangUp(shell: number): void
  readonly watch: WatchFolder
  // The arguments a pane's shell starts with.
  readonly shellArgs: readonly string[]
  // What a pane's shell is typed so that it runs `command`, a whole line.
  typed(command: string): string
  // The window buttons' look when the window is made, and when its theme or size changes.
  titleBarOverlay(bar: TitleBar): TitleBarOverlay
  recolorTitleBar(window: BrowserWindow, bar: TitleBar): void
  // The application menu; null for none.
  menu(settings: MenuSettings): MenuItemConstructorOptions[] | null
  // The app can be run from a place it does not stay (a Mac's .dmg, Downloads): what names its path
  // in a person's files waits until it is where it stays.
  readonly appMovable: boolean
  // Which system this is, for the rules in core that differ by it (what a close ends).
  readonly system: 'linux' | 'darwin'
  // The sound a blocked and a done session play, and how one is played; `beep` when it cannot be.
  readonly sounds: Readonly<Record<'blocked' | 'done', string>>
  playSound(file: string, beep: () => void): void
  // The installed monospace families, one per line, aliases after commas; `asking` is the window
  // that wants them.
  monospaceFonts(asking: AskingWindow): Promise<string>
}
