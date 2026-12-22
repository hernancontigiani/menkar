# History of `docs/session-control.md`

## Session control: Menkar's MCP server, renewing, starting, waking

> Left on 2026-11-12: the skills ship with Menkar as a plugin, described in this document (plan 33).
# Session control: Menkar's MCP server, renewing, starting, waking
ends a turn. The skills that use these tools are not part of this subsystem.

## The shape

> Left on 2026-11-12: groups lose their leader; a group is only visual (decision 1.76).
     project place, group, leader mark, hidden flag, parents, Remote Control, and the old id as an

> Left on 2026-11-12: last_reply falls back to the previous conversation after a renew (decision 1.84).
    the whole file) and cut to its first `REPLY_MAX_CHARS` with a note.

## Session control: Menkar's MCP server, renewing, starting, waking, and its skills

> Left on 2026-11-12: the orchestration mode adds four topic tools and shapes list_sessions, start_session and the wake order (plan 34).
(decisions 1.71 and 1.79–1.84, 2026-11-12; "The skills plugin" below).

## The shape

> Left on 2026-11-12: the orchestration mode adds four topic tools and shapes list_sessions, start_session and the wake order (plan 34).
    - `tools/list` names four tools; `tools/call` runs one.
- **The four tools.** A session is always named by its name, never by its id: a renew or a `/clear`
  gives it a new id, and an id an agent kept would name nothing.
    conversations are left out.

## The skills plugin

> Left on 2026-11-12: the orchestration mode adds four topic tools and shapes list_sessions, start_session and the wake order (plan 34).
  repository's `plugin/` in development. `package:check` requires the manifest and the four
  `SKILL.md` files in the .deb.

## Rejected

> Left on 2026-11-12: the orchestration mode adds four topic tools and shapes list_sessions, start_session and the wake order (plan 34).
  four tools.

## Session control: Menkar's MCP server, renewing, starting, waking, and its skills

> Left on 2026-11-12: plan 35 adds adopt_session (decision 1.102).
(`docs/orchestration.md`) adds four tools for topics and shapes `list_sessions`, `start_session`
and the wake order.

## The shape

> Left on 2026-11-12: adopt_session is the ninth tool (decision 1.102).
    - `tools/list` names eight tools; `tools/call` runs one.

## The shape

> Left on 2026-11-12: adopt_session is the ninth tool (decision 1.102).
- **The eight tools.** A session is always named by its name, never by its id: a renew or a

> Left on 2026-11-12: start_session takes an optional model (decision 1.106).
  - **`start_session { name, prompt? | prompt_file?, remote_control?, group? }`:** a new Claude
    session in the caller's project, in a tab right after the caller's, not selected. The caller
    becomes its parent.

> Left on 2026-11-13: Menkar keeps a session's model and passes it again on a renew (decision 1.108).
      not starting with `-` is refused (`readModel`, `src/core/control/model.ts`). Only the start
      carries it; a later resume runs with Claude Code's own record of the session.
  4. The new session starts in that tab.
     project place, group, hidden flag, parents, Remote Control, and the old id as an
     earlier conversation.

> Left on 2026-11-13: every post ends with the local time, so Claude Code does not drop a repeat.
      `{"type":"user","message":{"content":"[Menkar] …"},"from":"menkar","msg_id":"…"}`, and
      closes.

## The shape

> Left on 2026-11-13: start_session gained loose and role (decision 1.111).
  - **`start_session { name, prompt? | prompt_file?, remote_control?, group?, model? }`:** a new
    Claude session in the caller's project, in a tab right after the caller's, not selected. The
    caller becomes its parent.

## The shape

> Left on 2026-11-13: the ★ moved from sessions to tasks (decision 1.114).
    (its label or null), `orchestrator`, `priority` and `with_you` — and the answer says whether
    the mode is on (`orchestration`).

## The shape

> Left on 2026-11-13: topic_add gained task, and the task tools joined (decisions 1.113, 1.114).
  - **`topic_add { title, context, blocking? }`, `topic_update { number, title?, context?,
    blocking?, status? }`, `topic_close { number, decision }`, `topic_list { all? }`:** the
    project's topics for the human (`docs/orchestration.md`), kept by main in `topics.json`. Any
    session of the project may call them; a number of another project is "not found". Status set
    by hand is "open" or "discussing"; only `topic_close` closes. `topic_list` gives one topic per
    two lines — number, ★ when raised by a priority session, title, who raised it by name,
    blocking, status, decision when closed, then the context — in the sidebar's order
    (`topicTool`, `src/core/orchestration/topics.ts`).

