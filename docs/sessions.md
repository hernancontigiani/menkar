# Sessions — how they are found, read and named

`src/core/sessions/` finds every Claude Code, Cursor, Codex and OpenCode session on the machine, reads
what a row needs, and keeps the list current. `src/main/sessions.ts` gives the list to every window
over IPC
(`sessions:list`, `sessions:changed`, `sessions:set-hidden`). The rules come from
`docs/spec/sessions.md`; this file keeps how they are built and why.

## Reading a transcript

- **Discovery** (`scanner.ts`): a Claude session is a non-empty `<lowercase uuid>.jsonl` directly in
  a folder of `~/.claude/projects/`; anything deeper (`subagents/`, `tool-results/`) is not one. A
  Cursor session is a directory under `~/.cursor/projects/<folder>/agent-transcripts/`, read from
  `<id>.jsonl` or else its first `*.jsonl` by name. A Codex session is a thread's rollout,
  `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl` or `.jsonl.zst` (`CODEX_HOME` is
  `~/.codex` unless set); how it is read, and which threads are left out, is in `docs/agents.md`,
  "Codex: its sessions". An OpenCode session is a root row of `session_v2` in its database,
  `$XDG_DATA_HOME/opencode/opencode.db`, read from a copy through `openAgentDb` while OpenCode's
  server holds it, on a worker thread (`docs/agents.md`, "OpenCode: its sessions"). An agent
  contributes only when its CLI (`claude`, `cursor-agent`, `codex`, `opencode`) is an executable
  on the `PATH` (`installed.ts`), checked on every scan. The list is
  newest modification first, ties by id.
- **Three reads per file, each as small as the rule allows:**
  - **Names** (`names.ts`): `custom-title` and `ai-title`, the last of each wins, trimmed. Read
    **incrementally**: the scanner keeps the inode and how far it read, and on each rescan reads
    only the complete lines appended since, in 4 MiB slices so a first read never holds a large
    file whole. A last line without its newline waits for the next read. A file that shrank or
    was replaced (another inode) is read from the start. Lines without `-title"` are not parsed.
    The marker is searched in each slice's bytes, and only the lines holding it are decoded
    (2026-11-10). Decoding whole slices to split them into lines took 6.6 s of the first scan
    over a 2 GB history; searching the bytes takes about 1 s.
  - **Head** (`head.ts`): within the first 50 lines and 256 KiB, the first `cwd` and the preview
    (the first typed user message, not starting with `<`, whitespace collapsed, 120 characters).
    It is read again until both are found or the window is full, then never again for that file.
    A `cwd` the head does not reach is taken from the names pass (`firstCwd`): the slices' bytes are
    searched for `"cwd":"`, and the first line whose own top-level `cwd` it is gives it. On the
    human's machine (2026-11-10) one transcript has its first `cwd` at byte 457 KB, after a 450 KB
    file-history snapshot. Without it, resuming that session started `claude` in the home folder.
  - **Tail** (`badges.ts`): the last 64 KiB, re-read when the size or mtime changes, for the
    waiting / interrupted badge. A tail that starts mid-file drops its first, cut line.
- **Cursor's user text** (`src/core/agents/cursor/catalog.ts`): cursor-agent wraps what the user
  typed in `<user_query>` and, since 2026.11.13 at least, puts a `<timestamp>…</timestamp>` before
  it; both are stripped before the preview, the recent messages, the badge and the export read it.
  Its tool calls are the assistant lines' `tool_use` blocks. A reason typed after Skip is not
  written to the transcript.
