# 53 — Grok Build as a fifth agent

> **Status:** written 2026-12-24 by `set`, revised the same day after a review by a fresh Opus 5.6
> session (task 397, 14 findings, all folded in); **not to be executed until the human says so**
> (1.278).
> **Comes from:** decisions 1.275, 1.278, 1.279 (`plans/00-STATUS.md`) and the research
> `plans/ideas/research/grok-build.md`, whose sections 6 and 7 were measured on grok 2.0.25
> (tasks 395, 396). Facts below marked (6.x) or (7.x) cite those sections; they are observed unless
> the section says inferred.
> **Replaces or modifies:** no plan. It adds a kit beside the four; it changes no other agent's kit.
>
> **Exit when executed:**
> - How Grok's kit is built and why (starting, hooks, trust, the MCP entry, waking, the team block,
>   catalog, usage, the orchestration mode), and what was rejected → `docs/agents.md`, sections
>   "Grok Build: …", as Cursor's are.
> - Grok's integrations item (the `config.toml` entry) and the per-project trust → `docs/agents.md`
>   and `docs/preferences.md` (the integrations page).
> - Grok's usage (tokens, no cost) → `docs/usage.md`, "Per agent".
> - The validated version and the measured facts → `docs/agent-versions.md`.
> - The user-visible agent list → `README.md` ("The agents"), the site's agents page (`site/`), and
>   AGENTS.md's first paragraph (the list of agents).
> - Deferred: Grok as orchestrator (until a real check), cost for Grok turns, the context reading
>   (the screen's `14k / 256k`), chat tabs through ACP, following a `/rename` made in Grok →
>   `docs/NOT_BUILT_YET.md`, each with its trigger.
> - The rest → `git log`. The research note `plans/ideas/research/grok-build.md` is deleted with
>   this plan once its facts are in `docs/agents.md` and `docs/agent-versions.md`.

## 1. Goal, and what already exists

**Goal:** the human can start, resume, name and read Grok Build sessions (`grok`) in Menkar as they
do Cursor's, and a Grok session can be a **worker** in the orchestration mode, with Menkar's tools,
its team block, wakes and Usage. The orchestrator's role is built and stays off
(`orchestrates: false`) until a real check (1.279).

**What exists, verified in the tree on 2026-12-24:**

- The kit pattern: `docs/agents.md`, "The pattern". `AgentKit` (`src/core/agents/types.ts:334`)
  and `MainAgentKit` (`src/main/agents/types.ts`); registries `src/core/agents/registry.ts`,
  `src/main/agents/registry.ts` (`Record<AgentId, …>`, so `tsc` refuses a missing kit);
  `src/core/agents/ids.ts` (`AgentId`, `AGENT_IDS`); `src/core/agents/descriptors.ts`;
  `src/core/agents/versions.ts`. The code-shape check `scripts/check-code-rules.mjs`.
- **Cursor's kit is the nearest model** (`src/core/agents/cursor/*.ts`, 2,200 lines with
  `src/main/agents/cursor/`): a per-pane plugin folder (`mcp.ts`), a hook program built as
  `cursor-hook.js` (`hooks.ts`), held wakes and end-then-resume (`wakes.ts`, `waker.ts`), names kept
  by Menkar (`names.ts`), an integrations item editing an agent's file in place (`integrations.ts`,
  `json-text.ts`), a catalog over a transcript rewritten in place (`catalog.ts`).
- Every place a new agent is named, found by OpenCode's name outside its folders: `descriptors.ts`,
  `ids.ts`, both registries, `versions.ts`, `src/core/i18n/{en,es}.ts`,
  `scripts/agent-probes/release.mjs`, `scripts/check-package*.mjs`, `tests/data/package/**`,
  `e2e/standins/`, `tests/factories/`, and the contract tests
  (`tests/core/agents/contract/{catalog,nowrite}.test.ts`, `tests/main/agents/contract/nowrite.test.ts`,
  `tests/core/agents/parity.test.ts`, `ids.test.ts`, `versions.test.ts`, `refusal.test.ts`,
  `tests/core/sessionenv.test.ts`, `tests/core/team/block.test.ts`, `tests/core/control/*.test.ts`).
  Also (task 397): `electron.vite.config.ts:47` (the hook program's build entry; without it
  `grok-hook.js` is never built), `electron-builder.yml:34`, `tests/scripts/check-code-rules.test.ts:113`,
  `tests/scripts/check-package.test.ts`, `tests/core/agents/contract/state.test.ts`,
  `e2e/path.spec.ts:8`, `.github/workflows/release-probes.yml`, `docs/packaging.md`.
