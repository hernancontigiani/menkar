# Agent state — how it is read

What each running agent is doing (working, blocked, idle, done), read without the widgets that
show it. The code says what each step does. This file keeps why it is shaped this way. The dots,
the badge, the quick switcher and Go to agent are still `docs/spec/agent-state.md` until they are
built.

## The shape

- **`src/core/agentstate/`** is pure and runs in tests on plain Node:
  - `detect.ts` is the facade over (agent, title, screen): each agent's rules are its kit's
    `state` (`src/core/agents/<id>/state.ts`), ported from herdr's.
  - `mirror.ts`, the `ScreenMirror`: an `@xterm/headless` terminal fed the same bytes as the pane.
  - `watch.ts` checks each burst of changes once, after a delay.
  - `shown.ts` turns raw states into shown ones (done and seen), and holds the roll-up and the
    blocked counts.
  - `notify.ts` decides what a notification does: sound, toast or desktop notice.
  - Whether a session notifies at all is asked first, outside this folder: `notifiesFor`
    (`src/core/orchestration/notifies.ts`) — a session muted by hand never does, and in the
    orchestration mode a session under the orchestrator does not unless it is "with you"
    (decisions 1.99, 1.104; `docs/orchestration.md`). With the mode off, an unmuted session
    notifies exactly as before. A topic's notice uses the same plan and the same tray, keyed by its
    project and number (`notifyTopic`).
  - `tray.ts` keeps one desktop notification per session. A newer one replaces it, and it is
    closed as soon as its pane is seen or closed, and on quit: the dock shows the count of
    notifications still in the tray, and the human saw it stay at 3 after opening every tab.
- **`src/main/agentstate.ts`** follows every agent pane that b1's `src/main/panes.ts` registers.
  Shell splits are never registered, so they have no state. It sends every window `agentState:changed`
  (every pane's shown state and every project's blocked count) and `agentState:toast`. It shows
  desktop notifications through Electron, and their click calls the pane's `reveal()`.
  Its shown changes also feed the activity journal through `onShownChange`: prompts answered and
  each pane's state (`docs/usage.md`, "Panes' states and Menkar's watch").
- **The seam with the window** is `AgentPane`. The window answers what only it knows: whether the
  pane is seen (its tab selected in the focused window), when that may have changed, the tab's
  title, whether its window is focused, and how to reveal it. The foreground check (is the agent
  still running, or is the pane back at the shell) is the terminal's own.

## Why

- **A headless terminal per pane, not the renderer's.** A tab that is not on screen must be
  readable too, and the main process has no DOM. Reading the renderer's xterm would also put the
  rules on the UI path. The screen is read as VTE read it (one terminal height ending at the
  cursor row, wrapped rows joined without a newline), so herdr's line counts (14 for Claude Code,
  10 and 6 for Cursor) mean the same lines they mean on a VTE screen.
- **OpenCode's screen is read whole** (since 2026-11-23): its rules declare
  `reads: 'wholeScreen'`, and the mirror gives them every visible row. OpenCode 2.3.0's TUI is
  full-screen (the alternate buffer) and leaves its hidden cursor wherever it last drew: on the
  running tool's spinner row while its permission card is up, on the tab strip's row while a
  question card is. Read to the cursor, its screen held neither the card nor the busy footer, so the
  session showed working (idle, raised by its server's running turn) while it waited for the human.
  An agent's rules read to the cursor unless they say otherwise; a test pins each agent's reading.
- **OpenCode's question card is blocked** (OpenCode 2.3.0, captured 2026-11-23): its `question`
  tool's card replaces the composer, with "↑↓ select  enter submit  esc dismiss" second from its
  bottom. Only that row is read, in the last 3 non-empty lines: the question and its options above
  it are the model's text and any number of lines.
- **Rules in core, timers in main.** The rules and the debounce are tested with a fake pane and
  fake timers. Main only connects them to Electron.
- **Auto mode's "Allow this read outside the working directories?" card is blocked** (Claude Code
  2.1.257 to 2.1.337, captured on 2.1.327; removed in 2.1.339): the question on its own line with the
  first choice under it, since the screen ends at the cursor and its footer is not read.
- **Claude Code's question card is blocked whatever it asks**: the question and its choices are the
  model's text, and the footer is below the cursor, so the rule reads the card's head under a rule in
  the first column. Two shapes are read, since users run older versions: up to 2.1.337 the
  questions' tabs (`☐`, `☒`); from 2.1.339 (captured on 2.1.339–2.1.345, 2026-12-11) "Ask · Pick", or "Ask"
  with the questions' tabs and "Submit". "Ask" did not change with the `language` setting or with the
  spinner's verbs turned off.
- **The card of a session resumed under another login is blocked** (Claude Code 2.1.345, captured
  2026-12-11 with invented accounts): "This session belongs to another account", and the question that
  "Copy to …" and "Continue, and don't ask again …" open. Its choices have no numbers, so it is read
  as the new question card is: its heading under the rule in the first column, a choice below, and no
  other rule, since below one is the input box. "Change login" opens the `/login` menu, which stays
  idle like the others: a person has to have chosen it.
