# AGENTS.md — Menkar

Menkar is a desktop app for working with several coding agents at once (Claude Code, Cursor,
Codex and OpenCode): a session list on the left, the real agent running in an embedded terminal on
the right, with projects, tabs, split panes, several windows, usage tracking and file tabs. It runs
the agents' real CLIs; it does not reimplement them. **Linux (Ubuntu first); macOS 26 or later on
Apple silicon, experimental (1.233); no native Windows** (1.190).

It was **written from scratch** in Electron and TypeScript from a written specification —
`docs/spec/` — not by translating any other program's files.

**Design decisions that constrain code are recorded here, as rules.** If a decision is not written
in this file, in `docs/` or in `plans/00-STATUS.md`, it is not decided anywhere a session can
read: ask rather than re-derive it.

## Where each thing lives

The axis is **how long each thing lives**. That decides which file a paragraph goes to, and keeps
what matters from being lost when a plan is deleted.

| Layer | Dies when | Lives in |
|---|---|---|
| What the app is, how to install and use it | Never | `README.md` |
| What the public site tells users, in English and Spanish, with its captures | When the app it describes changes | `site/` (its tone guide: `site/AGENTS.md`) |
| What the app must do, feature by feature, with the look to match | When the feature is built and its doc says it | `docs/spec/` |
| Rules that constrain code not written yet | When the code makes them obvious | This file |
| How a subsystem is built and why that way | With the code it describes | `docs/<subsystem>.md`, one row in the table below |
| What is deliberately deferred, with its trigger | When the trigger fires | `docs/NOT_BUILT_YET.md` |
| What is decided, open, and in flight | Kept current, never a narrative | `plans/00-STATUS.md` |
| Text that stopped being true: a previous rule, a closing note | Never; it only grows | `docs/history/`, never loaded |
| How something will be built | **When it is executed** | `plans/NN-*.md` |
| How a plan is written, executed and closed | Never | `plans/README.md`, `plans/ROLE-*.md` |

`docs/` is internal: it is not a published site.

**Subsystem docs** (one row each, with *when* to open it):

| Doc | Open it when |
|---|---|
| `docs/spec/README.md` | Building any feature: the index of what Menkar must do and how it looks |
| `docs/toolchain.md` | Changing the build, the checks in `npm run ci` or `npm run ui-check`, or adding a dev dependency |
| `docs/foundations.md` | Logging, writing the app's JSON state, adding a user-visible string, or opening a SQLite database |
| `docs/packaging.md` | Changing the .deb, its post-install, the sandbox profile, or anything installed outside `/opt/Menkar` |
| `docs/sessions.md` | Finding, reading or naming sessions, watching the agents' folders, or the sessions' keys of `state.json` |
| `docs/projects.md` | Projects, groups, membership, windows and tabs as data, or `projects.json` |
| `docs/window.md` | The window, its look and themes, tabs and panes, starting or closing an agent, several windows, quitting |
| `docs/files.md` | File tabs, the editor, the Markdown preview, `menkar open`, or what is read only |
| `docs/project-files.md` | The per-project files and private folders, the sidebar's Files section, bringing a file in, or how a session is granted its files folder |
| `docs/usage.md` | Measuring time, tokens or cost, reading or writing the usage history, or `menkar usage` |
| `docs/agent-state.md` | Reading what an agent is doing from its terminal, the shown states, counts and notifications |
| `docs/context.md` | The statusline, `--settings`, the context reading, or anything written to `~/.claude/settings.json` |
| `docs/classifier.md` | Classifying turns: what is sent to Haiku and how, the hourly and earlier-turns runs, the evaluation |
| `docs/preferences.md` | Preferences, About or the Usage window: a setting's row, applying it to every window, restarting, the integrations' page |
| `docs/chat.md` | Chat tabs and their processes, the permission card, the MCP servers browser, Open in Ghostty |
| `docs/session-control.md` | Menkar's MCP server, renewing or starting a session from an agent, parents, waking a session, or the skills plugin |
| `docs/orchestration.md` | The orchestration mode: its marks, topics and tasks, the sidebar's one view, the Board, the first-time card and its guide, `Ctrl+\`` in the orchestrator's tab |
| `docs/release-checklist.md` | Cutting a release: what the human checks on a real desktop before a build is called a version |
| `docs/agents.md` | Adding or changing a coding agent: its kit, its descriptor, the registries, and the rule that keeps agent names out of shared code |
| `docs/agent-versions.md` | Checking a coding agent's new version, or which one Menkar is validated with |
| `docs/site.md` | The public site under `site/`: its pages' extensions, the captures and their seed, the site's checks, its deploy |