- Agent paths are resolved in the agent's own folder (`cursor/config-dir.ts`, `codex/config.ts:18`),
  not in `src/core/paths.ts`, whose agent-named members are capped at 12 by
  `scripts/check-code-rules.mjs:91`.
- Every pane's environment carries `MENKAR_PANE` (`src/main/workspace.ts:1263`), so a program run
  from any pane's shell inherits it; `handleControl` takes the session from that pane without
  comparing the caller's agent (`workspace.ts:2106`). Menkar's MCP program with no pane lists its
  tools and refuses each call (`NO_PANE`, `src/core/control/protocol.ts`); a non-empty unknown value is
  taken as a pane (`src/core/control/server.ts:51`).
- `start_session` admits an agent when `kitOf(agent).mcp` is not null (`startAgent`,
  `workspace.ts:2959`). A turn-end record triggers a pending renew or stop (`workspace.ts:2756–2775`).
  A held team update released by Cursor's waker is counted delivered (`cursor/waker.ts:101–104`).
  Team updates after the first block are ordinary messages a compaction drops (`src/core/team/posts.ts`).
- TOML: `smol-toml` 1.9.1 is already a runtime dependency (Codex's `config.ts`). No new runtime
  dependency is needed.
- The team block's parts: `plugin/team/{common,claude,codex,cursor,opencode}.md`.

**Found contradicting the docs** (not this plan's to fix; task to be queued by `set`): Cursor's
descriptor says `orchestrates: true` (PR #108, 1.268), while `docs/agents.md` ("Cursor in the
orchestration mode") and `README.md:103` still say worker only.

## 2. The design

### 2.1 Measured facts the design rests on (grok 2.0.25)

- `grok --session-id <uuid> "<prompt>"` creates the session under that id; `grok --resume <uuid>
  "<prompt>"` runs the prompt as a new turn of the same session (6.2).
- The TUI has **no per-run MCP source**; it reads `[mcp_servers.*]` from `$GROK_HOME/config.toml`
  (7.1). `--plugin-dir` loads only a plugin's hooks, and only in a trusted folder (6.4, 7.2).
- `--trust` writes `[folders."<folder>"] trusted = true` to `$GROK_HOME/trusted_folders.toml`
  (7.2). Hooks get `MENKAR_PANE` from the TUI's environment, plus `GROK_SESSION_ID`,
  `GROK_HOOK_EVENT` (6.4).
- A `Stop` hook answering `{"decision":"block","reason":…}` makes the model go on in the same turn
  with the reason as user feedback; the second `Stop` has `stopHookActive: true` (6.5).
- `--allow 'MCPTool(<server>__*)'` runs that server's tools with no card (6.6).
- `--rules "<text>"` is fixed at creation, kept through resumes and compaction; a later `--rules`
  is ignored (6.7).
- `usage.json` (and `grok usage <id>`) gives per-turn tokens with no cost (6.9).
- Sessions: `agent-host/sessions/<id>/meta.json` (title, timestamps, folder); every TUI start
  creates one, even with no prompt (7.5). The Cursor-format JSONL under
  `agent-host/projects/<slug>/agent-transcripts/<id>/<id>.jsonl` exists only for sessions with a
  hook, and is **replaced whole** each turn (6.3). `grok export <id>` prints Markdown (6.3).
- Screens: working, idle, permission card, folder trust, usage limit (6.10). The question card is
  documented (7.4) but not seen.
- `--no-auto-update` / `GROK_DISABLE_AUTOUPDATER=1` stop auto-update for one run (7.3).

### 2.2 Starting a session (`launch.ts`, `ids.ts`)

- New: `grok --session-id <uuid> [--model <m>] --plugin-dir <pane folder> [--trust]
  --allow 'MCPTool(menkar__*)' --no-auto-update [--rules "$(cat <team file>)"] [-- ]"<prompt>"`.
  Resume: `grok --resume <id> --plugin-dir … [--trust] --allow … --no-auto-update ["<prompt>"]`,
  no `--rules` (ignored, 6.7) and no `--model`.
- The id is Menkar's when `grok --version`'s version is at or above the floor **2.0.25**
  (`versionWord: 1` of `grok 2.0.25 (…)`); below it or unreadable, no id is given and the pane
  binds late, as Cursor's `Pending`. Block 0 checks whether `--session-id` is refused with a line,
  as Cursor's `--new-session-id` can be (`refusal.ts`).
- The pane's environment carries `MENKAR_PANE`, `MENKAR_GROK_PANE` (the same value, read only by
  the `config.toml` entry, 2.3), `MENKAR_AGENT`, the flavour, and `GROK_DISABLE_AUTOUPDATER=1`.
- **The prompt position** (`--` or not) is settled in block 0: `grok --help` lists positional
  `[PROMPT]`; a prompt starting with `-` must not be read as an option.

### 2.3 Menkar's MCP server: the integrations item (1.278 A1)

- One item in Settings' Grok section, **off by default**, turned on and off by the user, greyed
  while `grok` is not on the PATH, as Cursor's items (`src/main/agent-integrations.ts`).
- On: append to `$GROK_HOME/config.toml` (else `~/.grok/config.toml`) the text

  ```toml

  [mcp_servers.menkar]
  command = "<electron>"
  args = ["<menkar mcp program>"]
  env = { ELECTRON_RUN_AS_NODE = "1", MENKAR_PANE = "${MENKAR_GROK_PANE}", MENKAR_AGENT = "grok", … }
  ```

  with the XDG variables Cursor's `.mcp.json` passes, written as `${NAME}` references, not fixed
  paths (Menkar ignores non-absolute values on Linux), plus `MENKAR_FLAVOR`. The sandbox flavour's
  table is `[mcp_servers.menkar-sandbox]`, so neither removal takes the other's; with both on, each
  server stays inert unless the pane's flavour is its own.
- **`MENKAR_PANE = "${MENKAR_GROK_PANE}"`** (1.278 as amended): only Menkar's Grok launcher sets
  `MENKAR_GROK_PANE`, so a `grok` run from another session's shell (which inherits that pane's
  `MENKAR_PANE`) gets no pane and cannot act as that session. Block 0 measures what Grok passes for
  an **unset** variable: if it passes `${MENKAR_GROK_PANE}` literally, the program must treat a value
  starting with `${` as no pane (`server.ts:51` today takes any non-empty value).
- On/off is read from the **parsed** table (`smol-toml`), not from recorded bytes. On: a file that
  does not parse, or already has the table, is refused unchanged; else the table is appended.
  Off: the table's own span (its header to the next table header or the end) is removed; if its
  parsed content differs from what Menkar wrote, removal is refused with one line saying the table
  was edited. What Menkar wrote is recorded in its data (`grok-integrations.json`). A dated copy
  goes to `settings-backup` first; mode kept; a symlink followed. A missing file is created and,
  when it holds only Menkar's table, deleted on removal. Block 0 measures whether Grok rewrites
  `config.toml` on its own.
- **Outside Menkar** (the user's own `grok`, no pane): the program lists its tools and refuses each
  call with `NO_PANE` (verified in the tree, see §1); the user's own sessions therefore show
  Menkar's tools, refused. Accepted: hiding them needs a change to the shared program for no gain.
- **A Grok worker needs the item** (1.279 (5)): `start_session` refuses a Grok worker while the item
  is off, with one line naming the setting. Asked through a kit method (an optional
  `McpMount.ready(): Promise<string | null>` returning the refusal's i18n key, `null` for the other
  kits), never the agent's name.
- `--allow 'MCPTool(menkar__*)'` (or the sandbox's name) on every start: the tools run with no card
  and nothing is written to Grok's permission lists.
- **Not chosen** (1.278): a Grok home of Menkar's own (splits the user's sessions and login), the
  project's `.mcp.json` (writes into the user's repository; Claude Code reads it too), ACP (another
  product surface), no MCP for Grok (no orchestration mode), `GROK_CONFIG` (drops `mcp_servers`,
  7.1).

### 2.4 Trust for Menkar's hooks (1.278 B3, as amended)

- Menkar asks **once per folder** whether Grok may trust it; the answer is recorded per folder in
  Menkar's own data (`projects.json`, an optional field older files lack), and only starts in an
  accepted folder get `--trust`. A folder added to the project later is asked about on its first
  Grok start there. A no is recorded and not asked again; the project's menu can turn a folder's
  answer to yes. **A later no cannot undo a yes**: Grok keeps the trust in its own
  `trusted_folders.toml`, which Menkar never edits; the question says so, and says that the trust
  covers the user's own `grok` in that folder too.
- **Unanswered** (a worker started while the human is away, a tab restored at startup): Grok starts
  without `--trust`, the question waits for the human, and the pane shows the untrusted line below.
- Without trust, Menkar's hooks are off: no turn-end record from the hook, no held-wake hand-over at
  a turn's end (an idle restart still delivers, 2.6), no prompt origin in the hook log (Usage still
  counts the turns from `usage.json`, 2.9). The pane shows one line of Menkar's own saying so, with
  the way to turn it on. Grok's own folder-trust screen, when it appears (the user has hooks of their
  own), reads as blocked, as Cursor's workspace trust does.
