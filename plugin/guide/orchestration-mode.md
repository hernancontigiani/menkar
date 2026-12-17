# Menkar's orchestration mode

This guide is written for a person using Menkar and for an agent reading it on their behalf. It
ships inside Menkar, so any session can read it from disk. An agent asked to help set the mode up
should read it whole, then ask the person the questions it raises; it should not guess their
answers.

## What it is for

Several coding agent sessions work on one project at once. Without help, the person ends up
talking to every one of them, and keeping in their own head who does what and what is waiting for
a decision. In the orchestration mode, the person talks to **one session, the orchestrator**. The
orchestrator hands the work out to the other sessions, reads their reports, and keeps for the
person the **topics** that need a decision, and a **task** for each piece of work it delegates.
Menkar shows in its sidebar what waits on the person and how far each task is, and the team.

The mode is per project. It is switched on with the **Orchestration** switch in the window's
header (beside Usage) or with the team icon of the project in the project list. Switching it off
keeps everything set in it, so switching it on again finds the team as it was. With the mode off,
Menkar is the ordinary Menkar.

## The marks

Each mark is set from a session's menu in the sidebar (right-click a row, or its `⋯`), while the
mode is on:

- **Orchestrator**: the session the person talks to. One per project; marking another one moves
  the mark.
- **Configure role…**: a free label for what a session is, such as "Fabric expert", "Reviewer" or
  "Documentation", and the skills it loads. An empty label removes it. A session with a role under
  the orchestrator is an expert; a loose one is a consultant (see "Four profiles" below). The
  skills are chosen from a list of the ones the session can load: its own repository's
  (`.claude/skills/`) and yours (`~/.claude/skills/`). Tick a skill to add it, read only, and
  switch it to **Maintainer** for the one session that updates it when it distills; a skill
  maintained by another session cannot be switched until that session lets it go. A stored skill
  no longer found is listed first, under "Not found", until you remove it. Menkar's own skills are
  not in the list: they follow from the marks. Only you set a session's skills; a change reaches a
  running session at once.
- **With you**: the person is talking with this session directly right now. The orchestrator gives
  it no work until the person clears the mark. Menkar never sets it by itself.

## The sidebar in the mode

One view, from the top. The counts and Awaiting you stay in place; the rest scrolls.

1. **Counts**: what awaits the person (open topics and PRs), tasks in progress, tasks waiting.
2. **Awaiting you** — the topics: the open ones, the one being discussed first (the current one,
   with a green dot), then those of a ★ task, then blocking ones (with a red mark), then the rest by
   number, so the top one is the one to take. The first five show, then "N more…", which a
   click unfolds. A click on a topic unfolds its context, who
   raised it and its status. The list is read only: a topic is discussed in the orchestrator's
   chat, and closed there. Everything that waits on the person is a topic, or a PR: after the
   topics, a row for each task in To review waiting on a PR's approval or merge ("PR #436 ·
   approve"), whose click shows the session that has it.
3. **Tasks**: the open tasks, ★ first: title, who has it, its steps ("3/5") and its latest note,
   with a red edge while it waits. A click shows that session; a right-click sets or removes the
   ★. Past three, "See all" opens the Board showing every card.
4. **The team**: the orchestrator with the sessions it started under it (those not running folded
   into one "earlier" row a click unfolds), the **Consultants** (every loose session with a role),
   and **Others** with their groups as in the ordinary list. Each session's row shows its current
   task and step under its name, and the ★ while that task has it. Three triangles fold, each kept
   per project: the orchestrator's, folded until opened (its row then stands for everyone under it,
   with how many and the most urgent state after its name, red while one waits at a permission
   prompt), Consultants' and Others'.
5. **"N hidden"**, which shows the hidden rows.
6. **Done today**: topics closed and tasks done since midnight, folded until opened.

**Workers run in the background.** A worker the orchestrator starts or resumes has no tab in the
strip: it runs, and its row says so. A click on its row (or its task, its card, a notification)
shows it in the **peek tab**, the last one, in italics; clicking another worker replaces it there.
The pin on the peek tab, a double-click on it, a double-click on the row or the row menu's Open
make it an ordinary tab, kept in the strip. Closing a worker's tab sends it back to the background,
still running; only Stop, parking, its task closing, removing it, closing its window or quitting
end it. A worker's name is **bold with a pin** while it has an ordinary tab, regular in the
background, italic in the peek. A worker in the background waiting at a permission prompt shows a
red pill with its name at the right of the tab strip; a click opens it in the peek. Experts,
consultants and sessions with you keep ordinary tabs.

