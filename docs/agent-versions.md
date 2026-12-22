# The coding agents' versions Menkar is validated with

Decision 1.179 (the human, 2026-11-17). One row per agent:
- the last version validated, and its date;
- what was measured, each item marked with the version it was **last measured** on;
- how to repeat the checks.

Each agent's consultant session owns its row. A newer version than the row's is not known to work;
an item marked with an older version than the row's was not re-checked on the row's version.

Marks:
- **measured** means run with the real CLI in a throwaway home against a stand-in API, never the
  human's;
- **read** means read in the docs, the changelog or the binary, not run.

**What the user sees** (1.179, part 2, amended by 1.187 on 2026-11-19): Settings › About lists
each agent's installed and validated version, and says when the installed one is newer by a patch;
a banner under the header says when the installed one is below Menkar's floor (red) or newer than
validated by a minor or major version (amber), until Hide for that version.
A row's version here is the descriptor's `versions.validated`
(`src/core/agents/<id>/descriptor.ts`), and a test keeps the two equal: a new row is a new release
of Menkar.

## Claude Code — validated at 2.1.356 (2026-12-22), owner: `claude-cli`

| What | State | Where it is described |
|---|---|---|
| Start and resume: `--session-id`, `-n`, `--model`, `--resume`, `--fork-session`, `--remote-control`; the first prompt before `--add-dir`/`--mcp-config` (both swallow later words). A session resumed while it is still open in another terminal shows a one-line notice, no dialog, and takes its prompt (2.1.354 on). A fork's SessionStart hook has the source `fork` | the ids, the name, the model, a resume after a kill, a fork and a resume while still open measured 2.1.356 (`start.mjs`); `--remote-control` 2.1.322; the swallowing fixed upstream in 2.1.326 (read, changelog) | `docs/session-control.md`, `docs/window.md` |
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.356 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| `--settings`: statusline, SessionStart and Stop hooks, `permissions.allow: ["mcp__menkar"]`, `crossSessionInbound: "accept"` | the first three measured 2.1.356 (`start.mjs`); `crossSessionInbound` 2.1.322 | `docs/context.md` |
| The status line's `context_window.used_percentage` counts against the auto-compact window since 2.1.336, no longer against `context_window_size`, which stays the full window: 100,000 tokens of a 1M model are 25% by default, 50% with `autoCompactWindow` 200000 and 10% with auto-compact off (10% in all three on 2.1.335) | measured 2.1.356 (`start.mjs`) | `docs/context.md` |
| The status line's `prompt_cache` (`ttl` "5m" or "1h", `expires_at` in epoch seconds: the last main response plus the life; absent before the first response; main conversation only) and the transcript's `usage.cache_creation` split (`ephemeral_5m_input_tokens`, `ephemeral_1h_input_tokens`): Menkar's statusline writes the first as `cache_ttl` and `cache_expires_at`, and the reading falls back to the second | measured 2.1.356 on a stand-in API (`cache-ttl.mjs`); a real cache's hits and expiry are the server's and not measured | `docs/context.md` |
| `--mcp-config` inline adds Menkar's server beside the user's; `mcpServers` in `--settings` is ignored; the server inherits the pty's env | measured 2.1.356 (`start.mjs`) | `docs/session-control.md` |
| `--plugin-dir` loads the skills plugin as `menkar:<folder>`, no trust prompt | measured 2.1.356 (`start.mjs`, with a plugin of its own) | `docs/session-control.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.356 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), AskUserQuestion's card (redrawn in 2.1.339), the plan card with a plan and with none, the spinner line above the box, auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards, and a running turn with the title's busy mark off (`cc-plugin-title-mark`, a built-in plugin since 2.1.333), measured 2.1.356 (`permission.mjs`); Write's and WebFetch's cards, the retry line, reduced motion and a compaction's line measured 2.1.356 (`screens.mjs`); a question card whose head is scrolled off its pane reads idle (2.1.339 on, from the rule); the card before a read outside the working directories was removed in 2.1.339; the task list under the spinner line not measured; the countdown's expiry 2.1.326; the shell's "N … still running" on the ended turn's line, read as working, measured 2.1.356 (`screens.mjs`), but idle while the effort's label stands over the box in a session's first seconds (also 2.1.352): the footer's pill is below the cursor, out of what is read; the monitor's 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323. The trust dialog of a new folder, redrawn in 2.1.353, reads blocked (2.1.352 and 2.1.356). The prompt to allow an action auto mode blocked, shown when Claude stops without it (2.1.347 on, read), did not appear on the stand-in: not measured | `docs/agent-state.md` |
| A session resumed under another login than it ran on stops at "This session belongs to another account", its first choice "Exit Claude Code", for the accounts that have it turned on (a server flag). A first prompt and a wake wait behind it: "Continue" sends them, "Exit" loses them, and a later resume does not bring them back | the card and the prompt measured 2.1.356 (`account-card.mjs`); the wake and the later resume by hand 2.1.345 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.356 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.356 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |
| A peer message's turn (a `[Menkar]` post or a `SendMessage`) gets no attachments: a resumed session's plugin skills and deferred tools are listed only after that turn's first tool call, while the Skill tool and `ToolSearch select:` find them by name before it; a prompt turn lists them at once. A post that reaches a session resumed with a prompt before that prompt is sent runs first, and the prompt follows as the next turn | measured 2.1.356 (`peer-turn.mjs`); the order by hand 2.1.330, 3 of 3 | `docs/session-control.md` |
| `SendMessage` between sessions: the child's transcript records `to` as typed and `toolUseResult {success, message, display, msg_id}`; the receiver's record carries `origin.kind: "peer"` | read 2.1.325 (own transcript) | `docs/session-control.md` |
| Transcripts: `~/.claude/projects/<cwd>/<id>.jsonl`; the registry `~/.claude/sessions/<pid>.json` | transcripts and the registry's id, name and `status` measured 2.1.356 (`start.mjs`); the rest of its shape read 2.1.319; its `status` is `waiting` with `waitingFor` `input needed` on a question card and `dialog open` on the other login's card and on a menu the user opened (by hand, 2.1.345) | `docs/sessions.md` |
| A long address is broken into rows by Claude Code's own newlines; bare in prose, in a list item, a table cell, inline code, a Markdown link's label and an expanded tool output it is one OSC 8 link on every row, one id (also a 650-character login address); in a fenced code block it gets no OSC 8, so only the first row opens, cut. Bare addresses are linked without `FORCE_HYPERLINK` too, which changes only a Markdown link (its label is the link, else "label (url)"). A narrower pty reprints nothing; Ctrl+O redraws with the same ids | measured 2.1.352 and 2.1.355, 2026-12-22 (`osc8-links.mjs`), and again on 2.1.356 but for the expanded output and the run without `FORCE_HYPERLINK`; earlier versions not measured; 2.1.322 measured the login link only | `docs/window.md` |
| Project skills load from the start folder and every parent (outside git too), the nearest wins | measured 2.1.325 | — |
| A turn that ends with no visible text gets a reminder that starts another turn | read 2.1.325 (binary) | `docs/NOT_BUILT_YET.md` |

**Not checked on any version:** macOS and Windows; an untrusted start folder beyond its dialog's state; the real auto-mode
classifier's own cards (only a stand-in's "block" answers).

## Codex — validated at 0.169.0 (2026-11-25), owner: `codex`

| What | State | Where it is described |
|---|---|---|
| Per-session settings by `-c` (`notify`, `mcp_servers.menkar.*`, `features.code_mode.direct_only_tool_namespaces`, `developer_instructions`), with nothing written to `~/.codex`. Any `-c` runs the TUI embedded, not through the shared daemon. Inline text is passed as a TOML string (`JSON.stringify`); a badly quoted value is silently taken as a string | measured 0.169.0 (items 5, 6; task 162) | `docs/agents.md` |
| The first prompt is positional after `--`: a long prompt with backticks arrives byte-exact. `codex resume <uuid> … "<prompt>"` keeps the history | measured 0.169.0 (items 8, 26; task 167's real run) | `docs/agents.md` |
| `--add-dir <files folder>`: a command writing there runs with no approval card under the default for a trusted folder (`workspace-write`, `on-request`). A trust prompt is shown for an untrusted start folder, and `-c projects."<dir>".trust_level` does not skip it; accepting it is Codex's own write to the user's config | add-dir measured 0.169.0 (item 29); the trust prompt measured 0.169.0 (item 4) | `docs/project-files.md` |
| Menkar's MCP server by `-c`: it loads with no prompt. `default_tools_approval_mode="approve"` runs its tools with no card. The server gets only `HOME, LOGNAME, PATH, SHELL, USER, LANG, LC_ALL, TERM, TMPDIR, TZ`, plus `env` and the names in `env_vars` (an unset name is skipped) | measured 0.169.0 (item 6; task 162) | `docs/session-control.md` |
| Menkar's tools reach the model directly, with full schemas from the first request, through `features.code_mode.direct_only_tool_namespaces=["mcp__menkar"]`. Without it, every catalog model defers them behind code mode's `exec`. The spelling without `features.` is ignored, with a startup warning | measured 0.169.0 (item 26; task 167's real run: 25 tools, direct calls) | `docs/session-control.md` |
| The team block by `-c developer_instructions`: the first item of the second developer message, byte-exact, at 5.5 KB with no cut. It replaces the user's own value, so Menkar joins the two. A resume keeps the block recorded at the thread's start. **A compaction rebuilds it from the running process's `-c`**, so every resume passes it again | measured 0.169.0 (item 26, manual and automatic compaction; task 167) | `docs/session-control.md` |
| Waking by `codex queue --disable plugins --thread <uuid> --message <text>`, with no `-c`. It covers an idle TUI (about 4 s), a mid-turn one (as the next turn), an approval card (left untouched; the message runs after the approved turn) and a stopped TUI (the message is kept and runs at resume). A thread with no rollout yet and an unknown uuid get the same refusal. The text arrives byte-exact. **With the shared daemon running, any override (`--disable` included) is refused**, so the plain call must be used | measured 0.169.0 (items 1–3, 12, 24; task 167's real run); the fallback with a running daemon is not exercised by Menkar's code | `docs/session-control.md` |
| The turn's end by `-c notify=[…]`: it fires about 1 s after each turn, with `thread-id`. On a first turn, a title thread with no rollout may fire too | measured 0.169.0 (items 7, 13, 21; task 167's turn-ends record) | `docs/agent-state.md` |
| Naming by `codex app-server --disable plugins`, then `thread/name/set`: accepted once the rollout exists, within about 0.2 s. **With Menkar's MCP mounted, the TUI generates no title** (its title thread fails to start). This is decision 1.196's premise. A `/rename` and a generated name are stored the same way. Names are not unique, and `codex resume <name>` refuses duplicates | measured 0.169.0 (items 15, 25, 27; task 167: exactly Menkar's name per thread) | `docs/sessions.md` |
| Without `--disable plugins`, `codex app-server` and `codex queue` sync the plugin marketplace: `git ls-remote https://github.com/openai/plugins.git`, plus a left-behind `.tmp/git-*` | measured 0.169.0 (items 24, 25); the TUI's own startup sync remains, a topic for the human | — |
| Rollouts: `sessions/YYYY/MM/DD/rollout-<local start>-<uuid>.jsonl`, created at the first user message. Ids are UUIDv7 minted at the thread's creation. A fork carries `forked_from_id`. The process holds the rollout open, and holds both after `/new`. With the feature `local_thread_store_compression` (off by default) a thread untouched for a week is zstd-compressed | measured 0.169.0 (items 9, 10, 18–20); zstd read 0.169.0 | `docs/sessions.md` |
| The state screens and title: the Braille spinner title while working; `[ ! ]`/`[ . ] Action Required` every 1.0 s at an approval card, with no plain title between; the bare name when idle. A turn reads as one unbroken working span through tools, streaming and a compaction. A ~0.1 s spinner shows at start while MCP servers initialize. An immediate Enter after typed text is swallowed | measured 0.169.0 (items 16, 22, 23, 28) | `docs/agent-state.md` |
| The context reading: `token_count.info.last_token_usage.total_tokens` over `model_context_window`, both less 12,000. 100,000 of 258,400 reads 36% used, matching `/status`'s "64% left" | measured 0.169.0 (item 29) | `docs/usage.md` |
| Usage: one `token_usage_record` per response, `{thread_id, turn_id, session_id, root_turn_id, response_id, usage:{input_tokens, cached_input_tokens, …}}` | measured 0.169.0 (item 29, the stand-in's counts) | `docs/usage.md` |
| Skills: read by absolute path through `exec_command`, outside the cwd, with no approval card | measured 0.169.0 (items 26, 27; task 167) | `docs/session-control.md` |
| The environment a shell command gets: `CODEX_CI`, `CODEX_THREAD_ID`, `CODEX_TOOL_CALL_ID`, `CODEX_SESSION_ID`, `CODEX_VERSION`, `CODEX_PERMISSION_PROFILE`, `CODEX_SANDBOX_NETWORK_DISABLED`, `CODEX_APPLY_PATCH_PRESERVE_LINE_ENDINGS`, `NO_COLOR`, `PAGER`; Menkar drops the `CODEX_*` ones above from what it hands on (`src/core/agents/codex/env.ts`) | measured 0.169.0 (item 29); the network-proxy and plugin variables read 0.169.0 | `docs/agents.md` |
| The version word: `codex --version` prints `codex-cli 0.169.0`, so the version is the second word (the descriptor's `versionWord`) | measured 0.169.0 | `docs/agent-versions.md` |

Decision 1.196 (Menkar names every Codex session it starts with a name) rests on `codex`'s
research file item 27 (2026-11-20, task 167): a Codex TUI with Menkar's MCP server mounted
generates no title. Re-measured on each Codex upgrade.

**Not checked on any version:**
- macOS and Windows: the daemon socket, `codex queue`, zstd;
- Menkar's queue fallback while the user's shared daemon runs;
- an apply-patch card, a network approval and an MCP elicitation, as screens;
- a real model's reasoning items during a turn (the stand-in sends none);
- what the MCP status-line provider tool receives.

How to repeat:
- **Menkar's side** (every release, and on a new Codex version): extract the build's `.deb` and run
  `worker.spec.ts` and `orchestrator.spec.ts` in `scripts/agent-probes/codex/`, under `xvfb-run`
  (`launchApp` with `MENKAR_E2E_EXECUTABLE`). They use the real `codex` behind a wrapper that logs
  its arguments, a throwaway `CODEX_HOME` and `responses-standin.mjs` as the model. That folder's
  `README.md` has the command, what each checks, and the defects that make them fail.
- **Codex's side** (a new Codex version), for the rest of the rows:
  - use a throwaway `CODEX_HOME` under `/tmp` whose `config.toml` names the stand-in provider,
    `model = "gpt-6.1-sol"` and the work folder as trusted;
  - run `responses-standin.mjs` with a script for each check;
  - drive the real `codex` in a private `tmux -L`.
- Stop every process by PID after checking that its `/proc/<pid>/environ` names that home.
- Never use the human's `~/.codex`, login or daemon, except the real-model run's copy of the login,
  made by `login.ts` with the human's approval.

## Cursor — validated at 2026.11.13-eacade1 (2026-11-24), owner: `cursor`

Menkar's floor is 2026.11.13, the version `--new-session-id` was measured on by `cursor`
(2026-11-23): below it a new session's id is Cursor's own and it starts without its team block
(`docs/agents.md`, "Cursor: starting a session").

| What | State | Where it is described |
|---|---|---|
| Start and resume: `cursor-agent` (new), `cursor-agent --resume <id>` (history kept); `--resume <id> "<prompt>"` runs the prompt as the first turn; the hidden `--new-session-id <uuid>` makes a new chat with that id, and a later `--resume <uuid>` finds it; `create-chat` prints an id and writes nothing | measured 2026.11.13-eacade1 (task 75; cursor.md M2–M3, §5b) | `docs/agents.md` |
| A resume carries no `--add-dir` and Menkar never passes `--trust` (1.214, 2026-11-24): the `--add-dir` grant is per process, and `--add-dir` on a resume raises a trust box each time, stalling every wake; the team block names the project's files folder instead | measured 2026.11.13-eacade1 (`cursor`, topic 109; built in task 228) | `docs/agents.md` |
| The first run in a folder asks "Workspace Trust Required"; accepting writes `~/.cursor/projects/<slug>/.workspace-trusted` (Cursor's own write, the human's answer) | measured 2026.11.13-eacade1 | `docs/agents.md` |
| Transcripts: `$CURSOR_DATA_DIR` or `~/.cursor`, `projects/<slug>/agent-transcripts/<id>/<id>.jsonl`, `{role, message.content}` lines and `{"type":"turn_ended","status"}`; user text wrapped in `<timestamp>…</timestamp>` and `<user_query>`; no tokens, model or per-line time; the TUI rewrites the file, a tool_use line is flushed only after its card is answered, a Skip leaves no result line and the reason typed is not recorded | measured 2026.11.13-eacade1 (tasks 75, 77) | `docs/sessions.md` |
| The state screens: working (Braille spinner, "Thinking N tokens"), the shell and MCP cards ("Run this command?", "Run this MCP tool?") as blocked, the "Tell the agent what to do instead" box as blocked (its footer says "ctrl+c to stop"; Esc goes back to the card), idle "→ Add a follow-up" with "<model> · <n>%" | measured 2026.11.13-eacade1 (tasks 75, 77; fixtures in `tests/data/agents/cursor/`) | `docs/agent-state.md` |
| Chat tabs: `-p --output-format stream-json --stream-partial-output --trust` with `--mode ask` (refuses to run tools) or `--force` (runs them), `--resume <id>` per message | measured 2026.11.13-eacade1 (task 75) | `docs/chat.md` |
| `--plugin-dir <folder>` loads `.mcp.json`, `hooks/hooks.json` and `skills/` for that run, nothing written to `~/.cursor`, no trust prompt; a plugin's `rules/` do not reach the context | measured 2026.11.13-eacade1 (cursor.md M4–M5, §5b) | `docs/session-control.md` |
| Menkar's MCP server by the plugin: named `plugin-<folder basename>-<key>`; its env is only `HOME LOGNAME PATH SHELL TERM USER` plus `.mcp.json`'s `env` (`MENKAR_PANE` must go there); tools deferred (+125 input tokens for 18 tools); a card at every call; `--approve-mcps` changes nothing; "Allowlist MCP Tool" writes `Mcp(<server>:<tool>)` into `~/.cursor/cli-config.json` `permissions.allow` (D7) | measured 2026.11.13-eacade1 (cursor.md M4, M15–M18) | `docs/session-control.md` |
| A plugin's turn hooks (`beforeSubmitPrompt`, `stop`, `afterAgentResponse`) run only with a same-event entry in `~/.cursor/hooks.json` or the project's `.cursor/hooks.json` (D13); `sessionStart`, `sessionEnd` and `beforeMCPExecution` run without; hooks see the pty's env; `stop` carries status and tokens, `afterAgentResponse` the reply | measured 2026.11.13-eacade1 (cursor.md M12) | `docs/session-control.md`, `docs/usage.md` |
| Waking a working session: `stop`'s `followup_message` starts the next turn about 2.4 s later, as an ordinary user message; a hook that waits leaves the session idle and its late answer was delivered twice. An idle session: end and `--resume <id> "<event>"` | measured 2026.11.13-eacade1 (cursor.md M13–M14, M3) | `docs/session-control.md` |
| The team block as the plugin's `sessionStart` `additional_context`: before the first answer, kept through `/summarize` and `--resume`, frozen at the chat's creation (a changed text is not seen on resume); runs only for a new chat | measured 2026.11.13-eacade1 (cursor.md §5b) | `docs/session-control.md` |
| The user's `~/.cursor/hooks.json` (always that path, also under `CURSOR_CONFIG_DIR`): `command` run through a shell; a missing program (exit 127) or a failing one (exit 1) is skipped with no screen, no delay and no write (`failClosed` false by default); a slow one delays the turn unless the entry's `timeout` (seconds) cuts it; Cursor never rewrites the file | measured 2026.11.13-eacade1 (task 215) | `docs/packaging.md` |
| `cli-config.json` (`$CURSOR_CONFIG_DIR`, else `$XDG_CONFIG_HOME/cursor`, else `~/.cursor`) is rewritten by Cursor at every start: reformatted, keys reordered, unknown keys dropped, `permissions.allow` kept; `Mcp(<server>:*)` allows every tool of a server | measured 2026.11.13-eacade1 (task 215) | `docs/session-control.md` |
| Cursor as the orchestrator (1.268, 2026-12-17): without the allow item no `hooks.json` is written; the "Run this MCP tool?" card read as blocked, the dot leaving it after `y`; it starts a Claude worker with `start_session`; the name typed in New is its name; a worker's message while it is idle wakes it, one `--resume` per wake. A message while it works rests on M13–M14 (`stop`'s followup, no restart), not shown in run 4 because of the probe's timing. While it reads its skill and guide it asks to run `find`, `head`, `echo`, `wc` ("Not in allowlist") | measured 2026.11.13-eacade1 (task 353 run 4, 2026-12-17; the busy point cursor.md M13–M14) | `docs/orchestration.md` |
| The version word: `cursor-agent --version` prints `2026.11.13-eacade1`, no colour even under `FORCE_COLOR` (word 0) | measured 2026.11.13-eacade1 | `docs/agent-versions.md` |
| Every TUI start runs a background update check 2 s in, unless the hidden `--disable-auto-update` or the `static` channel; an update installs a new `~/.local/share/cursor-agent/versions/<v>/` | read 2026.11.13-eacade1 (bundle); no update seen on this machine 2026-11-14 to 11-23; left native, no hidden flag passed (1.213) | — |

**The version is a date** (1.213, 2026-11-23): `2026.11.13-eacade1` is compared as it is, as the
numbers 2026, 11, 13 (the hash is dropped). A build from a later month is a minor jump, so the
amber banner shows about once a month; a later build in the same month is a patch; two builds of
one day compare equal.

**Not checked on any version:** a stand-in API: every measured item ran on the human's login
(Free, `--model auto`), not a stand-in, in a throwaway home; a model other than `auto`; macOS.

**Re-checked on 2026.11.13-eacade1** (task 226, `cursor`, 2026-12-15, Menkar 1.0.1-659, the real
`cursor-agent` on the human's login): the "Run this MCP tool?" card read as blocked, its screen in
`tests/data/agents/cursor/screens.json`; a held message going by resume 2.7 s after the box was
emptied; an idle worker woken by hangup and `--resume` (no `--add-dir`), its turn 2.7 s after the
`send_message`; a team update held and handed over with that wake; `/new` and `/resume` followed by
the tab.

**Checked on 2026.11.13-eacade1** (task 353, `cursor`, 2026-12-15, Menkar 1.0.1-659, the real
`cursor-agent` on the human's login): `/summarize` on a resumed pane passed: the next prompt
told Menkar's whole team block again, as a followup.

How to repeat: `scripts/agent-probes/cursor/` (its README), against an extracted or installed build.
**Each run spends the human's real Cursor requests**, on `set`'s OK within 1.264's cap (below). What needs no model turn
(a start, the trust box, the items, a resume after a hangup) can be checked by hand with the real
`cursor-agent` in a private tmux server: a throwaway `HOME` holding a copy of the human's
`~/.config/cursor/auth.json` (deleted after), every process checked by its `HOME` in
`/proc/<pid>/environ` and stopped by PID, and the `/tmp/.cursor/<slug>/` and
`/tmp/cursor-askpass-*.sock` the run made removed.

## OpenCode — validated at 2.5.1 (2026-12-11), owner: `opencode`

| What | State | Where it is described |
|---|---|---|
| Menkar's own server: `opencode serve --stdio --port <p>` with `OPENCODE_PASSWORD` and `OPENCODE_CONFIG_CONTENT`; it exits when its stdin closes (also after a SIGKILL of Menkar) and takes its MCP children with it; the password does not reach them | the end on a closed stdin and after a SIGKILL of Menkar measured 2.5.1 (`alone.spec.ts`); the password 2.3.0 (task 198). A SIGKILL of the server itself leaves the MCP servers that do not end with their stdin (measured 2.3.0 and 2.5.1), so Menkar ends those itself | `docs/agents.md` |
| A session made through the API before its TUI (`POST /api/session {id, title, location, model}`), its first prompt posted, then `opencode --server <proxy> -s <id> <dir>`: the title kept, the prompt sent once, `/new` resending nothing | measured 2.5.1 (`alone.spec.ts`) | `docs/agents.md` |
| The per-pane proxy: plain HTTP/1.1 and SSE, the pane's session from `POST /api/rpc/opencode.goal/get`; the pane follows `/new` and the picker | the pane following `/new` and the picker measured 2.5.1 (`alone.spec.ts`); the rest 2.3.0 (task 198) | `docs/session-control.md` |
| The screen, read whole (the hidden cursor stays where it last drew): working (`esc interrupt`, `esc again to interrupt`), idle after an interrupt, the permission card and the question card as blocked; a subagent keeps its root working | measured 2.5.1 (`alone.spec.ts`) | `docs/agent-state.md` |
| Waking by `POST …/prompt {delivery:"queue"}`: an idle session at once, behind a permission card untouched, a draft kept | the permission card measured 2.5.1 (`worker.spec.ts`); the rest 2.3.0 | `docs/session-control.md` |
| Menkar's MCP per folder (`PUT /api/experimental/mcp/<server>`, `codemode:false`): its tools listed directly, no card with `menkar_*: allow`; every session in that folder sees them, mode on or off (1.141) | measured 2.5.1 (`worker.spec.ts`) | `docs/session-control.md` |
| The team block as the instruction entry `menkar.team`: in the system prompt before the first answer; a change mid-turn reaches the model at the next step as a `<system-update>`, with no new turn | measured 2.5.1 (`worker.spec.ts`) | `docs/session-control.md` |
| Usage from `opencode.db` (read only): a turn per root user message, subagents under their root; the cost and tokens equal OpenCode's `session_v2` | measured 2.5.1 (`usage.spec.ts`; a manual and an automatic compaction too), except a background summary that no compaction has used: OpenCode counts it in `session_v2` and Menkar does not | `docs/usage.md` |
| The context reading: the tokens of the last step over the model's `limit.context` as Menkar's own OpenCode server gives it (`GET /api/model` for the session's folder), a model defined only in the user's config included; on 2.5.1 a folder's first list is empty and is asked for again; back after a restart of Menkar with no turn ending; a stopped session keeps its figure in `list_sessions { all: true }` while Menkar runs | measured 2.5.1 and 2.3.0 (`usage.spec.ts`, `worker.spec.ts`) | `docs/context.md` |
| D9: a turn of the session in another server is detected at a resume, and one Menkar line is drawn in the pane, plus a log notice | measured 2.5.1 (`usage.spec.ts`) | `docs/agents.md` |
| The version word: `opencode --version` prints `opencode v2.3.0` (in colour under `FORCE_COLOR`); read with `NO_COLOR` as `2.3.0` | measured 2.5.1 (`usage.spec.ts`) | `docs/agent-versions.md` |
| The TUI's own update check opens an "Update available" modal when a newer OpenCode exists (2.4.0 here) | measured 2.3.0; a topic for the human | — |

How to repeat: extract the build's `.deb`; run the probes of `scripts/agent-probes/opencode/`
(`launchApp` with `MENKAR_E2E_EXECUTABLE`, the real `opencode` linked into the run's `bin/`, and a
stand-in OpenAI-compatible model declared in the throwaway `opencode.json`) under `xvfb-run`, as
its `README.md` says; never the human's home, service or credentials.

## On a Menkar release

**Every release's probes run on GitHub** (decision 1.236, 2026-12-08), not on the human's machine:
`set` starts `gh workflow run release-probes.yml -f tag=<tag> -f run=<the tag's release run>`, and the
release-reviewer reads its artifact `release-probes-<tag>`. The workflow installs the agents and runs
**`npm run release:probes`** (`scripts/agent-probes/release.mjs`) once; a failed probe is a finding,
not something to try again.

- **The versions are the tag's `versions.validated`**, read from its descriptors by the workflow, so
  there is no second place to keep in step. The job fails when an agent's `--version` prints another.
- **Where each comes from, and what it is checked against**:

| Agent | Source | Checked against |
|---|---|---|
| Claude Code | `downloads.claude.ai/claude-code-releases/<version>/linux-x64/claude` | the sha256 in the version's `manifest.json`, whose GPG signature must be by Anthropic's release key (its fingerprint is in the workflow) |
| Codex | the GitHub release `rust-v<version>` of `openai/codex`, `codex-package-x86_64-unknown-linux-musl.tar.gz` | the release's own `codex-package_SHA256SUMS`; its `.sigstore` signature is not verified |
| OpenCode | the GitHub release `v<version>` of `anomalyco/opencode`, `opencode-linux-x64.tar.gz` (2.x is not in npm's `opencode-ai`) | the release's own `SHA256SUMS`; its GitHub attestation is not verified, since that needs a token |

  A checksum file from the same release catches a broken download, not a release that was replaced.
- **What the runner needs besides**: `bubblewrap`, and user namespaces allowed for any program
  (`kernel.apparmor_restrict_unprivileged_userns=0`), for the shell command that Codex's `orchestrator`
  runs in its sandbox; `ripgrep` in `/usr/bin`, which OpenCode would otherwise download during a probe.
  On the human's machine, sessions inside Menkar get user namespaces from its AppArmor profile.
- **No login is there**: the models are stand-ins. Cursor's probe needs the human's login, which
  never goes to GitHub, so it stays a paid run on their machine, as does a real model (below).

`release:probes` exports the tag (`git archive`, then `npm ci`), so every probe tests the tag's code,
never the shared tree's; it takes the release run's packages (`--packages`) or, without it, downloads
the draft's `.deb` and `SHA256SUMS`; it checks them and extracts the
`.deb` (`dpkg-deb -x`); it never installs. Each probe runs against `/opt/Menkar/menkar` of that
extraction, in throwaway homes under `/tmp/menkar-release-probes-<random>/`, removed at the end,
and each agent's `--version` is recorded beside its result: a silently upgraded agent changes
what is checked.

| Agent | On every release | Only on a new version of the agent, or by request |
|---|---|---|
| Claude Code | `permission.mjs`, `prompt-hook.mjs`: Menkar's side (the state rules, the hook command, `statusline.ts`) on stand-ins | the other four probes |
| OpenCode | `alone`, `worker`, `usage` on the stand-in model (no real model: 1.210) | — |
| Codex | `worker`, `orchestrator` on the stand-in, once ported (task 167's scenarios) | the rest; **a real OpenAI model once before 1.0, if ready before 2026-12-14** (`--real-model codex`) |
| Cursor | never | `worker`, on a new Cursor version or when the release changed one of `scripts/agent-probes/cursor/kit-paths.json`'s paths since the previous tag (`--cursor`) |

- **A run that spends the human's own plan** (`--cursor`, `--real-model codex`) exits 2 before
  starting any agent unless given `--approved-by-human`, which the reviewer passes only after `set`
  approves that very run (1.264). It runs on the human's machine, never in the
  workflow, which a test keeps free of these flags and of any secret.
  The Codex run copies `~/.codex/auth.json` into a
  `mkdtemp` folder (mode 700, removed in a `finally`), refuses while an earlier copy exists or when
  the access token expires within the hour, and says plainly when Codex refreshed it during the run
  (the human's own Codex is then logged out and needs `codex login`).
- **Who approves a run that spends the human's own plan** (decision 1.264, the human, 2026-12-16):
  `set`, for a re-run of a probe already in `scripts/agent-probes/` (Cursor, Codex, OpenCode), at
  most one run per agent a day of up to 15 Cursor requests or the like on Codex; `set` tells the
  human of each run after it, needing no answer. Beyond that cap, a new probe, and any run that may
  log the human's own agent out (Codex refreshing its copied token) wait for the human.
- **Only the files each probe declares** (`RESULT_FILES` in its `lib`) reach the results (the artifact,
  then `$MENKAR_FILES/release-<tag>-<sha8>/probes/`), with each probe's output and `probes.json` (`{tag,
  deb: {file, sha256, version}, probes: [{agent, version, id, status}]}`), through the release
  check's evidence writer: never a login's file name, never a token-shaped text.
- **Claude Code's real model** at a release is deferred (`docs/NOT_BUILT_YET.md`): the team's daily
  use of the real Claude Code is the evidence.

## On a new version of an agent

The agent's consultant:

1. **Reads the changelog** from the row's version to the new one. A line that touches a flag,
   setting, hook, screen or file Menkar uses is a check to run, or a topic.
2. **Runs the checks in a throwaway home** (the agent's folder under `scripts/agent-probes/`): a
   `HOME` (and the agent's config directory) of its own, a stand-in API on 127.0.0.1, a fresh environment with none of the parent
   session's variables, every process stopped by its PID or process group. The human's own home,
   sessions and sockets are never touched.
3. **Updates the row**: the version and date, and each item it re-measured. An item it did not
   re-check keeps its older version.
4. **Brings what is new, deprecated or broken as a topic** through the orchestrator, `set`, with
   the measured case. A regression that blocks sessions goes first.

**Where the checks live** (`set`, 2026-11-17): in the repository, `scripts/agent-probes/<agent>/`,
run by hand and outside `npm run ci`. Claude Code's are `scripts/agent-probes/claude/` (`all.mjs`
runs them; its `README.md` says what each checks and what it leaves behind). A check the row relies
on that has no script yet is run by hand and then added there.
