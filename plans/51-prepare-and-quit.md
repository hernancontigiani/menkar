# Plan 51 — Prepare and quit

> **Status:** written 2026-12-14 by `menkar-t334` (task 334), revised the same day after the
> review `prompts/reports/review-51.md` (`menkar-t347`). **Not executable until §7's open
> decisions are answered** by the human (each has one recommendation). Designed from decision
> 1.256 (the human, 2026-12-14), checked against `main` at e9e2fe7.
>
> **Exit, when executed.** Each part moves to its file in the block that builds it; Block 4 moves
> the skill and the user-facing text.
>
> | Part | Goes to | Block |
> |---|---|---|
> | The rules of a preparation: who is prepared, the gate, what is posted, no time limit, Cancel, and the costs that decided them (§3.0) | `docs/orchestration.md`, a new section "Preparing to quit" | 1 |
> | `quit_ready`, the "Quit:" posts among Menkar's own posts, the stretch mark they set | `docs/session-control.md` (the tools; the cache line's paragraph on own posts) | 2 |
> | The quit card's three choices, Quit now, the strip, Keep preparing, the auto-quit and the unsaved question, macOS's Cmd+Q with several windows | `docs/window.md`, "Windows and quitting" | 3 |
> | What the orchestrator does when Menkar says the human wants to quit | `plugin/skills/orchestrator/quitting.md` (new), its line in `SKILL.md`; the quit section leaves `workers.md` | 4 |
> | What the user can do, in one paragraph | `README.md`, and the site's "Close a window" (`site/src/content/docs/sessions/windows.md` and its `es/` twin) | 4 |
> | What is deferred, each with its trigger (§5) | `docs/NOT_BUILT_YET.md` | 4 |
> | The answers to §7 | `plans/00-STATUS.md`, decision 1.256's row (amended, dated) by `set` before Block 1; "Built by plan 51" when merged | — |
> | The rest (the order of the blocks, the execution log) | `git log` | — |
>
> It replaces no plan. It fills in what 1.256 left to a plan; **where §7 proposes to change part of
> 1.256 (D11, D12), it says which part**, and if the human agrees, 1.256's superseded sentence goes
> verbatim to `docs/history/plans/00-STATUS.md` in the same change. `workers.md`'s section is
> moved, not superseded (the history check covers `AGENTS.md` and `docs/` only).

---

## 1. Goal

When the human quits Menkar with sessions running, Menkar's quit card offers a third choice. With
it, Menkar asks the orchestrator of each project in the orchestration mode that has something worth
preparing to get its sessions ready, nudges those projects' consultants itself as the cache line
does, shows in every window what each project still waits on, and quits by itself once every
orchestrator has said it is ready and nothing it watches is mid-turn, mid-renew or mid-start.
Quit now and Cancel are there the whole time.

Why: a quit usually leaves every large session to start cold the next time, its whole context
rewritten at the write price. *(claude-cli, task 332's 30 days of the human's data, Claude Code
2.1.325–2.1.346: of 137 sessions resumed after a Menkar restart, 100 were past the cache's life; of
the 37 inside it, 12 read their old context and 25 did not; none hit in the last 7 days.)* A
session renewed while its cache is warm writes its handoff from the cache and starts the next time
small. A quick restart with nothing upgraded can keep the cache: then a prepared renew is pure
cost, which is one reason the preparation is a choice, not the default.

## 2. What already exists (verified on e9e2fe7)

