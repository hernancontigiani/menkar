# Plan 52 — Prepare one project to close

> **Status:** written 2026-12-21 by `menkar-t376` (task 376). **Executable**: the human answered §6 on
> 2026-12-22 (all as recommended, except D7, where they chose a new option, d; `set` amended the plan
> for it). Designed from decision 1.270 (the human, 2026-12-21, topic 164), which extends 1.256 and
> 1.258. Checked against `main` at 3d89626.
>
> **Exit, when executed.** Each part moves to its file in the block that builds it.
>
> | Part | Goes to | Block |
> |---|---|---|
> | The rules of a one-project preparation: what it shares with the quit's, when it ends, what a quit does to it, what was rejected (§3, §3.8) | `docs/orchestration.md`, "Preparing to quit", a new part "One project alone" | 1, 3 |
> | The posts' and `quit_ready`'s words for one project | `docs/session-control.md` (`quit_ready`, "The quit posts") | 2 |
> | The row's icon, the question, the strip, the notice | `docs/window.md`, beside "The quit card" and "The strip" | 4 |
> | What the orchestrator does when only its project closes | `plugin/skills/orchestrator/quitting.md` | 2 |
> | What the user can do | `README.md`, and the site's "Close a window" (`site/src/content/docs/sessions/windows.md` and its `es/` twin) | 4 |
> | What is deferred (§4) | `docs/NOT_BUILT_YET.md` | 4 |
> | The answers to §6 | `plans/00-STATUS.md`, 1.270's row, by `set` before Block 1 | — |
> | The rest | `git log` | — |
>
> It replaces no plan. No recorded decision is reversed: in 1.258's documents, sentences saying a
> preparation always ends in a quit are rewritten, and the old lines go verbatim to
> `docs/history/orchestration.md`, `docs/history/session-control.md` and
> `docs/history/window.md` in the same change.

---

## 1. Goal

The human ends the day's work on one project and goes on with another. From the Projects dropdown
they ask Menkar to prepare that project: its orchestrator gets its sessions ready while their caches
are warm, exactly as for a quit, and Menkar tells the human when it is done, having stopped the
project's workers. The human then closes the tabs that are left. Menkar keeps running.

**The guiding choice: reuse the quit's rules whole.** Who is posted, when a tab is settled, what
"ready" means and what each line says do not change. Three things do: the scope (one project), the
words the agents read (Menkar is not quitting), and the ending (stop the workers and tell, instead of
quit).

## 2. What already exists (verified on 3d89626)

- **The rules**, `src/core/orchestration/quit.ts`: `classifyProject`, `preparationPosts`,
  `watchedTabs`, `tabSettled`, `projectState`, and `QuitRun`, which already works on a
  list of projects: a list of one needs no change to the gate.
- **The preparation in main**, `src/main/quit-prep.ts`, class `QuitPrep`: everything it touches comes
  through `QuitPrepDeps`. It holds one run. Its `ended` set (panes that ended a turn since they
  started) is filled the whole time the app runs, not only during a run, so **an instance made when
  a preparation starts would miss earlier turn ends**.
- **The wiring**, `src/main/workspace.ts`: `const quitPrep = new QuitPrep(…)` (:3829), `quitChanged`
  (:3869), `endingCard` (:4231), `quitNow` (:4258), `cancelQuitPrep` (:4264, called by Restart
  now, `src/main/preferences.ts:104`), the actions `prepareQuit` and `cancelPrepare` (:5361–5371),
  `quit_ready`'s call (:2157).
- **The renewed session's heading**: `renewPrompt` (`workspace.ts:2831`) heads **every** renew in
  the app while `quitPrep.running`; it does not look at the project.
- **The dropdown row**, `openProjectPopover` (`src/renderer/app.ts:1998`): the check, the name, the
  blocked count, the session count, Rename, Delete, then `teamButton` on every project and
  `settingsButton` on one in the mode (`src/renderer/orchestration.ts`). **So 1.270's "third icon"
  is the row's fifth** in a project in the mode.
- **Icons** are drawn in `PATHS` (`src/renderer/dom.ts:22`). **None means stop or exit**; a
  session's Stop (`row.stop`) is a menu line with no icon.
- **A notice about a project** exists for topics: `notifyTopic` (`src/main/agentstate.ts:145`) gives a
  toast when a focused window shows the project (`focusedShowing`, `workspace.ts:2680`), a desktop
  notification otherwise, under the human's two notification settings.
