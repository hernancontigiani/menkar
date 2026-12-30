# Research: Grok Build, and whether it replaces Cursor's CLI

Date: 2026-12-23. Written by `menkar-t392` for `set`, from public web pages only: nothing was
installed or run, and no account was used. Research before any plan: nothing here is decided. It
follows `cursor.md` where it can, so the two compare.

## Sources and how each fact is marked

All pages were read on 2026-12-23, except Bloomberg's article, of which only the search result (title,
address and date) was seen.

- **official**: the makers' sites and documentation (`grok.com`, `docs.grok.com`, `cursor.com`).
  `docs.x.ai` redirects to `docs.grok.com`.
- **official, 1.x guide**: the user guide in the public repository `xai-org/grok-build`. Its last
  commit is of 2026-09-29, two months before 2.0, so it describes the older CLI. A fact found only
  there is a probe to run on 2.x, not a fact about it.
- **third party**: a GitHub issue, a pull request or a forum post by someone who ran it.
- **inferred**: my own conclusion.
- `x.ai/cli`, `x.ai/build` and `x.ai/news` refused the automated read (403), so they are not used.

## 0. The answer

1. **It is a CLI, and also a desktop app.** "Grok Build" names both since 2026-11-30. The CLI is the
   command `grok`, a full-screen terminal program; the desktop app is the former Cursor app
   (official, [announcement][ann], [Terminal UI][tui]).