- **The quit card is the window's close card.** `window.on('close')` in `createWindow`
  (`src/main/workspace.ts:3943`) asks about this window's unsaved files first
  (`window:confirm-unsaved`, `unsavedHere` `:4038`), then, with any pane running (`runningNames`),
  sends `window:confirm-close`; the renderer's `confirmClose` (`src/renderer/app.ts:2089`) shows
  "Stop {n} running session(s)?" with Cancel (the default: Enter cancels, `:2097`) and **Stop and
  close** (`window.stopHeading`, `window.stopBody`, `window.stopButton`, `src/core/i18n/en.ts:264`),
  and answers `confirmClose` (→ `finishClose`, this window only, `:3987`) or `cancelClose`
  (→ `closing.quitCancelled()`).
  - **On Linux there is no Quit command:** quitting is closing the last window
    (`window-all-closed`, `src/main/index.ts:264`). Closing a window that is not the last stops its
    sessions and the app runs on.
  - **On macOS** closing the last window does not quit (`closing.quitsWithLastWindow`,
    `src/main/closing.ts:19`). Cmd+Q (the menu's `role: 'quit'`, `src/main/platform/menu.ts:22`)
    fires `before-quit`, which notes the quit (`closing.quitAsked()`); then **every** window gets
    `close`, and each one with a running pane sends its own `window:confirm-close`: two windows,
    two cards at once. A card answered Stop and close closes that window; the quit noted, the last
    one's close quits. With no window open nothing runs: every pane was hung up with its window.
  - **Settings' Restart now** quits through `quitApp()` (`:4010`), with no card: every layout
    saved, every pane hung up, then `app.quit()`. Its unsaved question is asked inside the Settings
    window and passed in (`src/main/preferences.ts:90–107`); `unsavedEverywhere` (`:4025`) lists
    every window's edited files, but no main window asks about them all today.
- **Posting to a session:** `wakeSession(id, text)` → `wakeTarget` (`:3529`) through the agent's
  `MainAgentKit.waker`; the outcome is `'posted'`, `'no pane'`, `'error'`, or the post's own
  `'no session'` (no socket, the common failure) and `'protocol'` (`src/core/control/post.ts:86`).
  Every agent has a waker (Claude's socket post, Codex's `codex queue`, OpenCode's durable inbox,
  Cursor's end-and-resume; `docs/agents.md`). `wakeSession` adds the sidebar's counts, which are
  the orchestrator's alone (`postCounts`). Claude Code absorbs a post mid-turn into the running
  turn and holds it behind a permission card (`docs/session-control.md`, "A peer message mid-turn
  and at a card", 2.1.346).
- **The cache line** (plan 50, built): `src/core/orchestration/nudge.ts` — `overFloor`, `warmFor`,
  `NUDGE_MIN_LEFT_S` (300 s), `NUDGE_MIN_TTL_S` (1 h), `nudgeProfile` (`'consultant'`: a role and
  no parent); `eligible` posts only an idle or done session, with a reading, a 1-hour cache and
  over the floor, because "a post to a cold session causes the very rewrite it exists to avoid"
  (`:10–12`). `CacheNudger` (`src/main/nudge.ts`) keeps one mark per idle stretch. The floor is
  `nudge_floor` (Settings › Context, 150,000 by default, 0 never). Menkar's own posts —
  "[Menkar] Team update:", "Cache:", "Topic session:" — are recognised by `ownPost`
  (`src/core/sessions/lastreply.ts:72`): their turns are passed over by `last_reply` and wake
  nobody.
- **`list_sessions`** gives, per running session, `context_tokens`, `context_level`, `cache`
  (`"warm until HH:MM"`, `"cold"`, null when the agent gives none), `cache_ttl`, `with_you`,
  `role`, `parent`, and `nudge_floor`.
- **A renew, mark by mark, with no gap** (each set before the previous one is cleared):
  `renewRequests` (`requestRenew`, `:2690`) until the turn's end → `renewing` (`renew`, `:2805`,
  set before its first await) → `followClear` re-keys the tab to the new session id (`:2818`) →
  `holdStart(tabId)` / `startingTabs` (`:1041`, `:2831`), held from before the hang-up to the end
  of `startPane` → `pendingIds` (below) until the first turn. **The pane id and the session id
  both change; the tab id does not.** Between the old pane's exit and the new one's existence, the
  tab has no pane: only `startingTabs` says it is not stopped. `restartSession` (a waker's
  end-and-resume, `:2779`) takes the same marks.
- **The pending start already exists.** `keepPending` (`:1694`) records every start that carries a
  first prompt, before anything is awaited, in `pendingIds` and in `state.json`; `promptReached`
  (`:1722`) clears it from `turnEnded` (`:2713`, the Stop record). It skips provisional ids (Codex
  before its first message) and is not cleared at the pane's exit, on purpose: at the next launch
  `savedSpec` (`:1747`) **starts such a session again with its first prompt** (within a day), and
  resumes one whose files exist. So a quit in the middle of a renew does not lose the handoff.
- **Turn ends are two, merged:** `turns` (`:3434`, `:3467`) records `'ended-shown'` (the shown
  state turned idle or done, an interrupted turn included) or `'ended-stop'` (the Stop record), and
  `turnEnd` (`:3477`) runs once per turn for either. `promptReached` hangs on the Stop record
  alone. `renew` itself does not trust the record alone: after `RENEW_FALLBACK_MS` (10 min,
  `:2042`) it takes the shown state (`renewWhenIdle`).
- **Tools:** `TOOL_NAMES` (`src/core/control/files.ts:17`) are listed to every caller;
  `send_message` and `load_skill` are answered for any caller but listed only to some
  (`CALLABLE_TOOL_NAMES`, `:41`). No Menkar tool stops a session.
- **The orchestrator skill's quit procedure**, prose only: `plugin/skills/orchestrator/workers.md`,
  "When the human will quit Menkar or shut the machine down soon" (start nothing new, safe points,
  a long run is the human's choice, write what is in flight, tell the human).
  `tests/core/plugin.test.ts` asserts the skill's rules and that every tool a skill file names is in
  `TOOL_NAMES`.
- **The e2e stand-in claude** (`e2e/fixtures.ts`) records every post in `claude-posts.jsonl` and
  calls a Menkar tool when a magic word is typed (the `calls` table, `:232`; `RENEW` is one).
- **No site capture shows the close card** (`e2e/captures/registry.ts`).
- **Not measured** *(claude-cli, 2026-12-14)*: whether a Claude Code session cut by a SIGHUP during
  its first turn resumes with its handoff (when the first user line reaches the transcript; what
  `--resume` makes of a dangling `tool_use`). The gate does not depend on it (§3.4), and
  `savedSpec` covers the start that never reached the agent. A plan that wants to quit sooner
  measures it first (`claude-cli`'s probe, 30–45 min, `scripts/agent-probes/claude/`).

## 3. The design

### 3.0 What a prepared renew costs, and what follows

In input-token equivalents, *(claude-cli, `src/core/usage/prices.ts`)*: a 1-hour cache write is
2× input, a read 0.025×–0.1×; the human's login has the 1-hour TTL. A renewed session's first
request is about 52K tokens, 60–70K once it loads a skill *(one sample, 2.1.346)*. C is the
session's context, s ≈ 52–67K a fresh start.

| Case | Not prepared | Prepared | Result |
|---|---|---|---|
| Warm, used after the restart | 2C (cold rewrite) | ≤0.1C + 2s now + 2s after | Saves when C > about 2.1 s ≈ 107–141K: thin at the default floor (150K), about 55–60 % at 300K |
| Warm, not used again (its task about to close) | 0 | ≤0.1C + 2s | Loses about 105–135K |
| Cold, used after the restart | 2C after (or 2C + 2s if it renews then) | 2C + 2s now + 2s after | Loses 2s against renewing first thing after the restart, and pays 2C today for certain |
| Cold, posted, answers "stay" | 0 | 2C to read one post | Loses 2C (212K → 424K, about $1.70 at $4/M) |

What follows, each one in the design below:

- **Menkar posts a consultant only as the cache line would** (warm with five minutes left, 1-hour
  cache, idle or done, over the floor); never a cold, working or blocked one (§3.3).
- **A project with nothing warm over the floor is not posted** (§3.2, D11): its orchestrator would
  pay to read the post and could save nothing.
- **"Warm" means warm with five minutes left** (`warmFor`, `NUDGE_MIN_LEFT_S`), soonest expiry
  first (§3.7).
- **A cold session over the floor** is renewed now under 1.256's recorded rule; the table shows it
  costs 2s more than renewing it first thing after the restart. Whether to keep it is D12.
- **The floor is a setting.** Below about 110–140K a warm renew before a quit loses; the procedure
  follows `nudge_floor` whatever the human set (D13 asks whether the preparation needs its own).

### 3.1 When the third choice is offered, and what each button does

**"This close ends the app"** is one pure rule in `src/core/orchestration/quit.ts`,
`closeEndsApp({ lastWindow, quitNoted, system })`: on Linux, the last window; on macOS, a noted
quit (Cmd+Q, the Dock, logging out), whatever the number of windows. Main passes the three facts
(`windows.size <= 1`, `closing`'s noted quit, `platform()`); core reads no system.

The card offers **Prepare and quit** (D1) only when the close ends the app **and** some project
would be prepared (§3.2). Otherwise it is today's card, unchanged, Stop and close included (a
window that is not the last on Linux; a last-window close on macOS without a noted quit, D14).

The card that ends the app (D1 for its words):

- **Cancel** (the default, Enter, as today): `quitCancelled()`.
- **Prepare and quit**: `quitCancelled()`, so every window stays open and usable, and a
  preparation starts. No unsaved question here (§3.4 asks once, when the app is about to quit).
- **Quit now**: `quitNow()`, below.

**`quitNow()`** is one behaviour for the three Quit now buttons (this card, the preparing card,
the strip): it asks about **every window's** unsaved files in one question (`unsavedEverywhere`),
in the window whose button was pressed; cancelled, nothing happens; otherwise it ends any
preparation and quits as `quitApp()` does (every layout saved, every pane hung up), without a
relaunch. Restart now's question lives in Settings; this one is a new question for the main
window, built in Block 3.

**macOS, Cmd+Q with several windows:** main shows **one** quit card per noted quit, in the focused
window (else the first in `focusOrder`); a window's `close` during the same quit while that card
is open is prevented with no card of its own. The card's answer is the app's (Cancel, Prepare,
Quit now), so no window's card can close one window and leave the preparation running.

**While preparing**, closing the last window on Linux, or Cmd+Q on macOS, shows the preparing
card: **Keep preparing** (the default; it closes the card and calls `quitCancelled()`, so a later
last-window close on macOS does not quit) and **Quit now**. Ending the preparation is the strip's
Cancel alone. **Restart now during a preparation** ends it as Cancel does, then restarts as today.
`prepareQuit` while one runs is ignored (no card offers it).

### 3.2 Which projects are prepared

At a preparation's start, per project:

- **Hidden**: the orchestration mode off, or no orchestrator (1.256: "left out").
- **Out, shown greyed** (D4): the orchestrator has no pane, or no waker ("Orchestrator not
  running"); the post's outcome is anything but `'posted'` ("Could not reach ‹orch›").
- **Nothing to prepare, shown** (D11): no watched session (§3.4) is warm with five minutes left,
  on a 1-hour cache, and over the floor. Menkar posts nothing to it; the gate still applies to its
  watched sessions (a working one holds the quit until its turn ends), with no `quit_ready` needed.
- **In**: otherwise. Menkar posts its orchestrator (§3.3).

A project that leaves the mode, or whose orchestrator mark moves to another session (not a renew:
a renew keeps the mark), during the preparation goes out with its line "Not prepared".

### 3.3 What Menkar posts

Every post goes **directly through `wakeSession`**, alone: not through the batcher, not under the
`orch:` key, never into an inbox. English, for an agent; marker `QUIT_MARKER = 'Quit:'`;
**`ownPost` recognises "[Menkar] Quit:"**, so the turn it opens is passed over by `last_reply` and
wakes nobody (for the orchestrator too: that turn's end runs `route`'s rule 3, nothing). A Quit
post **sets the cache line's stretch mark** of the session it reaches (`CacheNudger`), so a session
that answered it is not asked again by "[Menkar] Cache:" in the same idle stretch.

- **To each orchestrator of a project in**, with its counts (the orchestrator's frame), text
  `quitPostText()`:
  "[Menkar] Quit: the human wants to quit Menkar. Get this project's sessions ready as your
  orchestrator skill's quitting.md says, then call quit_ready, and renew yourself if your context
  is over the floor with your cache warm. Menkar quits once every orchestrator is ready and none of
  your sessions is mid-turn, mid-renew or starting."
- **To each consultant of a project in or with nothing to prepare**, only when the cache line's
  own conditions hold for it now (`eligible`'s, minus the window and the stretch, with the human's
  presence ignored), no counts, text `quitConsultantText(expires, tokens, distill)` (its own
  function; `renewAsk` is unchanged):
  "[Menkar] Quit: the human wants to quit Menkar. Your context is 212K tokens and your prompt
  cache expires at about 15:05. If nothing you hold needs this conversation, renew now with a
  handoff prompt (renew) that says Menkar is quitting, so the fresh session waits for the human;
  otherwise answer "stay"."
  A consultant that maintains a skill: "… If nothing you hold needs this conversation, run
  `menkar:distill`, then renew with a handoff prompt (renew) that says …".
- **Cancel** posts to each orchestrator that was posted, `quitCancelText()`: "[Menkar] Quit:
  cancelled; the human is staying. Sessions already renewed stay renewed: tell them to go on."
  Undelivered, it is logged and dropped: **no inbox line**, so no stale order reaches a later
  preparation; an orchestrator that missed it learns it from `quit_ready`'s refusal (§3.6).

Menkar posts **nothing to the orchestrator's children**: the orchestrator decides for them (1.256).

### 3.4 What "ready" means (the gate)

The gate is a pure function over facts main gathers per **tab** (the tab id survives a renew; the
pane id and the session id do not): `tabSettled(facts)` in `quit.ts`, facts
`{ hasPane, starting, shown, renewAsked, renewing, firstPromptPending, provisional,
turnEndedSinceStart }`.

**Watched tabs**, recomputed at each look from the project's current team: the orchestrator's tab,
the tabs of running sessions whose parent is the orchestrator (workers, experts, topic sessions),
and the tabs of the consultants Menkar posted (kept by tab id). Not watched: sessions "with you",
sessions of no one, other projects' sessions — D15 decides what the strip says of a working one.

A watched tab is **settled** when either:

- it has no pane **and** is not starting (`startingTabs`): the session stopped. A first prompt it
  never took is started again at the next launch (`savedSpec`); or
- it has a pane, and: its shown state is `idle` or `done`; no renew is asked or under way for the
  pane (`renewRequests`, `renewing`); the tab is not starting; its id is not provisional; and its
  first prompt is not pending — `pendingIds` does not hold its session, **or** a merged turn end
  (`turnEnd`, shown or Stop) was seen on this pane since it started.

The merged end is what makes the gate total: an interrupted turn, or a Stop record that never
comes, still ends a turn. Nothing waits on the Stop record alone.

A project that is **in** is **ready** when `quit_ready` was called in this preparation by its
orchestrator (the mark is the project's: it survives the orchestrator's renew), **a merged turn
end on the orchestrator's tab came after that call**, and every watched tab is settled. A project
with **nothing to prepare** is ready when every watched tab is settled.

The app **quits by itself** once every project that is in or has nothing to prepare is ready and
has stayed so for `QUIT_SETTLE_MS` (3,000 ms), measured on the clock and re-based when the clock
goes back. The settle covers two things: a shown state flickering to idle between two tool calls,
and a session the orchestrator just asked that has not yet been seen working (Claude Code sends its
request about 50 ms after a post, measured on 2.1.322; Menkar's watcher's delay is not measured).
Two cases it cannot cover, accepted with Quit now and Cancel at hand: a session that holds peer
messages for its user's approval, and a Cursor session whose wake is held (a draft in its box, or
inside its restart gap, `src/main/agents/cursor/waker.ts:20`); both stay idle with nothing pending
in Menkar's eyes. The procedure has the orchestrator check `list_sessions` once before
`quit_ready` (§3.7).

**Unsaved edits at that moment**: it does not quit. The strip's heading turns to the unsaved line
(§3.5), and the question of `quitNow()` opens in the most recently focused window (`focusOrder`);
answered, it quits; cancelled, the preparation goes on, waiting for Quit now or Cancel.

When **no project is in or has nothing to prepare** (every one out), the strip shows that and
waits: Menkar never quits by itself on a preparation it could not start.

**No time limit** (D5). The waiting line shows how long it has waited, from `src/core/clock.ts`,
never negative.

### 3.5 What Menkar shows

A **strip under each window's header** (D2), in every window, while a preparation runs: a heading
("Preparing to quit"), one line per project shown, and **Cancel** and **Quit now**. When the away
banner or the versions banner shows too, the strip goes above them (D2's mock-up shows the three).
Each line is the project's name and **one** state, the first of, in this order (`projectState`,
a total union):

| # | State | When |
|---|---|---|
| 1 | Not prepared · Orchestrator not running · Could not reach ‹orch› | out (§3.2), each its own text |
| 2 | ‹name› is at a permission prompt | a watched tab's shown state is `blocked` (the orchestrator's first) |
| 3 | Waiting for ‹orch› · 4 min | in, `quit_ready` not called |
| 4 | Renewing ‹name› | a watched tab has a renew asked or under way, or is starting, or its first prompt is pending |
| 5 | ‹name› is working | a watched tab is `working` |
| 6 | Finishing | in, `quit_ready` called, no turn end on the orchestrator's tab since; or ready but inside the settle |
| 7 | Nothing to prepare | nothing to prepare, every watched tab settled |
| 8 | Ready | ready |

‹name›: one session's name, then "and N more" (`QUIT_NAMES_MAX` = 1, D3). Under the lines, per
D15, "Will be stopped: ‹name› is working" for working sessions outside the watch. When unsaved
edits stop the auto-quit, the heading reads "Ready to quit: unsaved edits in ‹file›" with the
question open. Every string goes through `t()`. The strip is redrawn on every change of its facts
and every `QUIT_TICK_MS` (30 s) for the elapsed time.

### 3.6 `quit_ready`

A new Menkar tool, `quit_ready {}` (D9), in `TOOL_NAMES`, listed to every caller:

- Refused, with our own sentence: the caller is not its project's orchestrator ("Only the
  orchestrator says its project is ready to quit."); no preparation runs, or its project is not in
  it ("Menkar is not preparing to quit: if it was, the human cancelled. Tell the sessions you
  renewed to go on.").
- Accepted: notes the project's ready mark with the time, and answers "Noted. Menkar quits once
  this project's sessions have ended their turns and finished their renews and starts. Renew now if
  quitting.md says so, then end your turn."
- Calling it twice keeps the mark.

### 3.7 The orchestrator's procedure

`plugin/skills/orchestrator/quitting.md` (D8), read on "[Menkar] Quit:" or when the human says
they will quit. It takes `workers.md`'s section and adds 1.256's rule. Passes in order, not a list
of exclusive cases:

1. **Start nothing new.**
2. **First, a safe point.** `list_sessions`; every running session under you that is working:
   ask it to reach a safe point and end its turn, never to cut a run. A long run: tell the human how
   long, with their choices (wait, interrupt, stop now), as before. Leave `with_you` sessions.
3. **Then, by size and cache**, soonest expiry first, for each session under you:
   - `context_tokens` under `nudge_floor`, or a floor of 0: leave it.
   - over the floor, `cache` warm with more than five minutes left: ask it to renew (after its safe
     point, if it was working), with a handoff that carries its task and says "Menkar is quitting:
     read this, then end your turn; go on only when told after the restart. If you are asked
     something before then, answer it, and do no other work."
   - over the floor, `cache` cold, null, or warm with five minutes or less: per D12 — as recorded,
     ask it to renew in the same words if it will go on after the restart (an open task not about
     to close), otherwise leave it; or, if D12 is (b), leave it and renew it first thing after the
     restart.
   - an expert that maintains a skill distills first, if it learned something (`context.md`).
4. **Write what is in flight** in the project's status file.
5. **Look once more** with `list_sessions`: each session you asked shows working or renewed.
6. **Call `quit_ready`, then renew yourself** if you are over the floor with your cache warm (per
   D12 when cold), with a handoff that says Menkar is quitting, who renewed and who was left, and
   that after the restart you tell each one to go on. Otherwise end your turn.
7. **If you cannot be ready** (a long run the human chose to wait for), don't call `quit_ready`:
   tell the human, who sees your project's line waiting and may Quit now.
8. **`quit_ready` refused because Menkar is not preparing**: the human cancelled; tell the
   sessions you renewed to go on.

Consultants are not messaged: Menkar posts them.

### 3.8 Per agent

Nothing branches on an agent's name. The post goes through the session's kit's waker; a session
whose kit has none is out (orchestrator: its project; consultant: not posted). `quit_ready` and
`renew` are Menkar's MCP tools, which every agent mounts. The cache is the reading the kit gives;
an agent with no cache reading is never "warm": its sessions count toward nothing to prepare and
the procedure treats them as cold. Turn ends and shown states come from each kit as today. A
provisional id (Codex before its first message) is unsettled until it binds. Cursor's sessions
cannot orchestrate (`orchestrates: false`); as a consultant, a held wake is §3.4's accepted case.

### 3.9 Cancel

The strip's Cancel ends the preparation: marks and watch are dropped, the strip leaves every
window, each posted orchestrator is told (§3.3). **Nothing already renewed is undone**, and a renew
asked before the Cancel goes ahead. A `quit_ready` after it is refused (§3.6). A new Prepare later
is a new preparation: marks start empty, posts go again.

### 3.10 Rejected, and why

- **A modal card that stays open while preparing:** it covers the terminals, and the human must be
  able to answer a permission card or the orchestrator's question meanwhile.
- **A time limit after which Menkar quits anyway:** it cuts the run the procedure waits for; Quit
  now is the human's limit. A limit that only marks a line adds a number for nothing over the
  elapsed time shown.
- **Menkar renewing sessions itself, or posting the orchestrator's children:** 1.256 gives the
  decision to the orchestrator; a child renewed mid-step would be cut.
- **Signalling ready through `renew` or a word in the reply:** an orchestrator under the floor
  does not renew; a word in prose is read, not called.
- **The orchestrator's own note on the strip:** Menkar's facts say what each project waits on, and
  agent prose in the UI is not translated.
- **A new per-pane "first turn pending" mark:** `pendingIds` is that mark already, kept on disk;
  the gate adds only the merged turn end for the Stop record that may not come.
- **Watching by session id or pane id:** both change at a renew; the tab id does not.
- **Gating on "the fresh session's transcript exists":** not measured to mean resumable.
- **Posting cold or busy consultants, or every project:** §3.0's last two rows.
- **An undelivered Cancel in the inbox:** it would reach the orchestrator with a later Prepare.
- **Quitting at once when every post fails:** quitting unprepared is Quit now's, and the human's.
- **Asking about unsaved edits at Prepare:** its Discard discards at once
  (`src/renderer/app.ts:2124`), for a preparation that may last an hour and be cancelled.

## 4. Decisions the code must hold, with their tests

Written before the code, each in the block that builds it. The sentence goes in the test's comment.
`quit.test.ts` is `tests/core/orchestration/quit.test.ts`.

| # | Decision | Test (file · name · cases) |
|---|---|---|
| T1 | "This close ends the app" is one rule on both systems | quit.test.ts · "a close ends the app on Linux at the last window, on macOS only on a noted quit" · linux last → yes; linux not last → no; darwin last, no quit → no; darwin two windows, quit noted → yes |
| T2 | Prepare is offered only when the close ends the app with a project to prepare | quit.test.ts · "Prepare is offered only for a close that ends the app with a project to prepare" · each of T1's cases × a project in / none |
| T3 | Which projects are in, nothing to prepare, out shown, hidden | quit.test.ts · "a project is prepared only with a reachable orchestrator and something warm to save" · mode off → hidden; no orchestrator → hidden; no pane → out "not running"; outcomes `'no pane'`, `'no session'`, `'protocol'`, `'error'` → out "could not reach"; all cold → nothing to prepare (per D11); one warm child over the floor → in; warm with 4 min left → nothing to prepare |
| T4 | A settled tab, every condition | quit.test.ts · "a tab is settled only when nothing in it is mid-turn, mid-renew or starting" · `test.each`, each alone unsettles: working; blocked; renew asked; renewing; **no pane but starting** (between a renew's two panes); provisional id; first prompt pending with no merged turn end; and settles: no pane and not starting; first prompt pending but a shown turn end seen |
| T5 | Ready needs the call and a merged turn end after it | quit.test.ts · "a project is ready only after quit_ready and a turn end on the orchestrator's tab since" · no call; call without turn end → "Finishing"; call then shown end → ready; the orchestrator renewed after the call (new session id, same tab) → still marked, ready after the fresh session's first turn end |
| T6 | The strip's state is the first that applies, and total | quit.test.ts · "each project shows one state, in the table's order" · a blocked orchestrator that has not called → "at a permission prompt"; called + child renewing + another working → "Renewing"; every combination of the facts yields a state (a loop over the facts' product, its count asserted first) |
| T7 | Settle, with the clock | quit.test.ts · "the app quits only after every project stayed ready for QUIT_SETTLE_MS" · ready t, working t+1 s, ready t+1.5 s → due at t+4.5 s; clock set back 10 min while settling → the settle re-bases and is due 3 s after the jump, not 10 min later |
| T8 | No time limit | quit.test.ts · "an orchestrator that never answers holds its project, however long" · 23:50 → 02:10 the next day: "Waiting … 2 h 20 min", never due; clock set back → elapsed 0, never negative |
| T9 | Nothing in → never quits by itself | quit.test.ts · "a preparation with every project out waits for the human" |
| T10 | Consultants as the cache line | quit.test.ts · "a consultant is posted only when the cache line could post it" · 212K/150K warm 20 min, idle → posted, text exact; warm 4 min → not; cold → not; 5-minute cache → not; no reading → not; working → not; blocked → not; floor 0 → not; maintainer → the distill text, exact |
| T11 | Watched and not | quit.test.ts · "the gate watches the orchestrator, its children and the consultants it posted" · a renewed consultant (same tab) still watched; with-you, parentless and other projects' working sessions are not watched, and are listed for "Will be stopped" per D15 |
| T12 | Nothing to the children; posts direct | quit.test.ts · "a preparation posts the orchestrators and eligible consultants, and nobody else" · the run's post list for a team of orchestrator, two workers, an expert, a consultant |
| T13 | Cancel | quit.test.ts · "cancel ends the preparation, undoes nothing, and refuses a late ready" · refused text exact; marks empty; a new preparation starts with no ready mark |
| T14 | `quit_ready` callers | quit.test.ts · "quit_ready is the orchestrator's, during a preparation, for a project in it" · a worker → refused; no preparation → refused; project out → refused; in → noted; twice → one mark. `tests/core/control/server.test.ts`: its `tools/list` test names `quit_ready` |
| T15 | Leaving mid-preparation | quit.test.ts · "a project that leaves the mode or loses its orchestrator mid-preparation is out, not prepared" |
| T16 | "[Menkar] Quit:" is Menkar's own post | `tests/core/sessions/lastreply.test.ts` (extend the `ownPost` cases) · "a consultant's stay after a Quit post is passed over" |
| T17 | A Quit post marks the stretch | `tests/main/quit-prep.test.ts` · "a session posted a Quit post is not nudged again in that stretch" (a fake `CacheNudger` mark setter) |
| T18 | One quit card per macOS quit | quit.test.ts · "a noted quit shows one card, in the focused window" (`quitCardWindow(focusOrder, open)`) · two windows → one; the other's close held while open |
| T19 | Main and renderer agree | the strip's state union and the card's variants: a parity test beside the existing ones, naming every state the renderer draws |
| T20 | The skill | `tests/core/plugin.test.ts` (extend) · "quitting.md says a session under the floor is left, a warm one over it renews, a working one reaches a safe point first, and the orchestrator calls quit_ready" · and its tool names are in `TOOL_NAMES` |
| T21 | The card and the strip, on the real app | `e2e/quit-prepare.spec.ts` (new) · last window with a stand-in orchestrator over the floor and warm (seeded reading) → three buttons, Cancel the default; a second window's close → today's two; Prepare → the stand-in's `claude-posts.jsonl` has "[Menkar] Quit:", the strip shows "Waiting for …"; `QUITREADY` (new word in `calls`, ending its turn) → the app exits by itself; again with `RENEW` typed after `QUITREADY` → the app does not exit while the fresh session starts, exits after its first turn ends; Cancel → strip gone, app running, the cancel post recorded, a later `QUITREADY` prints the refusal; Quit now on the strip → exits; Keep preparing on a second close → the strip stays |
| T22 | Unsaved edits | `e2e/quit-prepare.spec.ts` · "an edit made while preparing is asked about before the auto-quit, in one question for every window" |

## 5. Out of scope (deferred to `docs/NOT_BUILT_YET.md` with the trigger named)

- **Restart now** keeps quitting at once (D7). Trigger: the human restarts from Settings with
  sessions running.
- **Linux with several windows** (D16): closing a window that is not the last stops its sessions as
  today. Trigger: the human quits Linux Menkar with two windows open and finds a window's sessions
  cut.
- **A time limit** (D5). Trigger: a preparation left running unseen.
- **The system's own shutdown or logout** while preparing: the human quits before restarting
  (1.256's premise). No entry.
- **Projects without the mode**: their sessions stop with the quit as today. No entry.
- **Telling sessions to go on after the restart**: the renewed orchestrator's handoff. No code.

## 6. Do not touch

- The cache line's rules and texts (`eligible`, `nudgeText`, `awayNudgeText`, `renewAsk`): the
  Quit posts reuse `overFloor`, `warmFor` and the eligibility conditions, and add a stretch mark
  through `CacheNudger`'s existing setter, nothing else.
- `quitApp()`'s relaunch path for Restart now, `finishClose` for a window that is not the last,
  `hangUpWindow`, the reaping in `before-quit` (`src/main/index.ts:257`), `keepPending` and
  `savedSpec`: the gate reads `pendingIds`, it does not change how it is kept.
- The inbox and the orchestrator's three wake kinds (1.178): no Quit text goes to an inbox.
- `site/src/content/docs/sessions/windows.md` and its `es/` twin are modified in the tree by
  another session: Block 4 edits them only once that work is merged.

## 7. Open decisions (the human's)

Each has one recommendation. D1–D3 are about what is seen: `set` shows the human the mock-ups in
`$MENKAR_FILES` before deciding — `menkar-t334-mock-card.png`, `-strip.png`,
`-strip-banners.png`, `-preparing-card.png` (static mock-ups of the recommended options, not the
app).

- **D1 — the card that ends the app.** Heading, body, buttons and the default.
  (a) **"Quit Menkar?" · "4 sessions are running: set and 3 more. Prepare and quit asks each
  project's orchestrator to get its sessions ready, then quits." · Cancel (default) · Prepare and
  quit · Quit now**; (b) today's "Stop 4 running sessions?" heading with the three buttons;
  (c) (a) with Prepare and quit as the default. **Recommended: (a)**: the card now quits the app,
  and Enter on a card that can quit stays Cancel, as today. The preparing card: "Menkar is
  preparing to quit" · Keep preparing (default) · Quit now. A non-last window keeps today's card.
- **D2 — where the preparation shows.** (a) **a strip under each window's header, above the away
  and versions banners**, non-modal; (b) the card stays open, modal; (c) a small window of its
  own. **Recommended: (a)** (§3.10).
- **D3 — each project's line.** (a) **one state, the first of §3.5's table, one name then "and N
  more"**, the elapsed time only while waiting for the orchestrator; (b) only Ready / Waiting /
  Not prepared; (c) (a) with every watched session's state on hover. **Recommended: (a)**: it says
  why a project waits, which is what the human acts on.
- **D4 — an orchestrator not running or not reached.** (a) **out, greyed, blocks nothing**;
  (b) blocks until Quit now; (c) hidden. **Recommended: (a)**.
- **D5 — a time limit.** (a) **none**, elapsed shown; (b) quit anyway after 15 min; (c) mark "No
  answer" after 15 min. **Recommended: (a)**.
- **D6 — what Cancel tells the orchestrators.** (a) **a direct post, dropped if undelivered** (the
  refusal of `quit_ready` covers a missed one); (b) the post, and an inbox line if undelivered;
  (c) nothing. **Recommended: (a)**: (b) leaves a stale line for a later Prepare.
- **D7 — Restart now.** (a) **unchanged**, deferred; (b) it asks with the same three choices.
  **Recommended: (a)**: Restart now applies a setting; a new build is installed by quitting.
- **D8 — where the procedure lives.** (a) **`quitting.md`**, moving `workers.md`'s section;
  (b) a section of `workers.md`. **Recommended: (a)**: read on one post, not on every hand-out.
- **D9 — how the orchestrator says ready.** (a) **`quit_ready {}`**; (b) a flag on `renew`.
  **Recommended: (a)**.
- **D10 — the site.** (a) **text only**, one paragraph; (b) also a capture of the strip.
  **Recommended: (a)**.
- **D11 — a project with nothing warm over the floor** (changes 1.256's "posts to the orchestrator
  of each project": it would post only projects with something to save). (a) **not posted, "Nothing
  to prepare"; the gate still waits for its working sessions**; (b) posted like any other.
  **Recommended: (a)**: its orchestrator pays a cold read (2C) of one post and can save nothing
  (§3.0, last rows).
- **D12 — a cold session over the floor** (1.256: "renews if it will go on"; recorded, shown here
  with its cost, not changed without the human). (a) as recorded: renew now if it will go on;
  (b) **leave it; it renews first thing after the restart, before its next work** (the skill's
  existing renew-past-yellow rule, `context.md`). **Recommended: (b)**: renewing cold now pays 2C
  + 2s today for certain and 2s again after; after the restart it pays 2C + 2s, and only if the
  session is used (§3.0, third row).
- **D13 — the floor for a preparation.** (a) **`nudge_floor`, as the cache line**; (b) a floor of
  its own, defaulting to 150K. **Recommended: (a)**: one setting; a renew under about 110–140K
  loses either way, and the default 150K is above it.
- **D14 — macOS, closing the last window without Cmd+Q.** (a) **today's card: it does not quit, so
  no Prepare**; (b) offer Prepare there too, quitting the app when ready. **Recommended: (a)**:
  on a Mac the human quits with Cmd+Q, and a close that does not quit should not start one.
- **D15 — sessions outside the watch that are working** (with you, of no one, of a project out or
  without the mode). (a) **they do not hold the quit; the strip names them under "Will be stopped:
  ‹name› is working"**; (b) any working agent session holds the auto-quit, named on the strip;
  (c) cut silently, as today's quit. **Recommended: (a)**: the human sees what will be cut and has
  Cancel; (b) holds the quit for sessions nobody asked to stop, the human's own included. 1.256's
  "never cut mid-run" is about the sessions the orchestrator prepares.
- **D16 — Linux with several windows.** (a) **leave it: only the last window's close prepares**,
  deferred; (b) Prepare on any window's close, preparing the whole app and closing every window
  when ready; (c) a Quit command on Linux (a menu item or key) that asks once for the app.
  **Recommended: (a)** now: (c) is a feature of its own, and (b) makes a window's close quit the
  app, which no close on Linux does today.

## 8. Execution blocks

Each block ends green: `npm run ci`, plus what it names. No block starts before §7 is answered and
the answers are in decision 1.256's row.

### Block 1 — the rules, pure (`src/core/`)

- [ ] `src/core/orchestration/quit.ts`: `QUIT_MARKER`, `QUIT_SETTLE_MS`, `QUIT_TICK_MS`,
      `QUIT_NAMES_MAX`; `closeEndsApp`, `prepareOffered`, `quitCardWindow`; `projectsIn` (in,
      nothing to prepare, out shown, hidden, with the reason); `consultantsToPost`; `tabSettled`;
      `projectState` (the total union of §3.5, ordered); `stoppedOutside` (D15); a `QuitRun` with
      an injected clock (`start`, `posted(outcomes)`, `ready(project)`, `turnEnded(tab)`,
      `cancel`, `due(now)` with the settle re-based on a clock going back); the texts
      `quitPostText`, `quitConsultantText`, `quitCancelText`, `quitReadyAnswer`,
      `quitReadyRefusals`.
- [ ] `ownPost` recognises "[Menkar] Quit:" (`src/core/sessions/lastreply.ts`).
- [ ] Tests T1–T16 and T18, written first; each seen red once against an injected defect.
- [ ] `docs/orchestration.md`, "Preparing to quit" (the exit's first row).
- **Verify:** `npx vitest run tests/core/orchestration/quit.test.ts tests/core/sessions/lastreply.test.ts`,
  then `npm run ci`.

### Block 2 — main: the preparation and the tool

- [ ] `quit_ready` in `TOOL_NAMES` and `TOOLS` (`src/core/control/files.ts`, `protocol.ts`), its
      handler in `src/main/workspace.ts`'s tool switch, answered by `QuitRun`; T14's
      `server.test.ts` line.
- [ ] `src/main/quit-prep.ts`, a class with injected dependencies (as `CacheNudger` in
      `src/main/nudge.ts`): it holds the `QuitRun`, posts through an injected `wake`, gathers each
      watched tab's facts through an injected reader that `workspace.ts` provides from `panes`,
      `startingTabs`, `renewRequests`, `renewing`, `pendingIds`, `agentStates`, the readings and
      the floor; it is told of every merged turn end (`turnEnd`), shown change, renew, start and
      tool call, and looks every `QUIT_TICK_MS`; it asks for the quit through an injected
      `quit()`; it sets the stretch mark through `CacheNudger`. T17, and its own tests in
      `tests/main/quit-prep.test.ts` with fakes for the reader and the wake (the seam: no test
      reaches `workspace.ts`'s module state).
- [ ] `docs/session-control.md` (the exit's second row).
- **Verify:** `npm run ci`.

### Block 3 — the card, Quit now and the strip

- [ ] `confirm-close`'s payload gains the card's variant (`ordinary`, `endsApp`, `preparing`) in
      `src/shared/ipc.ts`, with the preload and `confirmClose` changed in the same block;
      main's `close` handler shows one card per noted quit (`quitCardWindow`).
- [ ] The workspace actions `prepareQuit`, `keepPreparing`, `cancelPrepare`, `quitNow`
      (`src/shared/workspace.ts`); `quitNow()` with the every-window unsaved question in the main
      window (new: the window's own question covers only its files); the auto-quit's question in
      the most recently focused window; Restart now ending a preparation.
- [ ] The window state's `quitPrep` (lines as data); the strip per D2/D3, above the away and
      versions banners; T19.
- [ ] Every string in `src/core/i18n/en.ts` and `es.ts`.
- [ ] `e2e/quit-prepare.spec.ts`: T21, T22; `QUITREADY` in the stand-in's `calls`, and a seeded
      context reading so the orchestrator counts as warm over the floor (extend the stand-in if its
      fresh session does not end its first turn on its own).
- [ ] `docs/window.md` (the exit's third row).
- **Verify:** `npm run ci`, `npm run ui-check`. Screenshots to `$MENKAR_FILES`
  (`<session>-quit-card.png`, `-quit-strip-waiting.png`, `-quit-strip-renewing.png`,
  `-quit-strip-banners.png`, `-quit-card-preparing.png`), each showing: the card of D1 with Cancel
  focused; the strip with a waiting project and an out one; a project "Renewing"; the strip above
  the away banner; the preparing card.

### Block 4 — the skill and the user's text

- [ ] `plugin/skills/orchestrator/quitting.md` (§3.7, with D12's answer); `SKILL.md`'s list line;
      `workers.md`'s section moved out; T20.
- [x] `README.md`; `docs/NOT_BUILT_YET.md` (§5's three entries). *(Task 378, 2026-12-22.)*
- [x] The site's "Close a window", English and Spanish (D10), once the other session's edits to
      those files are merged; a capture only if D10 says (b), then `npm run captures` and
      `npm run captures:reviewed`.
- **Verify:** `npm run ci` (the history check included).

## 9. Execution log

*(Written by the session that executes it.)*

**Revision after review-51 (`menkar-t334`, 2026-12-14).** Every finding was taken; where a finding
was a choice, it went to §7. Where I took it differently from the review's wording, one line each:

- Finding 2: beyond reading `startingTabs` as proposed, the gate watches by tab id, since the
  session id and the pane id both change at a renew and the watch would otherwise lose the renewed
  session.
- Finding 4: `pendingIds` is reused as suggested, but a pending prompt also clears on a merged turn
  end seen on the pane, because `promptReached` waits on the Stop record only (finding 6).
- Finding 5.2: offered as D15 with "do not hold, but name them" recommended rather than holding the
  quit, since holding it for the human's own sessions would make Quit now the usual way out.
- Finding 9: the cancel's inbox line is dropped rather than retracted later: with no line there is
  nothing to retract, and `quit_ready`'s refusal tells an orchestrator that missed the post.
- Low, no row for plan 51 in `plans/00-STATUS.md` §3: not mine to write (the file is `set`'s and
  has uncommitted changes); left to `set`.

**Execution (`menkar-t348`, task 348, 2026-12-14), blocks 1 to 4.** Built as written, with these
deviations and findings, one line each:

- **The renderer cannot import `quit.ts`**: it imports `nudge.ts` (which reaches `tasks.ts`,
  `node:path`). What main and the renderer share went to `src/core/orchestration/quit-view.ts`
  (the line states and their keys, `QUIT_NAMES_MAX`, the card's variants, `waitedParts`), which
  `quit.ts` re-exports. For the same reason `QuitRun.posted` takes `delivered: boolean`, not a
  `WakeOutcome`, and the margin on the consultant's expiry (`CACHE_MARGIN_S`) is added in main.
- **`CacheNudger` had no public mark setter** (§6 says "its existing setter"): `markStretch` was
  added, one line, nothing else in the cache line changed.
- **`platform()` named no system**: `Platform.system` (`'linux' | 'darwin'`) was added in
  `src/main/platform/types.ts`, `linux.ts` and `darwin.ts`, for `closeEndsApp`; and
  `Closing.quitNoted`, a getter, in `src/main/closing.ts`.
- **Restart now ending a preparation** is one line in `src/main/preferences.ts`
  (`cancelQuitPrep()` before `quitApp()`), which the block did not list.
- **My choice: "something warm to save" is read over the orchestrator and its children**, not the
  consultants: §3.2 reads "no watched session", but a posted consultant is watched and is warm by
  definition, so a project with nothing to prepare could then never have a consultant posted
  (§3.3 says it may).
- **My choice: Prepare is offered when some project is in** (not only "nothing to prepare"): with
  none in, nothing but consultants would be posted.
- **The settle is kept per project** (each project ready for `QUIT_SETTLE_MS`); the app is due when
  all are, which is the same moment as "every project stayed ready" and lets a ready project show
  "Finishing" only inside its own settle.
- **`promptReached` also runs when a pane turns `working`** (`onShownChange`), not only at the Stop
  record as §2 says: `pendingIds` clears earlier than the plan assumed; the gate is unchanged.
- **T21, the second window**: a window opened by the test holds no running session, so its close
  shows no card at all; the test checks that it closes with no quit card and the app runs on.
  Today's two-button card on a non-last window is covered by T1/T2 and the unchanged code path.
- **The R10 and D3 snapshots** (`tests/core/r10/mcp-tools-list.json`, `tests/core/control/d3/*`,
  `tests/core/r10/plugin/*`) were updated for `quit_ready` and the skill's files: additions only,
  plus `workers.md`'s moved section.
- **The e2e stand-in** gained `QUITREADY` and `FAKE_CLAUDE_PROMPT_TURN` (a session started with
  that prompt takes its first turn by itself four seconds later); the gate was seen to hold the
  quit with the variable pointing at a prompt never given.
- **Block 4's `README.md`, `docs/NOT_BUILT_YET.md` and the site's "Close a window"** were not
  written, at `set`'s answer: those files belong to other work in the tree. Their exact text, EN and
  ES, is in `prompts/reports/menkar-t348-plan51-b4.md`, to go in with plan 50's PR after #83. Until
  then the exit's fifth and sixth rows are open.

**Block 4's user text (`menkar-t378`, task 378, 2026-12-22).** Written in `README.md`,
`docs/NOT_BUILT_YET.md` and the site's "Close a window", both languages: the exit's fifth and sixth
rows are closed. Against the pending text, Prepare and quit is said to be offered only while a large
session's cache is still warm, as `prepareOffered` has it.