- **Own posts** are recognised by the `"[Menkar] Quit:"` prefix (`src/core/sessions/lastreply.ts:70`),
  and the orchestrator skill's index points that prefix at `quitting.md` (`SKILL.md:22`).
- **Closing a worker's tab does not stop it** (decision 1.176): `closeOrHide` (`workspace.ts:1630`)
  sends it to the background, where it keeps running with no tab. **"The human closes the project's
  tabs" therefore leaves its workers running** until Stop on each row, or until their window closes.
  So Menkar stops them itself when the project is ready (D7, §3.3).
- **The bytes the agents get are guarded**: `tests/core/r10/` and `tests/core/control/d3/` hold
  `quit_ready`'s description and the skill's files (`docs/toolchain.md`, "R10").
- **The dropdown is a site capture**: `project-dropdown` (`e2e/captures/registry.ts:37`).

## 3. The design

### 3.1 Starting it

The icon is in the row of a project **in the mode with at least one session running**, that is, one
of its members in the window state's `running` (which covers every window). It is absent otherwise.

| When pressed | What happens |
|---|---|
| Nothing is being prepared | The popover closes and the question opens (D3): "Prepare App to close?", Cancel, **Prepare** (the default) |
| Its orchestrator has no running pane | The icon is shown disabled, "Its orchestrator is not running" (D8) |
| This project is already being prepared, or ready | The project is shown, where its strip is; nothing starts twice |
| Menkar is preparing to quit | The icon is shown disabled, "Menkar is preparing to quit" |

Main checks all of it again in the action, since the popover does not redraw while open.

A project with nothing warm over the floor is class `nothing`, as at a quit (1.258, D11): its
orchestrator is not posted, and once its watched sessions are quiet the human is told it is ready.

### 3.2 One preparation per project

Each project being prepared has its own `QuitPrep`, in a `Map` by project id in
`workspace.ts`, made with the same deps except:

- `projects` and `running` give that project alone;
- a new `scope`: `'app'` or `'project'`, which chooses the words (§3.4) and the ending;
- `told()`, called once when the run is first due, in place of `unsaved` and `quit`: main stops the
  project's workers (§3.3), then gives the notice.

So two projects can be prepared at once, each independent (D6). The `ended` set leaves the class:
main owns one set for every pane, and each instance reads it through a dep, `endedTurn(pane)`.

### 3.3 When it ends

A one-project run **goes on after it is ready**, so what it shows stays true: a session put back to
work turns the line back to "‹name› is working", then to ready again. The human is told only the
first time.

**When it is first ready, Menkar stops the project's workers** (D7), as Stop does (`stopPane`), before
the notice. A quit ends every process because the app exits; here nothing else would end them, since
closing a worker's tab only hides it. Which ones: `backgroundable`, the rule that says whose tab
hides, so a worker "with you" is left, and so are the orchestrator, experts, consultants and topic
sessions, whose tabs the human closes. A worker's pinned or peek tab goes with it. Their transcripts
stay, they are not marked parked, and the orchestrator resumes them with `resume_session`. It happens
once per run: a worker resumed after ready is not stopped again. It happens also for a project with
nothing to prepare. Stopping them wakes nobody: the orchestrator has ended its turn.

| What happens | The run |
|---|---|
| Cancel, before ready | Ends; the orchestrator, if it was reached, gets the cancel post |
| Dismiss, once ready or when it cannot be prepared | Ends; nothing is posted |
| No session of the project has a pane or is starting | Ends in silence: the human closed it |
| The orchestrator's pane is gone before ready, and it is not starting | Stays, "Orchestrator not running", with Dismiss: it could never call `quit_ready` |
| The mode is turned off, or the mark moves to a session in another tab | Stays, "Not prepared", with Dismiss (`leaveIfGone`, unchanged) |
| The project is deleted | Ends in silence |
| Prepare and quit | Ends in silence, and the quit's preparation starts over every project (D5) |
| Quit now, or a close that quits | Ends in silence, as the quit's does |
| Restart now | Ends as Cancel does, as the quit's does today |

There is no time limit (1.258, D5), and nothing is saved: a run does not outlive the app.