- The launcher learns the answer through an optional `LaunchContext.trusted?: boolean` (absent for
  the other kits), filled by main where the context is built (`startPaneHeld`, `workspace.ts:1304`);
  whether an agent needs the question at all is an optional kit member (`AgentKit.trust?:
  { asks: true }`, absent elsewhere), never the agent's name.
- **Where and how the question is shown is the human's decision with a mock-up in view**: block 3
  opens with it and does not build the UI before the answer.
- **Not chosen**: `GROK_FOLDER_TRUST=0` (runs an untrusted repository's own servers, hooks and
  instructions without asking, 7.2); `--trust` on every start (trust given without asking); one yes
  per project (would trust folders added later, which 1.278 does not allow); leaving it to
  `/hooks-trust` alone (hooks silently off).

### 2.5 Hooks (`hooks.ts`, built as `grok-hook.js`)

- The pane's plugin folder `<control>/panes/<pane>/<flavour dir>/` holds `.claude-plugin/plugin.json`
  and `hooks/hooks.json`, written whole at each start (6.4's layout). Events: `UserPromptSubmit`,
  `Stop`, `PreCompact`. **No `SessionStart`**: the team block goes by `--rules` and the id is
  Menkar's, so it has no job.
- The program acts only when `MENKAR_PANE` names a pane of its flavour; it never waits and exits 0
  whatever fails, as Cursor's.
- `UserPromptSubmit`: appends `{event:"prompt", at, session_id, prompt_id, origin}` to the hook log
  (`origin` `peer` for a prompt starting `[Menkar]`); `promptId` is what the `Stop` payload carries
  too (6.4), and block 0 checks whether it matches `usage.json`'s `turnId`.
- `Stop`, by case:
  - **held texts, `stopHookActive: false`, `reason: "end_turn"`**: answers
    `{"decision":"block","reason":<held texts>}` and **writes no turn-end record** (the turn goes
    on; a record would let a pending renew or stop end it, `workspace.ts:2756–2775`, and lose the
    wake just handed over);
  - **anything else** (`stopHookActive: true`, nothing held, or another `reason` such as a session
    closing or a cancelled turn): writes the turn-end record, binds a waiting pane, takes nothing.
  Block 0 reads the payload of a closing and of a cancelled `Stop` (6.8 saw a second `Stop` at
  session end) so the cases are told apart by measured values.
- `PreCompact`: writes the session's `compact` start record, as Cursor's `preCompact` does
  (`cursor/team.ts`), so main re-tells what a compaction dropped (2.7). Grok documents the event
  (research §3); block 0 confirms it fires on `/compact`.
- What it never keeps: prompt texts (except while the classifier is on, as Cursor's), any email or
  account field, the transcript path beyond the turn-end record's locator.

### 2.6 Waking (`wakes.ts`, `src/main/agents/grok/waker.ts`)

- As Cursor's ("Cursor: waking"): a wake is held as a file under `<control>/held-wakes/<pane>/`;
  a completed turn's `Stop` (the first case of 2.5) takes the folder by renaming it and hands its
  texts over as the block's `reason`; an idle session whose box is empty is ended and resumed with
  the held texts as its prompt; restarts spaced (`RESTART_GAP_MS` doubling to `RESTART_GAP_MAX_MS`).
  A held team update counts as delivered only when taken by an `end_turn` block or given as a
  resume's prompt, never by a closing `Stop`.
- **Ending is a terminal hangup**, as Menkar's restart does (`restartSession`), not `/quit` as
  task 395 probed: block 0 measures a hangup followed at once by `--resume <id> "<text>"`, given
  Grok's per-window background service and its refusal of a session open elsewhere (7.6). Waking
  depends on it; if the resume is refused, block 0 stops the plan.
- **Grok's own copy** in its folder, not a shared extraction: Cursor's kit is frozen (1.275), and
  moving its waker to shared code would change Cursor's files. Duplication is accepted; the trigger
  to extract is a third agent needing the same held-wake mechanism (`docs/NOT_BUILT_YET.md`).
- The "box empty" test reads Grok's prompt box (6.10's frame), measured in block 0 on screens saved
  by task 395.

### 2.7 The team block (`team.ts`, `plugin/team/grok.md`)

- Delivered at creation by `--rules "$(cat <team file>)"`; held for the session's life, through
  resumes and compaction (6.7). `records: true`: main keeps what each session holds, as Cursor's.
- A change is **held**, never posted: it goes with the next wake or completed turn (2.6).
- **A compaction drops later updates**: the rules keep only the creation's block, and updates are
  ordinary messages (`src/core/team/posts.ts`). The `PreCompact` record (2.5) makes main tell the
  session again what it held beyond its creation's block, as Cursor's resumed pane is told.
- The files folder: a new start gets nothing on the command line for it (Grok has no `--add-dir`
  in its help); `team.files` names `$MENKAR_FILES` as outside the workspace and reached by its full
  path, as Cursor's resumed sessions are. Block 0 checks whether Grok reads and writes there without
  a card.
- `grok.md` says how Menkar's tools are reached in Grok (as MCP tools of server `menkar`, names read
  in block 0's tool listing) and that skills are read by their `SKILL.md` path.

### 2.8 Sessions, names, catalog (`catalog.ts`, `names.ts`, `home.ts`)

- Root: `$GROK_HOME/agent-host/sessions/` (else `~/.grok/…`), resolved when called in Grok's own
  folder (`home.ts`), as `cursor/config-dir.ts` does; `GROK_HOME` is main's, not a pane's (the
  catalog has no pane).
- Index from each `meta.json` (`sessionId`, `createdAtMs`, `updatedAtMs`, `title`,
  `workspacePaths`). **Skipped:** sessions with no turn — no `title` and `latestRootBlobIdHex` equal to
  the empty input's SHA-256 (7.5) — so every bare TUI start does not add a row.
- Details, `last_reply` and Markdown export: the JSONL transcript **when it exists and its mtime is
  not older than `meta.json`'s `updatedAtMs`** (a session later run without hooks leaves a stale
  one), read whole on each change, trusting no offset, since it is replaced (6.3); **else
  `grok export <id>`** (1.279), run on demand only (details, `last_reply`, export), **never during a
  list scan**, with a timeout. Never `session.sqlite`.