- **Cursor rewrites its transcript**: the TUI writes the file whole from its own state, dropping
  lines it never saw (a headless turn's), the head included, and keeping the inode. So its reader
  trusts no offset: any change of the file's size, mtime or inode reads its head (256 KiB) and its
  tail (64 KiB) windows again (`docs/agents.md`, "Cursor: starting a session").
- **A session's name** (`sessionName`): Claude's name, then the app's name (`state.json` `names`),
  then Claude's generated title, then the preview, then the id's first 8 characters. Cursor has no
  Claude names. `claudeNamed` tells the UI that Rename must refuse.
- **A Cursor session's name** is the app's name or its preview: a worker `start_session` started
  gets `<project>-t<N>` in `state.json` `names` (D22), as does a name typed in New (1.266), and
  Cursor's own title (`meta.json`'s
  `title`, its generated one and a `/rename` alike) is not read (`docs/agents.md`, "Cursor: names
  and a pane's chat changing").
- **Cursor's folder → cwd** (`cursor.ts`): rebuilt against the filesystem, taking at each level the
  longest run of dash-joined parts that names an existing directory; the rest joined by `/` when
  none exists.
- **Read only**: transcripts are opened with `'r'` and never written; a test asserts that a scan and
  a rescan leave every transcript's bytes and mtime unchanged. Each agent's catalog passes the
  no-write test over its fixture home (`tests/core/agents/contract/nowrite.test.ts`): every file
  keeps its bytes and mtime and the tree its listing, except what the agent's `DeclaredWrites`
  names (`docs/agents.md`). What main runs of the agent's own (its waker's command) passes the same
  test against the same home, with the agent's stand-in (`tests/main/agents/contract/`).

## Keeping it current

- **Watches** (`service.ts`): non-recursive `fs.watch` on `~/.claude/projects/` and each folder in
  it, and on `~/.cursor/projects/`, each folder in it and each `agent-transcripts/` in those; for
  Codex, its home (for `session_index.jsonl`, its names) and every `sessions/YYYY/MM/DD/` folder,
  since a resume appends to the day folder the thread began in; for OpenCode, its database's
  folder. They are set again after every
  scan, so a folder created later is watched too. Not recursive: a running session's `subagents/`
  and `tool-results/` change constantly and hold no session.
  A projects directory that does not exist when a scan runs is not watched until a later scan
  finds it (the refresh, or an event elsewhere). Codex's home that does not exist is not watched
  at all, nor its nearest existing folder, which would be `~`: so a Codex run for the first time
  after Menkar started shows its sessions at the next scan something else starts, or at the next
  start of Menkar.
- **Debounce and coalescing** (`Coalescer`): an event starts a 2000 ms quiet period; a request
  while a scan runs schedules exactly one more scan after it, so a change made during a scan is not
  missed until the next event.
- **Off the UI path**: all I/O is async. Measured 2026-11-08 on a generated tree of 400 transcripts,
  2 GB (never the human's files): a first scan took 1.7 s; the longest event-loop stall was about
  8 ms. A rescan with nothing changed took 11 ms. No worker thread is needed.
- **One service for every window**: main pushes the whole list to every window after each scan and
  after each change to the hidden set.
- **A session with a tab and no transcript yet** (2026-11-18: one stopped at a trust dialog before
  its first turn) has a stand-in row (`src/core/sessions/starting.ts`): the name it was started
  with, or its id's first 8 characters, its state dot and its row menu, until the catalog's own
  row replaces it. Only a session whose id its pane knows at start (`start_session`); one from New
  binds its id only when its transcript appears (`docs/NOT_BUILT_YET.md`).

- **On macOS a watch can miss a change** (plan 49, 2026-12-11). In libuv's source, `watch()` returns
  before the system's stream exists, and each new watch makes again the one stream all the watches of
  the process share. So there `platform().watch` (`src/main/platform/reread.ts`) also has the folder
  read again 500 ms after any watch starts or ends, and every 5 s; the sessions' folders every 60 s
  and the context readings every 15 s, since a scan costs more and the next message brings an event
  anyway. A caller that polls by itself (`remote-live.ts`, `control.ts`) says so and gets no second
  timer. The callback's name is then null, which means "read the whole folder". On Linux it is
  `fs.watch` alone, and nothing is read again.

## A session that changes id in its tab

Decisions 1.56 and 1.57 (2026-11-11). Inside a running Claude Code, `/clear` starts a new session
id with the same name, and `/resume` switches to another session. The tab follows: its pane runs
the new id, and so does the saved tab.

- **How the app learns it.** Every agent pane's pty carries `MENKAR_PANE` (the pane's id).
  Claude Code passes it to the SessionStart hook, whose record names the pane (`docs/context.md`,
  "The record"). Main watches the records (`src/main/pane-starts.ts`), and `followPaneStart` in
  `workspace.ts` acts on a `clear` or `resume` record of a live Claude pane whose session is
  another id. A start Menkar made with `--resume` names the pane's own id, so nothing moves. A
  Codex tab learns it from the turn-end record its `notify` program writes; a fork made there is
  followed as a resume (`docs/agents.md`, "Codex: binding a tab to its thread").
  With no file name in a watch's event, main reads the records written since it last looked, in their
  order, and never takes a pane back to one older than the last it followed.
