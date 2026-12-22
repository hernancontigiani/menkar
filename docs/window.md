# The window — look, project view, tabs with live sessions, several windows

How the main window is built and why that way. The behaviour it follows is in `docs/spec/`
(`look.md`, `projects.md`, `terminal.md`, the session rows of `sessions.md`); decisions 1.9–1.12 in
`plans/00-STATUS.md` override the spec where they differ.

## Who owns what

- **`src/main/workspace.ts` is the one owner of the live state**: the projects in memory, the
  layout of every window (`src/core/projects/layout.ts`), each pane's pty, and the transient tabs'
  titles. Every window gets the same shape, `WindowState` (`src/shared/workspace.ts`), pushed
  after every change. A window asks for anything through one typed channel, `window:action`, with
  an `Action` union; refusals come back as `t()` keys.
- **The renderer draws, and keeps nothing else.** The sidebar, header and tab strip are redrawn
  from each `WindowState`. Only the xterm.js instances persist, keyed by pane id
  (`src/renderer/terminals.ts`), and they move between tab bodies as the layout changes.
- **`state.json` has one writer in memory**, the sessions service (`updateState`). Names, hidden
  sessions, the sidebar width and the remembered folder all go through it, so two writers never
  save from different copies.

- **What differs per operating system lives in `src/main/platform/`** (plan 49, 2026-12-11): one
  interface, `Platform`, with `linux.ts` and `darwin.ts`, chosen once. It covers the processes under
  a pane's shell, the files they hold open, the hang-up, a folder's watch and the window buttons'
  look. Shared code asks `platform()` and never reads `process.platform`; `check-code-rules.mjs`
  holds it. The app's folders are apart, in `src/core/paths.ts`, because the programs the agents run
  need them too: on macOS `~/Library/Application Support/menkar` (its `data/` inside) and
  `~/Library/Caches/menkar`, from the home alone, with no XDG name read.

A renderer module that imports `./app` back (`sessionmenus.ts`, `orchestration.ts`) must not call
app's functions while it loads: app's own module state (its render listeners) does not exist yet.
It registers what it needs from a function app calls, such as `buildFrame` (2026-11-12).

## Look

- `src/core/theme.ts` resolves the look from `ui_style`, `terminal_theme` and `color_scheme` plus
  the system's dark preference. In Terminal workspace it gives the eight chrome roles: exact for
  the two Catppuccin themes and VS Code's two palettes, derived from `bg`/`fg` for the Solarized
  pair (mantle is HSL lightness and saturation × 0.85; the surfaces are mixes toward `fg`). It also
  gives the terminals' palette (below). Classic keeps libadwaita's stock chrome. A test holds the
  four spec themes against the spec's table to ±1 per channel.
- **Five themes, VS Code by default** (decision 1.41 as amended, 2026-11-10): VS Code, Catppuccin
  Mocha, Catppuccin Latte, Solarized Dark and Solarized Light. "VS Code" follows the scheme, Dark
  Modern when it resolves dark and Light Modern when light; the others are one palette each. A
  first start chooses VS Code, and a saved theme the app no longer has ("Default", "VS Code Dark",
  the seven removed, "Ubuntu", anything unknown) reads as VS Code (`knownTheme`).
- **Terminal colors** (decision 1.42, 2026-11-10), an Appearance dropdown saved as
  `terminal_colors`: whose colours every terminal takes (agents, shells, the drawer), in both
  styles, live; the theme still paints the rest of the window and the editor.
  - **Ubuntu terminal**, the default: GNOME Terminal on Ubuntu with Yaru-dark's colours, `#300a24`,
    white and GNOME's 16-colour palette, the same in either scheme (`UBUNTU_TERMINAL`).
  - **Neutral (VTE)**: no palette (`look.terminal` null); the terminal draws black on white in
    light and white on `#1e1e1e` in dark, close to VTE's defaults (decision 1.10).
  - **Same as theme**: the chosen theme's terminal palette.
  - A saved value that is not one of the three reads as Ubuntu terminal.
- `src/renderer/look.ts` writes the roles as CSS custom properties on `<html>`, with a `tui` or
  `classic` class. `style.css` uses only those variables, so a theme or scheme change (including
  the desktop flipping light/dark) re-colors the open window at once.
- The empty states show Menkar's star (decision 1.12), inlined with `fill="currentColor"`.
- **No "Ubuntu" theme** (decision 1.40, 2026-11-10, amending 1.35): it was removed; a saved one
  reads as the fallback theme (above). Every pty still says `COLORTERM=truecolor` (below).
- **VS Code** (decisions 1.39 and 1.41, 2026-11-10) is VS Code 1.105.1's default themes, Dark
  Modern and Light Modern, taken from its MIT theme files. Its terminal palettes are the panel's
  background (`#181818`, `#f8f8f8`), since the terminal has none of its own, its text colour, and
  the workbench's 16 dark or light ANSI defaults. In Terminal workspace its chrome roles are its own
  (sidebar, border, input border, line-number, inactive text and focus colours) rather than
  derived, and the editor takes its syntax colours in both schemes (below).