- Last reply from the JSONL: Grok's file has no `turn_ended` line (6.3), so Cursor's reader
  (`cursor/catalog.ts:190`) cannot be copied: the last reply is the last `assistant` line's text.
  Block 0 reads a two-turn file to confirm, and checks whether `grok export` writes under the home
  (if it does, those paths join `writes.ts`) and how a reply containing `## User` is printed.
- Names: Menkar's own names (`namer.kept`), as Cursor's D22: `meta.json`'s `title` is Grok's own
  automatic title and is shown only for a session Menkar has no name for. Trash: not offered
  (`trash: false`) in this plan.
- **`follow` is `null`**: `/new` or `/resume` inside Grok's TUI is not followed in this plan; the tab
  stays on the session Menkar started (deferred with its trigger: the human meets it).
- **`env` / `envPatterns`**: `GROK_SESSION_ID` and `GROK_HOOK_*` are dropped from the environment of
  a Menkar started from inside a Grok session, as the other kits' own variables are
  (`tests/core/sessionenv.test.ts`).

### 2.9 Usage (`usage.ts`)

- Per session `agent-host/sessions/<id>/usage.json`, re-read when rewritten: per turn
  `inputTokens`, `outputTokens`, `cachedReadTokens`, `cacheCreationTokens`, `reasoningTokens`,
  `turnId`, `endedAt`, `primaryModelId`. **No cost** (1.279): the turn's cost is null and Usage
  shows its tokens.
