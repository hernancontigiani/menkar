# Context — the statusline, `--settings`, the reading, the integrations

How full each session's context window is, and what Menkar adds to Claude Code's settings. The
code says what each step does. This file keeps why it is shaped this way. The ring and the
Integrations page are still `docs/spec/context.md` until they are built.

## The shape

- **The statusline** (`src/core/context/statusline.ts`) is a program of its own. It is built to
  `out/main/statusline.js` by a third main entry in `electron.vite.config.ts`. Claude Code runs it
  after each assistant message as `ELECTRON_RUN_AS_NODE=1 '<menkar binary>' '<…/statusline.js>'`.
  It writes the session file (`<cache>/sessions/<id>.json`) and appends one line to
  `<cache>/usage.jsonl`, which the usage report reads. It prints the bar, or the user's own
  statusline when there is one to chain to.
- **`--settings`** (`src/main/context.ts` `sessionSettingsFile()`): before each Claude command, the
  app rewrites `<config>/claude-settings.json` (Menkar's statusline) and
  `<config>/chained-statusline.json` (the user's own command, or null), each only when its content
  changed. A session in a project is given instead `<cache>/claude-settings/<project id>.json`:
  the same settings plus `permissions.additionalDirectories` naming the project's files folder
  (2026-11-17; why not `--add-dir`: `docs/project-files.md`). Nothing is written under `~/.claude`
  for this.
- **What the `--settings` file holds for Menkar's MCP server** (2026-11-11; the server, the
  files and why are in `docs/session-control.md`). Three keys besides the statusline and the
  SessionStart hooks (`writeSessionSettings`, `turnEndHooks` in `settings.ts`):
  - **A Stop hook**, the statusline's command with the argument `turn-end`. At each turn's end it
    writes `<cache>/control/turn-ends/<pane>.json` (`session_id`, `at`) for the pane it runs in,
    and nothing outside a Menkar pane. `turnEndsDir()` repeats the folder because the statusline
    runs under plain Node in its tests and cannot import the control module; a test holds the two
    equal.
  - **A `UserPromptSubmit` hook** (decision 1.178, 2026-11-18; `promptSubmitHooks`), declared in
    every session Menkar starts, since the orchestrator's mark can move to a running session that
    never re-reads its settings. Its command is `if [ -f <cache>/control/inbox/"$MENKAR_PANE".json ];
    then <statusline command> prompt-submit; fi`, with `"timeout": 5`: a pane with no inbox file
    never starts Electron. With the argument `prompt-submit` (`runPromptSubmit`) it reads the pane's
    inbox file, which main alone writes (`docs/session-control.md`, the orchestrator's inbox), and
    when its `session_id` is stdin's prints `{"hookSpecificOutput":{"hookEventName":
    "UserPromptSubmit","additionalContext":…}}` with the inbox's text, or with the away line alone
    when the file holds no entry but `away_since` (decision 1.188); otherwise, and on any
    failure, nothing. It always exits 0 with nothing on stderr (an exit 2 would block the prompt),
    writes nothing, and does not read the prompt. `inboxDir()` repeats the folder, held equal to
    `controlPaths().inbox` by a test. What reached the model is read from the transcript, not
    from the hook. **Measured** by `claude-cli` on Claude Code 2.1.327 (2026-11-18, throwaway homes):
    the hook runs on a typed prompt, a skill's slash command, a `[Menkar]` wake, a peer's
    SendMessage, a message queued mid-turn and the first prompt of `claude "<p>"` or `--resume`,
    never on `/clear`, `/compact`, `/model` or `/rename`; the model sees `additionalContext` and
    the screen shows nothing of it; the transcript gets an `attachment` record of type
    `hook_additional_context`; up to 10,000 characters arrive whole; a hook of the user's own
    settings runs beside it; another hook exiting 2 blocks the prompt and leaves no record; a
    queued message withdrawn with Up leaves none either.
    The file's `standing` lines (decision 1.217) are given the same way: after the away line, even
    with no entry (`docs/session-control.md`, the sends line).
  - **`permissions.allow: ["mcp__menkar"]`**: Menkar's own tools run without a prompt in every mode
    (measured, 2.1.322). They act only on Menkar's tabs.
  - **`crossSessionInbound: "accept"`**: Menkar's wake messages are delivered. Without it, a session
    that bypasses permission prompts holds each one behind a card. The cost: in that mode, a message
    any local process of the user posts is delivered without the card. Only the user's own processes
    can reach the socket, and a message can never answer a permission prompt.
- **The cost since the last compaction** (2026-11-12): the bar shows it, and no all-time total
  (`set · 22% · $12.40`). The total is Claude Code's `cost.total_cost_usd`, which counts on across
  resumes. The cost since is the total minus a baseline, with no transcript read.
  - **The hook** (2026-11-11). The `--settings` file also declares a SessionStart hook, four
    entries, matchers `startup`, `resume`, `clear` and `compact`. Its command is the statusline's
    own, with the argument `session-start` (`sessionStartHooks` in `settings.ts`). Checked in
    Claude Code 2.1.322's binary: the hook's stdin carries `session_id` and `source` (one of
    `startup`, `resume`, `clear`, `compact` or `fork`), and the matcher is compared with `source`.
    After a `/clear`, `session_id` is the new id and nothing names the old one.
  - **The record.** The hook writes `<cache>/session-starts/<id>.json` (`session_id`, `source`,
    `at`, `pane`). It is not under `sessions/`, which main watches for readings. `pane` is
    `MENKAR_PANE`, which every agent pane's pty carries and the hook inherits through Claude Code
    (measured, 2.1.322); null outside Menkar. Main watches the folder for `clear`, `resume` and
    `compact` records naming a live pane. On `clear` and `resume` the tab follows the pane's new
    session (`docs/sessions.md`); on any of the three the pane's team block is looked at again
    (`docs/session-control.md`, "The team block", 2026-11-16).
  - **The baseline.** On its next run the statusline sees a record it has not used and keeps a
    baseline in `<cache>/cost-baselines/<id>.json` (`baseline_usd`, `start_at`): 0 after
    `startup` and after `clear`, the current total after `compact`. A resume leaves it, so the
    count goes on from the last compaction.
  - **After a clear the total starts again.** Measured 2026-11-11 with Claude Code 2.1.322 run
    against a local stand-in for the API, in a throwaway home: the new id's first statusline run
    showed `total_cost_usd` 0, and after its first turn the cost of that turn alone.
  - **Unknown.** `fork` is not kept: whether its total starts again is not Menkar's to know. A
    session first seen with no record is taken as new when its total is below a cent, and otherwise
    as unknown, so its bar shows the total alone until it compacts. That covers sessions started
    outside Menkar, and those whose last compaction came before this.
  - **What it misses.** The baseline is the total at the first statusline run after the
    compaction, so the cost of that first turn falls before it.
  - **The bar has no words.** It is not translated: the statusline runs inside Claude Code. Of
    the app's settings it reads one, the maximum context wanted (below).
- **The reading** (`reading.ts`, `tracker.ts`): the session file when it is newer than the
  transcript's last assistant message, otherwise an estimate from that message. At most one read is
  in flight per session, plus one re-read. Main watches the sessions folder and sends every window
  `context:reading`. The window calls `trackContext(sessionId, transcript)` for each session it
  shows.
  - **What a reading carries** (2026-12-13): beside the percentage, the window and the
    source that the ring draws, the context in `tokens` (the fresh report's `input_tokens`, else
    the estimate's sum), the `baseline` the agent's percentage leaves out (0 but for Codex's
    12,000), `activeAt` (the last main-chain assistant message, in Unix seconds) and `cache`
    (`until`, `ttl`, in seconds). Each agent fills what it can in its own kit: OpenCode its last
    step's tokens and the step's `time.completed`; Codex its last token count's tokens and
    timestamp; only Claude gives `cache`.
  - **The cache, Claude Code's report first.** The statusline writes `prompt_cache.ttl` as
    `cache_ttl` (`"5m"` 300, `"1h"` 3600, anything else null) and `prompt_cache.expires_at` as
    `cache_expires_at` (a finite number, else null); both null before the first response or on an
    older Claude Code, and the statusline never fails on them. A fresh report with both gives
    `until = cache_expires_at − CACHE_MARGIN_S` (60): Claude Code counts the expiry from the
    response, and the server refreshed the cache when it read the request.
  - **The fallback** (no fresh report with them): from the same tail read, skipping subagent
    (`isSidechain`) records, whose cache is their own, the last assistant message that wrote the
    cache gives the life: a 1-hour part and no 5-minute part is 3600, anything else 300, the
    shorter so it is never said warm too long; `until` is that message's time plus the life, less
    the margin. A write before the tail is not looked for. No write at all gives `cache: null`.
    The prompt suggestion refreshes the cache with no record (measured by `claude-cli`), so the
    reading can under-state the life, the safe side.
  - **Who is told.** The windows are pushed a reading only when what they draw changes
    (`sameReading`: percentage, window, source), not at every reply. Main's snapshot is republished
    when the tokens to the thousand, `activeAt` or the cache change (`sameForSnapshot`,
    `ReadingTracker.onSnapshotChange`), through its 250 ms debounce. Warm or cold is never written:
    the reader of `until` decides at its own moment.
- **The window a Claude percentage counts against** (the human, 2026-12-07: Menkar follows Claude
  Code, so the percentage says how close the session is to compacting). Since 2.1.336 that is the
  auto-compact window, which the status line does not report; `context_window_size` stays the
  model's full one. The estimate and the tooltip use the same window, derived in `reading.ts`.
  - **The formula** (read and measured by `claude-cli` on 2.1.337, 2026-12-07):
    `Math.round(100 * total_input_tokens / window)`, clamped to 0–100, over the smaller of the
    auto-compact window and the full one. The window is any integer from 100,000; its default
    depends on the model and the account, so no default is written in the code.
  - **A range, not a figure.** A whole percent leaves a range of windows: about ±2% at 25%, ±17% at
    3%. Main keeps each session's range in memory and narrows it with each report. It starts again
    when the model or the full size changes, or when a report's range does not meet it, which is a
    changed setting.
  - **What is said** is the full window while the range allows it, which is how an older Claude Code
    or auto-compact off comes out with no check of the version; otherwise the largest multiple of
    the roundest step in the range (100k, 50k, 10k, 5k, 1k). Narrowing keeps that choice until a
    report rules it out, so the label does not go back and forth.
  - **With nothing to derive from** (0%, no percentage, no tokens) the range already known is kept,
    else the full window is used. After `/compact` the report is null until the next reply, so the
    range is what keeps the estimate on the same window.
  - **What it misses.** The range is not saved: after a restart it starts from the last report. If
    that report says 100%, only the window's upper bound is known and the label can be too large.
    An odd setting may be said a little off until the percentage grows.
- **OpenCode's reading** (`src/core/agents/opencode/context.ts`, measured by `opencode` on v2.3.0,
  2026-11-21, and on 2.5.1, 2026-12-11): as its own footer counts it, every token (input, output,
  reasoning, cache read and write) of the session's last step that has them, after its last
  `compaction` row whose status is `completed`, over the model's `limit.context`, rounded to a whole
  percent. The tokens are read from its database, on the catalog's worker thread. It is refreshed at
  each turn's end, and when the limit becomes known or changes (`ContextSource.onChange`).
  - **The limit comes from Menkar's own OpenCode server** (`src/main/agents/opencode/limits.ts`):
    `GET /api/model?location[directory]=<the session's folder>`, the model matched by `providerID`
    and `id`. It knows the providers and the limits the user set in their own configuration. The
    catalog in OpenCode's database is not read: its key and its format change between versions.
  - **When it asks:** a reading never waits for the server and never starts it. What is known is
    given at once, and the server is asked behind it: once per server and folder, and again when a
    model is missing, at most every `ASK_EVERY_MS`. On 2.5.1 the first list asked for each folder
    is empty and a later one full: empty means not known yet, and is asked again up to
    `EMPTY_TRIES` times.
  - **Only for a session a pane shows.** The request makes OpenCode load the folder: it starts the
    folder's MCP servers and plugins and watches its files, until 60 idle minutes pass (measured by
    `opencode` on 2.3.0 and 2.5.1, 2026-12-11; the hour read in its source). For an open tab the
    folder is normally loaded already. A stopped or parked session shows what is known, and its
    folder is never asked for on its account.
  - **What is kept:** a limit learned stays in memory when its server stops, so a session then
    stopped or parked keeps its figure in `list_sessions { all: true }`. Only a full list from a
    later request replaces it, never an empty or a failed one. A limit the user changes in their
    configuration shows once the server starts again.
  - **No reading** while the limit is not known: no server has answered for the folder since Menkar
    started (a session stopped or parked since before a restart has a null `context` in
    `list_sessions { all: true }`, unless an open one shares its folder; a tab whose server cannot
    start has no
    ring), or the server does not list the
    model. Accepted on 2026-12-11, rather than a second source that could be stale.
  - `GET /api/session/<id>/context` was not used: it answers the window's messages, not a figure.
