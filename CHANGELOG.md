# Changelog

## 1.1.0 — 2026-12-22

macOS, and orchestrating for less.

- **Menkar runs on macOS**, as an experimental build: macOS 26 or later on Apple silicon, from the
  `.dmg` on the release page, with a Mac's own keys and menu.
- **Quit without leaving your sessions cold:** in the orchestration mode, Prepare and quit asks each
  orchestrator to get its sessions ready, shows what each project still waits on, and quits by
  itself.
- **Prepare one project to close** from its row in the project list, while Menkar keeps running.
- **Set the maximum context you want in a session** in Settings › Context: the ring is full at your
  number. The ring also turns red from 80 % by default; it was 90 %.
- **See what cold sessions cost:** Usage adds up the context Claude Code sessions wrote again after
  their cache expired, and `menkar usage export --rows rewrites` lists each one.
- **Cursor can be the orchestrator**, and a Cursor session keeps the name you typed in New.
- **An orchestrator that renews asks you its open questions again.**
- **Copy file name and Copy file path** in the Files section, and Ctrl+Shift+D (Cmd+Shift+D on a
  Mac) to take control of a worker and hand it back.
- **A first prompt lost because Menkar closed** before its session began is sent at the next start.
- **Claude Code's redrawn question card, the card of another login's session, and the dialog that
  asks to trust a new folder** show as blocked.
- **OpenCode 2.4 and later** shows its context again, and nothing of its server is left running.
- **Validated with** Claude Code 2.1.356 and OpenCode 2.5.1.

## 1.0.1 — 2026-12-08

Fixes only.

- **A Claude Code session waiting for you shows as blocked.** A question with choices, or leaving
  plan mode with an empty plan, showed as idle. A working turn also shows as working with Claude
  Code's title mark turned off.
- **The context ring follows Claude Code 2.1.336 and later,** which counts how close a session is to
  compacting: its text and its estimate use that window, so they no longer disagree.
- **A tab or window closed while its agent was starting** stops that start. The agent could go on
  running with no tab, out of Stop's reach.
- **Hide, Move transcript to trash and Delete permanently** are no longer offered in the sidebar for
  a session whose saved tab has not opened yet.
- **OpenCode** tries another port when the one it was given is taken before its server starts.
- **Usage** no longer loses a click made while its figures arrive.
- **Validated with Claude Code 2.1.337.**

## 1.0.0 — 2026-12-03

The first release of Menkar, a desktop app for working with several coding-agent sessions at once.
Linux on amd64; macOS comes in 1.1.

- **Your agents, as they are:** Claude Code, Codex, Cursor and OpenCode, each in its own embedded
  terminal, with their existing sessions found and resumed. Menkar never types into a running agent.
- **Projects, tabs and windows:** sessions from any folder grouped by project, split panes, several
  windows, file tabs with a Markdown preview, all restored on the next start.
- **Each session's state** (working, blocked, idle, done) at a glance, with notifications.
- **The orchestration mode:** you talk to one session, which hands the work out as tasks to the
  others and brings you the decisions as topics, on a Board. Cursor takes part as a worker only,
  for now.
- **Usage:** time, tokens and cost per project and session, your own focus over the week, and
  `menkar usage` in the terminal, with an export as JSON or CSV.
- **Optional integrations**, each turned on and removable on its own, and Remote Control for
  Claude Code from your phone.
- **Private:** no telemetry, no update check, no crash reporting; only your agents connect to
  their services.
- **Install** from the APT or RPM repository, or the single `.deb` / `.rpm` from the release.
