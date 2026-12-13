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

## Renewing another session

You renew only yourself; another session renews when you tell it to call `renew`, with a handoff
that carries its task.

- **Past yellow**, ask it to renew at its **first natural break**: the end of a step, before it
  waits on CI; never in the middle of a run or of a paid call. **Except a worker in its task's last
  step**: it finishes and goes with its task, since a renew rebuilds its context at the write price
  and pays back only after many calls.
- **Past red**, ask it to renew **as soon as possible**.
- **Never a stop for context alone**: a renew carries the task in its handoff; a stop loses the
  conversation.
- Your experts distill first if they learned something; Menkar names their skills.
- A **consultant** (loose) renews itself; past red, raise a topic for the human, don't message it.

## Your own context

You don't distill: what you know lives in the project's files (its status, decisions and topics).

- Before your context is **compacted**, write everything in flight in the project's files.
- **Renew** yourself past yellow at your next natural break, nothing under discussion with the
  human; past red, as soon as possible. Renew always with a prompt, which is your **handoff**: what
  you **owe**: who holds which lock, who waits on your answer, what you promised. A summary loses
  that first; nothing else carries it.