**The Board**, a panel under the header opened and closed with the **Board** button beside the
Orchestration switch, shows every topic and task in columns: **Awaiting you** (the topics), Queued, In progress, Waiting,
To review, Done (today's; older ones folded under "Done before"). It opens two cards high; the
person drags its lower edge, or picks "Show all" or "Default size", and it reopens as they left it.
A card's click shows its session, as a task's does.

## Topics

A topic is something the person must decide or know. Agents keep them with Menkar's tools, which
every session Menkar starts has:

- `topic_add`: a title, a context written so the person can decide from it, and whether work is
  blocked on it. Menkar records who raised it and gives it the next number of the project; numbers
  are never reused.
- `topic_update`: changes its title, context, whether it blocks, or its status (open or
  discussing). The topic being discussed is the current one: the orchestrator sets it when it takes
  the topic up, and on closing it sets the next.
- `topic_close`: closes it with the decision taken. A closed topic keeps its decision, so "what did
  we decide on topic 7?" has an answer.
- `topic_list`: the open topics in the order the sidebar shows them; with `all`, the closed ones
  too, with their decisions.

The orchestrator usually keeps the topics. Any session of the project may add one, and may name
the task it belongs to (`topic_add`'s task), so the topics of a ★ task come first.

## Tasks

A task is a piece of work the orchestrator delegated, so the person can see how far it is:

- `task_add`: the orchestrator creates it when it hands the work out, with a title and the session
  that does it, or with no session yet, and names its number in the handoff. It starts **queued**.
- `task_steps`: the session splits it into 3 to 7 short steps; it goes **in progress** at step 1.
- `task_progress`: the session reports each advance, the step it is at and a one-line note; with
  what it waits on (a topic, a session) it is **waiting**.
- `task_review`: the session says it is done; it is **to review**. It says whom the task waits on
  there: the orchestrator (the default), the person, or a pull request's approval or merge, with a
  note such as the PR's number. The card shows it ("waiting on PR approval #436"); the
  orchestrator changes it after its own review, with the same tool.
- `task_close`: only the orchestrator, after reviewing it, closes it as **done** or **dropped**, so
  "done" always means reviewed. A review that is the person's (a change to try) reaches them as a
  topic.
- `task_list`: the open tasks, ★ first; with `all`, the closed ones too.
- `task_star`: only the orchestrator, when the person asks for it, sets or removes a task's ★.

**The ★ belongs to a task**, not to a session: the person sets it from the task's right-click (in
the sidebar or the Board), or the orchestrator (`task_star`) when the person asks. A ★ task's topics come
first, and when several sessions finish at once the orchestrator hears first of those on ★ tasks.
Consultants get a task for a request that needs more than a short answer (a research, a probe, a
review); a short question needs none. A task that waits on something outside is set waiting on
its kind — build, ci, release, pr-approval, pr-merge or other — with the detail in its note.

## A worker per task

- **Each task gets a new worker**: the orchestrator creates the task, then starts its worker with
  `start_session` and the task's number. Menkar names it after the project and the task
  ("menkar-t42") and gives it the task. Names are unique across the computer, so two projects'
  workers never collide.
- **Parked**: when a task will wait long (a pull request under review), the orchestrator parks its
  worker with `park_session`: a task waiting on something, or one in To review waiting on a PR's
  approval or merge. Once its turn is over, Menkar hangs it up and keeps its
  conversation. The sidebar shows parked workers apart, in a folded "Parked · N" row under the
  orchestrator, each with what its task waits on. When the wait ends (tell the orchestrator what
  came back), it resumes the same worker with `resume_session`, with its whole context.
- **In another repository**: the orchestrator can start a worker in any of the project's folders —
  every folder its sessions work in, and the ones you add under "Folders" in the project's
  orchestration settings (the gear beside its mode icon). A plan that touches several
  repositories becomes one task per session, each in its folder. The orchestrator reads them, and
  each running session's folder, in `list_sessions` (with `all: true`, the stopped ones' too).
- **When a task closes**, its worker is hung up and its row is hidden from the sidebar. Once it
  is reviewed, the orchestrator moves the worker's files (its screenshots, logs and folders) from
  the project's files folder to the system's trash with `trash_files`: only files and folders of
  that folder, by name, a folder whole, and the trash gives one back.