- **Every pty says `COLORTERM=truecolor`** (2026-11-10). xterm.js draws 24-bit colour, but a
  Menkar started from the desktop has no `COLORTERM` of its own to pass on. Without it Claude
  Code drops to 256 colours (Node's colour depth reads `TERM=xterm-256color` as 8 bits) instead
  of painting its own RGB theme. That theme is what a reply's colours are: white text, `#b1b9f9`
  inline code, `#999999` greys. Only the background and the 16-colour palette come from Menkar's
  terminal colours.

## Panes and terminals

- **One pty per pane** (`src/main/terminal.ts`) runs the user's `$SHELL` (`/bin/bash` when unset)
  in the session's folder, or in `HOME` with the app's warning when that folder is gone. The
  agent's command line (`src/core/command.ts`, the spec's table, shell-quoted, ending in
  ` && exit`) is typed into it. A missing agent CLI leaves a plain shell with the app's warning.
  **On macOS the shell is typed `. '<file>'`** (2026-12-11): the terminal there holds at most 1,024 bytes
  in one line until the shell's line editor reads it, and a start is typed before that, so a longer
  command was cut. The file is the pane's own, under the cache's `typed/`, written with mode 0600 since
  it may hold a first prompt; its first line removes it, and a start sweeps what a crash left
  (`src/main/platform/typed.ts`).
  GitHub's Mac did not show that line in the pane (run 48972285590, TRM-11); why is checked on the real
  Mac.
  Claude's lines always end with `--settings <sessionSettingsFile()>`; Cursor's never carry it.
- **What a pane's environment leaves out** (decision 1.75, 2026-11-12): every pty, every chat
  process and Open in Ghostty start from Menkar's environment without the variables that describe a
  running Claude Code session (`withoutSessionEnv`, `src/core/sessionenv.ts`). A Menkar started from
  a terminal inside Claude Code would otherwise hand them to every agent. Measured on 2.1.322: a
  claude that inherits `CLAUDE_CODE_CHILD_SESSION` writes no `~/.claude/sessions/<pid>.json`, so it
  cannot be woken. The list is explicit, grouped by what each name says (the parent's identity,
  its inbox, its context, an IDE's port), and taken from what Claude Code sets for the processes it
  starts. Everything else is the user's configuration and stays: `CLAUDE_CONFIG_DIR`, `ANTHROPIC_*`
  and Claude Code's own settings such as `CLAUDE_CODE_USE_BEDROCK`. The classifier's `claude -p`
  keeps its own, stricter rule: no `CLAUDECODE` and no `CLAUDE_CODE_*` at all (`environment` in
  `src/core/classifier/input.ts`).
- **Closing hangs up** (decision 1.9, amended 2026-11-10): closing a tab (but a worker's, which
  goes to the background; below), Stop, closing a window,
  quitting and Restart now send SIGHUP to the pane's shell and to its terminal's foreground
  process group (the agent). Nothing is typed into a running agent, neither `/exit` nor `exit`.
  - **Nothing is left** (`src/main/reap.ts`): 3 s after the hang-up, every process still in the
    pty's session (sid = the shell's pid, read from `/proc`) gets SIGCONT and SIGTERM. 2 s later,
    whatever remains gets SIGKILL. Each escalation is logged with its pid, signal and state.
  - **On macOS** (2026-12-11, `src/main/platform/darwin.ts`) there is no `/proc` and `ps -o sess` is 0
    for every process, so the processes are recorded before the hang-up: every one on the shell's
    terminal (`tty`), with its start time. That is the closest to Linux's session, and not "the
    shell's descendants": a process that called `setsid` has no terminal, and it may be serving other
    tabs, as Codex's shared daemon does. The graces and signals are Linux's. Each signal goes only to
    a pid that still has its recorded start time, and the foreground group gets SIGHUP only when a
    recorded process is in it. A child born later joins when it is in its parent's group; one born
    later in a group of its own is missed. The terminal's name is not used after the hang-up, since
    another tab may take it. A start time has no fraction of a second, so a pid reused within the same
    second would not be told apart.
  - **Why:** on the human's machine (2026-11-10), 13 `claude` processes from earlier Menkar runs
    were left stopped (state T) and reparented to the user's systemd, about 4 GB, still registered
    as sessions. Claude Code ignores SIGHUP in its background backend when it does not own the
    terminal, so it outlives its shell.
  - **Quit and Restart now** hold `before-quit` until every hung-up session is empty, at most
    5 s, then quit.
    An OpenCode server that has to be ended by force holds it longer (`docs/agents.md`).
  - **Closing a window that is not the last** hangs its panes up before the window leaves the
    layout. Before that fix (2026-11-10) it hung up nothing, since its tabs were looked up after
    the window was removed.
- **"Running"** means the pty's foreground process is not the shell itself. node-pty reports the
  foreground process's `argv[0]`, so it is compared by base name (and `-bash` counts as `bash`).
- Output is kept per pane (512 KiB). A window that shows a pane later (a moved tab, a reopened one)
  attaches and replays it; events that arrive before the attach answers are already in that
  buffer, because IPC keeps the order.
- **Jump to the bottom** (2026-11-10): every terminal (agent pane, shell, drawer) scrolled up from
  its end shows a round button with a down arrow at its lower right, left of the scrollbar, so it
  never covers the thumb. A click or `Ctrl+Shift+End` goes to the end and the button hides; output
  that arrives while scrolled up keeps the view where it is and puts an accent dot on the button.
  Every other modified End goes to the agent (xterm sends it on), so only `Ctrl+Shift+End` is
  caught, for every key event type.
