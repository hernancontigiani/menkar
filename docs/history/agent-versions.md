# History of `docs/agent-versions.md`

> Replaced 2026-11-17: the probes' place was decided (`set`, task 73), `scripts/agent-probes/<agent>/`. It was:
2. **Runs the checks in a throwaway home**: a `HOME` (and the agent's config directory) under the
   session's scratchpad, a stand-in API on 127.0.0.1, a fresh environment with none of the parent
**Where the checks live — open.** Today the harness is rebuilt each time in a scratchpad, and
scratchpads are wiped. The proposal, pending `set`'s go-ahead: keep each agent's harness in the
repository, `scripts/agent-probes/<agent>/` (for Claude Code: the stand-in API, the pty driver, and
the screen replay that runs main's `detectState` over captured bytes), run by hand and outside
`npm run ci`.

> Replaced 2026-11-18: Claude Code validated at 2.1.327 (task 80). It was:
## Claude Code — validated at 2.1.326 (2026-11-17), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.326 | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | measured 2.1.326 (cards); pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | measured 2.1.322 (2.1.325 for the transcript record) | `docs/session-control.md` |

> Replaced 2026-11-18: what the user sees was built (task 94). It was:
What Menkar tells the user about their installed version (1.179, part 2) is not built yet.

> Replaced 2026-11-19: Claude Code validated at 2.1.328 (task 121). It was:
## Claude Code — validated at 2.1.327 (2026-11-18), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.327 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.327 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards measured 2.1.327 (`permission.mjs`), the countdown's expiry 2.1.326; pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.327 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |

> Replaced 2026-11-19: no banner for a patch newer than validated (decision 1.187, task 122). It was:
**What the user sees** (1.179, part 2): Settings › About lists each agent's installed and
validated version; a banner under the header says when the installed one is below Menkar's floor
(red), or newer than validated by a patch (blue) or by a minor or major version (amber), until Hide
for that version. A row's version here is the descriptor's `versions.validated`

> Replaced 2026-11-20: Claude Code validated at 2.1.329 (task 130). It was:
## Claude Code — validated at 2.1.328 (2026-11-19), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.328 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.328 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards measured 2.1.328 (`permission.mjs`), the countdown's expiry 2.1.326; pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.328 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.328 (by hand, not yet in `all.mjs`); the cases and the size 2.1.327 | `docs/context.md` |

> Replaced 2026-11-21: Claude Code validated at 2.1.330 (task 173). It was:
## Claude Code — validated at 2.1.329 (2026-11-20), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.329 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.329 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards measured 2.1.329 (`permission.mjs`), the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.329 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.329 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |

## 2026-11-23 — OpenCode's heading before its first validated row

## OpenCode — no row yet, owner: its consultant

## 2026-11-24 — Cursor's heading before its first validated row (task 229)

## Cursor — no row yet, owner: its consultant

Menkar's floor is 2026.11.13, the version `--new-session-id` was measured on by `cursor`
(2026-11-23): below it a new session's id is Cursor's own and it starts without its team block
(`docs/agents.md`, "Cursor: starting a session").

> Replaced 2026-11-24: Claude Code validated at 2.1.331 (task 222). It was:
## Claude Code — validated at 2.1.330 (2026-11-21), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.330 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.330 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards measured 2.1.330 (`permission.mjs`), the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.330 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.330 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |
| A peer message's turn (a `[Menkar]` post or a `SendMessage`) gets no attachments: a resumed session's plugin skills and deferred tools are listed only after that turn's first tool call, while the Skill tool and `ToolSearch select:` find them by name before it; a prompt turn lists them at once. A post that reaches a session resumed with a prompt before that prompt is sent runs first, and the prompt follows as the next turn | measured 2.1.330 (`peer-turn.mjs`; the order by hand, 3 of 3) | `docs/session-control.md` |

## 2026-11-25 — Codex's heading before its first validated row

## Codex — no row yet, owner: `codex`

> Replaced 2026-11-25: Claude Code validated at 2.1.332 (task 230). It was:
## Claude Code — validated at 2.1.331 (2026-11-24), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.331 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.331 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards measured 2.1.331 (`permission.mjs`), the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.331 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.331 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |
| A peer message's turn (a `[Menkar]` post or a `SendMessage`) gets no attachments: a resumed session's plugin skills and deferred tools are listed only after that turn's first tool call, while the Skill tool and `ToolSearch select:` find them by name before it; a prompt turn lists them at once. A post that reaches a session resumed with a prompt before that prompt is sent runs first, and the prompt follows as the next turn | measured 2.1.331 (`peer-turn.mjs`); the order by hand 2.1.330, 3 of 3 | `docs/session-control.md` |

> Replaced 2026-11-28: the Codex row's "How to repeat" names the probes of
> `scripts/agent-probes/codex/` (task 248). It was:
- Use a throwaway `CODEX_HOME` under `/tmp` whose `config.toml` names the stand-in provider,
  `model = "gpt-6.1-sol"` and the work folder as trusted (`scripts/agent-probes/codex/README.md`).
- Run `responses-standin.mjs` with a script for each check.
- Drive the real `codex` in a private `tmux -L`, or under Menkar's real-check e2e as in task 167.
- Never use the human's `~/.codex`, login or daemon.

## OpenCode — validated at 2.3.0 (2026-11-23), owner: `opencode`

> Left on 2026-11-28: the real-check specs became `scripts/agent-probes/opencode/` (plan 48).
How to repeat: extract the build's `.deb`; run the real-check specs (`rc/*.spec.ts`: `launchApp`
with `MENKAR_E2E_EXECUTABLE`, the real `opencode` linked into the run's `bin/`, and a stand-in
OpenAI-compatible model declared in the throwaway `opencode.json`) under `xvfb-run`; never the
human's home, service or credentials.

> Replaced 2026-12-03: Claude Code validated at 2.1.335 (task 272). It was:
## Claude Code — validated at 2.1.332 (2026-11-25), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.332 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.332 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards measured 2.1.332 (`permission.mjs`), the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.332 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.332 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |
| A peer message's turn (a `[Menkar]` post or a `SendMessage`) gets no attachments: a resumed session's plugin skills and deferred tools are listed only after that turn's first tool call, while the Skill tool and `ToolSearch select:` find them by name before it; a prompt turn lists them at once. A post that reaches a session resumed with a prompt before that prompt is sent runs first, and the prompt follows as the next turn | measured 2.1.332 (`peer-turn.mjs`); the order by hand 2.1.330, 3 of 3 | `docs/session-control.md` |

> Replaced 2026-12-07: Claude Code validated at 2.1.337 (task 278). It was:
## Claude Code — validated at 2.1.335 (2026-12-03), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.335 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.335 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards measured 2.1.335 (`permission.mjs`); the title's busy mark is a built-in plugin since 2.1.333 (`cc-plugin-title-mark`), and turned off it leaves a working turn read as idle (2.1.335, by hand), the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.335 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.335 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |
| A peer message's turn (a `[Menkar]` post or a `SendMessage`) gets no attachments: a resumed session's plugin skills and deferred tools are listed only after that turn's first tool call, while the Skill tool and `ToolSearch select:` find them by name before it; a prompt turn lists them at once. A post that reaches a session resumed with a prompt before that prompt is sent runs first, and the prompt follows as the next turn | measured 2.1.335 (`peer-turn.mjs`); the order by hand 2.1.330, 3 of 3 | `docs/session-control.md` |

> Replaced 2026-12-07: the question and plan cards read blocked, and a turn with the title mark off reads working (task 280). It was:
| The state screens: the permission card ("Do you want to proceed?"), auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards measured 2.1.337 (`permission.mjs`); Write's and WebFetch's cards read blocked, a one-question AskUserQuestion card and the "Exit plan mode?" card of an empty plan read idle (2.1.335 and 2.1.337, by hand); the title's busy mark is a built-in plugin since 2.1.333 (`cc-plugin-title-mark`), and turned off it leaves a working turn read as idle (2.1.337, by hand), the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |

> Replaced 2026-12-07: Codex's compression of old rollouts is off by default in 0.169.0. It was:
| Rollouts: `sessions/YYYY/MM/DD/rollout-<local start>-<uuid>.jsonl`, created at the first user message. Ids are UUIDv7 minted at the thread's creation. A fork carries `forked_from_id`. The process holds the rollout open, and holds both after `/new`. A thread untouched for a week is zstd-compressed | measured 0.169.0 (items 9, 10, 18–20); zstd read 0.169.0 | `docs/sessions.md` |

## On a Menkar release

> Replaced 2026-12-08: every release's probes run on GitHub (decision 1.236, task 302). It was:
The release-reviewer runs **`npm run release:probes <tag>`** (`scripts/agent-probes/release.mjs`)
on the human's machine, where the agents are installed and logged in (decision 1.221, D4 and D5).
It exports the tag (`git archive`, then `npm ci`), so every probe tests the tag's code, never the
shared tree's; it downloads the draft's `.deb` and `SHA256SUMS`, checks them and extracts the
  relays the human's approval of that very run. The Codex run copies `~/.codex/auth.json` into a
- **Only the files each probe declares** (`RESULT_FILES` in its `lib`) reach the release folder,
  `$MENKAR_FILES/release-<tag>-<sha8>/probes/`, with each probe's output and `probes.json` (`{tag,

> Replaced 2026-12-11: Claude Code validated at 2.1.345 (task 305). It was:
## Claude Code — validated at 2.1.337 (2026-12-07), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.337 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.337 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), AskUserQuestion's card, the plan card with a plan and with none, the spinner line above the box, auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards, and a running turn with the title's busy mark off (`cc-plugin-title-mark`, a built-in plugin since 2.1.333), measured 2.1.337 (`permission.mjs`); Write's and WebFetch's cards, the retry line, reduced motion and a compaction's line measured 2.1.337 (by hand); a question card whose selected choice is scrolled off its pane reads idle (2.1.337, by hand); the task list under the spinner line not measured; the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.337 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.337 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |
| A peer message's turn (a `[Menkar]` post or a `SendMessage`) gets no attachments: a resumed session's plugin skills and deferred tools are listed only after that turn's first tool call, while the Skill tool and `ToolSearch select:` find them by name before it; a prompt turn lists them at once. A post that reaches a session resumed with a prompt before that prompt is sent runs first, and the prompt follows as the next turn | measured 2.1.337 (`peer-turn.mjs`); the order by hand 2.1.330, 3 of 3 | `docs/session-control.md` |
| Transcripts: `~/.claude/projects/<cwd>/<id>.jsonl`; the registry `~/.claude/sessions/<pid>.json` | measured 2.1.322; registry shape read 2.1.319 | `docs/sessions.md` |

> Replaced 2026-12-11: Cursor's checks have their harness in the repository. It was:
How to repeat: a throwaway `HOME` holding a copy of the human's `~/.config/cursor/auth.json`
(deleted after), the real `cursor-agent` in a private tmux server, a scratch git repository with a
no-op `stop` in its `.cursor/hooks.json` to read tokens, a per-run `--plugin-dir` with a stdio MCP
stub and a logging hook; every process checked by its `HOME` in `/proc/<pid>/environ` and stopped by
PID; `/tmp/.cursor/<slug>/` and `/tmp/cursor-askpass-*.sock` the run made removed. To move into
`scripts/agent-probes/cursor/`.

> Replaced 2026-12-11: OpenCode 2.5.1 checked (task 311). It was:
## OpenCode — validated at 2.3.0 (2026-11-23), owner: `opencode`
| Menkar's own server: `opencode serve --stdio --port <p>` with `OPENCODE_PASSWORD` and `OPENCODE_CONFIG_CONTENT`; it exits when its stdin closes (also after a SIGKILL of Menkar) and takes its MCP children with it; the password does not reach them | measured 2.3.0 (real check, task 198) | `docs/agents.md` |
| A session made through the API before its TUI (`POST /api/session {id, title, location, model}`), its first prompt posted, then `opencode --server <proxy> -s <id> <dir>`: the title kept, the prompt sent once, `/new` resending nothing | measured 2.3.0 (task 198) | `docs/agents.md` |
| The per-pane proxy: plain HTTP/1.1 and SSE, the pane's session from `POST /api/rpc/opencode.goal/get`; the pane follows `/new` and the picker | measured 2.3.0 (task 198) | `docs/session-control.md` |
| The screen, read whole (the hidden cursor stays where it last drew): working (`esc interrupt`, `esc again to interrupt`), idle after an interrupt, the permission card and the question card as blocked; a subagent keeps its root working | measured 2.3.0 (task 198, re-check on 492) | `docs/agent-state.md` |
| Waking by `POST …/prompt {delivery:"queue"}`: an idle session at once, behind a permission card untouched, a draft kept | measured 2.3.0 | `docs/session-control.md` |
| Menkar's MCP per folder (`PUT /api/experimental/mcp/<server>`, `codemode:false`): its tools listed directly, no card with `menkar_*: allow`; every session in that folder sees them, mode on or off (1.141) | measured 2.3.0 (task 198) | `docs/session-control.md` |
| The team block as the instruction entry `menkar.team`: in the system prompt before the first answer; a change mid-turn reaches the model at the next step as a `<system-update>`, with no new turn | measured 2.3.0 (task 198) | `docs/session-control.md` |
| Usage from `opencode.db` (read only): a turn per root user message, subagents under their root; the cost and tokens equal OpenCode's `session_v2` | measured 2.3.0 (task 198) | `docs/usage.md` |
| The context reading: the catalog's `limit.context` from the `kv` row; none for a model outside the catalog, while OpenCode's footer uses the user's config | measured 2.3.0 (none shown for a config-only provider); a catalog model not checked with a stand-in | `docs/usage.md` |
| D9: a turn of the session in another server is detected at a resume, and one Menkar line is drawn in the pane, plus a log notice | measured 2.3.0 (task 198) | `docs/agents.md` |
| The version word: `opencode --version` prints `opencode v2.3.0` (in colour under `FORCE_COLOR`); read with `NO_COLOR` as `2.3.0` | measured 2.3.0 (task 198, re-check) | `docs/agent-versions.md` |

> Replaced 2026-12-11: Menkar ends the MCP servers a SIGKILL leaves (task 290). It was:
| Menkar's own server: `opencode serve --stdio --port <p>` with `OPENCODE_PASSWORD` and `OPENCODE_CONFIG_CONTENT`; it exits when its stdin closes (also after a SIGKILL of Menkar) and takes its MCP children with it; the password does not reach them | the end on a closed stdin and after a SIGKILL of Menkar measured 2.5.1 (`alone.spec.ts`); the password 2.3.0 (task 198). A SIGKILL of the server itself leaves the MCP servers that do not end with their stdin (measured 2.3.0 and 2.5.1; task 290) | `docs/agents.md` |

> Replaced 2026-12-12: Claude Code validated at 2.1.346 (task 315). It was:
## Claude Code — validated at 2.1.345 (2026-12-11), owner: `claude-cli`
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.345 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.345 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), AskUserQuestion's card (redrawn in 2.1.339), the plan card with a plan and with none, the spinner line above the box, auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards, and a running turn with the title's busy mark off (`cc-plugin-title-mark`, a built-in plugin since 2.1.333), measured 2.1.345 (`permission.mjs`); Write's and WebFetch's cards, the retry line, reduced motion and a compaction's line measured 2.1.337 (by hand); a question card whose head is scrolled off its pane reads idle (2.1.339 on, from the rule); the card before a read outside the working directories was removed in 2.1.339; the task list under the spinner line not measured; the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |
| A session resumed under another login than it ran on stops at "This session belongs to another account", its first choice "Exit Claude Code", for the accounts that have it turned on (a server flag). A first prompt and a wake wait behind it: "Continue" sends them, "Exit" loses them, and a later resume does not bring them back | the card and the prompt measured 2.1.345 (`account-card.mjs`); the wake and the later resume by hand 2.1.345 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.345 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.345 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |
| A peer message's turn (a `[Menkar]` post or a `SendMessage`) gets no attachments: a resumed session's plugin skills and deferred tools are listed only after that turn's first tool call, while the Skill tool and `ToolSearch select:` find them by name before it; a prompt turn lists them at once. A post that reaches a session resumed with a prompt before that prompt is sent runs first, and the prompt follows as the next turn | measured 2.1.345 (`peer-turn.mjs`); the order by hand 2.1.330, 3 of 3 | `docs/session-control.md` |