- **The trust dialog of a new folder is blocked** (the human's decision of 2026-12-22; Menkar never
  answers it). Two shapes are read: "Trust this folder?", or "Trust this repository?" from a
  repository's subfolder (captured on 2.1.356), and "Accessing workspace:" (2.1.352). It is read from
  the rule in the first column with that heading one space in, down to the cursor on "No, exit" or
  "Yes, I trust …" at the end of the screen, since the lines between vary with the folder and the
  pane's width. A pane so short that the heading is scrolled off reads idle. `--add-dir`'s own dialog
  ("Adding a new directory:") is not read: Menkar does not pass that flag to Claude Code.
- **Not covered:** a pane so short that the card's head is scrolled off, or, up to 2.1.337, its
  selected choice. From 2.1.339 the choices are indented as a reply's lines are, so a rule on them
  alone would read a quoted list as a card; such a session reads idle until the pane grows.
- **The plan card is blocked** (2.1.337): with a plan it asks "Would you like to proceed?"; with none,
  its sentence "Claude wants to exit plan mode" is read with the choices down to the cursor.
- **A running turn is working from its spinner line too** (2.1.337, the human's decision of
  2026-12-07): the title's busy mark is a plugin the user can turn off, and "esc to interrupt" is below
  the cursor. The line above the input box is read by its shape, a symbol in the first column and "…",
  never by its verb, which the user can change. A failed request's retry line has no "…" and is read
  by its "retrying". With reduced motion the symbol is the "●" of a reply, so the line must also have
  its count and be right above the box: for its first second or so, with no count yet, such a turn
  reads idle when the mark is off.
- **What keeps quoted text idle is the first column**: Claude Code indents a reply's lines and starts
  its first with "● ", a message with "❯ ", and the box's text sits under the box's rule. A finished
  turn's summary ("✻ Cooked for 14s · done …") has the spinner's symbol and no "…", and wraps rather
  than being cut in a narrow pane. The pickers the user opens (`/model`, `/theme`…) indent their
  choices and are drawn under a "▔" line, not a "─" rule, so they stay idle.
- **Auto mode's billing notice behind a gateway is blocked** (captured on Claude Code 2.1.330): with
  a base URL that is not Anthropic's, a full notice opens before the session can go on and ends
  "Enter to continue · Esc to cancel"; "enter to continue" with "esc to cancel" reads as blocked.
- **Cursor's "Tell the agent what to do instead" box is blocked** (cursor-agent 2026.11.13,
  captured 2026-11-18): after Skip on a "Run this command?" card the turn waits for the human's
  reason, while the footer still says "ctrl+c to stop". Esc there brings the card back; an answer,
  empty or typed, lets the agent go on.
- **Line breaks as Python's `splitlines()` counts them**, since that is what the counts were tuned
  on.
- **The sound through the system's own player, behind `Platform`**: `paplay` and the freedesktop
  theme's files on Linux, which Ubuntu's PulseAudio and PipeWire both provide; `afplay` with
  `/System/Library/Sounds`' Ping (blocked) and Glass (done) on a Mac. Electron's `shell.beep()` when
  the file or the player is missing. Electron's main process has no audio of its own. A player is
  never waited on (`afplay` returns when the sound ends, 2.4 s for Tink on the runner), and a sound
  still playing is not started again, so a burst of notices plays it once.
- **A desktop notification the system did not show** (macOS reports it; Linux does not) is logged
  once a run, and the Dock's icon bounces in its place.
- **The settings are read from `state.json` at each notification.** Notifications are rare, and
  Preferences is not built yet, so nothing else holds them.

## Background work is working (decision 1.105, 2026-11-12)

- A Claude Code session whose agent still runs a background task (a shell, a monitor, a subagent,
  a team, an MCP task, a workflow, a cloud session) is **working**, not idle, in any mode. The human
  saw a session green while it waited on its own background `npm run ui-check` and thought it had
  stalled.
- **Read from the footer's pill**, like every other rule: `BACKGROUND_PILLS` in Claude's `state.ts`,
  in the last 3 non-empty lines. The pill starts the footer's line or follows a ` · `, so a count
  in the conversation or typed in the box does not count. Its texts were read in Claude Code
  2.1.323's program (`1 shell`, `2 monitors`, `↳ 3 background`, `◇ 1 cloud session`…): what it
  counts is the `/tasks` list, tasks running or pending and not in the foreground. Not yet checked
  against a capture of a real screen; the patterns are in one list to correct.
- **Claude Code's housekeeping is not work**: `saving memories`, `dreaming`, `auto-mode scan`,
  `memory import` carry no count and stay idle.
- **Why not the Stop hook's `background_tasks`.** Claude Code's Stop and SubagentStop hooks do
  carry the tasks in flight, but only at a turn's end: a task that ends, or is stopped from
  `/tasks`, with no turn after it, would leave the session working. The pill comes and goes with
  the task. `TaskCreated` and `TaskCompleted` are the task list's (TaskCreate), not background work.
- Done follows: a session that ends its turn with a shell running stays working while unseen, and
  is done once the pill is gone.

## Not built here

The widgets: the dots, the tab strip's state, the dropdown's badge (`faceBadge`), the quick
switcher, Go to agent and the toast itself (b1's renderer shows it from `agentState:toast`).