- **After a clear** (`followNewId`, `src/core/projects/rekey.ts`) the new id takes the old one's
  place: its spot in the project's members, its group and its hidden flag.
  Nothing changes when the new id already is in a project.
- **A renew** (`docs/session-control.md`) follows the same way as a clear: `followClear` in
  `workspace.ts` is shared by both. It also moves the session's parents (`docs/projects.md`).
- **After a resume** (`followResume`), the same, for the resumed session: it leaves wherever it
  was (another project and its group there, this project's list, or an earlier conversation), takes
  the left one's place, and is shown. It brings its own earlier conversations along, since a
  session is in one project at most.
- **The session left is an earlier conversation** (decision 1.63, 2026-11-11) of the one that
  replaced it (`src/core/projects/earlier.ts`). It stays a member, so Usage counts it under the
  project, right after the new one and outside any group. It is in neither the list, the "N hidden"
  foot, the quick switcher nor the project's count. The new session's row menu has "Earlier
  conversations ▸", newest first by the transcript's last activity, with its date and time.
  - **Opening one** (from that menu, or anywhere a session starts) or picking it in Add session,
    where it can be found and picked like any session, makes it an ordinary row again
    (`releaseEarlier`).
  - **A chain**: a session cleared again passes its own earlier conversations on, and the newest
    lists them all.
- **Not followed:** a session that another tab already holds, since a session is in one tab at
  most. The pane then runs a session that the tab does not name. A pane whose new session has not
  joined a project yet has no id to replace.
- **Remote Control follows a clear** (`followRemoteControl`, `src/core/remote.ts`): when the old
  id is in `remote_control` in `state.json`, the new id takes its place there, so the new one's
  next start carries `--remote-control` and the old one's does not. A resume moves no flag: each
  session keeps its own.
- **A mute follows every new id** (`followMuted`, `src/core/mute.ts`, decision 1.104): `muted` in
  `state.json` is a sorted list of ids, as `remote_control` is, and the new id takes the old one's
  place after a clear, a renew, an in-session resume and a reused name. Unlike Remote Control, a
  resume moves it too.
- **A session's model follows every new id the same way** (`followModel`, `src/core/models.ts`,
  decision 1.108, 2026-11-13): `models` in `state.json` maps a session id to the model
  `start_session` started it with, read leniently (a value that is not a non-empty string is
  dropped). A renew passes it again as `--model`. A session started without one has no entry.

## Menkar's `state.json`

`src/core/state.ts` reads and writes the sessions' keys, `names` (id → name; a cleared name
removes the key) and `hidden` (sorted, unique). Every other key is carried through untouched, so a
later area's settings survive a save. It is written whole through `jsonstate`.

**Only a user action writes it** (hiding a session); reading never creates it.

`background_toast: true` (decision 1.176, `src/core/background-toast.ts`) once the toast "‹name›
keeps running in the background" has been shown, the first time ever a worker's tab was closed
into the background; it never shows again. Written only then, through `updateState`.

`agent_named` (decision 1.195, `src/core/agent-named.ts`): the sorted ids of the sessions Menkar
named through their agent's own call — the Codex sessions `start_session` started, and a renew of
one of them, whose new session is named too, after a restart as well. Written once a naming
succeeds; a session not listed is never named after its start (`docs/agents.md`, "Codex: naming").