**Why a quit takes over instead of joining**: its post says something else ("Menkar is quitting"),
and it needs its own `quit_ready`. A project already prepared has nothing warm over the floor left,
so it is class `nothing` and is not posted again. One halfway is posted again: one warm read.
Opening the quit card and pressing Cancel changes nothing.

### 3.4 What the agents are told

The prefix stays `Quit:` (D2). In English, as every post:

- **To the orchestrator**: "Quit: the human wants to close this project for now; Menkar itself keeps
  running. Get this project's sessions ready as your orchestrator skill's quitting.md says, in "When
  only this project closes", then call quit_ready, and renew yourself if your context is over the
  floor with your cache warm. Menkar then tells the human, who closes the tabs."
- **To an eligible consultant**: today's text, with "the human wants to close this project for now"
  for "the human wants to quit Menkar", and a handoff "that says the project is closing" for "that
  says Menkar is quitting".
- **Cancel**: "Quit: cancelled; the human is going on with this project. Sessions already renewed
  stay renewed: tell them to go on."
- **The heading of a session renewed meanwhile** (1.262): "[Menkar] Quit: the human is closing this
  project for now, and this session was renewed while it is prepared. Read the handoff below, if
  there is one, then end your turn. Do nothing more, whatever the handoff says, until you are told
  to go on: by the human, by your orchestrator once the human writes again, or by Menkar saying it
  was cancelled." Only for a session **of that project**, and only until the project is first
  ready: a renew after that is ordinary work.

**`quit_ready`** keeps its name and takes no argument: Menkar knows what it is preparing.

| When | Its answer |
|---|---|
| The project is being prepared alone, ready or not | "Noted. Menkar tells the human once this project's sessions have ended their turns and finished their renews and starts, and stops your workers then. Renew now if quitting.md says so, then end your turn." |
| Menkar is preparing to quit | Today's |
| Neither | "Menkar is not preparing to quit or to close this project: that ended, or the human cancelled it. If they cancelled, tell the sessions you renewed to go on." |
| Not the orchestrator | "Only the orchestrator says its project is ready." |

Its description says both cases: it tells Menkar the project's sessions are ready, for a quit or
for closing the project.

**The skill** gets one section at the end of `quitting.md`, and "or to close this project" in
`SKILL.md`'s index line:

> ## When only this project closes
>
> The post says the human is closing this project and Menkar keeps running. Do the same passes, with
> four differences. The handoff you ask for says "This project is closing for now", not "Menkar is
> quitting". Where a step says "after the restart", read "when the human writes again". And
> Menkar does not quit: once every session has ended its turn it stops your workers itself, keeping
> their conversations, and tells the human, who closes the other tabs, maybe hours later. Don't park
> or stop them yourself. Until the human writes again, start nothing and wake nobody; then bring
> back with `resume_session` each worker whose task goes on.

### 3.5 What the human sees

- **The icon's colour** in the dropdown: the row's usual one, amber while preparing, green once
  ready; its tooltip says which ("Prepare to close", "Preparing to close", "Ready to close").
- **The strip**, the quit's own element, **only in the window that shows the project** (D4): "Preparing
  App to close", the project's one state in today's words (`QUIT_LINE_KEYS`), and **Cancel**. Once
  ready: "App is ready to close", "Close its tabs when you want.", and **Dismiss**. A state that can
  never become ready (`notPrepared`, `notRunning`, `unreachable`) also has Dismiss. It never shares the
  window with the quit's strip, since a quit's preparation ends every one-project run.
- **One optional line under it**: "Still working: ‹names›" for sessions of the project outside the
  watch (with the human, or of nobody), which closing would cut. `menkar-t376-ready.png` still shows a
  second line naming workers in the background: it is not built (D7).
- **The notice when ready**, once, by the path topics use: a toast if a focused window shows the
  project, else a desktop notification, "App is ready to close". Pressing either shows the project.
  It follows the two notification settings; with them off, the strip and the icon still say it. It
  leaves the tray when the run ends.

Mock-ups, on the real app with stand-in sessions, in `$MENKAR_FILES`: `menkar-t376-icons.png` (the
three icons), `menkar-t376-confirm.png`, `menkar-t376-preparing.png`, `menkar-t376-ready.png`, and
`menkar-t376-row-today.png`.

### 3.6 The edges

- **Midnight and the clock**: the run only measures elapsed time, and `QuitRun` already re-bases when
  the clock goes back.
- **The project moves to another window**: the strip follows it, being drawn from "the project this
  window shows".