- **The levels** (`levels.ts`, decision 1.22): one definition, `level(percentage, thresholds)`,
  read by the ring (`src/core/ring.ts`) and re-exported by `reading.ts`. The thresholds are the
  settings `ring_warn` and `ring_full` (defaults 60 and 80, 2026-12-11), kept only as a pair (whole
  numbers 1–100, yellow below red) when `state.json` is read and when Settings saves one; anything
  else is both defaults, but for a yellow of 80 to 89 saved with no red: it was saved when red was
  90 by default, and reads with that red. Editing that yellow in Settings saves the red with it, so
  the red shown does not move. The window redraws its rings from the settings it is pushed, so a
  change in Settings shows at once. The thresholds are percentages of what the ring fills against:
  the maximum context wanted when one applies, else the window (1.22 amended, 2026-12-13).
- **The maximum context wanted** (`context_max`, the human, 2026-12-13, decisions 1.246 and 1.248):
  one global setting in tokens, 0 for none, else 100,000 to 2,000,000 (`contextMaxOf`, the range a
  test asserts); a value out of range in `state.json` reads as none. `againstMax(reading, max)` in
  `levels.ts` gives what every percentage Menkar shows counts against — the ring, a tab's and a
  group's fullest (`fullestOf`), the tooltip, the snapshot's `context` and `contextLevel` — and a
  test reads the source with the compiler so that no other module reads a `Reading`'s own
  `percentage` (`levels.ts`, `reading.ts` and the agents' readers may).
  - **No maximum, one at or above the window, or a reading without tokens:** the reading's own
    percentage, unchanged, and not over: nothing moves for a user who never sets it, an unclamped
    estimate past 100 included.
  - **A maximum below the window:** `round(100 × (tokens − baseline) / (max − baseline))`, not
    clamped (`list_sessions`' 120 is 20% past it, D12), and `over` when the tokens pass the
    maximum; the baseline keeps Codex's figure its footer's. **Only `over` sets the level `over`**
    (`levelOf`), never a percentage past 100, which an estimate reaches with no maximum. The ring
    draws `over` as a whole arc in a brighter red than `full`'s with a filled centre (D11 (a),
    1.248, from screenshots): no motion in a list of many rings, and the centre reads at 14 px; an
    estimate past it is faded like every estimate, its centre too. The tooltip names both figures,
    "62% of 400k (your maximum) · the model compacts at 1M".
  - **It runs where its reader is:** main for the snapshot (`contextFields`), the window for the
    ring, both from the same settings; a change of `context_max` republishes every snapshot with the
    thresholds (`levelsMayChange`) and is pushed to the windows, which redraw.
  - **Menkar's statusline bar counts against it as the ring does** (D20 (b), 1.248): at each run
    the statusline reads `settings.context_max` from the app's `state.json` (`appStateFile`), with
    the key and range held equal to the app's by a test, since it imports neither. With the maximum
    below `context_window_size` and `total_input_tokens` known, the bar's percent is
    `100 × total_input_tokens / max`, not clamped; otherwise Claude Code's `used_percentage`. A
    missing, unreadable or malformed `state.json` gives that bar. The session file keeps Claude
    Code's own `percentage`: the reader applies the maximum once, itself. Nothing is written for
    Claude Code, and its auto-compact is not changed.
- **The integrations** (`integrations.ts`): turning the statusline on or off in
  `~/.claude/settings.json` keeps a byte copy of the file first and records what was installed and
  what it replaced in `<data>/integrations.json`. It refuses to remove a statusline the user changed
  since. The other keys of both files are kept. The record and the backups live in the data
  directory (decision 1.10), since the cache can be cleared.
- **Transcript retention** (2026-11-10) is a second piece of the same kind, the record's
  `retention` key.
  - **Why it exists:** Claude Code deletes a transcript 30 days after its last change unless
    `cleanupPeriodDays` says otherwise, and with it go the details, the export and the
    classifier's input.
  - **Turning it on** sets that key to `RETENTION_DAYS`, 3650. Ten years reads as "keep them" and
    stays an ordinary number; `0` does not mean "forever" there. A larger value the user already
    set is kept, so turning it on never shortens retention.
  - **The record** keeps `{ installed, previous }`.
  - **Turning it off** puts `previous` back, or deletes the key when there was none. It is refused
    when the file no longer holds `installed`.
  - **What the section says first** (`retentionStatus`, read-only, again each time it is shown and
    after each change): the value in the file, which is never a constant. When the key is absent,
    Claude Code's own default applies, `CLAUDE_DEFAULT_CLEANUP_DAYS` (30, its documented default),
    and the text says "Not set" so it never reads as a value from the file. A file it cannot read,
    or a value that is not a number, gets our sentence.

## Why

- **Electron's own binary as Node.** Windows has no `python3` or `node` to count on, and the
  statusline must run whether or not Menkar's window is open. On 2026-11-08 the packaged app
  (`release/linux-unpacked/menkar`) was checked running the script straight from inside `app.asar`
  under `ELECTRON_RUN_AS_NODE=1`: it printed the bar and wrote both files, so nothing has to be
  unpacked from the asar.
- **The script imports only Node's modules, `paths.ts`, `clock.ts` and
  `orchestration/inbox-text.ts`** (with their `.ts` extensions; each imports nothing of Menkar's
  beyond these and holds nothing Node's type stripping cannot run), so the tests run it unbuilt,
  as a real process with real stdin, under plain Node; a test reads its import declarations. A
  statusline that throws shows an error in every Claude session, so every failure ends in a bar.
- **One declaration per boundary.** The session file's keys (`SESSION_KEYS`) and the usage line's
  keys (`USAGE_KEYS`) are declared in the script. The readers declare the keys they use
  (`CONTEXT_READ_KEYS`, `STATUSLINE_READ_KEYS`), and a parity test holds each reader's keys inside
  the writer's.
- **`Reading` lives in a Node-free file** (`types.ts`), so the renderer can type the event.
- **Integrations' errors are our own sentences.** A file the user edited by hand is never
  overwritten on removal.