`pending_starts` (decision 1.242, 2026-12-12, `src/core/control/pending-starts.ts`): by session
id, a start given a first prompt — `start_session`, a renew, `resume_session` or a wake that resumes
— whose session has not taken a turn yet: its kind (`new` or `resume`), agent, folder, name, model,
the prompt's text and when it was asked for. Written before the start awaits anything, cleared when
the session shows working or ends a turn, or is started without a prompt. Only for an id Menkar
chose (`docs/NOT_BUILT_YET.md`). At the next launch, after the first scan, an entry whose session is
in no saved tab is dropped; a saved tab keeps its session even when no agent has it. A `new` start
whose session its agent now has is resumed as any other. Otherwise, within a day of its asking, the
session is started again with the same id and prompt, a line of Menkar's above its pane
(`terminal.startedAgain`) and its parent told; after a day its pane is a shell with a line naming a
fresh copy of the prompt's file (`terminal.firstPromptLost`), its row kept, and the entry kept as
long as the tab is.

## Formats

`src/core/format.ts`: sizes (`B`, then `KB`/`MB`/`GB` in 1024 steps with one decimal, GB the
last), token counts (`k`, `M`), and timestamps (local `YYYY-MM-DD HH:MM`; one that does not parse
is shown as written; none is `—`).

## On screen

- **Add session** (`src/renderer/addsession.ts`) builds the history browser from
  `src/core/sessions/history.ts`: groups by folder name, the search, the count line, relative times
  and recent folders, all pure and tested. A group starts collapsed and keeps its state while the
  dialog lives. Picking calls the layout's `moveSessionHere`: the session's tab comes with it
  across windows; a pane alone leaves a two-pane tab. New skips to the name step when the
  remembered folder still exists. A segmented picker at the top of New chooses the agent; one that
  is not on the PATH is greyed out and off, saying so, and Claude Code is chosen when installed.
- **Details and export** read the whole transcript through the session's agent catalog
  (`src/core/agents/<id>/catalog.ts`). Details' Tokens row is left out until it can come from the
  usage module, as the spec asks.
- **Trash and delete** are the only writes under `~/.claude`, each confirmed in the renderer. A
  Codex session offers neither: its catalog has no trash. Only
  the `.jsonl` goes; its sibling directory stays. An e2e asserts every other file under `~/.claude`
  keeps its bytes and mtime. Both are in Add session's history menu and, since decision 1.66
  (2026-11-11), in a sidebar row's `⋯` menu, Move to Trash first, for a session with no tab only:
  a running agent is never removed from under it.
  - **Its earlier conversations** (1.63) are offered in the confirmation, a box checked by
    default with their count. Checked, each goes the same way after the session, one after the
    other; failures are listed together, as for a selection trashed from Add session. Cleared,
    they become ordinary rows of the list.
  - **`projects.json` forgets it** (`forgetSession`, `src/core/projects/earlier.ts`): out of its
    project's members, its group, the hidden list, and every `earlier` list,
    as key or entry. Until 1.66 a removed session stayed a member. Usage loses nothing: a turn
    already in the history keeps its project, and a gone transcript brings no new ones.
    `state.json` keeps whatever it held for the id (a name, Remote Control).

## Remote Control, and the details' tokens

- **Remote Control** is `remote_control` in `state.json` (`src/core/remote.ts`: sorted, strings
  only), written through the sessions service. A Claude Code resume of a session in the list
  carries `--remote-control=<name>` before `--settings`. The name is the display name trimmed,
  else the folder's name, else the id's first 8 characters. New's switch (off every time the page
  opens) adds the new id **before** the start.
- Forks never carry it. Nothing is ever typed into a running session, and Claude Code has no way
  to turn the bridge on in a running TUI except typing `/remote-control` (or its alias `/rc`).