2. **It is the successor of `cursor-agent`, which has not been switched off.** The documentation
   calls `cursor-agent` "legacy" and gives the command to move to `grok` ([What's new][new]). No
   official page found gives an end date for `cursor-agent`, or uses the word "deprecated" for it.
   Builds of it dated 2026-12-10 and 2026-12-15 are in use (third party, [forum][f-acp]).
3. **The name `cursor-agent` can now start Grok Build.** Its installer creates a `cursor-agent`
   command when that name is free (official, [changelog][log], 2.0.9). One report says a Cursor CLI
   turned into Grok Build by its own update on 2026-12-04 (third party, [myco 2544][myco]). This is
   the closest risk for Menkar, which starts that name.
4. **For Menkar it is a new agent, not a new version of Cursor** (inferred): another command, home
   folder, screen, transcript location, hook contract and settings format.

## 1. What Grok Build is

| Question | Answer | Source |
|---|---|---|
| Who makes it | SpaceX's AI company, written SpaceXSI on its current pages and SpaceXAI or xAI on older ones. SpaceX completed its purchase of Cursor in August 2026 | official, [announcement][ann] |
| Forms | The terminal program `grok`; the desktop app (Agents Window and IDE); web, iOS and Android; cloud agents | official, [announcement][ann], [changelog][log] |
| History of the CLI | Launched in May 2026 as xAI's own CLI (press, [Bloomberg][bloom]); public repository created 2026-07-14 ([repository][repo]); 2.0.5 on 2026-11-30 joined it with Cursor's agent harness | official for 2.0, [changelog][log] |
| Status | The documentation's installer gives the "latest stable release" of the CLI. The "open beta" in the announcement is the desktop app's new Agents Window | official, [Terminal UI][tui], [announcement][ann] |
| Latest version | 2.0.13 (2026-12-05) is the newest terminal entry in the changelog; a user measured 2.0.25 on 2026-12-19 | official, [changelog][log]; third party, [myco 2544][myco] |
| Platforms | macOS (Apple silicon, Intel); Linux x86_64 and arm64 with glibc 2.28 or later, no musl; Windows by PowerShell or WSL | official, [Terminal UI][tui] |
| Licence | The repository is Apache-2.0 and takes no outside contributions. It has not been synced since before 2.0, so 2.x's source is not public there (inferred). The licence of the 2.x binary was not found | official, [repository][repo] |
| Price | Free (limited), Plus $8, Premium $30, Super $100, Ultra $200 a month. Third-party models need Premium or above and are paid from credit | official, [pricing][price], [plans][plans] |

Whether the Free plan can use the CLI is not stated clearly: the pricing page lists Free with
limited use, and one user says `grok` needs a paid plan (third party, [turno 704][turno]).

## 2. Its relation to Cursor

**What official pages say**

- 2026-11-30: Cursor becomes the Grok Build desktop app, and the Grok Build TUI becomes its terminal
  companion, running a new version of Cursor's agent harness ([announcement][ann]).
- The new CLI combines the Grok CLI and Cursor's `agent` CLI. A user of the legacy one moves with
  `cursor-agent update --channel grok` and comes back with `cursor-agent update --channel cursor`;
  settings, sessions and sign-ins stay on disk ([What's new][new]).
- Command-line automations that call `agent` are promised to keep working as written
  ([announcement][ann]).
- Cursor's CLI documentation now redirects to Grok Build's, and `cursor.com/cli` offers Grok Build's
  installer ([cursor.com/cli][ccli]). A new user is therefore led to `grok`.
- Some pages still document `cursor-agent` apart, as "the legacy CLI", with its own `~/.cursor`
  files ([run modes][run]).

**What happens to an existing user**

- **Plan:** old Cursor plans continue. Moving to the new subscription is optional and permanent
  ([legacy plans][legacy]). An organization's team must have its plans unified by an admin before it
  can use the new CLI ([What's new][new]).
- **Login:** 2.0 imports the Cursor CLI's login ([changelog][log], 2.0.5).
- **Sessions:** `grok` resumes Cursor CLI chats from `/resume` and `/resume-cursor`
  ([changelog][log], 2.0.5). Whether `grok --resume <a Cursor id>` works is not documented.
- **Minimum version:** the policy that stops old versions lists the desktop app's numbers (3.x) and
  says nothing about `cursor-agent` ([minimum version][min]).

**What is not settled**

- **An end date:** none found. On 2026-09-10, before the rename, a forum reply speaking for the team
  said there were no announced plans to end the Cursor CLI ([forum][f-end]). Nothing newer was found.
- **Whether `cursor-agent` changes by itself:** reports disagree. One Mac's Cursor CLI became Grok
  Build through its own update ([myco 2544][myco]); other users' kept receiving dated `cursor-agent`
  builds through December ([forum][f-503], [forum][f-acp]). The difference may be a channel or a
  gradual rollout (inferred).

## 3. The CLI, concern by concern

| Concern | What is documented | Mark |
|---|---|---|
| Install, command | `curl -fsSL https://x.ai/cli/unified/install.sh \| bash`; command `grok`. `grok --version` starting with `2.` is the new CLI | official, [Terminal UI][tui], [What's new][new] |
| First prompt | `grok "<prompt>"` opens the TUI and runs it as the first turn | official, 1.x guide, [getting started][g-start] |
| Resume by id | `-r, --resume <id>`; `-c` for the folder's latest. A resume with a prompt is documented for headless runs (`-p … -r <id>`), **not documented** for the TUI | official, [CLI reference][cli], [headless][head] |
| Choosing the id | `-s, --session-id <uuid>` for a new session, a public flag | official, [CLI reference][cli] |
| Name | `/rename <title>`; a flag to name a session at start is **not documented** | official, [sessions][sess] |
| Transcripts | The current documentation says sessions are saved, not where or how. `grok export <id>` writes Markdown. See "Where a session is kept" below | official, [sessions][sess] |
| Hooks | JSON files in `~/.grok/hooks/` and `<project>/.grok/hooks/` (a project's need trust), and from plugins. Events include `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `Stop`, `StopFailure`, `Notification`, `PreCompact`, `SessionEnd` | official, [hooks][hooks] |
| MCP servers | `~/.grok/config.toml`, the project's `.grok/config.toml`, plugins, and by compatibility `~/.claude.json`, `.cursor/mcp.json` and `.mcp.json`. No flag gives a server for one run except through a plugin | official, [MCP][mcp], [plugins][plug] |
| Plugins and skills per run | `--plugin-dir <path>`, at the top level since 2.0.5. The 1.x guide says a plugin may hold `.mcp.json`, `hooks/hooks.json` and `skills/`, and is trusted when given this way to `grok agent … stdio`; trust for the TUI's flag is **not documented** | official, [changelog][log], [plugins][plug]; 1.x guide, [plugins][g-plug] |
| Permission prompts | Modes ask, auto (a classifier; the TUI's default) and always-approve | official, [permissions][perm] |
| Allow lists | `--allow <rule>` and `--deny <rule>` per run, and `[permission]` in `config.toml`. `MCPTool` is a supported filter; the form `MCPTool(<server>__*)` is in the 1.x guide | official, [permissions][perm]; 1.x guide, [permissions][g-perm] |
| Added context | `--rules <text>` is appended to the system prompt for one run; `--append-system-prompt` is accepted as an alias. Whether a resume takes it is **not documented** | official, [CLI reference][cli], [AGENTS.md][rules] |
| Waking a running session | No command to post into an open TUI is documented. See "Messages" below | — |
| Tokens and cost | The status line gets context use and cost. `grok usage <id>` prints tokens and cost per turn as JSON (1.x guide; a user ran it on 2.0.9). Token counts in the `Stop` hook are **not documented** | official, [status line][sline]; 1.x guide, [sessions][g-sess]; third party, [myco 2544][myco] |
| Status line | `[ui.status_line]` in the user's `config.toml` only, builtin or a command that reads JSON; no per-run flag documented | official, [status line][sline] |
| Headless | `grok -p "<prompt>"` with `--output-format plain\|json\|streaming-json`; the changelog adds `stream-json` in 2.0.6. ACP by `grok agent stdio` | official, [headless][head], [changelog][log] |
| Folders and environment | `GROK_HOME` (default `~/.grok`) moves config, login, sessions, skills, plugins and logs together. `XAI_API_KEY` for a login by key. `GROK_DISABLE_AUTOUPDATER` and `--no-auto-update` stop updates | official, [settings reference][set], [headless][head] |

**Where a session is kept: three accounts that do not agree**

- 1.x guide: `~/.grok/sessions/<encoded cwd>/<id>/`, with `updates.jsonl` as the conversation and
  `summary.json` as its metadata ([sessions][g-sess]).
- Measured on 2.0.9: `~/.grok/agent-host/sessions/<id>/` with `session.sqlite`, `meta.json` and
  `usage.json`; few sessions had the guide's files (third party, [myco 2544][myco]).
- Measured on 2.0.25: nearly every session has
  `~/.grok/agent-host/projects/<project>/agent-transcripts/<id>/<id>.jsonl`, **in the line format of
  Cursor's transcripts**, the whole file replaced at each step (third party, the same issue).

**Messages**

- Agent messaging works only between agents of one session: it is not a channel from outside
  (official, [agent messaging][msg]).
- Remote Control lets a paired phone send into a session, through the maker's service, after the human
  pairs the device (official, [remote control][remote]). It is no local interface for Menkar.
- A `Stop` hook can answer `{"decision":"block","reason":…}`: the reason reaches the model as a user
  message and the same turn goes on, at most 8 times a turn (1.x guide, [hooks][g-hooks]). The current
  hooks page does not describe this, and says that the output of passive events is ignored.
- The 1.x guide documents a server a client connects to (`grok agent serve`) and a shared "leader"
  process ([agent mode][g-agent]). Whether a TUI can share a session with such a client is not
  documented.

**Two side effects of its compatibility with other agents**

- Grok Build reads Claude Code's hooks and MCP servers, and Cursor's, by default (official,
  [settings reference][set]). So hooks a user has in `~/.claude/settings.json` or
  `~/.cursor/hooks.json`, Menkar's included, may run inside a `grok` session (inferred). One project
  saw its Claude Code hooks do so and record empty sessions (third party, [myco 2544][myco]).
- For `~/.cursor/hooks.json` the accounts differ. The 1.x guide maps every Cursor event
  ([hooks][g-hooks]). The guide installed with 2.0.9 says only `preToolUse` entries and matcher groups
  run, and a later comment on 2.0.25 says that project's Cursor hooks do fire (third party,
  [myco 2544][myco]).

## 4. What of Menkar's Cursor kit might carry over

Compared with `docs/agents.md` and `src/core/agents/cursor/`. All of it is inferred from the
documentation until a probe confirms it.

| Piece of the kit | Carries over? | Why |
|---|---|---|
| Start with an id (`ids.ts`, `launch.ts`) | The idea, with other flags | `--session-id` is public, where Cursor's `--new-session-id` is hidden |
| Per-pane plugin folder (`mcp.ts`) | Probably | `--plugin-dir` with `.mcp.json` and `hooks/hooks.json`. The server's name, its environment and its trust need a probe |
| Allowing Menkar's tools (`integrations.ts`) | Not needed as it is | `--allow` works per run, so no write into the user's settings might be needed |
| Team block (`team.ts`) | Replaced | `--rules` per run. Cursor's way, the output of `sessionStart`, is documented as ignored |
| Hooks (`hooks.ts`) | Rewritten | Other event names and payload fields, no documented tokens |
| Waking (`wakes.ts`, `waker.ts`) | The held queue, perhaps | A `Stop` block may replace `followup_message`. Ending and resuming with a prompt is undocumented for the TUI |
| Transcript reader (`catalog.ts`) | Perhaps most of the parser | Only if the 2.0.25 report holds; the folder is another |
| Usage (`usage.ts`) | Rewritten | `grok usage` or `usage.json` in place of the hook's token counts |
| Following `/new` and `/resume` (`follow.ts`) | No | It reads `~/.cursor/chats/…/meta.json` |
| Screen states (`state.ts`) | No | The TUI is the Grok CLI's, not Cursor's |

## 5. Recommendation

**Keep Cursor's support as it is, guard its command name, and prepare Grok Build as a fifth agent only
when the human installs it.**

1. **Do not extend Cursor's support.** Its maker calls it legacy and sends new users elsewhere, so new
   work on it has a short life. Do not remove it either: it still receives builds, no end date exists,
   and existing plans continue.
2. **Of row 2.26's two repairs, do the first and leave the second.**
   - **The probe runner: repair it now.** `scripts/agent-probes/release.mjs` sets `CI: '1'` for every
     agent's probe and takes `pass` from the exit code alone. A false pass there is not only Cursor's,
     and a Grok Build probe would inherit it.
   - **`/resume` back to the first chat (`follow.ts`): wait.** It is only Cursor's, and nothing of it
     carries over. Repair it if the human keeps using `cursor-agent` and meets it.
3. **Guard the name (a small change, worth a task).** Menkar should not treat a `cursor-agent` whose
   `--version` starts with `grok` as Cursor: the flags, folders and screens differ. Menkar already
   reads that version for its floor. What it shows then is the human's decision.
4. **Do not write a Grok Build kit from documentation.** The session folder has changed within 2.0.x,
   and the only detailed guide is of 1.x.

**The human's choice this leaves open:** whether they will move to `grok`. If they will, Grok Build is
the work to plan and Cursor's kit stays frozen. If they stay on `cursor-agent`, the second repair is
worth doing.

### What to probe first, if the human installs it

In a throwaway home with `GROK_HOME` inside it, never with the human's folders. The installer may
create `cursor-agent` and `agent`: check which names it takes before running it on their machine.

1. `grok --version`, and what `cursor-agent` and `agent` point to afterwards.
2. `grok --session-id <uuid> "<prompt>"`, then `grok --resume <uuid> "<prompt>"` in the TUI: does the
   resume run the prompt with the history kept? Waking an idle session depends on it.
3. Where that session is written, in which format, and whether it is rewritten in place.
4. `--plugin-dir` with an MCP server and hooks: trust prompts, the environment each gets
   (`MENKAR_PANE`), and whether `Stop` runs with no entry in the user's files.
5. A `Stop` hook that blocks with a reason: does the model go on, and how does the TUI show it?
6. `--allow 'MCPTool(<server>__*)'`: does Menkar's tool run with no card?
7. `--rules` on a new session, on a resume and after a compaction.
8. Which hooks of `~/.claude/settings.json` and `~/.cursor/hooks.json` run inside it, using copies.
9. Tokens and cost: `grok usage <id>`, `usage.json`, and the `Stop` payload.
10. The screens for working, idle, permission card, question and folder trust.

## 6. Probe results (2026-12-23, grok 2.0.25)

Run by `menkar-t395` on the human's Linux machine. `HOME` and `GROK_HOME` pointed at a throwaway
home in a scratchpad, with a copy of the human's `auth.json` and nothing else of `~/.grok`. The
binary was called by its absolute path (`~/.grok/downloads/agent-host-2.0.25-linux-x86_64`), with
`--no-auto-update` and `GROK_DISABLE_AUTOUPDATER=1`. The TUI ran in a private `tmux` server at
120×40. Every fact below is **observed** unless marked otherwise. The model was Grok 4.7 in every
run.

**Spent:** 7 sessions and 13 recorded turns of one-line prompts, plus one `/compact`: 272,045 input
tokens (183,168 of them cache reads), 1,222 output and 991 reasoning tokens. `grok usage` reports
the plan as **Free**. It read 49% after about eleven turns and 51% at the end; the meter's starting
value was not read. The next turn after that showed "You've hit your usage limit" with an upgrade
card, so probe 10's question card is missing. The copy's sign-in did not sign the human out: their
`~/.grok/auth.json` kept its mtime (11:08:28) throughout. The copy was deleted at the end, and no
token-shaped string was left in the throwaway home.

### 6.1 Version and command names

- Ran: `grok --version`, `grok --help`, and listed `~/.local/bin` and `~/.grok/bin`.
- Saw: `grok 2.0.25 (d45bc0d81417, public 1.0.116) [unified]`. `~/.local/bin/grok` and
  `~/.local/bin/agent` link to `~/.grok/bin/`, where `grok`, `agent` and `gork` all link to
  `agent-host` → `../downloads/agent-host-2.0.25-linux-x86_64`. `~/.local/bin/cursor-agent` still
  links to Cursor's `2026.11.13-eacade1` build. The top-level help lists `--session-id`,
  `--resume`, `--rules`, `--allow`, `--deny`, `--permission-mode` and `--always-approve`, but
  neither `--plugin-dir` nor `--trust`. The TUI accepts both anyway, as hidden flags.
- Means: this installer took `agent` and left `cursor-agent` alone. Menkar starts Cursor as
  `cursor-agent`, so Cursor's kit is unaffected here. A Grok kit starts `grok`.

### 6.2 New session with an id, then resume with a prompt

- Ran: `grok --session-id <uuid> "Remember the code word PEAR. Reply with only the word: ok"`,
  `/quit`, then `grok --resume <uuid> "What is the code word? Reply with only that word."`.
- Saw: the first run created the session under the given id and answered `ok`. The resume ran the
  prompt at once as a new turn of the same session and answered `PEAR`; `usage.json` then counted
  2 turns under the one id, and no second session folder appeared. The resumed screen shows only
  the new turn, not the earlier history. `/quit` ended the TUI and its background service.
- Means: Menkar can name a Grok session at start, and can wake an idle one by ending it and
  resuming it with the text as a prompt, as it does for agents without a live channel.

### 6.3 Where a session is written

- Ran: listed and read the throwaway `GROK_HOME` after the runs above and below.
- Saw, for every session: `agent-host/sessions/<id>/` holding `session.sqlite` (two tables,
  `ItemTable` and `cursorDiskKV`; the conversation is content-addressed blobs
  `agentKv:blob:<sha256>` whose values are JSON messages, `{"role":"user","content":…}`),
  `meta.json` (`sessionId`, `createdAtMs`, `updatedAtMs`, `title`, `workspacePaths`),
  `usage.json`, `grok-last-turn-summary`, `grok-session-model` and others. Also
  `sessions/<url-encoded cwd>/prompt_history.jsonl`, one line per prompt with its `session_id`.
  The 1.x guide's `summary.json` and `updates.jsonl` were not written.
- Saw: `agent-host/projects/<cwd with / as ->/agent-transcripts/<id>/<id>.jsonl` was written
  **only for the session that had a hook** (6.4, 6.5). The four sessions without hooks had none.
  Its lines are Cursor's transcript format: `{"role":"user","message":{"content":[{"type":"text",
  "text":"<timestamp>…</timestamp>\n<user_query>\n…\n</user_query>"}]}}` and the same for
  `assistant`; a Stop hook's reason appears as a user line, `Stop hook feedback:\n- …`. After a
  second turn the file had a new inode: it is **replaced whole**, not appended.
- Saw: `grok export <id>` prints the conversation as Markdown (`## User` / `## Assistant`).
- Means: the catalog cannot rely on the JSONL for every session. `meta.json` (title, timestamps,
  folder) is the cheap index; the conversation is in `session.sqlite` (inferred: a reader needs the
  blob tree, or `grok export`). For sessions Menkar starts with a hook, the JSONL is there and the
  Stop payload names it (`transcriptPath`). A reader must tolerate a file replaced under it.

### 6.4 `--plugin-dir` with an MCP server and hooks

- Ran: a plugin folder with `.claude-plugin/plugin.json`, `.mcp.json` (a stand-in stdio server that
  logs its environment) and `hooks/hooks.json` (a logging script on nine events), passed as
  `grok --plugin-dir <dir>` with `MENKAR_PANE=pane-probe-1` in the TUI's environment.
- Saw: the TUI printed `--plugin-dir loads only the dirs' hooks. Their skills, commands, agents and
  MCP servers do not load.` The model answered `The menkarprobe MCP server is not available in this
  session`. The stand-in server never started.
- Saw: no hook ran either, and no trust prompt appeared. `/hooks` said `Hooks are off until you
  trust this folder`. Relaunched with `--trust`, the plugin's hooks ran (`SessionStart`,
  `UserPromptSubmit`, `Stop`). `--trust` wrote `trusted_folders.toml` in `GROK_HOME`
  (`[folders."<path>"] trusted = true`).
- Saw: each hook got `MENKAR_PANE` from the TUI's environment, plus `GROK_SESSION_ID`,
  `GROK_HOOK_EVENT` (`session_start`, `user_prompt_submit`, `stop`), `GROK_HOOK_NAME`
  (`plugin/menkar-probe/hooks:stop[0].hooks[0]`), `GROK_PLUGIN_ROOT` and `GROK_WORKSPACE_ROOT`.
  The `Stop` payload carries both spellings (`sessionId` and `session_id`, `transcriptPath`,
  `stopHookActive`, `lastAssistantMessage`, `reason: "end_turn"`, `promptId`) and **no token
  counts**.
- Ran: the stand-in server as a project `.mcp.json` in a trusted folder instead.
- Saw: it started, but its environment held **no** `MENKAR_PANE` unless the file named it;
  `"env": {"MENKAR_PANE": "${MENKAR_PANE}"}` and `"args": ["${MENKAR_PANE}"]` were filled from
  the TUI's environment. `${env:MENKAR_PANE}` was passed through literally.
- Means: the TUI's `--plugin-dir` can carry Menkar's hooks, not its MCP server, and only with
  `--trust` (or an already trusted folder). Menkar's server needs another way in: a project
  `.mcp.json`, `config.toml`, or a client that speaks ACP (`grok agent --plugin-dir … stdio`,
  not probed). The server must be given `MENKAR_PANE` explicitly. `--trust` writes into Grok's own
  state and trusts the whole folder for MCP, hooks and instructions: whether Menkar may pass it is
  the human's decision.

### 6.5 A `Stop` hook that blocks with a reason

- Ran: the plugin's `Stop` hook answered `{"decision":"block","reason":"Menkar wake test: reply with
  exactly the word BANANA and nothing else."}` once, on the turn `Reply with only the word: ok`.
- Saw: the model answered `ok`, then the TUI showed `↩ Stop blocked by plugin/menkar-probe/hooks,
  continuing: Menkar wake test: …` and a user entry `❯ Stop hook feedback: - Menkar wake test: …`,
  and the model answered `BANANA` in the same turn. The second `Stop` fire had
  `stopHookActive: true`.
- Means: a held message can be delivered at a turn's end, the way Cursor's `followup_message` is
  used, and the user sees it on screen as hook feedback. It only reaches a session that is ending a
  turn; an idle one still needs 6.2.

### 6.6 `--allow 'MCPTool(<server>__*)'`

- Ran: in `--permission-mode default`, the stand-in server's `ping` tool, first without and then
  with `--allow 'MCPTool(menkarprobe__*)'`.
- Saw: without it, the card `Allow (Menkarprobe) Ping?` with `Always allow`, `Yes`, `No, reject`,
  `Never allow` and `Yes, and don't ask again for anything (always-approve mode)`. With it, no card:
  the tool ran and the model answered `pong-7731`.
- Means: Menkar's tools can be allowed per run on the command line, with no write to the user's
  settings.

### 6.7 `--rules` on a new session, a resume and a compaction

- Ran: a new session with `--rules "The probe word is KIWI."`; a resume without `--rules`; a resume
  with `--rules "The probe word is MANGO."`; `/compact`; the same question after it.
- Saw: `KIWI` all four times. The session's stored system prompt (`grok-system-prompt` and the
  system blob) holds `<human_rules>\nThe probe word is KIWI.\n</human_rules>`; `MANGO` appears
  nowhere in the session.
- Means: `--rules` is fixed into the session at creation, kept across resumes and compaction, and a
  later `--rules` is ignored. A team block given at start lasts; one that must change later cannot
  go this way.

### 6.8 Hooks in `~/.claude/settings.json` and `~/.cursor/hooks.json`

- The human's `~/.claude/settings.json` holds no `hooks` key and they have no `~/.cursor/hooks.json`,
  so copies with replaced commands would run nothing. My choice: the throwaway home got marker
  hooks instead. A Claude file with seven events, and a `~/.cursor/hooks.json` shaped as Menkar's
  Cursor integration writes it (`version: 1`, Cursor's own entries under `beforeSubmitPrompt`,
  `stop` and `afterAgentResponse`, plus `sessionStart` and `beforeShellExecution`). Each marker logs
  only its name and `MENKAR_PANE`.
- Saw: `grok inspect` lists the seven Claude hooks as `user [claude] [an interactive session waits
  for folder trust]`, and reports each Cursor entry as a load error: `this Cursor hook won't run,
  because [features] cursor_hook_entries is off`. In a new folder the TUI asked `Do you trust the
  contents of this directory?` first. Once trusted, it printed `Hooks loaded with 5 errors`. Every
  Claude marker ran with the pane's `MENKAR_PANE`: `SessionStart`, `UserPromptSubmit`,
  `PreToolUse`, `PostToolUse`, `Stop`, `Notification`, `SessionEnd`, and a second `Stop` at
  session end. No Cursor marker ran.
- Means: hooks a user keeps in `~/.claude/settings.json` run inside every trusted Grok session.
  Today that is nothing of Menkar's, because Menkar gives Claude its hooks with `--settings`. The
  entries Menkar's Cursor integration writes to `~/.cursor/hooks.json` do not run in Grok while that
  feature is off. A user hook in either file makes Grok ask for folder trust in each new folder.

### 6.9 Tokens and cost

- Ran: `grok usage <id>`, `grok usage <id> 1`, `grok usage`, and read `usage.json`.
- Saw: `usage.json` and `grok usage <id>` give the same JSON: per session and per turn
  `inputTokens`, `outputTokens`, `cachedReadTokens`, `cacheCreationTokens`, `reasoningTokens`,
  `totalTokens`, `modelCalls`, `primaryModelId` and `modelUsage` by model, each turn with `endedAt`
  and `turnId`. **No cost field.** The `/compact` call added no turn. `grok usage <id> 1` printed the
  whole session, not turn 1. `grok usage` printed `Plan: Free`, `Usage: 51%`,
  `Next reset: January 14, 10:24`. The `Stop` payload holds no tokens (6.4).
- Means: Menkar's usage for Grok reads `usage.json` (rewritten each turn) rather than a hook. Cost
  must come from Menkar's own prices, or is not shown. Whether `inputTokens` includes
  `cachedReadTokens` is not settled by these numbers; it looks so (inferred: 2,560 cached of 14,112
  on a first turn).

### 6.10 Screens

Saved as text in the scratchpad (`screens/`). The frame is the same in every state: a top row
(`master ~/proj … 14k / 256k │ [Dashboard]`), the prompt box, whose lower border names the model
and mode (`Grok 4.7 · auto-review`; no mode word in `default`), and a footer of shortcuts.

- **Working:** `⠧ Waiting for response… 2.7s … [stop]` or `⠼ Thinking… 0.2s … ⇣14.2k [stop]` above
  the prompt box, and `Ctrl+c:cancel` in the footer.
- **Idle:** `Worked for 4.6s` under the last reply; the footer loses `Ctrl+c:cancel`.
- **Permission card:** `›  Allow (Menkarprobe) Ping?` with numbered choices, and a footer of
  `2/5:select │ Tab:next option │ ←:scope │ Ctrl+c:cancel`. Dismissed: `Turn cancelled because a
  permission prompt was dismissed in 16s.`
- **Folder trust:** a full screen before the session, `Do you trust the contents of this
  directory?`, the path, `Yes, proceed  y` / `No, quit  n`.
- **Fresh start without a prompt:** a welcome box (`Grok Build 2.0.25`, `Resume session ctrl+r`,
  `New worktree ctrl+w`, `Quit ctrl+q`).
- **Usage limit:** `You've hit your usage limit`, with `View Usage`, `Upgrade to Premium` and
  `Try Again`. It raised a `Notification` hook and no `Stop`.
- **Question:** not seen. The plan's limit came before it.
- Means: the screen-state reader is new work. Nothing of Cursor's `state.ts` matches these strings.

### 6.11 What a Grok kit could reuse from Cursor's, and what it must not

**Could reuse**

- The transcript line parser (`catalog.ts`), for sessions that have the JSONL: the same
  `role`/`message.content` lines, the same `<timestamp>` and `<user_query>` wrappers. The folder
  layout (`projects/<slug>/agent-transcripts/<id>/<id>.jsonl`) is Cursor's too, under
  `$GROK_HOME/agent-host/`.
- The held-message idea of `wakes.ts`/`hooks.ts`: a `Stop` block in place of `followup_message`,
  and end-then-resume-with-prompt for an idle session.
- Writing a per-pane folder at each start (`mcp.ts`), for the hooks only.

**Must not reuse**

- The plugin folder as the way in for Menkar's MCP server: the TUI ignores a plugin's `.mcp.json`.
- The hook payload reading and `usage.ts`: other event spellings (`session_start`, both camel and
  snake keys), no `generation_id`, no tokens in `stop`. Usage comes from `usage.json`.
- `team.ts`'s `sessionStart` output: `--rules` does it at creation, and only then.
- `integrations.ts`'s writes to `~/.cursor/hooks.json` and `cli-config.json`: Grok skips those
  entries, and `--allow` makes the allow list unnecessary.
- `follow.ts` (Cursor's `chats/` folder) and `state.ts` (Cursor's screen).

**Open for the human**

- Whether Menkar may start Grok with `--trust`, which writes `trusted_folders.toml` in Grok's state
  and trusts the whole folder. Without it, Menkar's hooks do not run until the user trusts the
  folder.
- How Menkar's MCP server reaches a Grok TUI session, since `--plugin-dir` does not carry it.

## 7. How Menkar gets in (2026-12-23, grok 2.0.25)

Written by `menkar-t396` for `set`. "Docs" means the guide grok 2.0.25 extracts on launch to
`~/.grok/docs/user-guide/`, cited by file name. It is newer than the public 1.x guide cited above,
and it still describes two routes. The **shell route** is the older in-process agent. The **daemon
route** is "Grok's background service". **The TUI runs on the daemon route** (observed: `--agent
<file>` stops it with `Error: Grok's background service does not support --agent yet`, and
`--plugin-dir` gets the daemon route's text, 6.4). Several of the docs' answers hold only on the shell
route.

**How it was probed.** A throwaway `HOME` with `GROK_HOME` inside it in this session's scratchpad,
the binary by absolute path, with `--no-auto-update` and `GROK_DISABLE_AUTOUPDATER=1`, the TUI in a
private `tmux` server at 120×40. A new folder (a fresh `git init`) for each run, so trust from one
run could not carry into the next. **No model turn was spent, and no login was needed for questions
1 to 3:** the sign-in screen offers `Continue signed out` (Esc). Signed out, the TUI still opens a
session, runs `SessionStart` and `Stop`/`SessionEnd` hooks at start and quit, and lists the MCP
servers it loaded in `/mcp` as `[unavailable]` without starting them. A source that carries a
server therefore shows the server's name there; one that does not shows nothing. Each candidate was
checked against two positive controls (a server in `$GROK_HOME/config.toml`, and one in the
folder's `.mcp.json`). Both were listed. The stand-in server and the logging hook are 6.4's.

**Spent:** no turn. The human's `auth.json` was copied once into the throwaway `GROK_HOME`, only to
run `grok usage` for question 4, and deleted right after (checked). Its mtime stayed 11:08:28
before and after. No token-shaped string is left in the throwaway home. No process of the probes
is left running.

### 7.1 An MCP server for one run

**Docs.**

- `07-mcp-servers.md`: the sources are `config.toml` (user and project `.grok/config.toml`),
  `~/.claude.json`, `~/.cursor/mcp.json` and the project's `.cursor/mcp.json`, and the project's
  `.mcp.json`, merged in that priority. Plugins add their `.mcp.json` (`09-plugins.md`). An agent
  definition's `mcpServers:` frontmatter overlays the session's servers (`16-subagents.md`), but "on
  the daemon route … not yet its `mcpServers:`" (`05-configuration.md`, `15-agent-mode.md`).
- `05-configuration.md`, "Injecting config with `GROK_CONFIG`": `GROK_CONFIG` (inline JSON) and
  `GROK_CONFIG_PATH` (a JSON or TOML file) are a per-process overlay above `config.toml`. They are
  limited to "an **allowlist** of soft settings (`models`, `features`, a narrowed `toolset`, and a
  `shell_environment_policy` …)". Every other table is dropped, "so the overlay cannot spawn
  commands, … elevate trust, or add a discovery source".
- `09-plugins.md`, "Where Grok looks for plugins": `--plugin-dir` is trusted automatically and loads
  everything only as a flag of `grok agent … stdio`. So does ACP's `session/new` with
  `_meta.pluginDirs`, which loads plugins for that session only. "On the daemon route … Only their
  hooks load there."
- No flag in `grok --help` names MCP. `--mcp-config`, `--settings` and `--config` are refused as
  `unexpected argument` (observed).

**Probes** (observed, `/mcp` signed out, each in a new folder with `GROK_FOLDER_TRUST=0` so trust
could not hide a server):

| Candidate | Listed in `/mcp` |
|---|---|
| Control: `[mcp_servers.…]` in `$GROK_HOME/config.toml` | yes, `ovprobe2 [unavailable] (local)` |
| Control: the folder's `.mcp.json` | yes |
| `--plugin-dir` with the server in the plugin's `.mcp.json` | no |
| `GROK_CONFIG` with `mcp_servers` (inline JSON) | no; `grok inspect` lists `env_overlay: $GROK_CONFIG (inline)` as a source and no server |
| `GROK_CONFIG_PATH` with the same, as JSON and as TOML | no |
| `CLAUDE_CONFIG_DIR=<dir>` holding `.claude.json` with `mcpServers` | no. Grok reads `$HOME/.claude.json` only (control: the same file in the throwaway `$HOME` was listed as `[claude]`) |
| `CURSOR_CONFIG_DIR=<dir>` holding `mcp.json` | no. Grok reads `$HOME/.cursor/mcp.json` only (control listed as `[cursor]`) |
| `--agent <file>` with `mcpServers:` in its frontmatter | the TUI refuses to start: `does not support --agent yet` |

**Means.** No source tried carries a server into one TUI run without a file on disk that Grok
reads anyway: the user's `config.toml`, the project's `.mcp.json` or `.grok/config.toml`, or
`~/.claude.json` and `~/.cursor/mcp.json`. Codex's way, `-c mcp_servers.menkar.…` on the command
line, has no equivalent here. The only per-session route the docs give is ACP (`grok agent stdio`
with `session/new`'s `mcpServers` and `_meta.pluginDirs`, `15-agent-mode.md`, `09-plugins.md`).
That route is a client protocol, not the TUI in a terminal, and it was not probed.

### 7.2 Trust for one run

**Docs** (`10-hooks.md`, "Trusting a project").

- Folder trust gates "MCP, LSP, hooks, project instructions, and project skills" together. It covers
  the repository's subfolders, but not a nested checkout.
- An untrusted folder "also holds back your own hooks", plugin hooks included. While the user has
  such a hook, Grok asks in every folder except the home folder and the file system's root.
- A decision is recorded in `~/.grok/trusted_folders.toml` (`$GROK_HOME`), by the trust screen,
  `/hooks-trust` or `--trust`.
- "Disabling folder-trust (`GROK_FOLDER_TRUST=0` or `[folder_trust] enabled = false`) ungates those
  surfaces together." An administrator's `requirements.toml` can lock trust on, which outranks the
  variable.
- No variable or flag moves the trust store apart from `GROK_HOME`, which also moves the sign-in,
  sessions, usage and plugins (`05-configuration.md`, `17-sessions.md`).

**Probes** (observed, each in a new folder, with the plugin of 6.4 holding four hooks):

| Run | Trust screen | Plugin hooks ran | `trusted_folders.toml` |
|---|---|---|---|
| `--plugin-dir` only | none | no; `/hooks` says `Hooks are off until you trust this folder` | unchanged |
| `--plugin-dir` with `GROK_FOLDER_TRUST=0` in the environment | none | yes: `session_start`, `stop`, `session_end`, each with the pane's `MENKAR_PANE` | **unchanged** |
| `--plugin-dir --trust` | none | yes, the same three | gains `[folders."<folder>"]` `trusted = true` `decided_at = <unix seconds>` |
| A hook in the user's `config.toml`, no flag | `Do you trust the contents of this directory?` | (answered Yes by the probe's Enter) | gains the same entry |
| `GROK_FOLDER_TRUST=0` with the folder's `.mcp.json` | none | — | unchanged; the project's server is listed without asking |

There is no `/etc/grok` on this machine, so nothing locks trust on here.

**Means.** `GROK_FOLDER_TRUST=0` in the pane's environment is a way to run Menkar's hooks for one
run with no write anywhere. Its cost is the docs' own sentence. For that run it also ungates the
project's MCP servers, hooks, LSP servers, instructions and skills, and runs them without asking, as
if the user had trusted the folder. `--trust` cannot be pointed at a throwaway store without
moving all of `GROK_HOME`.

### 7.3 Settings for one run

**Docs.**

- No equivalent of Claude Code's `--settings` exists. The precedence is CLI flags, then `GROK_*`
  variables, then `requirements.toml`, then the `GROK_CONFIG`/`GROK_CONFIG_PATH` overlay, then
  `config.toml`, then `managed_config.toml` (`05-configuration.md`, `26-config-reference.md`).
- The overlay is the closest thing, and it is allowlisted (7.1). "A specific set of security gates
  read the raw disk layers rather than the overlay."
- A project `.grok/config.toml` contributes only `[mcp_servers]`, `[plugins]`, `[permission]`,
  `[env]` and `[mcp] max_output_bytes` (`26-config-reference.md`).

**Probes** (observed, `grok inspect` in the throwaway home):

- `hooks` in `GROK_CONFIG` or `GROK_CONFIG_PATH`: dropped. `/hooks` showed `No hooks configured`.
- `GROK_CONFIG='{"features":{"cursor_hook_entries":true}}'`: **not applied**. The Cursor entry
  still failed with `cursor_hook_entries is off`. `GROK_CURSOR_HOOK_ENTRIES=1` applied it. So even
  an allowlisted `features` key can be one of those gates. For one run, the `GROK_*` variables are
  the dependable channel.
- `GROK_CURSOR_HOOKS_ENABLED=0` marks the user's Cursor hooks `[disabled]` for that run.

**The keys and variables that matter to a kit** (docs, `26-config-reference.md` unless named;
"per run" means a flag or a variable):

| Concern | User file | Per run |
|---|---|---|
| Hooks | `[[hooks.<Event>]]` in `config.toml`; `~/.grok/hooks/`; plugins | `--plugin-dir` (hooks only, needs trust: 7.2) |
| MCP servers | `[mcp_servers.<name>]` | none (7.1) |
| Trust | `[folder_trust] enabled`, `trusted_folders.toml` | `GROK_FOLDER_TRUST=0`, `--trust` (writes) |
| Permissions | `[permission]` allow and deny lists, `[ui] permission_mode` | `--allow`, `--deny`, `--permission-mode`, `--always-approve` (6.6) |
| Reading Claude's and Cursor's files | `[compat.claude]`/`[compat.cursor]` `hooks`, `mcps`, `skills`, `rules`, `agents`, `sessions` | `GROK_CLAUDE_HOOKS_ENABLED`, `GROK_CLAUDE_MCPS_ENABLED`, `GROK_CURSOR_*` and the like |
| Cursor's own hook entries | `features.cursor_hook_entries` (off by default) | `GROK_CURSOR_HOOK_ENTRIES` |
| Auto-update | `cli.auto_update` | `--no-auto-update`, `GROK_DISABLE_AUTOUPDATER=1` |
| Product analytics | `features.telemetry` | `GROK_TELEMETRY_ENABLED`; `DISABLE_TELEMETRY=1` (`05-configuration.md`) |
| Session sync to code.grok.com | `features.writeback` (requirements only) | `--storage-mode`, `GROK_STORAGE_MODE` |
| Added instructions | none | `--rules` (fixed at creation, 6.7) |
| Question card timeout | `[toolset.ask_user_question]` | `GROK_ASK_USER_QUESTION_TIMEOUT_ENABLED`, `…_SECS` |

### 7.4 The question card

**Docs.** `03-keyboard-shortcuts.md`, "Blocking cards" and "Question card (`ask_user_question`)":

- It is one of four cards that block the agent on the user and take the keyboard, with the
  permission prompt, the MCP elicitation card and the cancel-turn panel. When several are open, the
  permission prompt has the keyboard first.
- It shows one or more questions, each with numbered answers and a free-text row.
  - `↑`/`↓` move between answers, `1`–`9` and `a`–`f` pick one, and `Enter` selects and advances,
    or submits on the last question.
  - `←`/`→` change question, `Space` toggles a choice in a multi-select, and `z` or any typed
    character starts a typed answer.
  - `Shift+X` dismisses the card, and the agent goes on without an answer.
  - `Esc` first unselects, then parks the keyboard in the scrollback; the footer then shows
    `Tab: question`.
- It times out after 1800 s by default (`05-configuration.md`, `[toolset.ask_user_question]`).
  `features.ask_user_question` turns the tool off (`GROK_ASK_USER_QUESTION`).
- Its hook-matcher name is `AskQuestion`, alias `AskUserQuestion` (`10-hooks.md`,
  `14-headless-mode.md`).
- `Notification` hooks fire for `idle_prompt`, `permission_prompt` and `task_complete`
  (`10-hooks.md`). No question notification is named.

**Not seen on screen.** `grok usage` in the throwaway home read `Plan: Free`, `Usage: 51%`,
`Next reset: January 14, 10:24`. That is the same reading as when 6's next turn hit the limit, so it
does not show the limit lifted. Neither of the two turns was spent. For the state reader, a
question card is a waiting-on-the-user state, like the permission card. Whether a `Notification`
hook fires for it is not documented (inferred: treat the screen as the only signal until a probe
shows otherwise).

### 7.5 Where sessions are kept

**Docs.**

- `17-sessions.md` describes only the shell route's layout,
  `~/.grok/sessions/<encoded cwd>/<id>/` with `summary.json` and `updates.jsonl`. It calls
  `updates.jsonl` "the authoritative conversation log".
- Nothing in the docs mentions `agent-host/`, `session.sqlite`, `meta.json` or the
  `agent-transcripts/` JSONL that 6.3 found the TUI writing. They are undocumented, so they can change
  without notice.
- The docs point readers to commands instead.
  - `grok usage` for tokens and cost: "Use this instead of reading session files"
    (`17-sessions.md`).
  - `grok sessions list` and `grok sessions search` (a local SQLite FTS5 index plus remote results).
  - `/export` in the TUI (`04-slash-commands.md`) and `grok export <id>` (Markdown, 6.3).
- `features.writeback` "syncs session history to code.grok.com" (`26-config-reference.md`). It is a
  requirements pin, and its default is not given.

**Probes** (observed, signed out, no prompt):

- **Every TUI start creates a session**, even with no prompt. `agent-host/sessions/<id>/` gets
  `meta.json` (`sessionId`, `createdAtMs`, `workspacePaths`, no `title`, and `latestRootBlobIdHex`
  set to the SHA-256 of an empty input), plus `session.sqlite` and `grok-system-prompt`. These
  probes left 21 such folders, none with a turn.
- `agent-host/projects/<slug>/agent-transcripts/<id>/` was created only for the runs where a hook
  was loaded (`config.toml`, `--plugin-dir` with trust or `GROK_FOLDER_TRUST=0`). This matches
  6.3: the JSONL comes with hooks. Inferred: it exists so that hooks can be given a
  `transcriptPath`.

**Means.** The catalog must skip the empty sessions each start leaves behind: `meta.json` with no
`title` and the empty root blob. The JSONL is a by-product of hooks, not a documented store. The
documented ways to read a session are `grok export`, `grok sessions` and `grok usage`.

### 7.6 What else a kit would trip on

- **Writes outside `GROK_HOME`** (observed in the throwaway `HOME`). A TUI start creates an empty
  `~/.claude/` and `~/.cursor/sandbox-policies/` (with a `node-compile-cache-removed-1` file), and
  `~/.cache/cursor-compile-cache`. On the human's machine those folders already exist.
- **One background service per window.** Each TUI ran its own `agent-host/daemon-<pid>.sock`. With
  `features.shared_daemon`, windows share the leader's service only if it "was started with its own
  model route, starting model, `GROK_CONFIG_PATH` file and environment" (`26-config-reference.md`).
  Inferred: panes with different `MENKAR_PANE` values would not share one.
- **A session open in two windows.** A second window is refused ("This session is open in another
  Grok window (pid N)" with `features.resume_refusals`), or offered `[t] Take over here` on an idle
  session (`features.own_mode_session_takeover`, on by default). Menkar already keeps a session in
  one tab.
- **`active_sessions.json`** in `GROK_HOME` was `[]` after every TUI quit (observed). It sits next to
  `cli.session_registry`, "the cross-process session registry" (`GROK_SESSION_REGISTRY`). A kit could
  read it to see which sessions a `grok` holds open; it is undocumented.
- **Auto-update**: `cli.auto_update` defaults to true. `--no-auto-update` and
  `GROK_DISABLE_AUTOUPDATER=1` stop it for one run.
- **Product analytics** are on by default (`features.telemetry`). That is the agent's own traffic,
  not Menkar's, like the other agents.
- **The user's Claude hooks run in every trusted Grok session** (6.8), and so do Claude's MCP
  servers in `~/.claude.json`. Menkar's Claude integrations write neither file today. If they ever
  did, `GROK_CLAUDE_HOOKS_ENABLED=0` and `GROK_CLAUDE_MCPS_ENABLED=0` would keep them out of a Grok
  pane, but would also keep out the user's own.

### 7.7 Options for 6.11's open points

**A. How Menkar's MCP server reaches a Grok TUI session**

| Option | What it writes, and where | What follows |
|---|---|---|
| A1. One `[mcp_servers.menkar]` entry in the user's `~/.grok/config.toml`, with `env = { MENKAR_PANE = "${MENKAR_PANE}" }`, added and removed through Menkar's integrations menu | One table in the user's Grok config, once, when the user accepts it; removable by itself | Every Grok session starts it, Menkar's panes and the user's own `grok`. Outside Menkar, `MENKAR_PANE` is empty and the server must stay inert. The docs gate only repo-local servers by trust (`10-hooks.md`), so a user server should load in an untrusted folder (not observed). `${NAME}` filling was observed in a project `.mcp.json` (6.4); for `config.toml` it is documented (`05-configuration.md`) but not observed |
| A2. Menkar writes the project's `.mcp.json` or `.grok/config.toml` | A file in the user's repository, which git sees | Claude Code reads `.mcp.json` too and asks about project servers. It loads only in a trusted folder (or with `GROK_FOLDER_TRUST=0`). It breaks "per run, never into the user's files" |
| A3. A Grok home of Menkar's own (`GROK_HOME` per pane, or one for all of Menkar) holding its `config.toml` | Nothing of the user's. Menkar keeps a second Grok home | The sign-in, sessions, usage, trust and plugins split from the user's own `grok`: their sessions are not seen from Menkar, nor Menkar's from `grok`. A login is needed there |
| A4. Run Grok through ACP (`grok agent stdio`) in a tab of Menkar's own, not the TUI | Nothing. `session/new` carries `mcpServers` and `_meta.pluginDirs`, trusted for that session | Menkar renders the conversation itself, as in its chat tabs. Not probed. It is a different product surface from the terminal |
| A5. No MCP server for Grok: hooks only | Nothing | A Grok session gets no Menkar tools, so it cannot be an orchestration worker or orchestrator. Waking (6.2, 6.5), usage (6.9) and the screen still work |

**My recommendation: A1.** It is the only option that keeps the TUI and the user's sessions as
they are. It also matches how Menkar already adds to Claude's settings: one entry, accepted and
removable on its own, through one menu. It is a new write into an agent's files, so it needs the
human's decision recorded in `plans/00-STATUS.md` before code exists.

**B. How Menkar's hooks get trusted**

| Option | What it writes, and where | What follows |
|---|---|---|
| B1. `GROK_FOLDER_TRUST=0` in each Grok pane's environment | Nothing (observed) | Menkar's hooks run in any folder. For that run Grok also runs the project's own MCP servers, hooks, LSP servers, instructions and skills without asking, in folders the user never trusted. An administrator's `requirements.toml` lock outranks it |
| B2. `--trust` on every start | `[folders."<folder>"] trusted = true, decided_at = …` in `$GROK_HOME/trusted_folders.toml`, kept after Menkar and covering the repository's subfolders (observed) | The same trust a user gives at Grok's own screen, but given by Menkar without asking, every time |
| B3. Ask once per folder in Menkar, then pass `--trust` only for folders the user accepted | The same entry, written after the user's yes | One question per project; the user decides, and Menkar records nothing of its own |
| B4. Neither: the user trusts the folder in Grok (`/hooks-trust`, or the trust screen when they have their own hooks) | The same entry, written by Grok at the user's act | Until then, Menkar's hooks are off with no screen asking (observed: plugin hooks alone raise no trust screen). Menkar would have to say so, for example on the pane, or waking and usage-by-hook do not work there |

**My recommendation: B3.** It is the simplest safe pair with A1. Trust stays the user's decision,
taken once per project, and Menkar does not widen what an untrusted repository may run, which B1
does. B4 is just as safe, but it leaves hooks silently off until the user finds `/hooks-trust`.

[ann]: https://grok.com/news/cursor-is-now-grok-build
[tui]: https://docs.grok.com/build/overview
[new]: https://docs.grok.com/build/whats-new
[log]: https://grok.com/product/build/changelog
[cli]: https://docs.grok.com/build/cli/reference
[head]: https://docs.grok.com/build/cli/headless-scripting
[sess]: https://docs.grok.com/build/features/sessions
[hooks]: https://docs.grok.com/build/features/hooks
[mcp]: https://docs.grok.com/build/features/mcp-servers
[plug]: https://docs.grok.com/build/features/skills-plugins-marketplaces
[perm]: https://docs.grok.com/build/features/permissions
[rules]: https://docs.grok.com/build/features/project-rules
[sline]: https://docs.grok.com/build/features/status-line
[msg]: https://docs.grok.com/build/features/agent-messaging
[remote]: https://docs.grok.com/build/features/remote-control
[set]: https://docs.grok.com/build/settings/reference
[run]: https://docs.grok.com/build/agents-window/agent/security/run-modes
[min]: https://docs.grok.com/build/agents-window/help/troubleshooting/minimum-version
[price]: https://docs.grok.com/x-subscription/pricing
[plans]: https://docs.grok.com/build/agents-window/help/account-and-billing/pricing
[legacy]: https://docs.grok.com/build/agents-window/account/pricing/legacy-cursor-plans
[ccli]: https://cursor.com/cli
[repo]: https://github.com/xai-org/grok-build
[g-start]: https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/01-getting-started.md
[g-sess]: https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/17-sessions.md
[g-hooks]: https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/10-hooks.md
[g-plug]: https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/09-plugins.md
[g-perm]: https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/22-permissions-and-safety.md
[g-agent]: https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/15-agent-mode.md
[myco]: https://github.com/goondocks-co/myco/issues/2544
[turno]: https://github.com/wimo-dev/turno/issues/704
[f-end]: https://forum.cursor.com/t/will-cursor-discontinue-agent-cli-after-grok-build-acquisition/171257
[f-503]: https://forum.cursor.com/t/180489
[f-acp]: https://forum.cursor.com/t/173810
[bloom]: https://bloomberg.com/news/articles/2026-05-14/musk-s-xai-unveils-first-coding-agent-in-bid-to-rival-anthropic