## OpenCode — validated at 2.5.1 (2026-12-11), owner: `opencode`

> Left on 2026-12-13: `list_sessions` lists the running sessions by default; a stopped one comes with `all: true` (decisions 1.247 to 1.249).
| The context reading: the tokens of the last step over the model's `limit.context` as Menkar's own OpenCode server gives it (`GET /api/model` for the session's folder), a model defined only in the user's config included; on 2.5.1 a folder's first list is empty and is asked for again; back after a restart of Menkar with no turn ending; a stopped session keeps its figure in `list_sessions` while Menkar runs | measured 2.5.1 and 2.3.0 (`usage.spec.ts`, `worker.spec.ts`) | `docs/context.md` |

## Cursor — validated at 2026.11.13-eacade1 (2026-11-24), owner: `cursor`

> Left on 2026-12-15: task 226's re-check passed every point but the orchestrator and `/summarize`.
**Not checked on 2026.11.13-eacade1** (task 226, `cursor`'s real check of 2026-11-24, stopped when
the human's Cursor Free plan ran out of requests; re-checked after the plan resets on 2026-12-14,
task 226):
- **Cursor as the orchestrator**, woken through its waker, and how often it restarts: until it
  passes, the descriptor says `orchestrates: false` and the mode's card does not offer Cursor as
  the orchestrator (1.216);
- a held message going once the box is emptied (the limit screen left the refused prompt in the
  box, a draft);
- `/summarize` on a resumed pane retelling the whole team block (not conclusive);
- `/resume` followed by the tab (not conclusive, as `/new` was not followed then);
- the "Run this MCP tool?" card's screen, for `tests/data/agents/cursor/screens.json` (read as
  blocked, its text not kept);