## The shape

> Left on 2026-11-13: the ★ moved from sessions to tasks (decision 1.114).
    In it, the events of children with the ★ come first; otherwise they keep the order the children
    first spoke in (decision 1.78).

## The shape

> Left on 2026-11-13: the ★ moved from sessions to tasks (decision 1.114); the whole line.
    the mode is on (`orchestration`). With the mode off the marks read null and false: off is the
    ordinary Menkar (`sessionMarks`, `sessionsAnswer`). A snapshot an older Menkar wrote, without

## The skills plugin

> Left on 2026-11-13: the skills learned tasks (decision 1.113).
  - **orchestrator:** coordinating sessions. Only it starts sessions or hands out work.
  - **worker:** taking a task from another session; the report is its last message.

## The shape

> Left on 2026-11-13: plan 37 adds `start_session`'s `task`, an optional assignee, and the workers' tools (decisions 1.118–1.123); the tools are no longer counted in prose.
- **The nine tools.** A session is always named by its name, never by its id: a renew or a
  - **`start_session { name, prompt? | prompt_file?, remote_control?, group?, model?, loose?,
    role? }`:** a new Claude session in the caller's project, in a tab right after the caller's, not
    selected. The caller becomes its parent, unless `loose` is true.
    - `task_add { title, assignee, star? }`: the orchestrator only, with the mode on ("Only the
      name (`sessionOfProject`). Answers "Task N added."; the task is queued.

> Left on 2026-11-14: `start_session` gained `folder` (decision 1.124).
    loose?, role? }`:** a new Claude session in the caller's project, in a tab right after the
    caller's, not selected. The caller becomes its parent, unless `loose` is true.

## The skills plugin

> Left on 2026-11-16: the team block says who a session is and how the team talks; the skills point to it (decisions 1.150–1.152).
  - renewing always with a prompt that is the handoff: who the session is, the skill to load, what
    is in flight (1.84);
  - the report also sent by name when the session handing the task did not start the worker, since
    a wake reaches only the parent;

## The skills plugin

> Left on 2026-11-16: "keeper" is "maintainer" (plan 40).
    is read only, its lesson goes in the report (one keeper per skill, 1.119).

## The shape

> Left on 2026-11-16: `task_review` says whom a task in To review waits on, and the orchestrator may change it (decision 1.164).
    - `task_review { number, note }`: the assignee only; to review.
    child, no role) whose current task is waiting (`mayPark`). Once the worker's turn is over — its

## The team block

> Left on 2026-11-16: the team block's delivery per agent is asked of the agent's kit (plan 39, P0.3).
  is the one without the team, to the byte. An agent with no entry in `TEAM_AGENTS` (Cursor) gets
  - `buildCommand`'s `teamFile` appends `--append-system-prompt-file '<path>'` **last**; a resume
- **Three pieces kept apart,** so another agent can bring its own: what a session holds at start
  (`teamAtStart`), how a start delivers (the file and the flags), how a change is told (`teamPost`
  and its triggers). `teamPost` itself is agent-neutral.

> Replaced 2026-11-16: tasks 52 and 54 (1.171–1.173).
- **Batching** (`WakeBatcher`, `src/core/control/events.ts`): per parent, events wait until no
new one has come for `WAKE_DELAY_MS`, a child keeps only its latest, and all go in one message.
In it, the events of children whose current task has the ★ come first; otherwise they keep the
order the children first spoke in (decisions 1.78 and 1.114).
- **Other posts to the orchestrator**, through the same `postToSession` and never batched: "[Menkar]
The human wants to discuss topic N" (a double-click on a topic), "[Menkar] The human took control
of ‹name›" and "[Menkar] The human handed ‹name› back" (a read-only tab's banner, decision 1.101).

## The shape

> Left on 2026-11-17: waking is asked of the parent's agent's kit (plan 39, P0.6).
    - A parent with no Claude tab, or no entry in the registry, is logged and not woken.

## The shape

> Left on 2026-11-18: a worker starts and resumes in the background; "has a tab" became "running" (decision 1.176; plan 41).
    loose?, role?, folder? }`:** a new Claude session in the caller's project, in a tab right after
    the caller's, not selected. The caller becomes its parent, unless `loose` is true.
    - A name another session of the project already uses in a tab is refused, and so is a group
    context percentage, the parent's name, and whether the session has a tab. Earlier
    closing its tab does, never mid-turn, and marks it parked (`orchestration.parked`).
    a parked or stopped Claude Code session of the project, refused when it has a tab. It opens in
    a tab after the orchestrator's, not selected, as `--resume <id>`, the prompt as its first
      Work view's three counts, " · 2 topics · 1 working · 1 waiting" (decision 1.125, 2026-11-14):

