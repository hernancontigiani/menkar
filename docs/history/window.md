# History of `docs/window.md`

## A new session joining its project

> Left on 2026-11-09: one New ▾ menu; the advanced new session, Continue last and New chat removed (decision 1.30).
session or a fork) waits until the tab closes, then one last check. An unknown id (Continue last,
Cursor) takes the newest session of that folder modified since the tab started, and gives up after

> Replaced 2026-11-10: Preferences, About and MCP became the Settings window, which has no segmented page switch. It was:
- Preferences, Usage, About and MCP keep the system's frame.
- Every segmented control (Add session's Existing / New, Usage's rows, Preferences' pages) shares

## The frame (2026-11-09)

> Left on 2026-11-10: the header reorganized and the main menu removed (plan 24).
- "Close all" in the content header is a text button (2026-11-09): its ✕ icon read as the window's
  close. Being text among icons it has a resting fill and a 1 px edge, so it reads as a button; the
  icon buttons stay flat. It still closes every tab with no question, and shows with two tabs or
  more.
- "New ▾" is the header's one menu for starting things (decision 1.30, 2026-11-09), a text button in
  Close all's look: New session, Terminal in this tab, Open file…, New window, each showing its
  key. The agent is picked on Add session → New, not per menu item.

## Keys, panes and jumping

> Left on 2026-11-10: the header reorganized and the main menu removed (plan 24).
- **The ⚙ main menu**: Open session file… (a chosen `.jsonl` as a replay), Show hidden sessions (a
  check per window, not saved), Usage, Preferences, About. The last three call
  `openUsage`/`openPreferences`/`openAbout` in main, which log until plan 12 provides their
  windows.

> Replaced 2026-11-10: plan 24 was closed, and its lines name decision 1.34 instead. It was:
- **The header's text buttons** (plan 24, 2026-11-10), each an icon with its word, with a resting
  (plan 24, 2026-11-10).

## The frame (2026-11-09)

> Left on 2026-11-10: replay removed from Menkar (decision 1.33).
    Open file…, Open session file…, New window, each with its key where it has one. The agent is

## Look

> Left on 2026-11-10: the Ubuntu theme was removed (decision 1.40, amending 1.35).
- **Ubuntu** (2026-11-10) is the human's GNOME Terminal on Ubuntu with the desktop's colours:
  Yaru-dark's aubergine `#300a24` and white, with GNOME's own 16-colour palette. It works in both
  styles, and its chrome roles are derived like the others'.

## Look

> Left on 2026-11-10: six themes kept, VS Code Dark the default (decision 1.41).
  the two Catppuccin themes, derived from `bg`/`fg` for the rest (mantle is HSL lightness and
  saturation × 0.85; the surfaces are mixes toward `fg`). It also gives the terminal's palette.
  Classic keeps libadwaita's stock chrome. A test holds all eleven themes against the spec's table
  to ±1 per channel.
- **No "Ubuntu" theme** (decision 1.40, 2026-11-10, amending 1.35): it was removed, and a saved
  `terminal_theme` of "Ubuntu" loads as Default, as any unknown name does. Every pty still says
  `COLORTERM=truecolor` (below).

## The frame (2026-11-09)

> Left on 2026-11-10: six themes kept, VS Code Dark the default (decision 1.41).
  dark accent such as Tango's purple takes the light text).

## Look

> Left on 2026-11-10: one VS Code theme by the scheme, no Default (1.41 as amended), and a Terminal colors setting (1.42).
- Classic with Default leaves the terminal without a theme: Menkar uses black on white in light
  and white on `#1e1e1e` in dark, close to VTE's defaults (decision 1.10).
- **VS Code Dark** (decision 1.39, 2026-11-10) is VS Code 1.105.1's default dark, Dark Modern,
  taken from its MIT theme files. The terminal gets `#181818`, the panel's background, since the
  terminal has none of its own, `#cccccc` text, and the workbench's 16 dark ANSI defaults. In
  Terminal workspace its chrome roles are its own (sidebar, input, border, line-number,
  description and focus colours) rather than derived, and the editor takes its syntax colours
  (below).
  theme.

## The drawer

> Left on 2026-11-10: Ctrl+` also found on the layout's dead-key ` (Spanish, right of P), through the keyboard layout map.
- **`Ctrl+`` ` `` toggles it** for the selected tab (by `event.code`, so it is the key left of `1`
  on any layout); the window action is `{ type: 'toggleDrawer', pane }`, which the New menu can
  call too. The key never reaches a terminal.

## Windows and quitting

> Left on 2026-11-10: Restart now asks about unsaved file edits first, on the Settings window (the human, 2026-11-10).
  the same save and hang-up, then the relaunch.

## Panes and terminals

> Left on 2026-11-10: 1.9 amended, the hang-up also goes to the agent's process group and what outlives it is ended (the human, 2026-11-10).
- **Closing hangs up** (decision 1.9): closing a tab, Stop, closing a window and quitting send
  SIGHUP to the pane's shell. Nothing is typed into a running agent, neither `/exit` nor `exit`.

## Panes and terminals (links)

> Left on 2026-11-11: an address Claude Code breaks over rows becomes one OSC 8 link, every pty given FORCE_HYPERLINK=1 (decision 1.53).
  **Not joined:** an address the program printing it broke with its own newlines, as Claude Code
  does inside an indented `⎿` block with a newline per row. Those rows are separate lines to the
  terminal, so only the first row's piece is a link and would open cut. The rows after it don't
  start with `http`, so they are not links. Nothing guesses where such an address ends.

## Panes and terminals (links, schemes)

> Left on 2026-11-11: Ctrl+click hands a link of any scheme to the system, a file: one opening with its default app (decision 1.59, amending 1.47).
- **Links open with `Ctrl+click`** (2026-11-10), as in GNOME Terminal (`src/renderer/links.ts`).
  Two kinds:
  - An OSC 8 hyperlink, through xterm's `linkHandler`. Without one, xterm would ask with
    `window.confirm`. With `allowNonHttpProtocols: false`, a `file:` or other link is not a link
    at all.
  `Ctrl+Shift+V` to arrive before the paste. A plain click selects. `Ctrl+click` sends `openExternal` (http and https only, checked
  again in main) after `webLink` (`src/core/links.ts`).

## Panes and terminals (links, plain paths)

> Left on 2026-11-11: a plain absolute path printed in a terminal that exists on disk is a link, opened as a file: link (decision 1.64).
- **Links open with `Ctrl+click`** (2026-11-10; any scheme since decision 1.59, 2026-11-11), as
  in GNOME Terminal (`src/renderer/links.ts`). Two kinds:
  Both kinds are underlined on hover, and show the hand only while Ctrl is held (`ctrl-held` on

## The drawer terminal

> Left on 2026-11-12: the orchestrator's tab keeps one drawer per folder picked (decision 1.93, plan 34).
  plain `Terminal` with no command, never in the layout, `projects.json`, Usage or agent state. Its
  id travels on the panes' `pty:*` channels, which fall back to the drawers when no pane has the id.
  `TabView.drawer` carries its id, whether it is shown, and its label, `shell · <folder>`.

> Left on 2026-11-12: an e2e asserts a maximize main asked for through its log (decision 1.98).
  human's check on a real desktop.

## The frame (2026-11-09)

> Left on 2026-11-16: the sidebar starts at 300 px and stops at 270 px; a width saved below it opens at 270 (decision 1.172).
- **The sidebar** starts at 250 px and stops at 180 px; a double click on the divider puts it back
  at 250 and saves that. A width saved before is kept (2026-11-10).

## The start (plan 25, 2026-11-10)

> Left on 2026-11-17: a saved tab keeps the sessions `session_agents` names (plan 39, P0.6).
  first scan ends, so an empty list never reads as "no sessions". When the scan ends, a saved tab
  whose sessions are all gone is dropped, and the shown project's saved tabs start (decision 1.32).

## Panes and terminals

> Left on 2026-11-18: closing a worker's tab sends it to the background (decision 1.176; plan 41).
- **Closing hangs up** (decision 1.9, amended 2026-11-10): closing a tab, Stop, closing a window,

## Panes and terminals (links, file tabs)

> Left on 2026-11-20: a path the editor opens goes to a file tab; Ctrl+Shift+click forces the system's app (decision 1.192).
    with the path as printed; main expands `~/` to the home folder, checks it again and hands it to
    `shell.openPath`, as a `file:` link: the file's default app, a folder in the file manager.
  - **A `file:` link** opens with `shell.openPath` on its decoded path: the file's default app, a
    folder in the file manager. It must name this machine: an empty host, `localhost` or this
    host's name. An escaped `/` or NUL is not a path. The error string `openPath` returns is
    logged. On Linux both `openPath` and `openExternal` go through `xdg-open`; `openPath` was
  `openExternal` when the link parses as a URL (`linkUrl`, `src/core/links.ts`); a bare string is
  no link. Main checks it again and hands it to the system, as GNOME Terminal does (`linkTarget`):
    chosen because it takes a path and returns that error string.

## Panes and terminals

> Left on 2026-12-12: GitHub's Mac did not show the typed line (plan 49, block 3's run).
  **On macOS what is typed is `. '<file>'`** (2026-12-11): the terminal there holds at most 1,024 bytes

> Left on 2026-12-12: a Mac has its menu bar of roles; Linux keeps none.
- **No application menu** (`Menu.setApplicationMenu(null)`): its bar was a third one between the
  frame and the header, and its accelerators (reload, DevTools, close the window, quit) fired over
  the terminal's keys. No key of Menkar's came from it; copy and paste are Chromium's own in fields
  and the editor, and the terminal's `Ctrl+Shift+C` / `Ctrl+Shift+V`.

## Background workers and the peek tab

> Left on 2026-12-22: a project prepared to close stops its workers once it is ready (decision 1.270, plan 52, task 377).
  its task closing, Remove, trash or delete, deleting the project, its window closing, quitting or
  its process exiting end a worker. The first such close ever shows "‹name› keeps running in the

## Windows and quitting

> Left on 2026-12-22: Restart now also ends the preparation of one project (decision 1.270, plan 52, task 377).
  During a preparation to quit it first ends it as the strip's Cancel does.
