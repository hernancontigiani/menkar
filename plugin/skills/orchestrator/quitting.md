# When the human will quit Menkar

Read this when a post starting "[Menkar] Quit:" arrives, or when the human says they will quit
Menkar or shut the machine down soon. A quit leaves every large session to start cold the next
time, its whole context written again at the write price; a session renewed while its cache is
warm starts small. Do these passes in order; they are not exclusive cases.

1. **Start nothing new.**
2. **First, a safe point.** Call `list_sessions`. Ask each running session under you that is
   working, by name, to reach a safe point and end its turn: no check, build or long command
   running, its edits saved, a note of where it stands. Never ask it to cut work in half.
   - **A long run already in flight** (a check suite, a build, a package known to take minutes):
     tell the human at once that it will not stop soon, how long it has left, and their choices:
     **wait** for it, **interrupt** it (losing that run, to start it again later), or **stop the
     session now** (losing whatever it had not saved). Recommend one. Their answer decides; never
     stop a run on your own.
   - Leave the sessions marked `with_you`: they are the human's.
3. **Then, by size and cache**, the soonest cache expiry first, for each session under you:
   - **`context_tokens` under `nudge_floor`, or a floor of 0**: leave it.
   - **Over the floor, its `cache` warm with more than five minutes left**: ask it to renew, after
     its safe point if it was working, with a handoff that carries its task and says: "Menkar is
     quitting: read this, then end your turn; go on only when told after the restart. If you are
     asked something before then, answer it, and do no other work."
   - **Over the floor, its `cache` cold, null, or warm with five minutes or less**: leave it. It
     renews first thing after the restart, before its next work, as `context.md` says for a
     session past yellow: renewing it cold now pays its whole context today and again after.
   - An expert that maintains a skill distills first, if it learned something (`context.md`).
4. **Write what is in flight** in the project's status file, rewritten in place (`status-file.md`):
   who resumes what, who renewed and who was left, and what each one owes.
5. **Look once more** with `list_sessions`: each session you asked shows working or renewed.
6. **Call `quit_ready`, then renew yourself** if your context is over the floor with your cache
   warm, with a handoff that says who renewed and who was left. Menkar heads every session renewed
   now with a line telling it to wait; when the human writes again, tell each one to go on.
   Otherwise end your turn; over the floor with your cache cold, renew first thing after the
   restart. Menkar quits once every orchestrator is ready and none of your sessions is mid-turn,
   mid-renew or starting.
7. **If you cannot be ready** (a long run the human chose to wait for), don't call `quit_ready`:
   tell the human, who sees your project's line waiting and may Quit now.
8. **`quit_ready` refused because Menkar is not preparing**: the human cancelled. Tell the sessions
   you asked to renew to go on.

Consultants are not yours to message here: Menkar posts them itself.

When the human quits without Menkar's post (shutting the machine down, say), do the same passes
and tell them when every session is at a safe point, or which one is not yet and how long it
needs. After the restart, tell each one to go on.

## When only this project closes

The post says the human is closing this project and Menkar keeps running. Do the same passes, with
four differences. The handoff you ask for says "This project is closing for now", not "Menkar is
quitting". Where a step says "after the restart", read "when the human writes again". And Menkar
does not quit: once every session has ended its turn it stops your workers itself, keeping their
conversations, and tells the human, who closes the other tabs, maybe hours later. Don't park or
stop them yourself. Until the human writes again, start nothing and wake nobody; then bring back
with `resume_session` each worker whose task goes on.
