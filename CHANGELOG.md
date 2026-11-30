# Changelog

## 1.0.0 — 2026-11-30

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