## Product rules the code must hold

Each one is broken by an ordinary-looking line of code.

- **The agents' data is read, never rewritten.** No code edits a transcript, `~/.claude.json` or
  anything else an agent owns. The only writes under `~/.claude` are the ones the user starts and
  confirms (moving a transcript to the trash, deleting it). **Any new write there is a decision for
  the human, recorded in `plans/00-STATUS.md` before the code** that does it exists.
- **What the app adds to Claude's settings (`~/.claude/settings.json`) goes through one integrations
  menu**: nothing is installed by default or as a side effect, each piece is accepted on its own and
  removable on its own, leaving the rest of the file as the user had it. **What the app needs in the
  sessions it starts goes with `--settings`**, never into that file.
- **The app's own state lives in its own directories** — on Linux `$XDG_CONFIG_HOME/menkar/`,
  `$XDG_CACHE_HOME/menkar/`, `$XDG_DATA_HOME/menkar/`; on macOS
  `~/Library/Application Support/menkar/` (its `data/` inside) and `~/Library/Caches/menkar/`, from
  the home alone, since the programs the agents run need them too — never next to an agent's files.
  Paths are resolved through one module.
- **A session's name is the one Claude has** (`claude -n`, `/rename`). The app never keeps a second
  name for a session that Claude already named.
- **A session belongs to one project at most, runs only while it has a tab, and is in at most one
  tab across every window; a project is open in at most one window.** A saved tab of a project not
  yet shown since start waits, unstarted, until its project is shown (decision 1.32). **In the
  orchestration mode a worker's tab may be in the background — not drawn in the strip, its process
  and screen kept — or in its project's one peek tab (decision 1.176); closing a worker's tab sends
  it there, and only Stop, parking, its task closing, its project prepared to close and ready
  (decision 1.270), removing or deleting it, its window closing or quitting end it.**
- **The app's own state is JSON** (`state.json`, `projects.json`), written whole through a temporary
  file and a rename. **The one exception is the usage history**, SQLite in the data directory: a
  file from a newer app is left untouched and an unreadable one is moved aside, never deleted.
- **Nothing is encoded into a session's name**: categories, projects and status are the app's own
  data.
- **Nothing leaves the machine.** No telemetry, no update check, no crash reporting, no remote
  font or script in the UI. The app makes no network connections of its own; only the agents it runs
  do. The renderer's Content-Security-Policy allows nothing remote.
- **Every user-visible string goes through `t()`** (the i18n module), and an error shown to the user
  is our own sentence, never an exception's message.
- **Nothing is typed into a running agent's terminal on the user's behalf**: at a permission prompt
  an Enter approves the highlighted choice, and a half-written message would be sent.
- **License: GPL-3.0-or-later.** Credit to Agent Session Manager is one line in `README.md` and
  About, with no link; no code is carried over from it, and nothing names agent-tablet.
- **A change to a screen the site captures recaptures it** (`npm run captures`), and each image
  that changed is opened and signed off (`npm run captures:reviewed`) in the same change: the site
  shows the app as it is, and `npm run ci` fails on an image nobody signed off.

## TypeScript and Electron

- **TypeScript `strict`, no `any`** (an unavoidable one is line-scoped with its reason). `tsc` stays at
  zero errors; Biome lints and formats.