## The shape

> Left on 2026-11-18: the orchestrator is woken only for a review and a question; the rest waits in its inbox (decision 1.178, plan 42).
      without `waiting_on` (decision 1.164).
    back" does, and the other running orchestrators get "The human is back", the caller not
    and the other running orchestrators get "The human is away", the caller not (`awayTool`).
    new one has come for `WAKE_DELAY_MS`, and all go in one message, joined by "; ". A child keeps
    only its latest event. The human's own posts to the orchestrator (`post`, below) join it, keyed
    (`presence`, `control:‹session›`, `topic:‹n›`) so the latest of a key wins: away then back
    within the wait leaves "The human is back". In the message the human's posts come first, then
    the events of children whose current task has the ★, then the rest, each in the order they
    first came (decisions 1.78, 1.114 and 1.173). `forget` drops a pending post the parent no
    longer needs: the orchestrator that called `human_back` is not told the human was away.
    Nor is the one that called `human_away` told what it just did.
      in the registry, is logged and not woken.
- **The human's own posts to the orchestrator** go through the same batch (decision 1.173):
  "The human wants to discuss topic N" (a double-click on a topic), "The human took control of
  ‹name›" and "The human handed ‹name› back" (a read-only tab's banner, decision 1.101), and "The
  human is away: …" or "The human is back" (`docs/orchestration.md`). Team updates stay apart:
  they have their own settle, and a turn they alone opened is recognised by the post starting
  with "[Menkar] Team update:".

## The shape

> Left on 2026-11-19: "The human wants to discuss topic N" wakes the orchestrator; the inbox only when it cannot be woken (decision 1.186, task 119).
    mode on, whose agent's kit has an inbox (`MainAgentKit.inbox`, Claude's alone), is posted to
    for two things only, a task set to review and a question (below, "The orchestrator's wakes and
    its inbox"); everything else it used to be woken for waits in its inbox. Every other parent —
- **The human's own news for the orchestrator** (decisions 1.173, 1.178): "The human wants to
  discuss topic N" (a double-click on a topic), "The human took control of ‹name›" and "The human
  handed ‹name› back" (a read-only tab's banner, decision 1.101), and "The human is away: …" or
  "The human is back" (`docs/orchestration.md`) go to the orchestrator's inbox under their keys; to
  an orchestrator without one, through the batch as before. Team updates stay apart: they have

## The shape

> Left on 2026-11-20: the server reads the caller's agent too, and `tools/list` is shaped per caller (plan 39 P1b.1, task 158).
    call without one.
    - `initialize` echoes the client's protocol version and offers `tools`; `ping` gets `{}`.
    - `tools/list` names nine tools; `tools/call` runs one.

## The team block

> Left on 2026-11-20: a turn a peer message opens has no skill listing until its first tool call; the facts say to load a skill by name (task 160).
    stored ones: maintained, read only with their maintainer, or not found), `menkar:worker` when
    a task is handed to it, and when to renew, with the human's `ring_warn`/`ring_full`.

### Per agent

> Left on 2026-11-20: the kit's `byName` says how a skill is loaded by name (task 160).
| How it names skills, its protocol part | `skill`, `own`, `part` | `` `name` ``, `` `menkar:name` ``, `claude.md` |

## The shape

> Left on 2026-11-20: Codex has a waker, `codex queue` (plan 39 P1b.3, task 164).
    - A parent whose tab's agent has no waker (`mainKit.waker`, Claude's alone today), or no entry
      in the registry, is logged and not woken. `wakeSession` returns what the post did.

## The team block, per agent