- `/new` followed by the tab, and the idle wake's restart, after task 227's fixes (the chats found
  under Cursor's config folder; restarts spaced) and task 228's (a resume with no `--add-dir`):
  covered by the stand-in only.

## Cursor — validated at 2026.11.13-eacade1 (2026-11-24), owner: `cursor`

> Left on 2026-12-16: `set`'s OK replaces the human's for a probe re-run within a cap (decision 1.264).
**Each run spends the human's real Cursor requests, and needs their go.** What needs no model turn

## On a Menkar release

> Left on 2026-12-16: `set`'s OK replaces the human's for a probe re-run within a cap (decision 1.264).
  relays the human's approval of that very run. It runs on the human's machine, never in the

## Cursor — validated at 2026.11.13-eacade1 (2026-11-24), owner: `cursor`

> Left on 2026-12-17: task 353 checked Cursor as the orchestrator and `/summarize` on a resumed pane; Cursor orchestrates (decision 1.268).
**Not checked on 2026.11.13-eacade1:**
- **Cursor as the orchestrator**, woken through its waker, and how often it restarts: until it
  passes, the descriptor says `orchestrates: false` and the mode's card does not offer Cursor as
  the orchestrator (1.216);
- `/summarize` on a resumed pane retelling the whole team block (not conclusive on 2026-11-24).

> Left on 2026-12-22: Claude Code validated at 2.1.356 (task 385).

## Claude Code — validated at 2.1.346 (2026-12-12), owner: `claude-cli`
| Start and resume: `--session-id`, `-n`, `--model`, `--resume`, `--fork-session`, `--remote-control`; the first prompt before `--add-dir`/`--mcp-config` (both swallow later words) | measured 2.1.322; the swallowing fixed upstream in 2.1.326 (read, changelog) | `docs/session-control.md`, `docs/window.md` |
| `--add-dir` stops every start at a trust dialog whose default is "No, exit"; the files folder goes as `permissions.additionalDirectories` in `--settings` instead | measured 2.1.346 (probes: `add-dir.mjs`) | `docs/project-files.md` |
| `--settings`: statusline, SessionStart and Stop hooks, `permissions.allow: ["mcp__menkar"]`, `crossSessionInbound: "accept"` | measured 2.1.322 | `docs/context.md` |
| The status line's `context_window.used_percentage` counts against the auto-compact window since 2.1.336, no longer against `context_window_size`, which stays the full window: 100,000 tokens of a 1M model are 25% by default, 50% with `autoCompactWindow` 200000 and 10% with auto-compact off (10% in all three on 2.1.335) | measured 2.1.337 (by hand) | `docs/context.md` |
| The status line's `prompt_cache` (`ttl` "5m" or "1h", `expires_at` in epoch seconds: the last main response plus the life; absent before the first response; main conversation only) and the transcript's `usage.cache_creation` split (`ephemeral_5m_input_tokens`, `ephemeral_1h_input_tokens`): Menkar's statusline writes the first as `cache_ttl` and `cache_expires_at`, and the reading falls back to the second | measured 2.1.346 on a stand-in API (`cache-ttl.mjs`); a real cache's hits and expiry are the server's and not measured | `docs/context.md` |
| `--mcp-config` inline adds Menkar's server beside the user's; `mcpServers` in `--settings` is ignored; the server inherits the pty's env | measured 2.1.322 | `docs/session-control.md` |
| `--plugin-dir` loads the skills plugin as `menkar:<folder>`, no trust prompt | measured 2.1.322 | `docs/session-control.md` |
| The team block by `--append-system-prompt-file`: in the first request's system prompt, read once at start, kept on `--resume` until a compaction unless `--system-prompt-snapshot off`; a missing file exits at once | first request and missing file measured 2.1.346 (`team-block.mjs`); resume and snapshot measured 2.1.325 | `docs/session-control.md` |
| The state screens: the permission card ("Do you want to proceed?"), AskUserQuestion's card (redrawn in 2.1.339), the plan card with a plan and with none, the spinner line above the box, auto mode's consecutive-block card with its 2-minute countdown (after which Claude Code blocks the call itself and the turn ends), the footer's background pills | cards, and a running turn with the title's busy mark off (`cc-plugin-title-mark`, a built-in plugin since 2.1.333), measured 2.1.346 (`permission.mjs`); Write's and WebFetch's cards, the retry line, reduced motion and a compaction's line measured 2.1.337 (by hand); a question card whose head is scrolled off its pane reads idle (2.1.339 on, from the rule); the card before a read outside the working directories was removed in 2.1.339; the task list under the spinner line not measured; the countdown's expiry 2.1.326; the shell's and monitor's "N … still running" measured 2.1.329 (by hand), a scheduled task shows none; pills read 2.1.323 | `docs/agent-state.md` |
| A session resumed under another login than it ran on stops at "This session belongs to another account", its first choice "Exit Claude Code", for the accounts that have it turned on (a server flag). A first prompt and a wake wait behind it: "Continue" sends them, "Exit" loses them, and a later resume does not bring them back | the card and the prompt measured 2.1.346 (`account-card.mjs`); the wake and the later resume by hand 2.1.345 | `docs/agent-state.md` |
| Waking: a post to the registry's messaging socket wakes an idle session, leaves a permission card untouched, is held in bypass mode without `crossSessionInbound: "accept"`; identical repeats are dropped | idle wake and transcript record measured 2.1.346 (`wake.mjs`); the card and bypass cases 2.1.322 | `docs/session-control.md` |
| The orchestrator's prompt hook: a `UserPromptSubmit` hook in `--settings` whose `additionalContext` reaches the model on the next prompt of any kind (typed, from the command line, a wake, a peer's message) and is recorded as a `hook_additional_context` attachment, nothing on screen; built-in commands (`/clear`, `/compact`, `/model`, `/rename`) do not run it; whole up to 10,000 characters; run under `/bin/sh -c` | Menkar's real hook measured 2.1.346 (`prompt-hook.mjs`); the cases and the size 2.1.327 | `docs/context.md` |
| A peer message's turn (a `[Menkar]` post or a `SendMessage`) gets no attachments: a resumed session's plugin skills and deferred tools are listed only after that turn's first tool call, while the Skill tool and `ToolSearch select:` find them by name before it; a prompt turn lists them at once. A post that reaches a session resumed with a prompt before that prompt is sent runs first, and the prompt follows as the next turn | measured 2.1.346 (`peer-turn.mjs`); the order by hand 2.1.330, 3 of 3 | `docs/session-control.md` |
| Transcripts: `~/.claude/projects/<cwd>/<id>.jsonl`; the registry `~/.claude/sessions/<pid>.json` | measured 2.1.322; registry shape read 2.1.319; its `status` is `waiting` with `waitingFor` `input needed` on a question card and `dialog open` on the other login's card and on a menu the user opened (by hand, 2.1.345) | `docs/sessions.md` |
| A long address is broken into rows by Claude Code's own newlines; bare in prose, in a list item, a table cell, inline code, a Markdown link's label and an expanded tool output it is one OSC 8 link on every row, one id (also a 650-character login address); in a fenced code block it gets no OSC 8, so only the first row opens, cut. Bare addresses are linked without `FORCE_HYPERLINK` too, which changes only a Markdown link (its label is the link, else "label (url)"). A narrower pty reprints nothing; Ctrl+O redraws with the same ids | measured 2.1.352 and 2.1.355, 2026-12-22 (`osc8-links.mjs`); earlier versions not measured; 2.1.322 measured the login link only | `docs/window.md` |
**Not checked on any version:** macOS and Windows; an untrusted start folder; the real auto-mode
