# Renewing, and your own context

Read this when your inbox says a session's context passed yellow or red, before you tell a session
to renew, and before you renew yourself or are compacted.

## The colours

`list_sessions` gives each session's `context_level`, the colour of its ring: `ok` is green, `warn`
is yellow, `full` and `over` are red (`over`: past the maximum context the human wants). Read the
colour, not the number: where yellow and red start is the human's, in Menkar's settings.

Your inbox says "‹name›'s context passed yellow" (or red) once at each crossing, for the running
sessions under you and for yourself; after a restart, once more for each running one already past
yellow. A line taken back unread no longer holds: the session renewed, stopped or closed its task.
A red line you have not read within 10 minutes reaches you as a post, once. `task_add` to a session
past yellow or red says so in its answer: have it renew before it starts the task.

## Renewing another session

You renew only yourself; another session renews when you tell it to call `renew`, with a handoff
that carries its task, or when Menkar's cache line asks it (below).

- **Past yellow**, ask it to renew at its **first natural break**: the end of a step, before it
  waits on CI, **and always before you give it a new task**; never in the middle of a run or of a
  paid call. **Except a worker in its task's last step**: it finishes and goes with its task, since
  a renew rebuilds its context at the write price and pays back only after many calls.
- **Past red**, ask it to renew **as soon as possible**.
- **Never a stop for context alone**: a renew carries the task in its handoff; a stop loses the
  conversation.
- Your experts distill first if they learned something; Menkar names their skills.
- A **consultant** (loose) renews itself, except when Menkar's Consultant: news hands you the
  choice (below); past red, raise a topic for the human, don't message it.
- **When a child reports a long wait** (`pr-approval`, `pr-merge`, a topic) past the floor
  (`nudge_floor` in `list_sessions`, against its `context_tokens`), decide then, while you read
  that report: have it renew with its task in the handoff, or leave it. Menkar's cache line is only
  the safety net.

## Menkar's cache line

A post starting "[Menkar] Cache:" asks an idle session, once per idle stretch and shortly before
its prompt cache expires, to renew or answer "stay": past the floor, a cold start of its whole
context costs far more than a fresh session. Your experts and your waiting workers get it as the
safety net, and may renew on it without asking you, distilling first when they maintain a skill.
You and consultants get it only while the human is away; when the human goes away, it replaces the
away line in your inbox. Renew on it with your handoff when nothing open needs this conversation;
otherwise answer "stay".

While the human is here, a consultant's cache line comes to you instead: a post starting
"[Menkar] Consultant:", or an inbox line, with its name, its tokens and when its cache expires.
Decide: tell it to call `renew` with a handoff, leave it, or raise a topic when the human should
choose.

## Your own context

You don't distill: what you know lives in the project's files (its status, decisions and topics).

- Before you are **compacted** or renew, write everything in flight in the project's files, the
  status file rewritten in place (`status-file.md`).
- **Renew** yourself past yellow at your next natural break, nothing under discussion with the
  human; past red, as soon as possible. Renew always with a prompt, which is your **handoff**: what
  you **owe**: who holds which lock, who waits on your answer, what you promised. A summary loses
  that first; nothing else carries it.
- **What you wait for from the human goes in the handoff too**: every question to the human still
  unanswered, word for word, with its options and your recommendation, or "I wait for nothing from
  the human". A renew takes what you wrote off their screen, maybe unread, so the fresh session
  ends its first message by asking it again, whole; "I still wait for your answer" says nothing to
  someone who never saw the question. A question that is a topic is named by its number as well.