- **Checking it on a session running without the flag asks first** (decision 1.209, 2026-11-23),
  in a dialog like Rename's: what Remote control is, and that the session connects when it starts
  again. Cancel leaves it unchecked; Later checks it, and the session connects at its next start or
  when the user types `/remote-control`. **Restart now** is offered only while the session is idle
  (its shown state idle or done: no turn, no permission card, nothing queued), because a restart
  loses a turn in progress, a pending card and a queued message, which live only in the process;
  it checks it, hangs the pane up as a renew does and resumes the session in the same tab, so the
  start carries the flag. Main checks idle again when Restart now arrives, and refuses if the
  session started working meanwhile (the flag stays on). Working or blocked, the dialog offers only
  Cancel and Later and names `/remote-control`. Unchecking it is silent: a connected bridge stays
  until the next start.
- **A bridge Menkar reads as connected is remembered** (decision 1.211, 2026-11-23): when a
  pane's bridge turns connected (the live reading below) and its session is not in the list, the
  session joins it, as if checked in the menu, so every later start carries the flag (a renew,
  reopening Menkar, a resume, Restart now). This covers a bridge turned on by a typed
  `/remote-control`. Only a change to connected counts (`bridgeStep`, `src/core/remote/remember.ts`;
  the hook in `src/main/remote-live.ts`): a bridge that stays connected is not added again, so
  unchecking it in the menu holds; *unknown* is neither connected nor a change; a connect seen
  before the pane knows its session is added once it does. A disconnect, on its own or not,
  removes nothing. Only agents whose kit reads a bridge take part.
- **What the phone shows** (decision 1.18, 2026-11-09): whether a Remote Control bridge is
  connected **now** for the session's running process, however it was turned on (New's switch, the
  menu, or `/remote-control` typed in the session). The switch in the menus and on New keeps its
  meaning: what Menkar does when it starts the session.
  - **The source** is Claude Code's per-process registry, `~/.claude/sessions/<pid>.json`, read
    only. Its shape, as of Claude Code 2.1.319: `{"pid":…, "sessionId":"…", "procStart":"…",
    "status":"idle", …, "bridgeSessionId":"session_…"}`. `bridgeSessionId` is a string while a
    bridge is connected, `null` after a disconnect, and absent in a process that never had one.
  - **How it is read** (`src/core/remote/live.ts` and Claude's main kit,
    `src/main/agents/claude/remote.ts`; the watch and the poll in `src/main/remote-live.ts`): the
    agent is found as the descendant of the pane's shell named `claude` (or a `node …/claude`
    script), by
    `/proc/<pid>/task/*/children` and `cmdline`; its file must match its pid, its session (once
    the pane knows it) and its start time (`/proc/<pid>/stat`, field 22), so a reused pid is not
    taken for it. The folder is watched (250 ms debounce) and polled every 5 s, since a watch can
    miss events; the result rides on the agent-state push, `remoteLive` per pane.
    On macOS the command and the start come from `ps`: `comm`, the program as it was started, and
    `lstart` under `LC_ALL=C TZ=UTC`, the text Claude Code writes there as `procStart`, trimmed at its
    ends only (read in 2.1.337 by `claude-cli`; not yet seen on a Mac).
  - **The fallback**: the format is undocumented, so a missing or unreadable file, an unexpected
    shape, or a pid that does not match reads as *unknown*, never as off. Then a running session
    in Menkar's list, or one started with the flag, keeps the phone with the tooltip "Remote
    Control on at start (state unknown)". A malformed file is logged once per pid.
  - A session with no running pane shows no phone; its setting stays in the menu's switch. The
    phone is an outline in the row only (after the state dot), in the dimmed text color; a tab is
    its state dot, name, ring and × (decision 1.19, 2026-11-10).
  - **Rejected sources**: the transcript records each connect (`bridge_status`) but never a
    disconnect, and a resume reconnects without writing one; `replBridgePlaceholders` in
    `~/.claude.json` is keyed by bridge, not session, capped and swept later; the statusline's
    input has no bridge field (its `remote` is the remote *mode*); no hook concerns the bridge;
    `argv` shows only the flag.
- The details' **Tokens** row comes from the usage history, `sessionTokens()` in
  `src/main/usage.ts` (deduplicated, subagents counted for their parent), shown when any count is
  above 0.