- **A turn's start** (`CachedTurn.opened`, `src/core/usage/cache.ts`): the hook log's prompt line
  matched by `promptId`/`turnId` (block 0 confirms they match); without hooks, the previous turn's
  `endedAt`, or the session's `createdAtMs` for the first, marked inexact. **Origin**: from the hook
  log; without hooks, `human`. A wake's continuation (an `end_turn` block, 2.5) is part of the same
  turn in `usage.json` and is counted there, not split.
- **Which sessions count**: every Grok session in the root, Menkar's or not, as the other agents'
  are. Block 0 settles whether `inputTokens` includes `cachedReadTokens` and whether `outputTokens`
  includes `reasoningTokens`, before the mapping is written.

### 2.10 The state read from the screen (`state.ts`)

Rules from 6.10's saved screens: working (`Waiting for response…` / `Thinking…` with `[stop]`, the
footer's `Ctrl+c:cancel`), idle (`Worked for …`, no `Ctrl+c:cancel`), blocked (permission card
`Allow (…) …?` with numbered choices; the folder-trust screen; the usage-limit card). The question
card's rule is block 9 (1.279).

### 2.11 The orchestration mode

- Worker: started with Menkar's id, name `<project>-t<N>` kept by Menkar, team block by `--rules`,
  tools by the integrations item (required: 2.3), wakes by 2.6, turn ends from its screen.
  `teamLimits.worker` says what the first-time card says of a Grok worker (an idle wake is a restart;
  without trust in the folder, no hooks).