- **Workers at once**: a number per project, empty for any number. Set it in the first-time card,
  later in the project's orchestration settings (the gear beside the project's mode icon in the
  project menu, while the mode is on), or ask the orchestrator, which then uses `set_workers_cap`. At the limit the
  orchestrator leaves the next task queued until a worker finishes. Experts, consultants and
  parked workers don't count. Closing a worker's tab does not free a place: it still runs, in the
  background.
- A session under the orchestrator with no role is a worker, whoever started it: it counts, may
  be parked, and is hidden when its task closes. Experts (a role) and consultants never are, so
  the sessions handed in at setup are each made an expert or kept as a worker with the person.
- **An expert may hold several tasks**, one in progress at a time: the orchestrator gives it
  another only while the current one waits on something outside, and never a third. For parallel
  work in its area, the orchestrator starts a worker that reads the expert's skill without
  changing it; only the expert, its maintainer, keeps it up to date. A session that learns
  something for a skill it does not maintain writes it in the skill's `lessons/` folder, a file of
  its own; the maintainer reads them when it distills, and with no maintainer the orchestrator
  proposes a maintainer pass.

## Notifications, read-only tabs and handing sessions over

- **Who notifies**: with the mode on, the sessions under the orchestrator make no sound, toast or
  desktop notice; the orchestrator tells the person what matters, as a topic when they must act. A
  session marked "with you", the orchestrator itself and sessions not under it notify as usual.
  Any session can be muted from its row menu ("Mute"), in any mode. The dots still show every
  session's state.
- **A new topic** notifies the person, as a waiting session does, and so does a topic that becomes
  blocking. While a topic is being discussed, new ones arrive without sound.
- **A session at a permission prompt**: when a session under the orchestrator, not "with you",
  waits at a permission prompt and its tab is not in view, Menkar raises a blocking topic for it,
  "‹name› is waiting at a permission prompt", and closes it once the prompt is answered. Its Show
  opens that session's tab, where you answer it. It does not stay in Done today.
- **The orchestrator's inbox**: Menkar posts to the orchestrator's chat only when a task is set to
  review, when a session asks it something and when you double-click a topic to discuss it.
  Everything else — a turn ended without a report, a permission prompt, taking control, away or
  back — waits in its inbox and reaches it with its next prompt, yours included, without a line on
  your screen.