- **Links open with `Ctrl+click`** (2026-11-10; any scheme since decision 1.59, 2026-11-11; plain
  paths since decision 1.64, 2026-11-11), as in GNOME Terminal (`src/renderer/links.ts`). Three
  kinds:
  - An address in the output, found by `@xterm/addon-web-links` 0.12.0, the release paired with
    `@xterm/xterm` 6.0.0. It is bundled into the renderer, so it ships in the installer; it is the
    xterm project's own provider, and nothing else in the app finds links in a terminal. Its
    pattern keeps `%`, `&`, `=` and `?`, and it joins the rows a line wraps over, so a long
    address that the terminal wrapped (Claude Code's OAuth link) opens whole. It stops at a row
    holding a space and after 2048 characters each way.
  - An OSC 8 hyperlink, through xterm's `linkHandler`. Without one, xterm would ask with
    `window.confirm`. With `allowNonHttpProtocols: true`, every scheme is a link. Claude Code
    sends a file it names (`[file] generated-docs/….pdf`) as a `file://` link.
  - **A plain path that is on disk** (decision 1.64), as in VS Code's terminal: Claude printed
    `/tmp/claude-1000/…/scratchpad/vis/pick-1-default.png` as plain text. A provider of our own,
    registered after the addon, so where an OSC 8 or http(s) link covers the same cells that link
    wins: xterm takes the first provider's. `findPaths` (`src/core/links.ts`) finds it in one row:
    it starts at `/` or `~/` after the row's start, whitespace or an opening quote, backtick,
    parenthesis or bracket (so `a/b`, `./a`, `x=/a` and a URL's own slashes are not paths), and
    runs to whitespace, or to the closing quote or backtick, so only a quoted path holds spaces.
    Trailing `.,:;'"` and a `)`, `]` or `}` without its opening one are the sentence's. A
    `:line[:col]` suffix stays in the underline and is dropped from the path: the file opens, the
    line is not. A path broken over rows is not joined, wrapped by the terminal or by Claude.
    Whether it exists is asked of main with `terminal:paths-exist`, a row's paths in one call
    (`stat`, async); the renderer keeps each answer a few seconds, since xterm asks again each time
    the pointer enters a row. Only a path on disk is a link. `Ctrl+click` sends `openTerminalPath`
    with the path as printed and whether Shift was held; main expands `~/` to the home folder,
    checks it again and opens it as a `file:` link (below).
  All three are underlined on hover, and show the hand only while Ctrl is held (`ctrl-held` on
  the terminal under the pointer, set only while a link is under it). Restyling the whole body on
  every Ctrl press delayed the terminal's own handling enough for an Enter typed right after
  `Ctrl+Shift+V` to arrive before the paste. A plain click selects. `Ctrl+click` sends
  `openExternal`, with whether Shift was held, when the link parses as a URL (`linkUrl`,
  `src/core/links.ts`); a bare string is no link. Main checks it again and hands it to the system,
  as GNOME Terminal does (`linkTarget`):
  - **A `file:` link** opens its decoded path. It must name this machine: an empty host,
    `localhost` or this host's name. An escaped `/` or NUL is not a path. The error string
    `openPath` returns is logged. On Linux both `openPath` and `openExternal` go through
    `xdg-open`; `openPath` was chosen because it takes a path and returns that error string.
  - **Any other scheme** goes as it was written through `shell.openExternal`, to the system's
    handler for it. One that has none fails there, and is logged.
  **A path opens in Menkar when its editor opens it** (decision 1.192, 2026-11-20), for a plain
  path and a `file:` link alike (`openClickedPath`, `src/main/workspace.ts`). A file that passes
  the file check every file tab passes (`terminalOpensIn`, `src/core/files/exists.ts`) opens in a
  file tab of the window, as `menkar open` opens it; a Markdown file's preview is its Preview
  button. Anything else, a folder or a file the check refuses (a PDF, an image: a NUL or bytes that
  are not UTF-8), goes to `shell.openPath`: the file's default app, a folder in the file manager.
  **`Ctrl+Shift+click` hands any path to the system's app**; the renderer sends `event.shiftKey`
  as `system`. Shift changes neither the hand nor the underline, which are Ctrl's. A bare Shift
  reaches no agent: xterm sends nothing for a modifier pressed alone. Not Alt: xterm moves the
  prompt's cursor with arrow keys on Alt+click.
  **One link across the rows Claude Code breaks** (decision 1.53, 2026-11-11). Claude Code breaks
  a long address with its own newlines, a row each (also inside an indented `⎿` block), so to the
  terminal the rows are separate lines. Every pty gets `FORCE_HYPERLINK=1` beside `COLORTERM`: a
  Menkar started from the desktop has neither, and GNOME Terminal gets the same from its
  `VTE_VERSION`. Claude Code then sends each row as an OSC 8 link to the whole address, every row
  with the same `id` (its 2.1.322 bytes for the login link). `Ctrl+click` on any row opens the
  whole address. xterm 6.0 underlines only the hovered row's piece, since its OSC 8 provider looks
  at one line at a time. The first row's text is also an address, cut at the row's end; the OSC 8
  link wins there, because xterm asks its own provider first.
  - **What it costs:** the variable reaches every program the pty runs, the commands an agent runs
    among them. The `supports-hyperlinks` check bundled in Claude Code honours it before it asks
    whether the output is a terminal, so a program using it writes OSC 8 escapes into a pipe or a
    file too. `VTE_VERSION` is read only on a terminal.
  - **Still not joined:** an address that a program sending no OSC 8 broke with its own newlines.
    Its rows after the first don't start with `http`, so only the first row's piece is a link, and
    it would open cut. Nothing guesses where such an address ends.
  - **Nor inside a fenced code block** (decision 1.271, 2026-12-22): Claude Code sends no OSC 8
    there, so `Ctrl+click` opens the first row's piece (measured on 2.1.352 and 2.1.355). Menkar does
    not join the rows; the way out is to ask the session for the address outside the block.
  - **Since 2.1.352 at the latest**, Claude Code links a bare address without `FORCE_HYPERLINK` too; the
    variable then changes only a Markdown link, whose label becomes the link instead of "label (url)".
- Each agent pane is registered for the agent-state module (`src/main/panes.ts`): its screen
  mirror, whether its agent owns the foreground, whether it is seen, and `reveal()`.

## The drawer terminal

Decision 1.29 (2026-11-09): each tab can open a shell under its panes for a moment's work (git in
the session's folder) without a terminal tab piling up.

- **`Ctrl+`` ` `` toggles it** for the selected tab (by `event.code`, so it is the key left of `1`
  on any layout), and also on the key the active layout types `` ` `` with when the event leaves
  it unnamed. On Spanish that key is a dead key right of `P`, and on the human's desktop (Wayland
  with ibus, 2026-11-10) its keydown is key `Process`, keyCode 229, and starts a composition; key
  `Dead` comes only on the keyup. It is found through Chromium's keyboard layout map
  (`src/renderer/keyboard-layout.ts`), which gives `` ` `` for that key. The map is read again on
  focus and whenever Ctrl goes down, since it follows the layout of the last key event. Only an
  unnamed key (`Process` or `Dead`) is matched this way, so US `Ctrl+[` (the terminal's Esc,
  arriving named `[`) stays out even when the map is stale after a layout switch. The composition
  the shortcut's key starts is kept from the terminal and ended by taking the focus off its element
  and back, so no `` ` `` lands there and the next vowel is not accented. The window action is
  `{ type: 'toggleDrawer', pane }`, which the New menu can call too. The key never reaches a
  terminal.
- **Its folder** is chosen once, when its shell starts (`drawerFolder` in `src/core/drawers.ts`):
  the focused agent pane's folder, else another agent of the tab, else the tab's shell, else a file
  tab's folder, else `HOME`. A chat tab's drawer starts in `HOME`.
- **Main keeps one per tab** (`DrawerRegistry`, `src/core/drawers.ts`), apart from the panes: a
  plain `Terminal` with no command, never in the layout, `projects.json`, Usage or agent state. The
  orchestrator's tab is the exception, one per folder picked (decision 1.93, `docs/orchestration.md`).
  Its id travels on the panes' `pty:*` channels, which fall back to the drawers when no pane has the
  id. `TabView.drawer` carries the shown one's id, whether it is shown, and its label,
  `shell · <folder>`.
- **Hiding keeps it running**, scrollback and cwd included. `exit` closes it for real, and the next
  toggle starts a fresh shell. Closing the tab, its window or the app hangs it up with SIGHUP, as a
  pane's shell; it never adds a "running" question.
- **The renderer** puts it at the bottom of the tab body, full width, as an absolutely placed pane
  whose height the body keeps free with `padding-bottom`, so no pane node moves. It opens at 30 % of
  the tab; the divider on its top edge resizes it, and that height holds for the window while the
  app runs. Opening focuses it; hiding it (or its exit) focuses the pane that had the focus.
- **A ⌄ button hides it too** (2026-11-09), for whoever does not know the key: on the frame's top
  line at its right end, or the drawer's top-right corner in Classic, which has no frame. It only
  hides; `exit` is still what ends the shell.

## A new session joining its project

A new, forked or continued tab is transient until its session has a typed message. While one
waits, the workspace asks the sessions service for a rescan every 1.5 s. A known id (a new Claude
session or a fork) waits until the tab closes, then one last check. An unknown id (a Cursor
session) takes the newest session of that folder modified since the tab started, and gives up after
120 tries. It then joins the project the tab was started in (`joinTarget`).

## The start (plan 25, 2026-11-10)

- **On macOS the user's login shell's environment is read first** (plan 49, 2026-12-11). An app opened
  from the Dock gets none of what the shell files export: not the PATH where Homebrew puts the agents,
  nor what moves their files (`CODEX_HOME`, `XDG_DATA_HOME`). With no terminal on stdout and not under
  the e2e suite, main runs `$SHELL -l -i -c` once, at most 5 s, its input closed, and takes the
  environment it prints between two markers (`src/core/loginenv.ts`, `src/main/loginenv.ts`). Menkar's
  own values win for `HOME`, `TMPDIR`, `MENKAR_*` and `ELECTRON_*`; `PWD`, `OLDPWD`, `SHLVL` and `_`
  are left out. When it fails the log says why, and `~/.local/bin`, `/opt/homebrew/bin` and
  `/usr/local/bin` go on the PATH. The start timings show it as its own phase; Linux has none.
  A pane's shell there is a login shell (`-l`, `Platform.shellArgs`), as Terminal opens one.

- **The window does not wait for the first scan** of the agents' folders. The workspace starts
  from `state.json` and `projects.json` alone. The sessions service announces no list until its
  first scan ends, so an empty list never reads as "no sessions". When the scan ends, a saved tab
  keeps the sessions a reader found and those state.json's `session_agents` names (an agent other
  than Claude: kept and not started, with one line saying its agent is not installed or not
  supported, 1.155 Q4, 1.159 B3); a tab left with none is dropped, and the shown project's saved
  tabs start (decision 1.32).
  Measured over a 2 GB history: the first window went from about 6.3 s to 0.5 s.
- **While that scan runs** (`sessionsLoading` in the window's state), the content shows the logo
  star turning, and the session list a small turning star with "Loading sessions…". Both appear
  only after 300 ms, so a fast start never flashes them, and the star stays still with reduced
  motion. A failed first scan ends the wait all the same.
- **The start's timings** (`src/main/startup.ts`): each phase is an info line as it ends, and one
  `start timings` notice line, written at the default level, lists every phase in ms when the
  first window shows, so a slow start names its slow phase in the user's own log. A
  `first sessions scan` notice line says when the scan ended and how many sessions it found.

## Background workers and the peek tab

Decision 1.176 (the human, 2026-11-17, from task 59's mock-ups; its D1–D6 and Q1–Q6, 2026-11-18).
In the orchestration mode the orchestrator's workers run without a place in the tab strip and are
seen one at a time.

- **A background tab is a tab the strip does not draw.** `SessionTab.place` (`TabPlace`,
  `src/core/projects/place.ts`, shared by the layout, the saved layout and `TabView`) is
  `'background'`, `'peek'` or absent (an ordinary tab; for a worker, a **pinned** one). Everything
  that follows a pane by its tab — output, `bringProject`, window close and quit, saving, 1.32's
  start, the cap, names, renew — needs no second case. A background tab is never selected and is
  skipped by `stepTab`, `nthTab` and `shownTab`; its body exists in the renderer, hidden, as an
  unselected tab's does.
- **Who goes there** (`backgroundable`, `src/core/orchestration/team.ts`): a worker (`isWorker`:
  the mode on, under the orchestrator, no role) not "with you". Experts, consultants, the
  orchestrator and every session with the mode off keep ordinary tabs. Only a tab with one pane, by
  main's `tabPanes` (which holds a split shell), may be placed.
- **The peek**: at most one per project (per strip, D1), moved to the end of its project's tabs
  when it becomes the peek; a tab opened while it exists goes before it, so the drawn order is the
  layout's and pinning, dragging and `moveTab` need no special case. Drawn italic and regular, with
  a pin button left of its ×; the pin or a double-click on it makes it ordinary in place.
- **One writer of the selection**: `select` (`layout.ts`) — a background tab becomes the peek and
  is selected, the project's previous peek goes back to the background; any other tab is selected.
  `revealPane`, `revealTab` (Go to agent), the `selectTab` action, `selectSessionTab` (a row, a task,
  a Board card, a pill, a notification) all go through it. After every exported function of
  `layout.ts`, no window's `selected` names a background tab (a test sweeps them).
- **What starts there**: `start_session` and `resume_session` insert a worker's tab, background,
  after the caller's, the selection untouched.
- **What closes and what hangs up.** The human's close of a worker's tab — ×, middle click, Close,
  `Ctrl+B x` on its only pane, Close other tabs, Close all tabs — sends it to the background
  (`closeOrHide`, `toBackground`), still running; the selection moves by `withoutTab`'s rule, which
  never picks a background tab. A second pane of that tab is hung up first (D2). Only Stop, parking,
  its task closing, its project prepared to close and ready (decision 1.270), Remove, trash or
  delete, deleting the project, its window closing, quitting or its process exiting end a worker.
  The first such close ever shows "‹name› keeps running in the
  background" with Show, then `background_toast` in `state.json` keeps it from coming back
  (`src/core/background-toast.ts`).
- **Pinning**: the peek's pin or double-click, a double-click on its row and ⋮ Open (D3) make it an
  ordinary tab (`pinTab`, `openSession` with `pin`); `splitPane` and Open beside on a peek pin it
  first. A worker with no tab opens ordinary, as before.
- **When it stops qualifying** (Take control, With you, a role, Stop reporting to the orchestrator,
  the orchestrator unmarked, the mode off; also at boot): `ordinaryUnless`, first in every
  `changed()` before `startShownTabs()`, makes its tab ordinary; a selected peek stays in place and
  selected, any other goes before the project's peek, not selected. Nothing is hung up (Q3).
- **The pills**: one red pill per background worker of the shown project waiting at a permission
  prompt, in the tabs' order (D6, Q6), "‹name› · permission", before the prefix pill; a click
  peeks it. A peek or pinned worker shows its tab's red dot instead.
- **Restart**: background and peek tabs are saved as `place: 'background'` and reopen as background,
  started when their project is shown (1.32), resumed with `--resume`; what their screen showed is
  gone, as for every tab.
- **A hidden tab's drawer** keeps its shell running (only the hang-up closes it) and shows again
  with the peek.
- **Its screen** lives where an unselected tab's does: main's 512 KiB buffer and the renderer's
  xterm.js view with its scrollback, so the peek shows it at once. Disposing that view and sizing a
  background pty to the window are deferred (`docs/NOT_BUILT_YET.md`).
- **Rejected**:
  - A registry of tabless panes in main, outside the layout: every path that follows a pane by its
    tab would need a second case, each forgotten one a lost or orphaned process.
  - Hanging up a worker whose tab closes and resuming it on a click: it stops running work.
  - Disposing a background view and replaying main's buffer: it loses what is older than 512 KiB
    and can start inside an escape sequence, to save memory nobody has seen short.
  - Drawing the peek last whatever its index: pinning would make the tab jump, and a drop before
    the peek would land at its index.
  - One peek per window: a window holds a selection per project, and a peek in one project would
    demote another's selected peek into a selected background tab.
  - Sorting the strip by kind when drawing: a drag would be undone at the next render.

## Windows and quitting

- Every window is a `BrowserWindow` on the same workspace. A project is in one window at most
  (the layout's `holder`).
- **Picking, in the project dropdown, a project another window holds** (it shows it or has a tab of
  it) asks "Bring it to this window" (the default), "Go to the other window" or Cancel (decision
  1.67, 2026-11-11; `switchProject` with `ask` answers `held`).
  - **Bring** (`bringProject`, `src/core/projects/layout.ts`) moves its tabs, in their order and
    with the one selected, into this window, which shows it. No pty restarts: panes and drawers
    live in main, which sends a pane's output to whichever window has its tab; the new window's
    terminals attach to the panes' buffers, and the old window drops the views it no longer has.
  - When the other window showed it, it shows its most recent other project that no other window
    holds (its own tabs' projects count as its own), then one never used; with none, Bring is
    refused (`layout.nothingElse`) and nothing moves.
  - A chat tab moves too, but its view starts empty there: chat events are not replayed.
  - **Go** brings that window forward, as before. The project switcher (`Ctrl+Shift+E`) and Go to
    agent do not ask: they bring the holding window forward.
- Closing a window asks first when any pane runs something (`window:confirm-close` → the renderer's
  dialog → `confirmClose`). A window that is not the last leaves the saved layout. The last one
  keeps it and **waits for that save before the app quits**: a write cut short left its temporary
  file instead of the new `projects.json`.
- **On macOS the app outlives its last window** (D8 of plan 49): it quits only when it was asked to (Cmd+Q,
  the Dock, logging out). Electron gives up a quit whose window held its close to ask a question, so
  `before-quit` notes the quit (`src/main/closing.ts`), the last window's close ends the app when it was
  noted, and a cancelled question, about running sessions or unsaved files, cancels it.
- **A window opened again saves again**: from the last window's close nothing is saved over the file
  it left (`Closing.savesHeld`), and a window opened from the Dock lifts that (`windowOpened`), so a
  change made then reaches `projects.json` (`e2e/last-window.spec.ts`, which keeps the app alive on
  Linux too).
- **A start is dropped when its tab goes first** (2026-12-07). A start waits before it has a pane
  (the folders, the CLI's version, up to 5 s), and in that time its tab can be closed or its session
  stopped. `startPaneHeld` looks again after its last wait (`startWanted`), and Stop takes a session
  with no pane yet out of its tab (`stopStarting`). Before, the agent started with no tab, where
  neither Stop nor the closing question reached it, and a background worker stopped too early ran on
  and made the quit ask.
- **Nor does a start go on once its window is closing** (2026-12-07). The last window's tabs stay in
  the layout for the next launch, so a tab there does not say that its window is open: `takesPanes`
  asks the window itself, for a start in flight and before starting a shown project's tabs. Before, a
  start that ended while the quit (or Restart now) waited for another agent ran one with no window,
  after the hang-up, and an agent that ignores SIGHUP outlived Menkar. A resumed session's tab is
  saved and opens at the next launch; a new session that never ran does not exist for its agent, so
  the next launch drops its tab, and its first prompt is lost.
- Settings' Restart now quits every window at once without that question (`quitApp()`, 2026-11-10):
  the same save and hang-up, then the relaunch. Unsaved edits are asked about first, on Settings
  (`docs/preferences.md`).
  A preparation to quit, or of one project, it first ends as the strip's Cancel does.
- **The quit card** (decisions 1.256 and 1.258, 2026-12-14). A close that ends the app
  (`closeEndsApp`: on Linux the last window's, on macOS only a noted quit) **with a project to
  prepare** (`prepareOffered`, the rules in `docs/orchestration.md`, "Preparing to quit") shows
  "Quit Menkar?" — the running sessions, one name and how many more, and what Prepare does — with
  **Cancel** (the default, Enter, as today), **Prepare and quit** and **Quit now**. No unsaved
  question comes first: it is asked once, when the app is about to quit. Any other close shows
  today's card, Stop and close included. `window:confirm-close` carries the card's variant
  (`ordinary`, `endsApp`, `preparing`).
  - **Prepare and quit** cancels the noted quit, so every window stays open and usable, and starts
    the preparation (`QuitPrep`, `src/main/quit-prep.ts`). A second Prepare while one runs is
    ignored.
  - **Quit now** (the card, the preparing card and the strip alike) asks about **every window's**
    edited files in one question, in the window whose button was pressed (`quitNow` answers
    `unsaved` and `paths`, the renderer asks, then `quitNow` with `force`); cancelled, nothing
    happens; otherwise the preparation ends and the app quits as `quitApp()` does, with no relaunch.
  - **macOS, Cmd+Q with several windows**: one card per noted quit, in the most recently focused
    window (`quitCardWindow`); another window's close during that quit, while the card is open, is
    held with no card of its own. The card's answer is the app's.
  - **While preparing**, a close that ends the app shows "Menkar is preparing to quit": **Keep
    preparing** (the default; it cancels the noted quit, so a later last-window close on macOS does
    not quit) and **Quit now**. Only the strip's Cancel ends a preparation.
- **The strip** (D2, D3): while a preparation runs, every window shows it under its header, above
  the away and versions strips: "Preparing to quit", one line per project shown (its name and one
  state, `projectState`; greyed when out, green when ready), "Will be stopped: ‹name› is working"
  for the working sessions outside the watch, and **Cancel** and **Quit now**. It is the window
  state's `quitPrep`, redrawn on every change of its facts and every `QUIT_TICK_MS` (30 s) for the
  time waited.
- **One project prepared to close** (decision 1.270, 2026-12-22; its rules are in
  `docs/orchestration.md`, "One project alone"), with Menkar going on.
  - **The icon** (`prepareButton`, `src/renderer/app.ts`): an exit, a door with an arrow, before
    Rename in the row of the project list, only for a project in the mode with a session running in
    any window. The row's colour at rest, amber while preparing, green once ready, its tooltip
    saying which. Disabled, with the reason as its tooltip, when the orchestrator is not running or
    Menkar is preparing to quit. For a project under way it shows the project, where its strip is.
    `prepareProject` checks all of it again in main: the list does not redraw while it is open.
  - **The question** first, "Prepare ‹name› to close?", with **Prepare** the default: the icon has no
    text, and a slip next to Rename would post to the sessions and spend tokens.
  - **The strip** is the quit's own element, only in the window that shows the project, following it
    to another window: "Preparing ‹name› to close" and its one state in the quit's words, with
    **Cancel**; once ready, "‹name› is ready to close" and "Close its tabs when you want.", in
    green, with **Dismiss**, which a project that cannot be prepared has too. Under it, "Still
    working: ‹names›" for its sessions at work outside the watch, which closing would cut. It is the
    window state's `projectPreps`, by project id. The two strips never share a window: a quit's
    preparation ends every project's.
  - **The notice** when it is first ready, once: `docs/orchestration.md`.
  - **Rejected**: a square in a circle for the icon (it reads as Stop) or the moon (it means the human
    is away); the icon beside Delete; no question; no strip, with Cancel as the icon pressed again
    (a session at a permission prompt has to be seen somewhere); the strip in every window (the human
    has gone on with another project).
- **The auto-quit**: once every project is ready for the settle, the app quits as Quit now does.
  With edited files anywhere, the strip's heading turns to "Ready to quit: unsaved edits in ‹file›"
  and the question opens in the most recently focused window (`window:confirm-quit-unsaved`);
  answered, it quits; cancelled, the preparation goes on and waits for Quit now or Cancel.
- **Rejected**: a modal card that stays open while preparing (it covers the terminals, and the human
  must answer a permission card or the orchestrator meanwhile); asking about unsaved edits at
  Prepare (its Discard discards at once, for a preparation that may last an hour and be cancelled).
- Projects, groups and membership are saved at once; the layout 500 ms after its last change.
- **Maximized is remembered** (decision 1.98, 2026-11-12): the window manager's maximize, not full
  screen. Each window's flag is in the layout (`maximized`, `docs/projects.md`), so the last window
  closed, or every window at Restart now, saves it. A window the start restores maximizes once it
  is shown, when its flag says so, and logs it (`window maximized as it was saved`, at info). A New
  window opens at the default size. The size and position of a window that is not
  maximized are not kept.

## The frame (2026-11-09)

- **No application menu on Linux** (`Platform.menu` gives none): its bar was a third one between
  the frame and the header, and its accelerators (reload, DevTools, close the window, quit) fired
  over the terminal's keys. No key of Menkar's came from it; copy and paste are Chromium's own in
  fields and the editor, and the terminal's `Ctrl+Shift+C` / `Ctrl+Shift+V`.
- **A Mac's menu bar is the system's roles alone** (`src/main/platform/menu.ts`): Menkar (About,
  Settings…, Hide, Quit), Edit and Window. No item carries a key of the table, so no key runs twice;
  Cmd+R and Cmd+Alt+I reach nothing.
- **The main window has no system frame**: the headers are its title bar (`titleBarStyle: 'hidden'`
  with `titleBarOverlay`). The system draws only minimize, maximize and close over the header's
  right end, and the renderer sends their colors and height (`titleBar`) as the header is drawn,
  so they follow the style and the scheme. The content header keeps clear of them through
  `env(titlebar-area-width)`.
- The headers are `-webkit-app-region: drag`; their buttons and the tab strip are `no-drag`. A
  double click on a header's empty space asks main to maximize or restore; main skips a toggle right
  after the system's own, so a desktop that also maximizes on a caption double click does not
  undo it.
- The two headers are one surface (2026-11-09): a background a step from the content's toward the
  text color, with a 1 px line under it, derived from the theme's roles so every theme and scheme
  gets it. The window buttons take that background and stop above the line. A window that does not
  fill the screen draws a 1 px edge around itself, since without a system frame nothing else ends
  it; maximized or full screen (`maximized` in the window's state) it has none.
- **Full screen is a flag of its own** (`fullScreen`, the page's `html.full-screen`): on a Mac the
  system hides the window buttons there, and the leftmost header gives back the room it kept them.
- Settings and Usage keep the system's frame.
- **The header's text buttons** (decision 1.34, 2026-11-10), each an icon with its word, with a resting
  fill and a 1 px edge so text among icons reads as a button; the icon buttons stay flat:
  - "+ New ▾", the one menu for starting things (decision 1.30): New session, Terminal in this tab,
    Open file…, New window, each with its key. The agent is
    picked on Add session → New, which preselects the agent last started while it is installed
    (`last_agent` in `state.json`, decision 1.31).
  - "⚙ Settings" in the sidebar header opens the Settings window (`openSettings`), with no menu.
  - "Usage" (a chart icon) sits right after New ▾; it opens Usage. The title stays alone in the
    centre.
- **A narrow header** (decision 1.265, the human, 2026-12-17): the title stays at the centre while
  the buttons leave it room. Past that it sits right after them, and the buttons and the title never
  overlap. Where "Menkar" would not read whole there, Usage drops its word first and keeps its
  chart icon; only where that is not enough, at a narrower width, the Orchestration switch drops
  its word too and keeps its track. Each keeps its tooltip and its accessible name, and each word
  comes back as soon as it fits. Narrower still, the title shortens with "…". With the window
  buttons' room counted, at 900 px Usage has lost its word and the switch still shows
  "Orchestration"; at 800 px both have lost theirs; "Menkar" reads whole at both (the e2e holds
  them).
  The header is a three-column grid with equal outer tracks; the right one is never narrower than
  the window buttons' room. `fitHeader` measures with the words shown after each render, on a
  resize of the header and when the window buttons' room changes (`geometrychange`), which comes
  after the window's resize.
- There is no main menu. Show hidden sessions (the history's own hide, a check per window, not
  saved) is a switch at the foot of Add session → Existing.
- **Closing tabs from a tab's menu**: Close, Close other tabs, Close all tabs, none of them asking
  (decision 1.34, 2026-11-10).
- **The sidebar** starts at 300 px and stops at 270 px (`SIDEBAR_MIN_WIDTH`; decision 1.172, the
  human, 2026-11-16): 270 is the narrowest at which nothing breaks in Spanish, so the Settings
  button keeps its word. A double click on the divider puts it back at 300 and saves that. A width
  saved before is kept (2026-11-10), and one saved below 270 opens at 270. At 270 nothing in the
  sidebar's top rows, the Topics and Files headings or the presence chip wraps or is clipped, in
  English or Spanish, and the project's name reads whole; the Files heading shortens with "…"
  instead of wrapping, should a count grow.
- **The sidebar's foot** holds the shown project's Files section (`docs/project-files.md`).
- Every segmented control (Add session's Existing / New, Usage's rows) shares
  one style (2026-11-09): a bordered group with a line between segments; the unchosen segments a
  translucent step off the page with dimmed text, the chosen one in the accent, bold. Text on the
  accent is the theme's background or its text, whichever has more contrast with the accent (a
  dark accent takes the light text).
- Buttons, text fields and segmented groups round their corners even in Terminal workspace
  (`--control-radius`, 4 px there, Classic's own 6 px; 2026-11-09); a group rounds only its
  outline. Tabs, rows, the terminal frame and the dialog's response row keep the style's corners.
- A right click on a terminal opens its menu (decision 1.20, 2026-11-09): Copy (off with no
  selection), Paste, Select all, Find…, each with its keys; it opens on `contextmenu`, after xterm
  handled the press, so the selection stays. Paste is the user's own action, as `Ctrl+Shift+V` is.
  Esc closes any open menu and goes no further.
- The button that opened a menu or popover closes it again, by mouse or keyboard (2026-11-09): a
  press on that button is left to its click, which would otherwise reopen what the press outside
  had just closed.
- A session row shows its context ring only while its agent runs (decision 1.21, 2026-11-09): a
  stopped session's estimate is too often wrong. The windows hear of an agent reaching or leaving
  the foreground from a short poll of the panes in main, since nothing else marks that moment.
- Tabs reorder by dragging within their strip (decision 1.23, 2026-11-09): past a few pixels a
  press becomes a drag with a marker in the gap it would drop into; let go outside the strip and
  nothing moves; no tab leaves its window. The order is the layout's, saved like the rest.
- Session rows reorder the same way within their group (2026-11-10, `docs/projects.md`).
- Under `xvfb-run` there is no window manager: maximize, minimize, edge resize and snapping are the
  human's check on a real desktop. `maximize()` does not take there either, and Playwright drops
  `NODE_OPTIONS`, so a spy cannot be loaded into main before the first window: an e2e asserts what
  main asked for through its log (`MENKAR_LOG=info`, `cache/menkar/menkar.log`).

## Checks

- Vitest: the themes, settings and command lines (`tests/core/{theme,settings,command}.test.ts`).
- e2e under `xvfb-run` only: `e2e/app.ts` refuses to launch without `MENKAR_E2E_XVFB=1`, which only
  `npm run ui-check` and `npm run package:smoke` set inside `xvfb-run`. A session started
  Playwright directly twice, and each time a window opened on the human's screen.
  On macOS the variable is `MENKAR_E2E_ISOLATED`, set by the workflow alone (`docs/toolchain.md`).
  - `e2e/look.spec.ts`: the computed colors of the main roles, plus screenshots of each look in
    `test-results/look/` to compare with `docs/spec/img/`.
  - `e2e/window.spec.ts`: the dropdown, resume, a new session joining, and closing with a running
    agent. It uses a stand-in `claude` written in Node that records its arguments, never the real
    one.

## Keys, panes and jumping

- **One table of keys** (decision 1.37, `src/core/shortcuts.ts`): every key Menkar handles is a
  row, with its group (window, file tab, terminal, find bar, after `Ctrl+B`, switchers, chat), its
  chords and its description.
  - The handlers (`main.ts`, `keys.ts`, `terminals.ts`, `switcher.ts`, `chat.ts`) find their
    command with `matchShortcut` and run it from a record typed by the table, so a row without an
    action does not compile.
  - Settings' Keyboard shortcuts and the `Ctrl+B ?` help are drawn from the table.
  - **A Mac's own keys**: a row may carry `mac`, its chords there (Cmd+T, Cmd+S, Cmd+C…); the tabs'
    keys, the drawer's and the prefix stay Ctrl. The preload gives the renderer its `system`, and
    every label comes from the table: the menus' keys, and the tooltips, whose strings take the key
    as `{key}`. No catalog string names a Ctrl key but the prefix's. A link opens with Cmd held, and
    a switcher opened with Cmd held chooses when Cmd is let go.
  - **Ctrl+Shift+D** (Cmd+Shift+D on a Mac, decision 1.243) is the focused pane's Take control or
    Back to reporting (`docs/orchestration.md`).
  - A test that reads the source refuses any other key literal in those handlers. The three left
    each name why: the prefix's own `Ctrl+B`, a held switcher's release, and switcherMove's
    direction.
- **The project switcher** (`Ctrl+Shift+E`, decision 1.38) lists the projects in use: the one this
  window shows, then those with a tab open in any window, the most recently shown or focused first
  (`activeProjects`, `src/core/projects/switching.ts`). Main keeps the recent order.
  - It opens on the previous project. As with Alt+Tab, letting `Ctrl` go jumps, so a quick press
    goes straight back; held, each `E` moves down, round. `↑`, `↓`, `Enter` and `Esc` work as in
    the other switchers, with any modifier held.
  - Jumping is `switchProject`: a project another window holds brings that window forward.

- **The `Ctrl+B` prefix** (`src/renderer/keys.ts`) is caught on the document in the capture phase,
  so the terminal never sees it or the key that follows. It is not taken while the focus is in a
  text field (not counting xterm's own helper textarea) or a dialog. Modifiers alone keep it
  waiting. The key that ends it runs its command or nothing. Its `keydown` is cancelled, so the
  browser sends no `keypress`, and a swallow flag guards xterm's handler until the key goes up.
- **Split panes**: main opens a plain shell pane (nothing typed into it) in the primary pane's
  folder. A tab holds two panes at most (`layout.twoPanesMax`). The orientation is stored on the
  layout's session tab, so it is saved and restored. Closing a pane hangs it up (decision 1.9).
- Focus by direction is `src/core/panes.ts` (`focusTarget`: ahead + 2 × sideways, nearest wins),
  given the visible panes' rectangles. Zoom and the focused pane are per tab in the renderer, and
  not saved.
- **The quick switcher** (`Ctrl+Shift+K`) and **Go to agent** (`Ctrl+B g`) share one jump dialog
  (`src/renderer/switcher.ts`). Only one opens at a time. Go to agent asks main for every tab of
  every window (`listTabs`, the most recently focused window first) and reveals the chosen one.
