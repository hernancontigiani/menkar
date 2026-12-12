# History of `docs/preferences.md`

## The shape

> Replaced 2026-11-09 by decision 1.24: Usage has no parent window.
- **Each is a child window of the main window that asked** (`src/main/windows.ts`):
  `openPreferences(parent, page?)` and `openAbout(parent)` are modal over it, as the spec's dialogs
  are; `openUsage(parent)` is not, and there is one per main window. b1's ⚙ menu, `Ctrl+,` and
  `Ctrl+B s` call them through the workspace's `openPreferences`, `openUsage` and `openAbout`
  actions.

> Replaced 2026-11-09 by decision 1.24 (Usage has no parent):
- **Child windows, not dialogs inside the main window**: a page of their own keeps Preferences,


> Replaced 2026-11-10: Preferences, About and MCP became one Settings window of its own, with sections; transcript retention joined the integrations. It was:
# Preferences, About and the Usage window — how they are built
- **Preferences and About are child windows of the main window that asked**
  (`src/main/windows.ts`): `openPreferences(parent, page?)` and `openAbout(parent)` are modal over
  it, as the spec's dialogs are. **Usage is a window of its own** (decision 1.24, 2026-11-09):
  `openUsage(opener)` gives it no parent, since GNOME's mutter keeps a child window attached to its
  parent and the parent then takes no clicks while it is open. There is still one per main window,
  scoped to that window's project (decision 1.15); closing the opener leaves Usage open and reloads
  it, now showing every project. b1's ⚙ menu, `Ctrl+,` and `Ctrl+B s` call them through the
  workspace's `openPreferences`, `openUsage` and `openAbout` actions.
- **Each has its own page** (`src/renderer/{preferences,about,usage}.html`, their own entries in
  `electron.vite.config.ts`) and imports the main window's `look.ts`, `dom.ts` and `i18n.ts`
  every window at once (agent-tablet reached only the window that opened Preferences).
- **Integrations**: the status line switch calls `installStatusline` / `removeStatusline`
  (`docs/context.md`). A refused change comes back with our sentence, shown for 8 s, and the switch
- **Windows of their own, not dialogs inside the main window**: a page of their own keeps Preferences,
  About and Usage out of the main window's renderer, which another session builds, and gives the
- e2e under `npm run ui-check`: `e2e/preferences.spec.ts` (the General page, themes reaching every
  window, languages, Restart now with nothing running and with a session running),

> Replaced 2026-11-10: a size with the default family is now stored. It was:
  already read.

## The shape

> Left on 2026-11-10: Appearance gained Terminal colors (decision 1.42).
  - Appearance holds everything visual: the scheme, the style, the theme, Interface size, and the
    font of the terminals and the file editor. Terminal keeps only behaviour, the scrollback
    (decision 1.36).

## The shape

> Left on 2026-11-10: Restart now no longer asks, even with sessions running (the human, 2026-11-10: its question opened behind Settings).
  calls the workspace's `quitApp()` (one question for the running sessions, the layout saved), and
  registers `app.relaunch()` only once that quit was confirmed, so a cancelled restart never
  relaunches later (decision 1.10).

## Checks

> Left on 2026-11-10: Restart now no longer asks, even with sessions running (the human, 2026-11-10: its question opened behind Settings).
  Restart now with nothing running and with a session running),

## Checks

> Left on 2026-11-10: Restart now asks about unsaved file edits first, on the Settings window (the human, 2026-11-10).
  and a next start on the same directories resuming it in its tab),

## Why

> Left on 2026-11-11: agent-tablet leaves Menkar; what named it is said in Menkar's own terms or dropped (decision 1.68).
  system font chooser. The setting keeps agent-tablet's form, `"Family Size"`, which the terminals
  already read. A size with the default family is stored as `monospace <size>` (2026-11-10), the alias

## The shape

> Left on 2026-11-18 (plan 43, block 7e): the Usage window has three sections, three paths and one `latestOnly()`.
- **The Usage window** asks `usage:view` for a period. Main runs a pass on the same one-at-a-time
  runner as the hourly pass, then builds the Totals and one report per bar in the usage query worker
  (`src/main/usage-query-worker.ts`). The chart's series, axis and labels are computed in core
  (`src/core/usage/chart.ts`, Node-free); the page only draws them. A report that arrives after
  another period was chosen is dropped.

## Checks

> Left on 2026-11-18 (plan 43, block 7e): the three sections' specs are listed.
  `e2e/usage-window.spec.ts` (periods, the stepper, Totals and By day; screenshots in
  `test-results/usage/`).

> Left on 2026-12-12: the Mac's fonts come from `queryLocalFonts()`.
- **The Font row lists the installed monospace families (`fc-list`) with a size**: Electron has no
  system font chooser. The setting's form is `"Family Size"`, which the terminals read. A size with the default family is stored as `monospace <size>` (2026-11-10), the alias
  the terminals fall back to, and the row shows it as the default again. It used to store nothing,
  so a size change with the default family was lost. The default family at 10 pt stays the empty
  setting.