- **Node 24 LTS and npm 11** (`.nvmrc`), the Node Electron runs; `.npmrc` refuses versions under
  7 days old and fails on an install script `allowScripts` does not name. A runtime dependency is
  justified in the plan that adds it: it ships in every installer. The one native module,
  node-pty, is rebuilt for Electron.
- **Three layers, and the line between them is the architecture:**
  - `src/core/` — the logic (sessions, transcripts, projects, usage, providers, agent state):
    **imports nothing from Electron and nothing from the DOM**, tested with Vitest on plain Node.
  - `src/main/` — Electron's main process: windows, ptys (node-pty), files, the IPC handlers; thin,
    calling `core`.
  - `src/renderer/` — the UI: plain TypeScript and DOM with xterm.js, no UI framework unless a plan
    justifies one. It talks to main only through the preload's typed API.
- **What differs per coding agent lives behind one interface per concern, one implementation per
  agent** (starting, transcripts, state, waking, the MCP's mounting…), chosen once from the session's
  agent: shared code never branches on an agent's name, and a change to one agent's implementation
  cannot break another's (1.135), enforced by `scripts/check-code-rules.mjs`. How it is organised
  is the multi-agent architecture's to decide.
- **What differs per operating system lives in `src/main/platform/`**: one interface, `Platform`,
  one implementation per system (`linux.ts`, `darwin.ts`), chosen once. Shared code asks
  `platform()` and never reads `process.platform`, enforced by `scripts/check-code-rules.mjs`.
- **IPC is typed once**: one module declares every channel and its payload, imported by main,
  preload and renderer. `contextIsolation` on, `nodeIntegration` off, `sandbox` on for the renderer.
- **Never block the main process or the renderer.** Reading transcripts, scanning folders and SQLite
  work run off the UI path (async I/O, a worker or a utility process); the renderer only renders.
- **Paths are resolved when called, not at import**, through the paths module, so a test points
  them at a temporary directory.
- **Time is read only through `src/core/clock.ts`**, or passed in: idle timers and cost windows must
  be testable at 23:59 and across midnight. A test fails on `Date.now()` / `new Date()` elsewhere.
- **Errors are handled at the boundary they come from, once**: no empty `catch`; a broad one names
  what it expects and logs what it swallows.
- **Usage numbers come only from `src/core/usage/`**: the window, the CLI and anything later read
  them there, so one definition of a turn holds everywhere.
- **Logging goes through one module**; identifiers go in structured fields, not in the message.
- **xterm.js calls a custom key handler for keydown and keypress alike**: a key the app handles is
  blocked for every event type, or the terminal still receives it.
- **A rule about the shape of the code** is enforced by a test that reads the source (the TypeScript
  compiler API or a parse), not by `grep`.
- Writing a test: `.claude/rules/ts-tests.md` loads on its own when a test file is touched.

## Local CI

**On a pull request the hosted CI is the gate** (`docs/toolchain.md`, "The hosted CI"): `npm run
ci`, the e2e suite and every commit's sign-off, on GitHub; a PR does not merge while it is red.
**`npm run ci` is the same gate run locally**, and a change is not done until it passes: Biome (lint
and format check), `tsc --noEmit`, Vitest, and the history check (no line left a decision document
without reaching its history). Report the result with its output when a change is reported done; a
skipped step is said to be skipped. Outside `npm run ci`: `npm run ui-check` (Playwright on the real
Electron app under `xvfb-run`) for anything the user sees, which the hosted CI also runs.

## How work moves: design → plan → execute → review

Work larger than a single change goes through `plans/`. The method is `plans/README.md`. Each role
is loaded with a skill:

| Skill | When |
|---|---|
| `/design-plan` | Writing a plan another session can execute without rethinking it |
| `/execute-plan` | Building a written plan, block by block |
| `/orchestrate` | Deciding what goes next and what runs in parallel, writing a launch prompt, closing a plan |
| `/audit-architecture` | Asking whether a subsystem can change or grow without touching everything |
| `/review-branch` | Reviewing changes for regressions before they are committed |
| `/compact-safe` | Before a context compaction, and right after one |

- **Roles:** the `set` session (at this repository's root) designs the plans, writes their launch
  prompts in `prompts/`, reviews what is built and commits it; a worker started per task
  (`menkar-t<N>`, 1.118) executes it, at most three at once (the project's cap, 1.153): never
  two on one file. **`set` decides who executes what** (1.55).
- **Decisions belong to the human.** When a choice is theirs, ask with concrete options and **one
  recommendation**, with the case in view (a screenshot, the real volume), then record it with its
  date in the file that owns it. Where something goes in the UI is a decision, not a deduction.
- **Verify against the tree before asserting.** Not the old plan, not memory, not a subagent's
  report.
- **No abstraction without a consumer.** Defer it with its trigger in `docs/NOT_BUILT_YET.md`.
- **See a test fail before trusting it**: run a new check once against an injected defect.
- **A number written in prose is asserted by a test or not written.**
- **An enum that crosses a boundary has a parity test** — between what the statusline writes and what
  the app reads, between main and renderer.
- **A session sees its own UI change through Playwright on the real Electron app under `xvfb-run`**,
  never on the human's display and never with the human's running instance.
- **The human tests by hand, with their own data.** Their config, their sessions and their
  `~/.claude` are not touched to set up a test or a demo; ask first.

## Git and the shared tree

Several sessions work on this tree at once.

- **Every change reaches `main` by a pull request**, merged by squash (one commit per PR, linear
  history). After reviewing, when the human has asked it to, `set` opens the PR with
  `scripts/pr.mjs` from the paths it names (a `feature/…` or `fix/…` branch, signed off for the DCO
  check) and brings local `main` up after the merge with `pr.mjs synced`: **`set` never checks out a
  branch in the shared tree.** Releases are `vX.Y.Z` tags; a fix for an older version goes on
  `release/X.Y`, cut from its tag.
- **Execution sessions do not commit, branch, tag or push.** Stage **by path**, never `git add -A`
  or `.`.
- **No command that moves someone else's tree**: no `stash`, `checkout`, `reset`, `clean`.
- **Stop a process by PID, never by pattern** — the human's own instances run too. Format and lint-fix
  your own paths, never the tree.
- **A file you created as new that `git status` shows as modified was not new**: look first.

## Comment conventions

- **The default is no comment.** A comment is earned only when deleting it would lose something the
  identifier, the value and the surrounding code cannot express — almost always a footgun.
- **Never cite a document by name or section in a code comment**; inline the *why*.
- **A comment carries the WHY, never a restatement of the line below it.** Say it once.
- **Verify a factual claim before leaving it in a comment.**
- **Don't hedge a permanent decision as if it were temporary.**
- **Don't describe the other side of a boundary.**

## What earns a document

**The code is the source of truth for anything the code can answer.** A markdown file earns its
place only when it records what the code cannot: intent and why-not, what is deliberately unbuilt,
work planned but not built.

- **A plan for shipped work is deleted** once each part has moved to the file its header declares.
- **A doc never cites a plan by path**: plan paths die on delivery.
- **Decisions are written as current state with a date.** The sequence — what was decided first and
  later reversed — goes verbatim to `docs/history/` in the same change; the history check enforces
  it.
- **This file holds only what constrains code that doesn't exist yet, and stays under 300 lines.**

## `CHANGELOG.md`

One section per version, the release notes' only source; written only with the human's approval.

## Language

**Everything in this repository is in English**: code, comments, docs, plans, commit messages. The
conversation with the human may be in Spanish. User-visible strings are English in the code and
translated through the i18n catalogs.

**Text people read (a PR's title and body, the changelog, the docs, the app's strings) starts with a
verb that says what the change does, and names the concrete thing.** Never end on "what changes",
"what matters" or "what's needed": if the reader can ask "which ones?", write the answer. Not "a
judge's panel cut to what changes" but "show only the editable fields in a judge's panel".
