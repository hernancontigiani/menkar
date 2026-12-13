# History of `docs/context.md`

> Replaced 2026-11-10: Preferences became the Settings window. It was:
  1–100, yellow below red) when `state.json` is read and when Preferences saves one; anything else
  Preferences shows at once. The agent-tablet import has no such settings, so they start at the

## The shape

> Left on 2026-11-10: replay removed from Menkar (decision 1.33).
    `cleanupPeriodDays` says otherwise, and with it go the replay, the details and the

> Left on 2026-11-11: agent-tablet leaves Menkar; what named it is said in Menkar's own terms or dropped (decision 1.68).
  Settings shows at once. The agent-tablet import has no such settings, so they start at the
  defaults.

## The shape (the cost since the last compaction)

> Left on 2026-11-11: the hook also kept for `resume` and `clear`, its record naming the pane, so a tab follows a cleared or resumed session (decisions 1.56, 1.57).
  - **The hook.** The `--settings` file also declares a SessionStart hook, two entries, matchers
    `startup` and `compact`. Its command is the statusline's own, with the argument
    `session-start` (`sessionStartHooks` in `settings.ts`). Checked in Claude Code 2.1.322's
    binary: the hook's stdin carries `session_id` and `source` (one of `startup`, `resume`,
    `clear`, `compact` or `fork`), and the matcher is compared with `source`.
  - **The record.** The hook writes `<cache>/session-starts/<id>.json` (`session_id`, `source`,
    `at`). It is not under `sessions/`, which main watches for readings.
  - **The baseline.** On its next run the statusline sees a record it has not used and keeps a
    baseline in `<cache>/cost-baselines/<id>.json` (`baseline_usd`, `start_at`): 0 after
    `startup`, the current total after `compact`. A resume leaves it, so the count goes on from the
    last compaction.
  - **Unknown.** `clear` and `fork` are not kept: whether their total starts again is not
    Menkar's to know. A session first seen with no record is taken as new when its total is below a
    cent, and otherwise as unknown, so its bar shows the total alone until it compacts. That covers
    sessions started outside Menkar, and those whose last compaction came before this.

> Left on 2026-11-12: the bar drops the all-time total (decision 1.87).
- **The cost since the last compaction** (2026-11-10): the bar shows it before the total
  (`set · 22% · $12.40 · $246.50 total`). The total is Claude Code's `cost.total_cost_usd`, which
  counts on across resumes. The cost since is the total minus a baseline, with no transcript read.
  - **"total"** is the bar's only word. The bar is not translated: the statusline runs inside
    Claude Code, and reads none of the app's settings.

## The shape

> Left on 2026-11-16: main also reads `compact` records, for the team block (decision 1.150).
    (measured, 2.1.322); null outside Menkar. Main watches the folder for `clear` and `resume`
    records naming a live pane, so the tab follows the pane's new session (`docs/sessions.md`).

> Left on 2026-11-19: the prompt hook also gives the away line alone, from the file's `away_since` (decision 1.188, plan 45).
    "UserPromptSubmit","additionalContext":…}}` with the inbox's text; otherwise, and on any

## `--settings`

> Left on 2026-11-17: a session in a project gets a per-project file in the cache.
- **`--settings`** (`src/main/context.ts` `sessionSettingsFile()`): before each Claude command, the
  app rewrites `<config>/claude-settings.json` (Menkar's statusline) and
  `<config>/chained-statusline.json` (the user's own command, or null), each only when its content
  changed. Nothing is written under `~/.claude` for this.

## Why

> Left on 2026-11-18: the statusline also imports the inbox's text, for the prompt hook (decision 1.178, plan 42).
- **The script imports only Node's modules, `paths.ts` and `clock.ts`** (with their `.ts`
  extensions), so the tests run it unbuilt, as a real process with real stdin, under plain Node. A

## The levels

> Left on 2026-12-11: red from 80 by default instead of 90 (the human, amends decision 1.22).
  settings `ring_warn` and `ring_full` (defaults 60 and 90), kept only as a pair (whole numbers
  1–100, yellow below red) when `state.json` is read and when Settings saves one; anything else
  is both defaults. The window redraws its rings from the settings it is pushed, so a change in
  Settings shows at once.

## The shape

> Left on 2026-12-11: OpenCode's context limit comes from Menkar's own server; its database's catalog changed key and format from 2.4.0.
- **OpenCode's reading** (`src/core/agents/opencode/context.ts`, measured by `opencode` on v2.3.0,
  2026-11-21): as its own footer counts it, every token (input, output, reasoning, cache read and
  write) of the session's last step that has them, after its last `compaction` row whose status
  is `completed`, over the model's `limit.context`, rounded to a whole percent. The limit is read
  from the model catalog OpenCode keeps in its own database (`kv`, key `models-dev:v2:catalog`,
  whose `body` is a JSON text of its own, keyed by provider and model, both quoted in the path),
  on the catalog's worker thread like every read of that database (~26–47 ms on a 10 MB catalog).
  **No reading** when the catalog row is not there (a fresh install keeps its bundled catalog in
  memory until its first fetch), when it does not know the model, or for a model of a provider the
  user defined in their own configuration; a limit the user overrides in their configuration is
  not in the database and is not read. `GET /api/session/<id>/context` was not used: it answers
  the window's messages, not a figure. It is refreshed at each turn's end.

## The shape

> Left on 2026-12-13: `list_sessions` lists the running sessions by default; a stopped one comes with `all: true` (decisions 1.247 to 1.249).
    stopped or parked keeps its figure in `list_sessions`. Only a full list from a later request
    replaces it, never an empty or a failed one. A limit the user changes in their configuration
    shows once the server starts again.
    started (a session stopped or parked since before a restart has a null `context` in
    `list_sessions`, unless an open one shares its folder; a tab whose server cannot start has no

## The shape

> Left on 2026-12-13: the statusline reads the maximum context wanted from the app's settings (plan 50, decision 1.248).
  - **The bar has no words.** It is not translated: the statusline runs inside Claude Code, and
    reads none of the app's settings.

> Left on 2026-12-13: the ring's thresholds are percentages of what it fills against (plan 50, 1.22 amended).
  change in Settings shows at once.

## The shape

> Left on 2026-12-13: the ring's look past the maximum context wanted (plan 50, D11 (a), 1.248).
    draws `over` as the whole red arc of `full` for now; the tooltip names both figures, "62% of
    400k (your maximum) · the model compacts at 1M".