> Left on 2026-11-20: Codex has a team block, delivered by `-c developer_instructions`, recorded per session (plan 39 P1b.5, task 166).
What a Claude session of a project in the orchestration mode needs to work in the team (decisions
1.150–1.154, 1.157), written once and delivered by Menkar, not by a handoff another agent writes.
  - **The common part,** `plugin/team/common.md`, and **the agent's,** `plugin/team/claude.md`.
    `package:check` requires both in the .deb.
- **The input at start** is built for every Claude pane whose tab belongs to a mode-on project: a
  member from the project; a session not yet a member (the human's new session, a fork) from the
  identity it starts with, with no role, parent or skills. That is what it will be once it joins.
  user's skills, `foundFor`).
| Piece | Member | Claude (`src/core/agents/claude/team.ts`, `src/main/agents/claude/index.ts`) |
|---|---|---|
| How it names and loads skills, its protocol part | `skill`, `own`, `byName`, `part` | `` `name` ``, `` `menkar:name` ``, "with the Skill tool, by its name…", `claude.md` |
| (1) What a start holds | `heldAtStart(start, block)` | new and resume → the block; fork → `null` |
| (2) How a start delivers | `atStart(start, file)`, words its Launcher puts last | `--append-system-prompt-file`, with `--system-prompt-snapshot off` before it on every resume |
| The version floor | `floor` (`null`: no check) | 2.1.267, read from `--version`; below it no flag and one `team.oldClaude` toast |
| (3) How a change is told | `tell(session, text, counts)` (main) | `postToSession` on Claude's messaging socket |
Cursor's kit has none of them. Main writes the block's file before asking the Launcher (a write

> Left on 2026-11-21: the posts' first count is "for you", the open topics and the PRs waiting on the human (decision 1.197, task 170).
      sidebar's three counts, " · 2 topics · 1 working · 1 waiting" (decision 1.125, 2026-11-14):

## The shape

> Left on 2026-11-21: waiting_on is an open topic, a session or an outside kind, with a waiting_note; anything else refused (decisions 1.197 and 1.199, task 170).
    - `task_progress { number, step?, note, waiting_on? }`: the assignee only, after its steps;
      `step` from 1 to the number of steps, kept when omitted; with `waiting_on` the task is
      waiting, without it in progress.

## The shape

> Left on 2026-11-21: a call without MENKAR_PANE names its session in `_meta`; load_skill listed to OpenCode (plan 39 P2.5, task 185).
  - **Who is calling:** the server reads `MENKAR_PANE` from that environment and refuses every
    call without one, and `MENKAR_AGENT` for the caller's agent: a mount that names none is
    Claude Code's, whose `--mcp-config` is unchanged. A request carries its `caller`, a pane, or
    (from OpenCode's proxy, not built yet) a session named by a `_meta` key and its id.
      `start_session` gains `agent` once two or more agents are installed, and `send_message` is
      added for a caller that must reach an installed agent its own messaging cannot reach and
      Menkar can wake (`docs/agents.md`). With no file, every caller gets the plain list.

## The team block

> Left on 2026-11-21: the per-agent table gains OpenCode, and `tell` its `current` (plan 39 P2.5, task 185).
| Piece | Member | Claude (`src/core/agents/claude/team.ts`, `src/main/agents/claude/index.ts`) | Codex (`src/core/agents/codex/team.ts`, `src/main/agents/codex/index.ts`) |
|---|---|---|---|
| How it names and loads skills, its protocol part | `skill`, `own`, `byName`, `part` | `` `name` ``, `` `menkar:name` ``, "with the Skill tool, by its name…", `claude.md` | the name with its `SKILL.md`'s path, Menkar's from the plugin's `skills/`; "by reading its SKILL.md at the path given"; `codex.md` |
| (1) What a start holds | `heldAtStart(start, block, recorded)`, `records` | new and resume → the block; fork → `null`; records nothing | new → the block; resume → what it recorded; records what it holds |
| (2) How a start delivers | `atStart(start, file)`, words its Launcher puts last | `--append-system-prompt-file`, with `--system-prompt-snapshot off` before it on every resume | `-c developer_instructions`, the block then the user's own, on every start |
| The version floor | `floor` (`null`: no check) | 2.1.267, read from `--version`; below it no flag and one `team.oldClaude` toast | `null` |
| The compaction signal | | the SessionStart `compact` record | a `compacted` line the rollout grew by (`compactions`) |
| (3) How a change is told | `tell(session, text, counts)` (main) | `postToSession` on Claude's messaging socket | its waker, `codex queue` |

## Rejected

> Left on 2026-11-21: Menkar opens loopback ports for OpenCode's server and its panes' proxies (plan 39, P2.7, task 196).
- **A loopback HTTP server:** it is the only option that opens a port.

## The skills plugin

> Left on 2026-11-23: Cursor gets a plugin folder of its own per pane (plan 39 P3.2, task 219).
  (`buildCommand`'s `pluginDir`), after `--mcp-config` and before `--settings`. Cursor gets none.

## The team block

> Left on 2026-11-23: Cursor has a team block, delivered by its plugin's sessionStart hook, recorded per session (plan 39 P3.2, task 219).
  is the one without the team, to the byte. An agent whose kit has no team delivery (Cursor) gets
  nothing.

### Per agent

> Left on 2026-11-23: the per-agent table gains Cursor and what a compaction leaves a session holding (plan 39 P3.2, task 219).
| Piece | Member | Claude (`src/core/agents/claude/team.ts`, `src/main/agents/claude/index.ts`) | Codex (`src/core/agents/codex/team.ts`, `src/main/agents/codex/index.ts`) | OpenCode (`src/core/agents/opencode/team.ts`, `src/main/agents/opencode/prepare.ts`) |
|---|---|---|---|---|
| How it names and loads skills, its protocol part | `skill`, `own`, `byName`, `part` | `` `name` ``, `` `menkar:name` ``, "with the Skill tool, by its name…", `claude.md` | the name with its `SKILL.md`'s path, Menkar's from the plugin's `skills/`; "by reading its SKILL.md at the path given"; `codex.md` | `` `name` ``, `` `menkar:name` ``, "with the menkar server's `load_skill` tool, by name"; `opencode.md` |
| (1) What a start holds | `heldAtStart(start, block, recorded)`, `records` | new and resume → the block; fork → `null`; records nothing | new → the block; resume → what it recorded; records what it holds | the block, put on every start; records nothing |
| (2) How a start delivers | `atStart(start, file)`, words its Launcher puts last | `--append-system-prompt-file`, with `--system-prompt-snapshot off` before it on every resume | `-c developer_instructions`, the block then the user's own, on every start | no words: its preparer puts the block as the session's instruction entry `menkar.team` before the TUI starts, or removes it when the start has none |
| The version floor | `floor` (`null`: no check) | 2.1.267, read from `--version`; below it no flag and one `team.oldClaude` toast | `null` | `null`; without the entry route (`/openapi.json`) no block is delivered |
| The compaction signal | | the SessionStart `compact` record | a `compacted` line the rollout grew by (`compactions`) | none: OpenCode rebuilds its system prompt from the entry |
| (3) How a change is told | `tell(session, text, counts, current)` (main) | `postToSession` on Claude's messaging socket | its waker, `codex queue` | the entry replaced by `current`, or removed; `'stored'`, no turn and no post |

A compaction rebuilds what the pane `started` with for both. Codex's details are in
`docs/agents.md`, "Codex: the team block". Cursor's kit has none of them. Main writes the block's file before asking the Launcher (a write

## The team block, per agent

> Left on 2026-11-24: Cursor's teller holds a change, and the tellers moved into the waker files (plan 39 P3.4, task 221).
| Piece | Member | Claude (`src/core/agents/claude/team.ts`, `src/main/agents/claude/index.ts`) | Codex (`src/core/agents/codex/team.ts`, `src/main/agents/codex/index.ts`) | OpenCode (`src/core/agents/opencode/team.ts`, `src/main/agents/opencode/prepare.ts`) | Cursor (`src/core/agents/cursor/team.ts`) |
| (3) How a change is told | `tell(session, text, counts, current)` (main) | `postToSession` on Claude's messaging socket | its waker, `codex queue` | the entry replaced by `current`, or removed; `'stored'`, no turn and no post | none yet (`mainKitOf('cursor').team` is P3.4's): what it holds is recorded, nothing is posted |

## The team block

> Left on 2026-12-13: cache posts join team updates as Menkar's own (plan 50, block 7, task 335).
- **A post starts a turn.** At a working → idle/done of a pane delivered a team post since its last
turn end, main reads its transcript (`onlyTeamUpdates`, beside `lastReply`): when every message
that opened the turn is a team update, its parent is not woken (`wakesParent`). A pane delivered
no team post reads nothing. A team update is a user line with `origin.kind` `peer` and
`origin.from` `menkar` whose delivered text (after the line Claude Code puts before a peer's)

## The tools

> Left on 2026-12-13: topic sessions — start_session's topic, park_session for them, topic_close's reply, their post as an own post (plan 50, block 8, task 338).
  - **`start_session { name?, task?, prompt? | prompt_file?, remote_control?, group?, model?,
    loose?, role?, folder? }`:** a new Claude session in the caller's project, not selected: a
    `src/core/orchestration/topics.ts`).
    Stop does, never mid-turn, and marks it parked (`orchestration.parked`).
  team updates and cache posts (`ownPost`) — is passed over by `last_reply` and wakes nobody.

## The skills plugin

> Left on 2026-12-13: a fifth skill, maintain, and a skill's lessons go to its lessons/ folder (plan 50, block 9, task 339; decision 1.252).
- **What it is:** `plugin/` in the repository, `.claude-plugin/plugin.json` named `menkar` and four
  `menkar:orchestrator`, `menkar:worker`, `menkar:distill` and `menkar:specialize`.
    resuming, the cap, experts with several tasks; the worker's skill: an expert's skill it loads
    is read only, its lesson goes in the report (one maintainer per skill, 1.119).

## The shape

> Left on 2026-12-14: a worker ends when its last open task closes, whatever its name (decision 1.253, task 341).
  - **`task_close`'s worker** (decision 1.120): the worker started for that task — the
    orchestrator's child, no role, named `<project>-t<N>` for it (`hideOnClose`) — is stopped after
    its turn, as parking does, and hidden.

## The shape

> Left on 2026-12-14: `trash_files` also trashes a real folder of the files folder, whole; a link is still refused (decision 1.254, task 344).
  - **`trash_files { names }`** (decision 1.182): the orchestrator only, with the mode on, for a
    task's closing step (Claude Code's auto mode refuses `gio trash` as destructive). Each name is
    a file of the project's files folder, sent to the system's trash as the file menu's Move to
    Trash does (`trashNamed`, `src/main/project-files.ts`). A path, `..` or a dotfile is refused
    before any I/O (`trashPath`, `insideFolder`); a folder or a link is looked at without following
    it (`lstat`) and refused, so nothing outside the folder goes. The answer names the trashed ones

## The shape

> Left on 2026-12-14: quit posts are among Menkar's own posts too (decision 1.258, plan 51, task 348).
  logged and dropped (the away post falls back to the inbox line). A turn only own posts opened —
  team updates, cache posts and topic-session posts (`ownPost`) — is passed over by `last_reply`
  and wakes nobody.

## The shape

> Left on 2026-12-22: `quit_ready`, the quit posts and a renew's heading also serve one project prepared to close, with Menkar running (decision 1.270, plan 52, task 377).
    While Menkar prepares to quit, that prompt is headed by Menkar's line telling the fresh session
    to wait (decision 1.262; `docs/orchestration.md`, "Preparing to quit").
  - **`quit_ready {}`** (decision 1.258, D9): the orchestrator says its project is ready for Menkar
    to quit, after Menkar posted that the human wants to quit. Refused, in our own sentences, for a
    caller that is not its project's orchestrator ("Only the orchestrator says its project is ready
    to quit.") and when no preparation runs or the project is not in it ("Menkar is not preparing to
    quit: if it was, the human cancelled. Tell the sessions you renewed to go on.", the word a
    missed Cancel leaves). Accepted, it notes the project's mark, which survives the orchestrator's
    renew, and answers "Noted. Menkar quits once this project's sessions have ended their turns and
    finished their renews and starts. Renew now if quitting.md says so, then end your turn." A
- **The quit posts** (decision 1.258; `docs/orchestration.md`, "Preparing to quit"): "[Menkar]
  Quit: …" to each orchestrator of a project being prepared (with its counts), to each eligible
  consultant (without), and Cancel's word to each orchestrator reached. Each goes alone, directly