- **Unsaved file edits**: closing a file tab already asks. The preparation asks nothing.
- **Agents**: posts go through `wakeTarget`, so Claude Code, Codex, OpenCode and Cursor behave as at
  a quit. Nothing new is read from or written to an agent's files.

### 3.7 The decisions the code must hold, with their tests

Each test is written before its code and seen to fail once.

| # | The decision | The test |
|---|---|---|
| T1 | A one-project preparation posts only that project's sessions | `quit-prep.test.ts`: two projects, both with something to save; prepare `p1`; only `p1`'s orchestrator and consultant are posted, with the texts of §3.4 |
| T2 | Ready tells the human once and never quits | same: `quit_ready`, a turn end, the settle; `told` is called once and `quit` never; a worker works and settles again: still once, and the line went working, then ready |
| T3 | Two projects are prepared independently | same: ready in `p1` leaves `p2` waiting; Cancel in `p2` posts only its orchestrator |
| T4 | A turn end from before the preparation counts | same: the pane ended a turn before the start and its first prompt still shows pending; the project becomes ready |
| T5 | Dismiss posts nothing, Cancel posts the orchestrator reached | same |
| T6 | The run ends when nothing of the project runs, and says so when only its orchestrator is gone; a renew's gap ends neither | same: no pane and not starting; no pane but starting |
| T7 | A quit's preparation ends every one-project run without a cancel post | same, on the function that starts it |
| T8 | `quit_ready` answers by what is being prepared | `quit.test.ts`: §3.4's table, a row each |
| T9 | Only the prepared project's renews are headed, and only until ready | `quit.test.ts`, on the function that picks the heading: this project, another project, after ready, and a quit (every project) |
| T10 | Every one-project text starts with the marker, and none says Menkar is quitting | `quit.test.ts`; `lastreply.test.ts` gains the new post as an own post |
| T11 | `quitting.md` has the section the post names | `plugin.test.ts`: the heading in the post's text is a heading of the file |
| T12 | The icon is there only for a project in the mode with a session running | `e2e/prepare-project.spec.ts`: App has it; Docs (in the mode, nothing running) and Notes (not in the mode) do not |
| T13 | From the icon to ready, with nothing closed | same: the question, the post, the strip, `QUITREADY`, "App is ready to close"; the app and the tabs of the sessions that are not workers are still there five seconds later |
| T15 | The first ready stops the project's workers, and only them, once, before the notice, and wakes nobody | `quit-prep.test.ts`, on the order and the once; a pure test of who is stopped (a worker; not the orchestrator, an expert, a consultant, a topic session, one "with you", nor another project's worker); `e2e/prepare-project.spec.ts`: a background worker's process is gone, its transcript is there, and the orchestrator got no post |
| T14 | The strip is only in the window showing the project | same: another project shown, no strip; back, the strip |

### 3.8 Rejected, and why

- **One `QuitPrep` holding several runs**: every method would take a project, and the quit's own path,
  which works today, would be rewritten for it.
- **A new tool, `close_ready`**: two tools for one act, and an orchestrator that picks the wrong one.
- **A new prefix, such as "Close:"**: the own-post rule, the skill's index and its tests would each
  need a second one, for the same procedure.
- **Stopping the watch at ready**: the strip would go on saying "ready" over a session at work.
- **Telling the human through a topic**: a topic asks for a decision, and here there is none.
- **Showing the strip in every window**, as the quit's: the human has gone on with another project.
- **The orchestrator stopping its workers itself**: `park_session` takes only a worker whose task
  waits, and the ending would rest on the orchestrator forgetting none.
- **Leaving the workers in the background**, named on the strip: the human wants the end a quit gives.
- **Already rejected in 1.270**: the closing window's card, a shortcut or the switcher, the
  orchestration settings, and Menkar closing the window or the other sessions' tabs by itself.

## 4. Out of scope

- **Preparing a project without the mode** (1.270 leaves it out).
- **Preparing when a window that is not the last closes** (1.270, not chosen).

## 5. Do not touch

- The gate, the classes and the settle: `classifyProject`, `tabSettled`, `watchedTabs`,
  `projectState`. A change needed there means the design is wrong: stop and report.
- The quit's card, its strip and its texts to the agents, other than `quit_ready`'s description and
  two refusals (§3.4). `e2e/quit-prepare.spec.ts` passes with only the refusal's text changed.