- The catalog's `turnEnd` is `null`, as Cursor's: a turn that ends without a review tells the
  orchestrator nothing; the worker always has the tools (2.3), so it can always call `task_review`.
- Orchestrator: code paths built as Cursor's are (no inbox, everything through its waker), and
  `orchestrates: false` in the descriptor (1.279). Trigger: a real check on `grok` passes.

### 2.12 Product decisions and the tests that assert them (written before the code)

| Decision | Test, concrete case |
|---|---|
| Grok's files are read, never written (AGENTS.md) | `tests/core/agents/contract/nowrite.test.ts` and the main one, extended to `grok`: a fixture `GROK_HOME` hashed before and after catalog, details, usage and `grok export` stand-in runs; unchanged except Grok's own declared writes (`writes.ts`) |
| The integrations item keeps the rest of `config.toml` byte for byte | `tests/core/agents/grok/integrations.test.ts`: a file with comments and a trailing table without newline; on then off → identical bytes; a file already holding `[mcp_servers.menkar]` → refused, unchanged; an unparsable file → refused, unchanged; a user key added after Menkar's table header → off refused ("edited"), unchanged |
| Neither flavour removes the other's table | same file: daily and sandbox on, sandbox off → daily's bytes remain |
| A `grok` run from another session's shell is no session | `tests/core/agents/grok/integrations.test.ts`: the entry's `MENKAR_PANE` is `${MENKAR_GROK_PANE}`; `tests/core/control/server.test.ts`: the program started with a Claude pane's environment (`MENKAR_PANE` set, `MENKAR_GROK_PANE` unset, as Grok passes it per block 0) → every call refused `NO_PANE` |
| A Grok worker is refused while the item is off | `tests/main/…` (where `startAgent` is tested): `start_session { agent: grok }` with the item off → refused with the setting's line; on → started |
| No `--trust` without that folder's recorded yes | `tests/core/agents/grok/launch.test.ts`: plans for a folder unanswered, no, yes, and a yes for another folder of the same project → `--trust` only for the folder's own yes |
| `--rules` only on a new start | `launch.test.ts`: new with a team file → `--rules`; resume → none |
| Empty sessions are not listed | `tests/core/agents/grok/catalog.test.ts`: fixture with a bare start's `meta.json` (no title, empty root blob) and one with a turn → one row |
| A stale JSONL is not read | `catalog.test.ts`: JSONL older than `meta.json`'s `updatedAtMs` → details from the export stand-in |
| No cost for a Grok turn | `tests/core/agents/grok/usage.test.ts`: `usage.json` of two turns → two rows, tokens as given, cost null |
| A blocking `Stop` writes no turn end; the final one always does | `tests/core/agents/grok/hooks.test.ts`: held folder + `stopHookActive:false` + `end_turn` → one block with the texts, no record; then `stopHookActive:true` → record, nothing taken; a closing `Stop` (block 0's payload) with texts held → record, folder left |
| A compaction re-tells the held updates | `tests/core/agents/grok/team.test.ts`: `PreCompact` → `compact` record; main's re-tell covered as Cursor's |
| Shared code never names Grok | `scripts/check-code-rules.mjs` with `grok` in the agent ids: no new `ALLOWED` entry |

## 3. Out of scope

- Grok as orchestrator turned on (1.279); cost for Grok turns (1.279); the context reading; chat
  tabs (ACP); forking; Remote Control; trash; following `/new`, `/resume` or `/rename` made inside
  Grok; the classifier for Grok (plan 39 P4); hiding Menkar's tools from the user's own `grok`
  sessions (2.3); macOS checks beyond what the e2e on the hosted Mac runs.
- Any change to how Cursor, Codex, OpenCode or Claude are started or read.

## 4. Do not touch

- `src/core/agents/{claude,codex,cursor,opencode}/**`, `src/main/agents/{claude,codex,cursor,opencode}/**`
  and their tests: Grok's kit is added beside them. The shared files it must touch
  (`src/core/agents/types.ts`, `src/main/workspace.ts`, the projects code) get **optional**
  additions only, so the other kits compile and behave unchanged.
- The human's `~/.grok`, `~/.claude`, `~/.cursor`, their projects and running Menkar: probes and
  tests use throwaway homes and stand-ins only.
- `~/.claude/settings.json` (Grok reads its hooks: 6.8; nothing of this plan writes there).

## 5. Execution blocks

Each ends with `npm run ci` green, plus what it names. Where a contract test wants fixtures a later
block brings, use the tests' `LANDS_IN` map and name the block that removes the entry.

- [ ] **Block 0 — measure what the design still assumes** (no code in `src/`; spends at most four
  one-line model turns, only with the human's ok at the time). In a throwaway `HOME`/`GROK_HOME`,
  scripts in the scratchpad, `set -e`, absolute paths:
  (a) a `[mcp_servers.x]` in `config.toml` with `env = {MENKAR_PANE = "${MENKAR_GROK_PANE}"}`: the
  value when set, **and when unset** (empty, absent or literal), and whether it loads in an
  untrusted folder; `${NAME}` references in the XDG values;
  (b) the tool names Grok shows for a server `menkar` (`/mcp`, `grok inspect`);
  (c) `--rules "$(cat f)"` with a 12 KB file;
  (d) a prompt starting with `-`, with and without `--`;
  (e) what an old binary says to `--session-id` (if obtainable; else note it);
  (f) the prompt box's empty and draft lines on 6.10's screens;
  (g) whether `inputTokens` includes `cachedReadTokens`, whether `outputTokens` includes
  `reasoningTokens`, and whether the `Stop`/prompt `promptId` matches `usage.json`'s `turnId`;
  (h) a terminal hangup of an idle TUI followed at once by `--resume <id> "<text>"` (turn);
  (i) the `Stop` payload of a session closing and of a cancelled turn;
  (j) `PreCompact` firing on `/compact` (turn);
  (k) whether Grok rewrites `config.toml` on its own (start, `/mcp`, quit);
  (l) a two-turn JSONL's last lines (no `turn_ended`?), whether `grok export` writes under the
  home, and how it prints a reply containing `## User`;
  (m) whether a Grok session reads and writes a folder outside its workspace by full path without a
  card (turn).
  Write the results into section 2 (marked measured) and **stop if (a), (h) or (i) contradicts the
  design**.
- [ ] **Block 1 — register Grok, start and resume it, its MCP mount.** `ids.ts`, `descriptor.ts`
  (`command: 'grok'`, glyph, caps: remote/fork/trash/chat/context false, tools true, orchestrates
  false, `firstPrompt: true`, `namedAtStart: false`, `versionWord: 1`, versions validated `2.0.25`,
  floor `2.0.25`), registries, `versions.ts`, i18n label (en, es), `home.ts`, `launch.ts` (with
  `--allow` and `MENKAR_GROK_PANE`, 2.2, 2.3), `mcp.ts` (the mount, so `tools: true` holds the parity
  test), `ids.ts`, `names.ts`, `env`/`envPatterns`, minimal `state.ts` (working, idle, blocked by
  permission or trust), `writes.ts`, an empty-safe `catalog.ts` reading `meta.json` only,
  `e2e/standins/grok.ts`, `tests/factories/grok.ts`, the contract, parity, `sessionenv`,
  `check-code-rules` and `e2e/path.spec.ts` tests extended. Verify: `npm run ci`;
  `npm run ui-check` with a new `e2e/grok.spec.ts` that starts and resumes a stand-in Grok session
  from New and its screenshot shows the Grok row and pane.
- [ ] **Block 2 — the integrations item and the worker's refusal.** `integrations.ts` (2.3), the
  main listing, `McpMount.ready`, `start_session`'s refusal, the MCP program's handling of an unset
  `${…}` value. Tests of 2.12 rows 2–5. Verify: `npm run ci`; `npm run ui-check` with the Settings
  Grok section's screenshot (item off, item on, greyed without `grok` on the PATH); `npm run
  captures` if the site captures that page.
- [ ] **Block 3 — per-folder trust.** First a mock-up of where and how Menkar asks (two options and
  one recommendation), shown to the human; build only the chosen one. The `projects.json` field
  (optional, older files tolerated), `LaunchContext.trusted`, `AgentKit.trust`, `--trust` from it,
  the unanswered case, the pane's one line when untrusted. Test row 6. Verify: `npm run ci`;
  `npm run ui-check` showing the question and the untrusted line.
- [ ] **Block 4 — the hook program and its packaging.** `hooks.ts` → `grok-hook.js`
  (`electron.vite.config.ts` entry), the pane's plugin folder, `UserPromptSubmit`'s log line, the
  final `Stop`'s turn-end record (no hand-over yet), `PreCompact`'s record. Packaging lists
  (`electron-builder.yml`, `scripts/check-package*.mjs`, `tests/scripts/check-package.test.ts`,
  `tests/data/package/**`, `docs/packaging.md`). Verify: `npm run ci`; `npm run ui-check` where the
  stand-in runs the hooks and a turn end binds the pane.
- [ ] **Block 5 — waking.** `wakes.ts`, `waker.ts` (2.6): the held folder, the blocking `Stop`
  hand-over, the delivered count, the box-empty rule, the hangup-and-resume restart, the spacing.
  Test row 11. Verify: `npm run ci`; e2e: a wake while working arrives as the turn's continuation
  with no turn end between; a wake while idle restarts with the text as the prompt; two quick idle
  wakes restart once.
- [ ] **Block 6 — the team block.** `team.ts`, `plugin/team/grok.md` (added to both package
  checks), held updates, the re-tell after `PreCompact`, `team.files`. Tests rows 7, 12. Verify:
  `npm run ci`; `tests/core/team/block.test.ts` with Grok's part.
- [ ] **Block 7 — catalog, details, export, `last_reply`; usage.** JSONL reading with the freshness
  test and the on-demand `grok export` fallback (2.8), `usage.ts` (2.9). Tests rows 1, 8, 9, 10.
  Remove the `LANDS_IN` entries blocks 1–6 left. Verify: `npm run ci`; `npm run ui-check`: Add
  session lists a stand-in Grok session with a turn and not a bare start; Usage shows its tokens with
  no cost.
- [ ] **Block 8 — the orchestration mode, docs, release probe.** A Grok worker of a Claude
  orchestrator end to end with the stand-in (`e2e/orchestration-grok.spec.ts`): started by
  `start_session` (refused with the item off), tools, team block, `task_review` wakes the
  orchestrator, `last_reply`. The first-time card's `teamLimits` text. A Grok entry in
  `scripts/agent-probes/` and `.github/workflows/release-probes.yml`, as the others (run by the
  human's release, not here). The exit's docs written (`docs/agents.md`, `docs/usage.md`,
  `docs/preferences.md`, `docs/agent-versions.md`, `README.md`, AGENTS.md's list,
  `docs/NOT_BUILT_YET.md` with the held-wake extraction's trigger, the site's agents page with
  `npm run captures` and sign-off). Verify: `npm run ci`; `npm run ui-check`.
- [ ] **Block 9 — the question card** (after the human's Grok plan resets, 2027-01-14 or later, with
  their ok for one turn). Save the card's screen, write its rule in `state.ts` as blocked, a stand-in
  screen test. Verify: `npm run ci`.

## 6. Execution log

(Written by the executing session.)