- **Read-only tabs**: the tab of a session under the orchestrator takes no keys or pastes, under a
  yellow banner with "Take control". Taking control marks it "with you" (a blue banner, with "Back
  to reporting to the orchestrator"); the orchestrator is told both times. A worker taken control
  of in the peek keeps its tab, as an ordinary one. While the session waits at a
  permission prompt, its tab takes keys.
- **Handing a session over**: "Report to the orchestrator" in its row menu (and "Stop reporting to
  the orchestrator"), the first-time card's list of sessions the orchestrator manages, or
  `adopt_session`, which the orchestrator calls only when the person asks for it. Nothing
  restarts; only who is woken changes.

## Away or here

When you step out (a meeting, a couple of hours), set yourself **away**: with the chip at the
sidebar's foot, "● Here · Set me away…", or with `Ctrl+B a`. The chip shows only while some
project has the mode on, and the state is the whole app's, not a project's. While away, a thin amber banner sits under the header of every window, "Away since
‹time›", with "I'm back". Quitting forgets it: Menkar always opens with you here.

- **It concerns the orchestrators only.** Each one hears "The human is away" with its next prompt,
  or when it reads its inbox: it
  writes each event to a topic or the status file instead of a chat summary, goes on with what
  does not depend on you, and a new blocking topic waits for your return. A topic raised meanwhile
  makes no sound, toast or desktop notice and is not replayed: it waits in Topics. The sessions'
  own desktop notifications are not silenced.
- **Coming back**: "I'm back" on the banner or on the chip, or `Ctrl+B a`. The orchestrators hear
  "The human is back" with your next message, or when they read their inbox, and answer first
  with a short preliminary
  summary (how many things happened, which await a decision); then you go through them one by
  one or read the full summary.
- **Writing to an orchestrator while away** (from Remote Control, say) does not clear it by
  itself: the orchestrator asks whether you are back, and only on an explicit yes clears it with
  `human_back`.
- **Using Menkar while away** does not clear it either: a minute after you left, a key, click or
  scroll turns the banner of every window into "You're using Menkar — are you back?", with "Not
  yet" and "I'm back". Not yet, or 10 minutes without touching Menkar, puts the question away
  until you come back after 10 quiet minutes.
- **Telling an orchestrator you are leaving** (from Remote Control, say) lets it set you away with
  `human_away`, as the chip does; it does so only when you say so explicitly, and the other
  orchestrators hear "The human is away".
- **Its cache, as you leave**: an orchestrator whose context is past the floor and whose prompt
  cache is still warm is asked at once, instead of the inbox line, to renew or answer "stay" (the
  cache line, below): your absence is when renewing costs least.

## The cache line

An idle session's prompt cache expires about an hour after its last reply; its next turn then
writes its whole context again, which costs far more than a fresh session for a large one. So,
about ten minutes before the cache expires, Menkar asks an idle session over the floor (Settings ›
Context, "Warn idle sessions before their cache expires, from (K tokens)", 150 by default, 0 for
never; `list_sessions` gives it as nudge_floor) to renew now with a handoff, or answer "stay", in
a post starting "[Menkar] Cache:". Once per idle stretch; never to a working, blocked or "with you"
session, never once the cache may be gone, never with the mode off.

- **Who**: the orchestrator and consultants only while you are away (they are the sessions you
  type into); experts; workers whose task waits on CI, a PR, a topic or another session; while you
  are here, not the sessions of a topic you are discussing.
- **How they renew**: a child, with its task in the handoff (its parent agreed to this); a session
  that maintains a skill distills first. A "stay" is not its report: `last_reply` still gives the
  report, and its parent is not woken.
- **The orchestrator decides first**: when a child reports a long wait past the floor, the
  orchestrator decides then whether it renews; the cache line is the safety net.

## Who may start sessions

With the mode on and an orchestrator marked, **only the orchestrator** starts sessions with
`start_session`. Another session that tries is refused and told to ask the orchestrator to
delegate the work. A session may always use its own subagents for research or review. With the
mode off, or with no orchestrator marked, any session Menkar started may start others, as usual.

`list_sessions` tells an agent, for each session of the project, its role, whether it is the
orchestrator, whether its current task has the ★ and whether it is with the person, and whether
the mode is on, and the cache line's floor (nudge_floor). It lists the running sessions; `all:
true` adds the stopped ones, and `hidden: true` the hidden ones too.

## Skills to load

Menkar ships skills every session it starts can load. In a project with the mode on, Menkar names
each session's skills in its team instructions (the "Your team in Menkar" section it gives every
session, with who it is, its role and its parent), from the marks and the skills set with
"Configure role…", so a session loads them after a renew or a compaction without being told:

- `menkar:orchestrator`: the orchestrator loads it when it starts, and again after a renew or a
  compaction.
- `menkar:worker`: a session handed a task by the orchestrator loads it.
- `menkar:specialize`: a session that should become the expert of an area loads it to write down
  its role and its boundaries.
- `menkar:distill`: a long-lived expert loads it when a task closes, to keep what it learned.
- `menkar:maintain`: a fresh session started for one skill, holding its maintainer mark, loads it
  to fold the lessons other sessions left in the skill's `lessons/` folder into the skill.

## Four profiles

- **The orchestrator**: the session the person talks to. It hands out work, follows it, and keeps
  the topics.
- **An expert**: a worker **under the orchestrator** that always implements one part of the
  system, with a skill of its own (for example the session that always runs releases). The
  orchestrator hands it the work of its part; the person rarely talks to it, and takes control of
  its tab when they do.
- **A generalist worker**: under the orchestrator, in its repository, implementing whatever it is
  handed. Usually started for a task and renewed or closed after it.
- **A consultant**: **always loose**, never under the orchestrator. It knows an area (often
  another repository) and answers anyone who asks — the person, the orchestrator, a worker — but
  does not execute for the orchestrator. Its tab is always writable.

Menkar needs no extra mark for this: a session with a role under the orchestrator is an expert,
one with a role that is loose is a consultant, and one with no role under the orchestrator is a
generalist.

Besides the four, a **topic session**: one the orchestrator starts with `start_session` and a
topic's number, to work through that topic with the person. It is under the orchestrator but no
worker: it does not count toward the workers at once, a task's close does not hide it, and it keeps
an ordinary tab. Its row shows "Item N" and the topic's title under its name. The orchestrator
parks it with `park_session` once the topic is settled (closing the topic reminds it while the
session still runs), and Menkar's cache line tells the orchestrator when such a session sits idle
with a large context near its cache's expiry. `list_sessions` gives its `topic`.

## Three shapes of an orchestration

What changes between projects is how much the orchestrator itself knows, and so how much the
experts and consultants beside it carry.

1. **The orchestrator knows everything.** A small team: the person talks only to the orchestrator;
   it designs the work, hands it to generalist workers and reviews what comes back.
2. **The orchestrator manages, with expertise, beside a few experts.** Generalist workers are
   started for a task and go when it ends; one or two experts stay for the parts they always
   implement. The orchestrator decides who takes the work and when, by priority, and which
   sessions may work at the same time, by the files and resources they touch.
3. **The orchestrator manages, without the expertise, beside experts and consultants.** It starts
   the workers and orders the work, but sends a worker's question about an area to the consultant
   who owns it. With no consultant for an area, it asks the person, until the same kind of question
   has come often enough that one is created for it.

## Working with consultants and experts

- **A consultant knows; workers execute.** For work in a consultant's area, the orchestrator asks
  the consultant for the key points and traps (or a plan), starts a worker for it, and tells the
  worker to ask that consultant about the area. When the worker reports, the orchestrator may ask
  the consultant to review the result. Several workers can then work in one area at once, while
  the consultant stays free to think with the person.
- **An expert executes its part.** Hand a session to the orchestrator ("Report to the orchestrator")
  to make it an expert of its part: the orchestrator then drives it (a release, say) and is woken
  when it finishes, so the person need not watch both.
- **Workers can run on a smaller model** when a consultant answers their questions and reviews
  their work. Which model is the project's choice: write it in the project's own instructions or
  memory (below); the orchestrator never guesses one.
- **How a consultant or an expert stays current.** Its skill holds ways of working and points to
  the project's docs by file and section, never the facts themselves, and a worker that changes a
  feature updates its doc in the same change: the skill follows without being touched. A
  consultant reviews the workers' results in its area, so it sees what changed; a session back
  after a gap first hears from the orchestrator what changed since its last task; and when what
  changed alters how it works, not only a fact, it runs `menkar:distill` to update its skill.

## What a project writes down for its orchestrator

`menkar:orchestrator` is written for any project. What is particular to one project goes in that
project's own instructions (its `CLAUDE.md`, or the docs it points to) or in the agent's memory for
that project, where the orchestrator reads it when it starts. The instructions are shared with
everyone who works on the repository; the memory is the person's own, on their machine. Rules of
the team (working trees, commits, the environment) go in the instructions; how this person
orchestrates (which experts, which model for workers) may go in the memory when others working on
the repository do not orchestrate:

- whether sessions share one working tree or use worktrees, and who commits and pushes;
- where the project keeps its decisions, and where the orchestrator keeps its own status file
  (the locks it granted, its queues, what it owes): versioned in the repository, which the
  orchestrator proposes since it survives a change of computer; if the human declines, in the
  project's private folder, `$MENKAR_PRIVATE`; never in Menkar's files folder, which the human
  cleans by hand;
- the experts and consultants and their areas, if their own skills and roles do not say it;
- the model generalist workers run on;
- how the project's environment is started, seeded and migrated, if workers verify against it.
- how a worker verifies a change before reporting: which checks it runs locally (the whole suite,
  or only the tests related to the change), and whether it waits for a hosted CI to pass and
  addresses an automated review's comments.

A few lines are usually enough. A project needs a role file or a skill of its own for its
orchestrator only when that list grows into a method of its own (how plans are written, executed
and closed, for example).

## Setting it up

The first time the mode is switched on in a project, Menkar asks who orchestrates: one of the
project's sessions, or a new session it starts, which is told to load `menkar:orchestrator` and
that the orchestration is new. In the card's list of sessions the orchestrator manages, leave
unchecked the consultants and any session still in the middle of something with you: a checked
one comes under the orchestrator and its tab turns read only.

A Cursor orchestrator, the first time, asks to run a few shell commands (`find`, `head`, `echo`,
`wc`) while it reads its skill and this guide; answer them and it goes on.

An orchestrator that finds nothing configured yet (no session under it, no role, no task) reads
this guide and walks you through the rest, as if you did not know the mode: what each session is,
which ones to hand it, the project's rules to write down. You don't need to know this guide to
start. When it cannot answer something from the guide, it says what was missing.

From then on:

1. Talk to the orchestrator. Let it start the workers and create the tasks.
2. Read the sidebar; answer a topic in the orchestrator's chat (a double-click on it tells the
   orchestrator).
3. To talk to a session under the orchestrator, press "Take control" on its banner, and "Back to
   reporting to the orchestrator" when you are done; ask it to tell the orchestrator what came
   out of it.