- How a tab closes (`closeOrHide`, 1.176).

## 6. The human's decisions (answered 2026-12-22)

D1–D6 and D8 as recommended. **D7: option d**, below, not the plan's first recommendation.

| # | Question | Options | Recommended |
|---|---|---|---|
| D1 | **Which icon, and where in the row** (`menkar-t376-icons.png`) | A: exit, a door with an arrow (new drawing). B: stop, a square in a circle (new drawing). C: the moon the app already has. Place: before Rename, or between Delete and the team icon | **A, before Rename.** B reads as stopping the sessions now, which is a session's Stop. C already means "you are away". Before Rename, it is not next to Delete and moves no other icon |
| D2 | **What the orchestrator is told** (§3.4) | a: the same "Quit:" prefix with its own words, and a short section in `quitting.md`. b: a new prefix and a new skill file | **a**: one procedure, kept in one place |
| D3 | **A question before starting** (`menkar-t376-confirm.png`) | a: ask, with Prepare as the default. b: start at once | **a**: the icon has no text, and a slip next to Rename would post to the sessions and spend tokens |
| D4 | **Where the human sees it** (`menkar-t376-preparing.png`, `menkar-t376-ready.png`) | a: the icon's colour, a strip in the window showing the project, and one notice when ready. b: the same without the strip; Cancel would be the icon pressed again. c: the strip in every window | **a**: a session at a permission prompt has to be seen somewhere, and Cancel needs a visible place |
| D5 | **Prepare and quit while a project is being prepared** | a: the quit takes over (§3.3). b: the quit waits for that project first | **a** |
| D6 | **Two projects prepared at the same time** | a: yes, independently. b: one at a time, the other icons disabled | **a**: it costs nothing more to build, with one instance each |
| D7 | **Workers keep running in the background after their tabs are closed** (1.176; 1.270 did not have this in view) | a: the ready strip names them, and the human stops each from its row. b: the ready strip also has "Stop its sessions", which the human presses. c: closing a worker's tab stops it while its project is ready | **a**: it keeps 1.270 as decided. b is the next step if stopping them by hand is tedious. c makes one gesture do two different things. **Chosen: d**, when the project is ready Menkar stops its workers itself (§3.3), so that it ends as a quit does |
| D8 | **The mode is on and sessions run, but not the orchestrator** | a: the icon is shown disabled, with the reason. b: no icon | **a**: 1.270 shows the icon for this project, and the reason tells the human what to start |

## 7. Execution blocks

The four blocks are one pull request, in this order. No new dependency.

### Block 1 — the preparation with a scope (`src/core/`, `src/main/quit-prep.ts`)

- [x] T1–T10, and T15's part in Vitest, written and seen to fail.
- [x] `quit.ts`: `PrepScope` (`'app'`, `'project'`); the four texts and `quit_ready`'s answers take
      it; `preparationPosts` passes it on; a pure function picks a renew's heading from what is being
      prepared (T9).
- [x] `quit-prep.ts`: the `scope`, `told` and `endedTurn` deps; the ending of §3.3; `dismiss()`, which
      cancels before ready and only ends after. The quit's instance behaves as today.
- [x] `docs/orchestration.md` and its history.
- **Verification:** `npx vitest run tests/main/quit-prep.test.ts tests/core/orchestration tests/core/sessions/lastreply.test.ts`,
  then `npm run ci`. The existing quit tests pass, changed only where a refusal's text changed.

### Block 2 — what the agents read

- [x] T11 written and seen to fail.
- [x] `quitting.md`'s section, `SKILL.md`'s index line, `quit_ready`'s description
      (`src/core/control/protocol.ts:381`).
- [x] The guarded bytes refreshed: `npx vitest run -u tests/core/r10.test.ts`, and the
      `tests/core/control/d3/` lists. The diff is read: only these texts changed.
- [x] `docs/session-control.md` and its history.
- **Verification:** `npm run ci`.

### Block 3 — main's wiring (`src/main/workspace.ts`, `src/shared/`, `src/preload/`, `src/main/agentstate.ts`)

- [x] The map of preparations; `quitChanged`, turn ends and forgotten panes reach every one.
- [x] The actions `prepareProject` (checks §3.1 again) and `endProjectPrep`; `prepareQuit`, `quitNow`,
      the last window's close and Restart now end the one-project runs as §3.3 says.
