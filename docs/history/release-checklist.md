# History of `docs/release-checklist.md`

> Replaced 2026-11-09: the notifications setting was renamed ("Notify about sessions you're not
> watching").
background agents" off, no notification; with "Play a sound" off, no sound.

## (the header)

> Left on 2026-11-23: the version under check is the draft release's own file, not a local build (plan 28, block 5).
Version under check: **0.1.0**, `release/menkar_0.1.0_amd64.deb`, Ubuntu 24.04 amd64.
The build's own version, `0.1.0-<commits>.g<hash>`, is what
`dpkg-deb -f release/menkar_0.1.0_amd64.deb Version` prints; note it with the result.

## 1. Install

> Left on 2026-11-23: installed from the draft release's own files, not a local build (plan 28, block 5).
sudo apt install ./release/menkar_0.1.0_amd64.deb

## 2. First start, with the agent-tablet import

> Left on 2026-11-10: the header reorganized and the main menu removed (plan 24).
- the Usage window (⚙ → Usage, period "All") shows days from before Menkar's first start;

> Left on 2026-11-11: agent-tablet leaves Menkar; what named it is said in Menkar's own terms or dropped (decision 1.68).
## 2. First start, with the agent-tablet import
Close agent-tablet first. Start Menkar from the launcher (not from a terminal).
  /opt/Menkar/menkar` shows no `--no-sandbox`);
- your agent-tablet projects, groups and settings (theme, font, language) are there;
- the Usage window (the header's Usage button, period "All") shows days from before Menkar's first start;
- agent-tablet's own files are unchanged (it still starts and shows the same projects).

## 3. A day of work

> Left on 2026-11-11: agent-tablet leaves Menkar; what named it is said in Menkar's own terms or dropped (decision 1.68).
Use Menkar instead of agent-tablet for a working day: open your projects, start and resume

## 9. Retake the squeezed screenshots

> Left on 2026-11-11: agent-tablet leaves Menkar; what named it is said in Menkar's own terms or dropped (decision 1.68).
## 9. Retake the squeezed screenshots
Some reference screenshots in `docs/spec/img/` came out wrong under the headless capture: the
Preferences and Integrations pages were drawn too narrow (titles wrap letter by letter), and the
Markdown preview could not start at all. Retake them from agent-tablet on a real display:
`preferences-{dark,light}.png`, `integrations-{dark,light}.png`, `file-preview-{dark,light}.png`.
**Passes when** each row's title is on one line and the preview shows rendered Markdown. Compare
them with Menkar's same pages; a difference you do not like is a defect to report.

## 8e. Codex in the orchestration mode (P1b)

> Left on 2026-11-24: Cursor's sessions can use Menkar's tools (plan 39 P3, task 223).
**Passes when** the card shows the Agent line only because two agents are installed, Cursor greyed
saying its sessions can't use Menkar's tools yet; the worker runs in the background under the

## 8g. Cursor's integrations items (P3)

> Left on 2026-11-24: the section became P3's whole hand check (plan 39 P3.5, task 223).
## 8g. Cursor's integrations items (P3)
In Menkar Sandbox, with your own `cursor-agent` installed. Before: copy `~/.cursor/hooks.json` and
Cursor's `cli-config.json` aside.
1. Settings → Cursor: the two switches, off. Turn each on, then off, comparing the files with
   your copies after each step.
2. **Before uninstalling Menkar Sandbox, turn both off here** (S11).
**Passes when** each switch adds only its own entries and turning it off gives back your file as
it was (`cli-config.json` as Cursor last rewrote it: Cursor rewrites it at each start); the other
switch's file is untouched throughout.

## (Preamble)

> Left on 2026-11-28: the release check automated the checklist (decision 1.219, plan 48).
# Release checklist — what the human checks before calling a build a version

The sessions build the package and run every automated check (`docs/packaging.md`, "Cutting a
release"). What is left needs a person on a real desktop, with their own data. Go in order: a
later check assumes the earlier ones passed. A check that fails stops the release; say which step
and what you saw.

Version under check: **0.1.0**, the draft release's `menkar_0.1.0_amd64.deb`, Ubuntu 24.04 amd64.
The build's own version, `0.1.0-<commits>.g<hash>`, is the package's Version (step 1 says how to
read it); note it with the result.


## 1. Install

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

From the draft release's own files, the bytes that will ship, not a local build: download
`menkar_0.1.0_amd64.deb` and `SHA256SUMS` from the draft (GitHub → Releases, or `gh release
download v0.1.0 --dir /tmp/menkar-draft`), then:

```sh
cd /tmp/menkar-draft && sha256sum --check --ignore-missing SHA256SUMS
sudo apt install /tmp/menkar-draft/menkar_0.1.0_amd64.deb
```

Its build version is what `dpkg-deb -f /tmp/menkar-draft/menkar_0.1.0_amd64.deb Version` prints.

**Passes when** apt finishes without an error; the **Menkar** launcher with its icon is in the
applications grid; `menkar` runs from a terminal; `/etc/apparmor.d/menkar` exists.


## 2. First start

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

Start Menkar from the launcher (not from a terminal).

**Passes when**:

- a window opens and a session tab shows a working terminal: the sandbox is on (`ps -ef | grep
  /opt/Menkar/menkar` shows no `--no-sandbox`).


## 3. A day of work

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

Use Menkar for a working day: open your projects, start and resume
sessions, split panes, open a second window, close and reopen the app.

**Passes when** nothing is lost across a restart (windows, tabs, projects, names), closing a window
with agents working asks first, and no agent received keystrokes you did not type.


## 4. Usage

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

At the end of the day, open the Usage window and run `menkar usage` in a terminal.

**Passes when** Today and 7 days show the day's sessions under the right projects; the window's
Totals and `menkar usage` agree; with the status line integration on (Preferences → Integrations),
the footer shows the 5-hour and 7-day limits, three spaces after the blocked time.


## 5. The classifier

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

Preferences → Integrations: turn on "Classify turns". Then "Classify earlier turns…" for a day a
week back.

**Passes when** the estimate counts turns and its cost before anything is sent; after the run the
line under the switch says how many were classified; Usage's Totals split each project by category and By
day offers the Category stack; Stop ends a run in progress. It spends a little of your plan's
quota.


## 6. Notifications

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

With an agent working in a tab you are not looking at (another tab, or the window unfocused), let
it finish.

**Passes when** a desktop notification appears with the completion sound; with "Notify about
sessions you're not watching" off, no notification; with "Play a sound" off, no sound.


## 7. Remote Control from the phone

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

Turn Remote Control on for a session (New's switch or its menu), start it, and open the session
from the Claude app on the phone or claude.ai.

**Passes when** the phone drives the session and its answers show in Menkar's terminal.

Then, on a session already running without it and idle, check Remote control in its menu and
choose **Restart now** (decision 1.209). **Passes when** the session resumes in the same tab with
its conversation, and the phone or claude.ai reaches it after the restart. This is the one check
of the bridge reconnecting after a resume; no automated test can make it, since it needs a real
claude.ai login.


## 8. The Markdown preview on a real screen

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

Open a Markdown file with headings, a code block, a table and a local image; `Ctrl+Shift+V`.

**Passes when** it renders readably at your screen's scale in both a light and a dark theme, and
nothing is fetched from the network (a remote image is not loaded).


## 8b. The team block on the real Claude Code

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

In a project with the orchestration mode on, start a session with `start_session` (a role and a
parent) and ask it who it is. Give another running session a new role, ask it, then restart
Menkar ("Restart now") and ask its restored tab again.

**Passes when** the new session's first answer knows its name, role and parent without being told;
the running session knows its new role at once, and its restored tab still knows it after the
restart; the command line of a session of a project with the mode off carries no
`--append-system-prompt-file`.


## 8c. Agents moved behind their kits (P0)

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

Every agent concern (starting, transcripts, state, waking, the MCP, chat) moved behind one kit per
agent, with no change meant for the user (decision 1.142).

In the daily Menkar: a day of work with Claude and Cursor sessions as usual. Start a new session,
resume one, fork one, turn Remote Control on, use the orchestration mode with the team block, let
a worker wake its orchestrator, open Usage.

In Menkar Sandbox, installed beside it: name projects with a `sandbox-` prefix (1.159). Its
launcher, header and About say "Menkar Sandbox", with the amber icon (1.166).

**Passes when** each of those behaves as it did before in the daily Menkar; in the sandbox, no
daily session is offered for resume, trash or delete, the classifier is absent, and nothing it
does shows up in the daily Menkar's projects or sessions.


## 8d. Codex as a session (P1a)

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

Codex runs as a session beside Claude Code and Cursor (plan 39, phase P1a), checked in Menkar
Sandbox with your own `codex` installed and logged in. The orchestration mode with Codex is not
part of this check.

1. New → Codex, in a folder of a `sandbox-` project. Before typing, the tab has no session yet.
   Send a first message that makes Codex run a command needing your approval.
2. While the turn runs, then at the approval, then after it ends, look at the tab's and the row's
   state dot.
3. Wait for Codex to title the thread (or rename it in Codex); look at the row.
4. With a `notify` of your own in `~/.codex/config.toml`, check that it still ran.
5. In the same tab, `/new` and a message; then `/fork` and a message.
6. Close the tab; open the session again from its row and send a message.
7. Open Usage and run `menkar usage`.

**Passes when** the row appears in the project as soon as the first message is sent, before the
turn ends; the dot shows working, then blocked at the approval, then idle or done; the row shows
Codex's name for the thread; your own `notify` ran as before; after `/new` the tab runs the new
thread and the old one is under "Earlier conversations ▸", and after `/fork` the tab runs the fork
the same way; reopening resumes the same thread (its earlier messages are on screen), not a new
one; the tab's ring shows the context Codex's own footer shows; Usage lists the Codex session's
turns under the project, with tokens and a cost marked as an estimate, and `menkar usage` agrees.


## 8e. Codex in the orchestration mode (P1b)

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

A Claude Code orchestrator with Codex workers (plan 39, phase P1b), checked in Menkar Sandbox with
your own `claude` and `codex` installed and logged in, in a `sandbox-` project with no orchestrator
yet.

1. Switch the orchestration mode on. On the first-time card, look at the "Agent" line under "A new
   session" and at the agent named beside each listed session; pick Codex, then Claude Code, and
   Start with a new Claude Code orchestrator.
2. Ask the orchestrator to start a Codex worker for a small task (`start_session` with
   `agent: "codex"` and a task), and let the worker do it and report with `task_review`.
3. Ask the orchestrator for the worker's last reply (`last_reply`), then to send it a message;
   have the worker answer with `send_message`.
4. Give the worker a role ("Configure role…") while it runs.
5. On a second `sandbox-` project, open the first-time card again; then start a new Codex
   orchestrator from it and send it nothing.
6. On a Markdown file tab, "Ask an agent" with a Codex tab focused, then with no agent tab open.

**Passes when** the card shows the Agent line only because two agents are installed, Cursor
offered with a line saying its limits; the worker runs in the background under the
orchestrator, named `<project>-t<N>`, with its team block (it loads the worker skill by reading its
`SKILL.md`); its review wakes the orchestrator once, at its turn's end; `last_reply` returns the
worker's last answer; each message arrives as "[Menkar] from ‹name› (‹agent›)…" in the other's
next turn; the role reaches the worker as a team update that wakes nobody; the second card
defaults to the agent last started; the new Codex orchestrator is marked at once, reads the
orchestrator skill by its path and is named "orchestrator" once its thread exists; "Ask an agent"
starts Codex with a Codex tab focused, and the agent last started with none.


## 8f. OpenCode (P2)

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

OpenCode as a session and as a worker of a Claude Code orchestrator (plan 39, phase P2), checked
in Menkar Sandbox with your own `opencode` installed and signed in to a provider, and your own
`claude`, in `sandbox-` projects. Menkar runs its own `opencode serve` for its OpenCode tabs; your
own OpenCode keeps running as it is.

1. New → OpenCode, in a folder of a `sandbox-` project with the orchestration mode off, with a
   name. Send a first message that makes OpenCode run a shell command needing your approval.
2. While the turn runs, then at the approval, then after it ends, look at the tab's and the row's
   state dot. Then ask it for a job that uses a subagent, and watch the dot while the subagent
   works.
3. Ask it which tools it has.
4. In the same tab, `/new` and a message; then OpenCode's own session picker (Ctrl+X L) back to
   the first session.
5. Close the tab; in a terminal, `ps -ef | grep 'opencode serve'`. Open the session again from its
   row and send a message.
6. Open Usage and run `menkar-sandbox usage`; compare the tab's ring with OpenCode's own footer.
7. In another `sandbox-` project, switch the orchestration mode on with a Claude Code orchestrator.
   Ask it to start an OpenCode worker for a small task (`start_session` with `agent: "opencode"`
   and a task) and let the worker do it and report with `task_review`.
8. Ask the orchestrator for the worker's last reply, then to send it a message; have the worker
   answer with `send_message`. Give the worker a role ("Configure role…") while it runs.
9. In a terminal, open your own `opencode` TUI on the first session (`opencode -s <id>`) and start a
   long turn there; meanwhile close its tab in Menkar Sandbox, if open, and open it again from its
   row.

**Passes when** the tab shows OpenCode's own screen with the name you typed as the session's title,
and the row appears once the first message is sent; the dot shows working, then blocked at the
approval, then idle or done, and stays working while the subagent works; outside the orchestration
mode none of its tools is Menkar's; after `/new` the tab runs the new session and the old one is
under "Earlier conversations ▸", and the picker brings the tab back to the first; with no OpenCode
tab open no `opencode serve` of Menkar Sandbox runs; reopening resumes the same session with its
earlier messages; Usage lists its turns under the project with OpenCode's own cost (not marked as
an estimate, for a model OpenCode prices) and `menkar-sandbox usage` agrees; the ring shows what OpenCode's footer shows; the
worker runs in the background under the orchestrator, named `<project>-t<N>`, loads the worker
skill with Menkar's `load_skill` tool and uses Menkar's tools with no approval card; its review
wakes the orchestrator once, at its turn's end; `last_reply` returns its last answer; each message
arrives as "[Menkar] from ‹name› (‹agent›)…" in the other's next turn; the role reaches the worker
without a turn of its own and wakes nobody; the reopened session's pane shows one line of
Menkar's saying it also has a turn running in another `opencode`.


## 8g. Cursor (P3)

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

Cursor's integrations items, and Cursor as a worker of a Claude Code orchestrator (plan 39, phase
P3), checked in Menkar Sandbox with your own `cursor-agent` and `claude` installed and logged in,
in `sandbox-` projects. Before: copy `~/.cursor/hooks.json` and Cursor's `cli-config.json` aside.

1. Settings → Cursor: the two switches, off. Turn each on, then off, comparing the files with
   your copies after each step. Leave both off.
2. In a `sandbox-` project whose folder Cursor has never run in, switch the orchestration mode on
   with a new Claude Code orchestrator. Ask it to start a Cursor worker for a small task
   (`start_session` with `agent: "cursor"` and a task). Look at the worker's tab and row before
   answering Cursor's workspace trust prompt yourself.
3. Let the worker do the task and report with `task_review`; watch its tab each time it calls
   one of Menkar's tools, and approve each card.
4. Ask the orchestrator for the worker's last reply, then to send it a message while the worker is
   idle with something typed in its box; then delete what you typed.
5. Turn both switches on. Ask the orchestrator for a second Cursor worker, and a message for it
   while a long turn of it runs. Have that worker answer the orchestrator with `send_message`.
6. Give the second worker a role ("Configure role…") while it is idle, then have the orchestrator
   send it a message.
7. In the second worker's tab, `/new` and a message. Then `/summarize`, and ask it what its name
   and its orchestrator are.
8. Open Usage and run `menkar-sandbox usage`.
9. **Before uninstalling Menkar Sandbox, turn both switches off** (S11).

**Passes when** each switch adds only its own entries and turning it off gives back your file as
it was (`cli-config.json` as Cursor last rewrote it: Cursor rewrites it at each start), the other
switch's file untouched throughout; the first-time card offers Cursor with a line saying its
limits; the worker runs in the background under the orchestrator, named `<project>-t<N>`, and its
row and dot show blocked at the trust prompt and at each card; with the switches off each of
Menkar's tools asks first, with them on none does; its review wakes the orchestrator once, at its
turn's end; `last_reply` returns its last answer; the message waits while your text is in the
box, nothing is typed into it, and once the box is empty the worker restarts in the same tab with
the message as its first, its earlier messages on screen; with the switches on the message
arrives as a new turn right after the running one ends, with no restart, and the role reaches the
worker with that next message, waking nobody by itself; each message arrives as "[Menkar] from
‹name› (‹agent›)…"; after `/new` the tab runs the new chat and the old one is under "Earlier
conversations ▸"; after `/summarize` it still knows its name and orchestrator; Usage lists the
second worker's turns (none of the first's) under the project with tokens, and
`menkar-sandbox usage` agrees.


## 9. (none)

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

No step: the number stays so the later steps keep theirs. The squeezed reference screenshots in
`docs/spec/img/` (`preferences-*`, `integrations-*`, `file-preview-*`) can no longer be retaken and
stay as they are.


## 10. Remove

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

```sh
sudo apt remove menkar
```

**Passes when** the launcher, `/opt/Menkar`, `/usr/bin/menkar` and `/etc/apparmor.d/menkar` are
gone, and Menkar's own data (`~/.config/menkar`, `~/.local/share/menkar`) is still there for a
reinstall.


## 11. The public site

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

A session recaptures and checks the site; the human looks and deploys.

```sh
npm run captures                       # every screen; writes only the images that changed
npm run captures:reviewed -- --all-changed   # after opening each changed image
npm run site:install && npm run site:check -- --release
```

Then read the "What comes next" page (`site/src/content/docs/reference/roadmap.md` and its Spanish
twin) against `plans/00-STATUS.md`: it names only what is decided, with no dates. Deploy by hand:
Actions → `docs` → Run workflow (the first time, Settings › Pages → Source: GitHub Actions first).

**Passes when** `site:check -- --release` ends without a problem (no pending install block left),
the contact sheets in `/tmp/menkar-captures/` show this version's screens, and the published site
opens at `https://hernancontigiani.github.io/menkar/` in English and in Spanish.


## 12. Install from the repository

> Left on 2026-11-28: the release check automated it (decision 1.219, plan 48).

After **Publish release**, once the `publish` run has finished green. In a clean container, not on
your desktop, with the commands of `docs/packaging.md`, "Installing from the repository", pasted as
they are:

```sh
docker run --rm -it ubuntu:24.04 bash    # then: apt-get update && apt-get install -y curl gpg
docker run --rm -it fedora:latest bash
```

**Passes when** on Ubuntu `apt update` reads the Menkar source with no signature warning,
`gpg --show-keys` printed the fingerprint `docs/packaging.md` names, and `apt install menkar`
installs this version; and on Fedora `dnf install menkar` verifies the repository's metadata with
no error and installs this version (a key it offers to import has that same fingerprint). The `publish` run's log says "Uploading with
OIDC" (a warning about the API key fallback means OIDC was refused: say so).

## What no machine covers, said plainly

> Left on 2026-11-28: the Wayland start was dropped, D10 (`set`).
- **The human's own Wayland desktop.** The release check starts the installed app under a
  headless Wayland compositor and under X11, not under GNOME.

## 2026-12-07 — 1.0.0 is published: the steps that came once before it (`set`)

## Once, before 1.0

- **Rehearsals** of the release check on `main` (`gh workflow run release-check.yml -f ref=main`),
  run by `set` under the human's standing go of 2026-11-28 (decision 1.221, D2) until 1.0: never
  `release.yml` or `publish.yml`. The first green one, and one deliberate red, come before the tag.
- Pages' source and the site's first deploy (plan 28 §6 step 13).

## What runs where

> Replaced 2026-12-07: the documented install is tried before a release, `repository` reads `main`'s commands, and the API key has its own job (task 289). It was:
| Publish (the human) | `publish.yml`: the upload to Cloudsmith, then `repository` (the doc's install commands in fresh Ubuntu and Fedora) and `site` (the public site deployed from `main`) | GitHub | the artifact `release-check-repo-<tag>`; the reviewer's "After Publish" |
re-run ("Re-run failed jobs" re-runs `check`, then `draft`, on the same packages).
**What no rehearsal covers** (learnt at 1.0.0): a rehearsal (`gh workflow run release-check.yml -f
ref=main`, which `set` may run at any version: decision 1.230) stops before the draft and before the upload, so neither `release.yml`'s `draft` job nor
the right to push to Cloudsmith is tried. And `publish.yml`'s `repository` job reads
`docs/packaging.md` at the tag: a fix to the install commands made after the tag is checked from
`main` with `npm run release:check -- --repository --tag <tag> --out <folder>`, and the site is then
deployed by hand (`gh workflow run docs.yml --ref main`).

## What runs where

> Replaced 2026-12-07: the right to upload is tried at the tag by `release.yml`'s `upload-rights`, the second job that reaches the credential (decision 1.231, task 294). It was:
| Only if the check is green | The job `draft` makes the draft release with the very files checked | GitHub | the draft |
on `main` and tag again.
version already published, and stops before the draft and before the upload, so neither
`release.yml`'s `draft` job nor the right to push to Cloudsmith is tried. A fix to the install

## What runs where

> Replaced 2026-12-08: every release's probes run on GitHub (decision 1.236, task 302). It was:
| Before Publish | The release-reviewer: the evidence, the agent probes on the draft's own `.deb` (`npm run release:probes`, `docs/agent-versions.md` "On a Menkar release"), the binding of both to the draft's `SHA256SUMS` | the human's machine, in throwaway homes | `$MENKAR_FILES/release-<tag>-<sha8>/report.md` |

## What runs where

> Replaced 2026-12-12: the `.dmg` is built beside the Linux packages, and a red Mac leaves the draft without it while macOS is experimental (plan 49, block 6, decision 1.233's D6). It was:
| Only if all of them are green | The job `draft` makes the draft release with the very files checked | GitHub | the draft |