- [x] `quit_ready` goes to the project's own run, else to the quit's; `renewPrompt` takes the project.
- [x] The window state's `projectPreps`: by project id, its line, whether it is ready, and the names
      still working.
- [x] The workers' stop at the first ready (§3.3, T15), before the notice.
- [x] `AGENTS.md`'s product rule on workers' tabs ("only Stop, parking, its task closing, …") gains
      "its project prepared to close"; the old line goes to its history.
- [x] The notice: `notifyTopic`'s toast-or-desktop choice becomes a function both callers use.
- [x] `docs/orchestration.md`: what a quit does to a one-project run.
- **Verification:** `npm run ci`, and `e2e/quit-prepare.spec.ts` under `xvfb-run`.

### Block 4 — the icon, the strip and the user's text (`src/renderer/`, `site/`, `README.md`)

- [x] T12–T14, and T15's part in e2e, written in `e2e/prepare-project.spec.ts`, on `quit-prepare.spec.ts`'s seed moved to
      `e2e/fixtures.ts`, and seen to fail.
- [x] The icon in `PATHS`; the row's button; the question; the strip; the strings in `en.ts` and
      `es.ts`.
- [x] `npm run captures`; each image that changed is opened and signed off (`npm run
      captures:reviewed`). `project-dropdown` is expected to change.
- [ ] (`docs/` done; `README.md` and the site **pending**, §8) `docs/window.md` and its history, `docs/NOT_BUILT_YET.md`, `README.md`, and the site's page in both
      languages. The site and `README.md` do not mention Prepare and quit yet (plan 51's text is
      pending): this paragraph goes with it or after it.
- **Verification:** `npm run ci` and `npm run ui-check`. The screenshots must show: the row with the icon in
  its three colours and beside a long project name; the question; the strip waiting, at a
  permission prompt, and ready, its workers stopped; the strip gone with another
  project shown.

## 8. Execution log

Executed on 2026-12-22 by `menkar-t377` (task 377), blocks 1–4, on `main` at 3d89626, uncommitted.

**Pending.** The paragraph for `README.md` and the site's "Close a window" in both languages: plan
51's text on Prepare and quit is not in the tree, and `set` decided (2026-12-22) that this one goes
with it or after it. Its text is in the task's report. **This plan is not deleted until it is in.**

**D7's open fact, answered.** Stopping an idle worker posts nothing to its orchestrator:
`e2e/prepare-project.spec.ts` holds the orchestrator at one post, the preparation's, five seconds after
the stop (a team post settles in two).

**Deviations.**

- `told()` is two deps, `stopWorkers()` and then `told()`: T15 asserts their order in Vitest.
- `QuitPrep.turnEnded` takes the tab alone and `forgetPane` is gone, since main owns the panes that
  ended a turn. The existing tests' fake world changed for it, not their assertions.
- The launch the two e2e specs share is in `e2e/quit-team.ts`; the seed is in `e2e/fixtures.ts`, as
  planned, with a third project, Notes, without the mode.
- `changed({ projects: true })` makes every preparation look again, the quit's too, so the mode
  turned off, a moved mark or a deleted project shows at once instead of at the next 30 s tick.
- A one-project preparation is shown before its posts are sent, not after.
- A one-project run that ends while it posts sends no more posts. **The quit's still does**: cancelled
  during its first post, it goes on to post the consultants. Left as it was (§3.2).

**Choices of the executor**, which the plan did not take: the question's body ("Its orchestrator gets
its sessions ready. Menkar then stops its workers and tells you, and you close its other tabs."; the
mock-up predates D7); the notice has the sound of a finished session, not a topic's; once ready the
button stays Dismiss when a session goes back to work; the Spanish strings.

**Checks.** `npm run ci` green at the end of each block (block 4: 3405 passed, 2 skipped);
`npm run ui-check` 503 passed, 14 skipped, none of the known flakes. The Vitest tests failed before their
code; the e2e ones failed on five defects put into the built bundle, never into the source.

**Found on the way.**

- `npx vitest run -u tests/core/r10.test.ts`, as `docs/toolchain.md` and block 2 write it, runs the
  whole suite in Vitest 5.1.2: `-u` takes the path as its value. With `-u` last it runs that file.
- `npm run captures` once took `usage-spend` in English with the report still loading. The committed
  image was put back; only `project-dropdown` changed, signed off in both languages.
