# 49 — Menkar on macOS (1.1)

**Status:** written 2026-12-07 against `main` 3941bfa. Block 1 was built and run on a Mac on 2026-12-07
(the log, at the end); the others are not executed. **The human answered D1 to D10 on 2026-12-07, all as recommended** (decision
1.233), so every block is written on what was decided. Block 2 starts after the v1.0.1 tag.

**Comes from:** decisions 1.218 (macOS is 1.1's first priority, on GitHub's runners and on a real Mac
on EC2), 1.191 (unsigned, experimental) and 1.190 (no native Windows).

**Replaces or modifies:** no plan. It takes up two entries of `docs/NOT_BUILT_YET.md`: "Ending what
outlives a hang-up on macOS and Windows" and "The live Remote Control phone on macOS and Windows".

**Its exit when executed:**

| Part | Goes to |
|---|---|
| What a Mac user installs, opens and presses | `README.md`; the site's Install, Keyboard shortcuts and "What comes next" pages, in English and Spanish |
| The rule for the app's folders on macOS, and "what differs per system lives in `src/main/platform/`" | `AGENTS.md`. The present sentence about `app.getPath()` goes to `docs/history/root/AGENTS.history.md` in the same change |
| The process table, the login shell's environment, the menu, the frame, closing and quitting | `docs/window.md` |
| The `.dmg`, its signature, the `menkar` command, the release job | `docs/packaging.md` |
| The macOS jobs, their time, what the suite does without `xvfb` | `docs/toolchain.md` |
| The day on the real Mac, step by step | `docs/release-checklist.md`, at block 7's close; it points to `scripts/real-mac/checks.md` for the list of checks, which stays beside the scripts (`set`, 2026-12-13) |
| What each agent does on macOS | `docs/agent-versions.md` |
| Intel, signing and notarizing, Homebrew, when not chosen | `docs/NOT_BUILT_YET.md`, each with its trigger. The two entries above are rewritten for Windows alone |
| The human's answers | `plans/00-STATUS.md` §1, with their date |

How facts are marked: **[tree]** read in the code or in an installed package on 2026-12-07;
**[source]** read on 2026-12-07 at the address in "Sources"; **[consultant]** told by an agent's
consultant, who read the Linux package or the source and measured nothing on a Mac; **[measure N]** not
known, measured in block N before anything relies on it.

---

## 1. Goal

A Mac user downloads a `.dmg`, opens Menkar, and works with the four agents as on Linux, with a Mac's
keys, menu and folders. Every pull request builds and tests the app on macOS, and one day on a real
Mac per release checks what a runner cannot.

## 2. What exists, and what is Linux-only

### Already there [tree]

- `src/main/index.ts:245` keeps the app alive with no window on macOS, and `activate` opens one.
- `node-pty` 1.1.0 ships `darwin-arm64` and `darwin-x64` prebuilds and builds its `spawn-helper` there.
- SQLite is Node's own (`node:sqlite`): node-pty is the only native module.
- Project folder names are compared without case already (`src/core/files/folders.ts:17`,
  `src/main/project-files.ts:135`).
- `shellQuote` (`src/core/command.ts`) quotes a path with a space.

### What breaks or is missing

| # | What | Where [tree] | On macOS |
|---|---|---|---|
| L1 | **The agents are looked up on the app's own `PATH`** | `src/core/sessions/installed.ts`, `src/core/chat/session.ts:21` | An app opened from the Dock does not get what the user's shell files export, so none may be found [consultant; measure 3] |
| L2 | The pane's shell is not a login shell | `src/main/terminal.ts:82`, `spawn(shell, [])` | `.zprofile`, where Homebrew's `PATH` usually is, is not read [measure 3] |
| L3 | **`usePlatformDirs` is called by nobody** | `src/core/paths.ts:15` | macOS gets `~/.config/menkar`, against `AGENTS.md`. The programs the agents run are plain Node and cannot call `app.getPath()` either |
| L4 | Chromium's profile is moved on Linux alone | `src/main/index.ts:105` | Its default is `~/Library/Application Support/<app name>` [source], the same folder as our `menkar` on a disk that ignores case |
| L5 | The reaper and the foreground group read `/proc` | `src/main/reap.ts` | Nothing is escalated: an agent that ignores the hang-up stays |
| L6 | The live Remote Control phone reads `/proc` | `src/main/agents/claude/remote.ts`, `src/core/remote/live.ts` | Falls back to the app's list. Claude Code's `procStart` is a date there, not ticks [consultant] |
| L7 | Codex's early bind reads `/proc/<pid>/fd` | `src/main/agents/codex/bind.ts` | The pane binds at its first turn's end |
| L8 | **`setTitleBarOverlay` exists on Windows and Linux only** | `src/main/workspace.ts:3370`; `electron.d.ts` says `@platform win32,linux` | The call that colours the window buttons has no method to reach |
| L9 | The headers keep clear of buttons on the right | `src/renderer/style.css:429` | macOS draws them on the left, over the sidebar's header |
| L10 | No application menu | `src/main/index.ts:112` | No Quit, Hide or Settings where a Mac has them. Whether Cmd+C and Cmd+V still work in a text field is not documented [measure 4] |
| L11 | **Quitting only closes the window** | `src/main/workspace.ts`, the `close` handler always prevents the first close, then `finishClose` closes the window | With `index.ts:245`, the app stays alive after Cmd+Q |
| L12 | **After the last window closes, nothing is saved again** | `closingLast` is set at `workspace.ts:3480` and `:3501` and never cleared; `:830` then skips each save | On macOS the app goes on: a window reopened from the Dock loses its projects and layout changes |
| L13 | Every key is Ctrl | `src/core/shortcuts.ts`, `src/renderer/keys.ts:56`, `links.ts`, `switcher.ts:103`; labels written by hand in `app.ts:1743`, `terminals.ts:299` and both catalogs | Not a Mac's keys, and Ctrl+click is a right click there |
| L14 | Sounds are `paplay` and freedesktop files | `src/main/agentstate.ts:88`, `src/core/agentstate/notify.ts:4` | Always the system beep |
| L15 | **Desktop notifications need a signed app** | `src/main/agentstate.ts:120`; Electron: unsigned binaries "will emit a `failed` event" [source] | None shown, unless an ad-hoc signature is enough [measure 7] |
| L16 | Fonts come from `fc-list` | `src/main/preferences.ts:77` | The list is empty; the default and a family already saved still work |
| L17 | The launcher knows `/opt` and `resources/` | `build/linux/launcher.sh` | A bundle has `Contents/MacOS` and `Contents/Resources`, and a `.dmg` has no post-install to link a command |
| L18 | `extraFiles` is for every system | `electron-builder.yml` | The Linux launcher would go into the bundle |
| L19 | `package.mjs` passes `--linux --x64` and builds only `deb` and `rpm` | `scripts/package.mjs` | No Mac build |
| L20 | The suite needs Xvfb | `e2e/app.ts:64` refuses without `MENKAR_E2E_XVFB=1`; `e2e/display.ts`; `--ozone-platform=x11` in `WINDOW_SWITCHES` | Cannot start |
| L21 | Tests read `/proc` | 11 files under `e2e/`, 5 under `tests/`, found by search | Fail, or pass for the wrong reason: `existsSync('/proc/<pid>')` is always false there |
| L22 | The suite separates folders with `XDG_*` | `e2e/app.ts`; 234 lines in 64 files under `e2e/` name `config`, `cache` or `data` | Block 2 keeps them as they are |
| L23 | Links under the temporary folder: `/tmp` is `/private/tmp` there [consultant] | `sessions`, Cursor's folder named by the md5 of the path | A session may not match its folder [measure 1 for the tests, 8 for the agents] |
| L24 | `fs.watch` | 10 files under `src/` | FSEvents for folders; the file name is "not always guaranteed" [source]. `pane-starts.ts` and `context.ts` do nothing without a name |

Not a problem: Chromium's sandbox needs no AppArmor profile there, and the profile belongs to the
`.deb` and `.rpm` alone.

**Where this contradicts the docs:** `AGENTS.md` says macOS takes its folders from `app.getPath()`; no
code does (L3). `docs/NOT_BUILT_YET.md` proposes `ps -o sess` for the reaper; section 3.2 does not
depend on it.

### What each agent does on macOS [consultant]

| | Files | Login | To check on a Mac |
|---|---|---|---|
| Claude Code (2.1.337) | `~/.claude`, the same registry. `procStart` is `ps -o lstart= -p <pid>` under `LC_ALL=C TZ=UTC` | Keychain, item "Claude Code-credentials"; `~/.claude/.credentials.json` when the Keychain refuses, as over SSH | The process's name may be its version ("2.1.337"); the socket's path, always read from the registry; a probe sets `CLAUDE_CONFIG_DIR`, since a throwaway HOME may not isolate the login |
| Codex (0.169.0) | `CODEX_HOME`, as on Linux. The rollout exists from the first message and stays open. The daemon's socket is under `/private/tmp/codex-daemon-<uid>/`, whatever `HOME` is | `auth.json` by default; `cli_auth_credentials_store` may choose the Keychain | Whether `codex queue` wakes a session; `lsof`'s paths, expected resolved, so compared with the real path of the sessions folder |
| OpenCode (2.3.0) | XDG, not `~/Library`: `catalog.ts` is right | In `opencode.db` | The server's end when its input closes |
| Cursor (2026.11.13) | `config-dir.ts`'s rule holds | Keychain; `AGENT_CLI_CREDENTIAL_STORE=file` uses `~/.cursor/auth.json` | Whether it resolves links before naming its folder; the wake |

---

## 3. The design

### 3.1 One place for what differs per system

`src/main/platform/` holds one interface, `Platform`, with `linux.ts` and `darwin.ts`, chosen once from
`process.platform`: the process table, the shell's arguments, the sounds, the fonts, the window's
options and the menu. Shared code asks `platform()` and never compares `process.platform`. The folders
stay in `src/core/paths.ts` and the keys in `src/core/shortcuts.ts`: both are used outside main.
`scripts/check-code-rules.mjs` gets a rule for it, with `index.ts`, `paths.ts`, `launch.ts`, the
preload and `src/main/platform/` allowed.

*Rejected:* an `if` at each site. There are more than ten, and 1.135 rejected the same for agents.

### 3.2 Processes

`Platform.processes()` returns rows of pid, parent, terminal's foreground group, state, start and
command. Linux keeps its `/proc` reader. macOS runs `/bin/ps` once per reading, asynchronously, with
`LC_ALL=C TZ=UTC`; the exact columns are fixed in block 1 from its real output.

- **The reaper follows a set, not a session id, on macOS.** Before the hang-up it records every process
  on the shell's terminal (`tty`), each with its start time. After the grace, whoever of them is still
  there with the same start time gets SIGCONT and SIGTERM, then SIGKILL, with Linux's own times. The
  start time is what protects a reused pid. `reaping()` is true from the call itself, so a quit still
  waits. *Corrected on 2026-12-11 (`set`):* this said "the shell's descendants, or their descendants".
  Linux reaps by session id, so a process that called `setsid` survives there, and it may serve other
  tabs, as Codex's shared daemon does; and one whose parent died before the hang-up is no descendant,
  but is still on the terminal. A child born later joins when it is in its parent's group.
  *Rejected:* `ps -o sess`, which is 0 for every process on macOS (block 1).
  **Test:** "a process that ignores SIGHUP and SIGTERM is gone after the two graces", today skipped off
  Linux (`tests/main/reap.test.ts:82`), runs on both; and "a pid reused by another process is left
  alone": the same pid with another start time gets no signal.
- **The Remote Control phone** compares `procStart` as text, from Linux's ticks or from `lstart`.
  **Test:** a registry file with "Mon Dec  7 13:04:05 2026" and a row with the same start reads `on`;
  one second apart reads `unknown`.
- **Codex's early bind** gets the open files from `Platform.openFiles(pids)`: `/proc/<pid>/fd` on Linux,
  `lsof -Fn` on macOS. It runs on each poll while a pane waits, so its cost is measured first
  [measure 1]. Over 200 ms, macOS keeps today's fallback, and `docs/NOT_BUILT_YET.md` says so.

### 3.3 The environment a Mac app starts without

On macOS, with no terminal on stdout and not under the e2e suite (`MENKAR_E2E_ISOLATED` unset), main
runs the user's shell once as a login and interactive shell, reads its environment between two markers, and adds it to its own before anything
looks for an agent. At most 5 s; input closed. Menkar's own values win for `HOME`, `TMPDIR`, `MENKAR_*`
and `ELECTRON_*`, and `PWD`, `OLDPWD`, `SHLVL` and `_` are dropped. When it fails, the log says why and
`~/.local/bin`, `/opt/homebrew/bin` and `/usr/local/bin` are added to `PATH`. The pane's shell starts
with `-l` on macOS.

*Corrected on 2026-12-11 (`set`):* this said "packaged". The suite runs the app unpackaged, so block 3's spec
could never have seen the step; the suite's own variable keeps it from the suite's other apps instead,
whose PATH must stay the test's, and the spec takes that variable out for its one app. A terminal on
stdout still means the environment is the terminal's.

The whole environment and not `PATH` alone, because `OPENCODE_DB`, `CODEX_HOME` or `XDG_DATA_HOME`
exported in `.zshrc` moves the files Menkar reads: with `PATH` alone it would show other sessions than
the user's terminal does.

**Tests:** a stand-in shell that prints a banner, then exports `PATH=/x/bin`: `/x/bin` is found and the
banner is not read as a variable. One that never ends: the start goes on at 5 s with the fallback. On
Linux the function is never called.

### 3.4 The folders

Computed in `src/core/paths.ts` from the home, so that the app and the programs the agents run agree:

| | macOS |
|---|---|
| config | `~/Library/Application Support/menkar` |
| data | `~/Library/Application Support/menkar/data` |
| cache, the log, Chromium's profile in `electron/` | `~/Library/Caches/menkar` |
| the user's files | `~/Menkar`, as on Linux |

`XDG_*` is not read for Menkar's folders on macOS: a variable from `.zshrc` would reach the statusline
in a pane and not the app, and each would use another folder. `usePlatformDirs` is deleted: it has no
caller. Chromium's profile is set on both systems, which closes L4.

`MENKAR_DIRS_ROOT`, read on macOS only, puts the three under `<root>/config`, `/cache` and `/data`. The
suite sets it, so the 234 lines of L22 stay. On macOS it is forwarded in the place of the `XDG_*` names
(`src/core/agents/codex/mcp.ts:10`, `src/core/agents/cursor/mcp.ts:12`): those two agents give the MCP
server `HOME` but not the pane's environment [consultant], so `HOME` alone must lead to the folders.

**Tests:** with HOME `/Users/ana` and `XDG_CACHE_HOME=/elsewhere`, the cache is
`/Users/ana/Library/Caches/menkar`; the app's dirs and the ones `statusline.js` computes as plain Node
are equal; a `--settings` file under "Application Support" keeps the statusline and its hooks working
when `/bin/sh` runs them.

### 3.5 The window, the menu, closing and quitting

- `titleBarStyle: 'hidden'` stays. On macOS the overlay's colours are not sent, and the leftmost header
  (the sidebar's, or the content's with the sidebar hidden) keeps clear of the buttons with
  `env(titlebar-area-x)` if it is set there [measure 4], else a fixed width; in full screen, with none.
- The menu exists on macOS only, made of roles: Menkar (About, Settings…, Hide, Quit), Edit, Window. It
  holds no item for a key of `SHORTCUTS`, so no key can run twice. Linux keeps none.
  **Test:** with text on the clipboard, Cmd+V in a terminal pastes it once; in Add session's search, once.
- A quit (Cmd+Q, the Dock, logging out) sets `quitting` in `before-quit`. Each window still asks about
  unsaved files and running sessions; when the last one closes, the app quits; a cancelled question
  clears `quitting`.
- `closingLast` is cleared when a window opens.
  **Tests**, in `tests/main/` on an extracted `Closing` state, so Linux's CI runs them too: "quit, one
  window, confirmed: the app ends"; "quit, cancelled, then the window closed: the app stays"; "last
  window closed, reopened, a project renamed: the rename is in `projects.json`".

### 3.6 The keys

`Chord` gets `meta`, and a row may carry `mac`, its chords there. `matchShortcut`, `shownChords` and
`keycaps` take the system, which the preload gives the renderer. Labels written by hand (L13) come from
the table, and the catalogs' tooltips take the key as a parameter. Holding a key to choose in the
switcher, and clicking a link, use the same modifier as the table: Cmd there. Which keys is D2.

**Tests**, over the table for both systems: no two rows of one group share a chord; no macOS chord is a
plain Ctrl+letter except Ctrl+B, since those are the terminal's; no string in either catalog contains
"Ctrl+" except the prefix's own; the project switcher, opened with Cmd held, chooses when Cmd is let go.

### 3.7 Sounds, fonts and notifications

- `afplay` with two files of `/System/Library/Sounds`, chosen in block 4 from what the runner has;
  without them, the beep, as today.
- Fonts: the families Chromium's `queryLocalFonts()` gives the Settings window, kept when `i` and `W`
  have the same width, if Electron answers without a prompt [measure 4]. If not, a fixed list of common
  families, kept when installed by the same measurement.
- A notification's `failed` event is logged once and the Dock icon bounces once in its place.

### 3.8 The package

- `electron-builder.yml` gets `mac` (target `dmg`, `arm64`, `identity: "-"`, category developer tools)
  and `extraFiles` moves under `linux`. **`identity: "-"` is written because electron-builder 26.18
  has "no automatic ad-hoc fallback"** [tree, `macOptions.d.ts`]. Its default entitlements already have
  `disable-library-validation`, which the same text asks for with an ad-hoc signature.
- `build/mac/launcher.sh` goes to `Contents/Resources/bin/menkar` with the same three rules as Linux's.
- The bundle's version is the app's, its build number the commit count alone; `packageVersion` keeps
  the whole text for `menkar --version`.
- The release has `Menkar_<version>_arm64.dmg`, `Menkar_arm64.dmg` for the site's fixed link, and
  **`SHA256SUMS-macos`, a file of its own**: `publish.yml` downloads only the Linux packages and runs
  `sha256sum --check --strict SHA256SUMS`, so one more line in it would fail the upload to Cloudsmith.
  `packager` found the same, and the release check's `verify` stage reads that file the same way.
- `spawn-helper` must be executable: node-pty's macOS prebuilds are `0644` in our `node_modules` [tree],
  and only a rebuild gives one that runs. The package's check asserts its mode and its signature.
- An app opened from the `.dmg` or from Downloads may run from a path that changes [measure 7]. The
  integrations that write that path into a user's file (`~/.claude/settings.json`,
  `~/.cursor/hooks.json`) are off unless `app.isInApplicationsFolder()`, with a line saying to move it.

*Rejected:* a `.pkg`, which could link the command but is an installer, with Gatekeeper's question all
the same; a universal build, about twice the size (D1); an updater, since nothing leaves the machine.

### 3.9 The CI

A new `checks-macos.yml`, called by `pr.yml` and **not** by `release.yml`, whose `package` job needs
every job of `checks.yml`: a red Mac must not stop a Linux release while macOS is experimental.

| Job, on `macos-26` | Runs | Time |
|---|---|---|
| `unit` | `npm ci`, `tsc`, Vitest, the build | [measure 1] |
| `e2e` | the suite on the built app, split over several jobs | [measure 2] |
| `package` | `.dmg`, its check, a few specs on the packaged app | [measure 5] |

- **The runner**: 3 CPU (M1), 7 GB, arm64, "free and unlimited on public repositories"; at most 5 macOS
  jobs at once on the Free plan, shared by every PR [source]. So at most three e2e jobs.
- **Linux's times, to compare**: `ci` 1 min 16 s and `e2e` 6 min 24 s with four workers (run
  47845116429, 2026-12-07, one sample).
- **Without `xvfb`**: the windows open on the runner's own desktop. There is one screen and one focused
  app, and the suite checks focus, so each job runs one worker. `ensureDisplay` returns at once on
  macOS and `WINDOW_SWITCHES` is empty. `MENKAR_E2E_XVFB` becomes `MENKAR_E2E_ISOLATED`, set on macOS
  only by the workflow and by the real Mac's script, so the suite still refuses to open windows on a
  person's screen. Whether the runner has a logged-in desktop that gives the focus is [measure 1].
- **Required or not**: D5.
- GitHub has no macOS 27 image, and Homebrew's September post already lists macOS 27 as supported
  [source]. macOS 27 is then checked on the real Mac only, if AWS offers it.

---

## 4. The human's decisions

**Decided on 2026-12-07: the recommended option in each of the ten** (decision 1.233). The options stay here
for whoever asks why.

**D1 — Which Macs** (blocks 5 to 8)

| | What it costs |
|---|---|
| **a. Apple silicon only (recommended)** | One build, one set of jobs, one Mac on EC2 |
| b. Apple silicon and Intel | A second build and set of jobs (4 CPU, 14 GB runners, also free), within the same 5 at once; and a second EC2 host for the day, `mac1.metal`, about 26 USD |

GitHub ends Intel macOS in August 2027, Homebrew stops on Intel in September 2027, and macOS 26 is the
last for Intel Macs [source]. Intel goes to `docs/NOT_BUILT_YET.md`, its trigger a user asking.

**D2 — The keys** (block 4)

- **a. A Mac's own keys, Ctrl+B kept (recommended):**

  | Action | Linux | Mac |
  |---|---|---|
  | New session · New window | Ctrl+Shift+T · N | Cmd+T · Cmd+N |
  | Open file · Close tab | Ctrl+Shift+O · W | Cmd+O · Cmd+W |
  | Next · previous tab | Ctrl+Tab · Ctrl+Shift+Tab, Ctrl+PgDn · PgUp | the same |
  | Add existing · Switcher · Project switcher | Ctrl+Shift+F · K · E | Cmd+Shift+F · K · E |
  | Settings · Save · Preview | Ctrl+, · Ctrl+S · Ctrl+Shift+V | Cmd+, · Cmd+S · Cmd+Shift+V |
  | Copy · Paste in the terminal | Ctrl+Shift+C · V | Cmd+C · Cmd+V |
  | Find in the terminal · next · previous | Ctrl+Shift+G · Ctrl+G · Ctrl+Shift+G | Cmd+F · Cmd+G · Cmd+Shift+G |
  | To the bottom | Ctrl+Shift+End | Cmd+End |
  | The shell drawer · the sidebar | Ctrl+` · F9 | the same |
  | Open a link | Ctrl+click | Cmd+click |
  | Panes and the rest | Ctrl+B, then a key | the same |

- b. Ctrl becomes Cmd and Shift stays (Cmd+Shift+T, Cmd+Shift+C): one rule to explain, no Mac app does it.
- c. Linux's keys: nothing to build but the links, and foreign to a Mac user.

**D3 — The Option key in the terminal** (block 4). Claude Code (Option+P, Option+T) and OpenCode
(Option+arrows) use it as Alt; on several layouts, Spanish among them, Option also types characters
such as @ or [.
- **a. Option types characters, with a setting to make it Alt (recommended):** nobody loses a character.
- b. Option is Alt, with a setting to turn it off.

**D4 — Signing** (blocks 5 and 7)
- **a. 1.1 goes out with an ad-hoc signature, as 1.191 has it, and the choice comes back after the real
  Mac (recommended).** It comes back with a fact: whether notifications appear (L15).
- b. Enrol in the Apple Developer Program now: 99 USD a year, an account in the human's name and a
  certificate among the repository's secrets. Signed and notarized, the app should open without the
  steps below; not tried here.

Opening the app for the first time under a, from Apple's pages: try to open it; System Settings →
Privacy & Security → **Open Anyway**, there "for about an hour" after the try; the login password;
Open. After that it opens with a double click.

**Homebrew is not a way around it:** its official list takes no app that fails Gatekeeper's check, and
it announced disabling those in September 2026. Whether a list of our own could carry an unsigned app
was not found in its documentation. It becomes possible with b.

**D5 — When a red Mac stops a pull request** (block 6)
- **a. Not at first; required once the jobs were green on 20 runs in a row of `main`'s code and take
  under 20 minutes (recommended).** Both numbers are mine. The human adds the checks to the `CI green`
  ruleset.
- b. From the first day: each flaky Mac test stops Linux's fixes, 1.0.x's among them.
- c. Never: macOS breaks unseen.

**D6 — A release whose Mac build fails** (block 6)
- **a. While experimental, the draft is made without the `.dmg` and the run says so (recommended).**
- b. No draft until both are right.

**D7 — What 1.1 promises** (block 8)
- **a. "macOS 26 or later, on Apple silicon"; the word "experimental" goes when the real-Mac check
  passes, as 1.218 says (recommended).** It is what the CI runs. Electron itself starts from macOS 13.
- b. macOS 15 or later: one more set of jobs, on `macos-15`.
- **Built from it (decision 1.244, 2026-12-12):** the `.dmg` says so itself, `mac.minimumSystemVersion:
  '26.0'`; `check-package-mac` asserts `LSMinimumSystemVersion` 26.0, and `tests/data/package/mac/` is
  recorded again from a real Mac build (`packager`, task 318).

**D8 — Closing the last window** (block 4)
- **a. Menkar stays in the Dock with no sessions running, as Mac apps do (recommended);** Cmd+Q quits.
- b. It quits, as on Linux.

**D9 — The `menkar` command** (block 5)
- **a. One line in the Install page, a link made with `sudo ln -s` (recommended):** Menkar writes
  nothing outside its folders.
- b. A menu item that makes the link and asks for the password.

**D10 — The Mac on EC2** (block 7). Prices are us-east-1's, for the 24-hour minimum, without the disk
and the address, which I did not price:

| Host | An hour | The day |
|---|---|---|
| **a. `mac2.metal`, M1 (recommended)** | 0.65 USD | 15.60 USD |
| b. `mac2-m2.metal`, M2 | 0.878 USD | 21.07 USD |
| c. `mac-m4.metal`, M4 | 1.23 USD | 29.52 USD |

AWS's pricing page shows no Mac price in its text. These come from an article that asked AWS's price
API on 2026-07-14, and two others from October 2026 agree on the ones they list. **The human reads the
price in the console before allocating.** If only a newer host offers macOS 27, c is the better buy.

---

## 5. Out of scope

- Intel (D1), signing and notarizing (D4), Homebrew, the Mac App Store, an updater.
- Native Windows (1.190). `Platform` gets no Windows implementation.
- The site's captures on a Mac: they stay Linux's, in the human's look (1.222).
- Open in Ghostty: hidden unless `ghostty` is on the `PATH`, as today.
- The release check's containers and its sandbox stage, which are Linux's own.

## 6. Do not touch

- **What Linux does.** No key, folder, menu or package of Linux changes. `tests/core/r10.test.ts` stays
  as it is, but for one skip on macOS ("the --settings file's bytes", whose bytes are Linux's: `set`,
  2026-12-11; macOS's are held by `tests/core/context/settings-macos.test.ts`), and so do the `.deb`'s contents, which `package:check` reads.
- `checks.yml`'s three required jobs and their names, which the ruleset lists.
- `publish.yml` and Cloudsmith: the `.dmg` never goes there.
- What tasks 287 and 289 change in the release workflows: block 6 starts from their result.
- The five `sh` blocks of `docs/packaging.md`'s "Installing from the repository", which the release
  check counts and runs: the Mac's commands go in a section of their own there, and after the Linux ones
  in `README.md` and the site's Install page.
- The human's `~/.claude`, and their logins: no probe copies a login to a runner.

---

## 7. Execution blocks

Every block ends with `npm run ci` and, when it touches `src/` or `e2e/`, `npm run ui-check`, both green
on Linux. A block's macOS result is read on GitHub, from its own pull request.

### Block 1 — The app builds and the unit tests run on a macOS runner

Needs nothing. The first evidence; it changes no file under `src/`.

- [x] `.github/workflows/checks-macos.yml` with the job `unit` on `macos-26`, called from `pr.yml`.
      Vitest and the build both run even if the other fails. Not required, and not `continue-on-error`:
      a red job is seen.
- [x] `scripts/macos-facts.mjs`, a step of that job that only prints and never fails it: the macOS
      version; `ps` with the candidate columns for a process of its own, including one started through
      a link with another name; the time `ps` and `lsof` take; `/System/Library/Sounds`; `tmpdir()` and
      its real path; whether an Electron window opens and gets the focus.
- [x] `tests/scripts/workflows.test.ts` covers the new file: actions pinned, `contents: read`, no
      secret, and `release.yml` does not call it.
- [x] In the execution log: each failing test with its cause (L21, L23 or a new one), the job's time,
      and what the facts change in 3.2 and 3.9.

**Verification:** the PR shows `unit` run to its end on a Mac, with the app built. The block is done
with failing tests there, each one in the log; Linux's three checks are green.

### Block 2 — The processes, the folders, and the suite on macOS

- [x] The tests of 3.2 and 3.4 first, seen failing; then `src/main/platform/`, the process table, the
      reaper, the phone, `openFiles`, and `paths.ts` with Chromium's profile and `MENKAR_DIRS_ROOT`.
- [x] The rule of 3.1 in `check-code-rules.mjs`, seen failing on an injected `process.platform`.
- [x] L8: the overlay's colours are not sent on macOS.
- [x] L24: a watch event without a file name reads the whole folder again, in `pane-starts.ts` and
      `context.ts`. Test: an event with a null name after a new record: the pane follows it.
- [x] **No watch depends on one event on macOS** (block 1's log, "Product gap"): each watch without a
      poll of its own reads its folder again shortly after any watch starts, and at a slow interval,
      behind `Platform` so Linux does not change. `pane-starts.ts` first, then `context.ts`,
      `sessions/service.ts`, `project-files.ts` and `files.ts`. Test: a record written with no event
      delivered is followed.
- [x] The terminal's foreground group [measure 2], with a real pty (node-pty) and not through a pipe,
      before `foregroundGroup` relies on `tpgid`; `scripts/macos-facts.mjs` asks it that way.
- [x] The runner's screen, 1024 × 768: a larger resolution if it can be set, else what each spec that
      sizes a window does there.
- [ ] `e2e/app.ts` and `e2e/display.ts` as 3.9 says, with one helper, `processAlive(pid)`, in the place
      of the direct `/proc` reads, under `tests/` too, where `alive()` now passes for the wrong reason. A test that can only be Linux's says why in its skip.
- [ ] The job `e2e`, split as its measured time asks.
- [x] **L11, moved here from block 4** (`set`, 2026-12-11): in run 48843616508 no test could end on the
      Mac, since quitting only closed the window. `before-quit` notes the quit, the last window's close
      ends the app when it was noted, and a cancelled question cancels it (`src/main/closing.ts`).
      Tests: 3.5's "quit, one window, confirmed: the app ends" and "quit, cancelled, then the window
      closed: the app stays", with the system as a parameter.

**Verification:** `unit` is green on macOS. `e2e` runs to its end, and each red test is in the log with
the block that fixes it. `npm run ui-check` on Linux has the same number of tests as before.

### Block 3 — The agents are found from the Dock

- [x] The tests of 3.3 first; then the login shell's environment and the `-l` (`Platform.shellArgs`).
- [x] A spec, macOS only, that starts the built app with `PATH=/usr/bin:/bin` and a stand-in `claude`
      that only the test shell's startup files put on the `PATH`: Add session offers Claude Code and
      its tab starts.
- [x] The log's start timings get the phase "login shell's environment".

**Verification:** that spec is green on macOS and fails with the environment step removed. Linux's start
timings have no new phase.

### Block 4 — The window, the menu and the keys

Needs **D2, D3 and D8**.

- [ ] The tests of 3.5 first (quit, cancel, reopen and save), then the fix of L12. (L11 and its two
      tests went to block 2 on 2026-12-11.)
- [x] A start in flight when the last window closes is dropped (read by `menkar-t266`, reproduced and
      fixed by `menkar-t295`, both on 2026-12-07): `takesPanes` asks whether the tab's window is open, not
      `closingLast`, so a window reopened from the Dock starts its tabs. Tests: `e2e/hangup.spec.ts`,
      "a session still starting when …", for the last window and for Restart now. Not run on a Mac.
- [ ] The menu, the headers and full screen.
- [ ] The keys' tests, then `mac` in the table, the labels from the table, Cmd in the switcher and the
      links, and the Option setting, with its row in Settings and its strings in both catalogs.
- [ ] Sounds, fonts, and the notification's fallback.
- [ ] The specs press a key by its action (`press(window, 'newSession')`), so one spec runs on both.

**Verification:** `e2e` is green on macOS. Its screenshots show the window buttons clear of the
sidebar's header, of the content's header with the sidebar hidden, and in full screen; the New menu and
Settings' list with the Mac's keys. Linux's screenshots are unchanged, and `npm run captures` changes
no image except Settings', if the Option row shows on Linux: it must not.

### Block 5 — The `.dmg`

Needs **D1, D4 and D9**. `packager` reviews it.

- [ ] `electron-builder.yml`, the launcher, the icon, and `--targets dmg` in `package.mjs`, refused off
      macOS with a sentence.
- [ ] `scripts/check-package-mac.mjs`: mounts the `.dmg` and checks the programs inside `app.asar`, the
      plugin, `spawn-helper` unpacked, executable and signed, the launcher, `arm64`, the version, no update
      feed, and that `codesign --verify --deep --strict` passes. Its logic is tested on Linux from a
      recorded listing in `tests/data/package/mac/`, with one defect injected per rule.
- [ ] The job `package` in `checks-macos.yml`: build, check, then the version, terminal, hang-up and
      integrations specs on the app copied from the mounted `.dmg`.
- [ ] The integrations off outside Applications (3.8), with its test.

**Verification:** `package` is green; the `.dmg` is an artifact of the run. On Linux, `package:check`
and `package:smoke` are green and the `.deb` lists the same files as before.

### Block 6 — The release

Needs **D5 and D6**, and the result of tasks 287 and 289.

- [x] `package-mac` in `release.yml`, on the tag: build, check, specs, `SHA256SUMS-macos`, artifact.
- [x] `draft` attaches the Mac's files after checking their own sums, or does as D6 says.
- [x] The `.dmg.blockmap` electron-builder writes beside the `.dmg` stays out of the release: it serves
      updates, and Menkar has none (`packager`, 2026-12-12).
- [x] `release-check.yml`'s rehearsal builds it too, so it is tried before a tag.
- [x] `tests/scripts/release-workflow.test.ts`: `publish.yml` names no `.dmg`, and `SHA256SUMS` lists
      only the files it lists today.
- [x] The release-reviewer's skill and `docs/release-checklist.md` name the new evidence.
- [ ] When D5's condition holds, `set` asks the human to add the checks to the ruleset.

**Verification:** a rehearsal run by `set` (1.230) ends green with the `.dmg` and its sums among its
artifacts. With an injected failure in `package-mac`, the workflow's test shows D6's behaviour.

### Block 7 — The day on the real Mac

Needs **D10**, and block 6's rehearsal with a `.dmg`. The steps are in section 8.

- [x] Before the day: `scripts/real-mac/` (prepare, run, collect), tried on a runner as far as it goes,
      and the list of checks with what each must show.
- [ ] The day. Each check with its evidence in `$MENKAR_FILES`, under the worker's name.
- [ ] The findings fixed, each with a test that fails without it when a runner can show it.
- [ ] `docs/agent-versions.md`: each agent's macOS line. D4 goes back to the human with the result on
      notifications.
- [ ] Remove the `package` job's `--grep-invert "TRM-11|TRM-23"` once both pass on the Mac (`set`, 2026-12-12).
- [ ] Remove each `test.fail(MAC, …)` once its test passes: TRM-11, LOOK-56, `ui-size` and `work-view` ×3 (the human,
      2026-12-22, task 389; the header's one is task 368). LOOK-56's cause is not proven: it reads a pixel 3 px from
      the right edge and 2 px down, perhaps outside the window's rounded corner; LOOK-63 reads one at 12 px and passes.

**Verification:** every row of section 8's table has a result. A fix that only a real Mac can confirm is
written as not confirmed until the next day there.

### Block 8 — What the user reads

Needs **D7** and block 7's result.

- [ ] `README.md` and the site in both languages: Install (the `.dmg`, the first opening, the command,
      removing it and the folders that stay), the shortcuts with both systems, the pages that name a
      Ctrl key, "What comes next".
- [ ] `AGENTS.md`, the docs of the exit table, `docs/NOT_BUILT_YET.md`; the old text to its history.
- [ ] `CHANGELOG.md`, with the human's approval.

**Verification:** `npm run ci` and `npm run site:check` are green. The Install page's steps, followed on
the real Mac or on the next one, open the app.

---

## 8. The real Mac

### Checked there and nowhere else

| What | What it must show |
|---|---|
| The `.dmg` downloaded with a browser | The system's message, Open Anyway, and the app open the second time |
| The app run from the `.dmg` or from Downloads | Whether its path changes, and the integrations off |
| Started from the Dock | The four agents found (L1) |
| Each agent, logged in | One session started, resumed, renamed and closed; a worker woken |
| Claude Code | Its process's name, `procStart` against `ps`, the socket's path, the phone's mark |
| Codex | The early bind, its socket and `codex queue` |
| OpenCode | Its server gone after Menkar quits, and after Menkar is killed |
| Cursor | `/new` followed in a folder reached through a link; the wake |
| Notifications | Shown or not with the ad-hoc signature; the click; the sound |
| The Dock and the menus | Icon, bounce, Quit with a session running, reopening with no window |
| The keyboard | The table of D2 and Option (D3), with a US and a Spanish layout |
| Agents running Menkar's programs | No second icon in the Dock when the statusline or the MCP server runs |
| The typed start (TRM-11) | Whether a pane shows the `. '<file>'` it is typed; GitHub's Mac did not (run 48972285590) |
| macOS 27, if AWS has it | The same list, the first part at least |

### The human's steps

1. **Days before:** in the AWS console, ask for a quota of 1 Dedicated Host of the chosen type in one
   region. A guide from October 2026 says new accounts start at zero; AWS's pages do not say.
2. Create an SSH key for this alone, kept outside the repository.
3. **The day, early:** allocate the host, read its price, and start an instance with the newest macOS on
   it. It takes about 6 to 20 minutes to be ready. Allow SSH from your address only.
4. Give `set` the address and the key's path. The worker sends the scripts and the `.dmg`
   (`scripts/real-mac/collect.sh send`), runs `prepare.sh` as `ec2-user`, which turns Screen Sharing on,
   and tells you the tunnel's command. You set that user's password yourself, with `sudo passwd ec2-user`.
5. Through the screen, log in to each agent once. Claude Code and Cursor keep the login in the Keychain,
   so log in from the desktop and not over SSH; a password question from the Keychain is yours to answer.
6. Answer what only a person can: Open Anyway, and the permission prompts.
7. **At the end:** the worker brings the evidence back (`collect.sh fetch`), then runs `collect.sh
   teardown`: it logs the four agents out, deletes their Keychain items, and removes the app, the agents
   and `~/real-mac`, and lists what it could not. A Keychain item it lists is yours to delete through the
   screen. Then terminate the instance, and release the host once its 24 hours have passed. Terminating
   alone does not end the charge. Delete the key.

AWS pauses the charge while it cleans the host after a stop, up to 4.5 hours on Apple silicon, and no
instance starts meanwhile: **do not stop the instance during the day**. Don't turn on FileVault: the
host then fails to boot.

**The day's cost:** D10's table, plus the disk and the address. A second day is a second minimum.

---

## 9. Sources, read on 2026-12-07

- Runners: `docs.github.com/en/actions/reference/runners/github-hosted-runners`, `…/reference/limits`,
  `github.com/actions/runner-images`. The end of Intel: its issue 13045, opened 2025-09-19.
- EC2: `docs.aws.amazon.com/AWSEC2/latest/UserGuide/` `ec2-mac-instances`, `mac-instance-launch`,
  `connect-to-mac-instance`, `mac-instance-stop`; `aws.amazon.com/ec2/dedicated-hosts/pricing/`.
- EC2's prices: `dev.classmethod.jp/en/articles/ec2-mac-m3ultra-metal-pricing-api/` (2026-07-14),
  `macrun.dev/ec2-mac-alternative` (2026-10-01), `computingforgeeks.com/ec2-mac-instance/` (2026-12-01,
  also the quota).
- Gatekeeper: `support.apple.com/en-us/102445` (2026-05-27), `support.apple.com/guide/mac-help/mh40616/mac`.
- Apple's program: `developer.apple.com/programs/`.
- Homebrew: `docs.brew.sh/Acceptable-Casks`, `brew.sh/2025/11/12/homebrew-5.0.0/`,
  `brew.sh/2026/09/13/homebrew-7.0.0/`, `github.com/Homebrew/brew/issues/20755` (also macOS 26 as the
  last for Intel).
- Electron: `electronjs.org/docs/latest/` `api/notification`, `api/app`, `api/menu`,
  `breaking-changes` (macOS 13 from Electron 44). Node: `nodejs.org/docs/latest-v22.x/api/fs.html`.

**Not found, so not claimed:** whether an ad-hoc signature is enough for notifications; whether AWS
offers macOS 27; Apple's notarization requirements, whose page did not load.

---

## Execution log

### Block 1 (menkar-t291, 2026-12-07)

**The app builds on a Mac. Of 2773 unit tests, 12 fail there in every run and one in some, and one file
cannot start.** Two runs on PR #47, with Linux's three required checks green in both: 47852623605 (job
146745029134, 12 failed) and 47854864501 (job 146753005564, 13 failed).

**What was built, beyond the block's text**

- The check is `macos / unit`. The ruleset "CI green", read with `gh`, requires `checks / ci`,
  `checks / e2e` and `checks / dco`, and none of them waits for it.
- The type check and the facts also run whichever step failed, not only Vitest and the build.
- The facts script asks two things more than the block lists: the foreground job of a shell in a
  terminal (3.2 needs `tpgid`), and what `fs.watch` reports for a folder (L24). It asks nothing off the
  hosted runner, because its window would open on a person's screen.

**The time:** 2 min 39 s for the job: `npm ci` 24 s, the type check 30 s, Vitest 69 s, the build 2 s, the
facts 17 s. Linux's `ci` took 1 min 24 s in the same run. The second run took 1 min 39 s. The limit is 15
minutes.

**The failing tests.** "Reproduced" means that the same test failed on Linux, in a copy of the tree,
with only that cause put in.

| Test | Cause | Known how |
|---|---|---|
| `core/chat/processes`: CHT-6; CHT-9, CHT-10 | L23: the temporary folder is `/var/…`, a link to `/private/var/…`. The test expects the first, and the process answers with the second | Reproduced with `TMPDIR` behind a link |
| `core/classifier/pass`: CLS-12 | L23, the same | Reproduced, the same way |
| `core/files/check`: FIL-10 | L23: `checkFile` resolves links, as it should | Reproduced, the same way |
| `core/agents/shared/zstd`: "stopping after the first line closes the file" | L21: reads `/proc/self/fd`. **With that fixed, L23 is next**: it compares an open file's path with the unresolved one | The log; L23 reproduced |
| `main/agents/claude/remote`: the whole file, 8 tests not run | L21: its setup reads `/proc/<pid>/task` | The log |
| `main/agents/opencode/server`: "it stops with the last pane released…"; "with main killed…" | L21: the test's `alive()` reads `/proc/<pid>/stat`, so it is always false | The log and the test |
| `main/agents/opencode/server`: "a port another process takes…"; "with every try's port taken…"; "a restart whose port is taken…" | **New: BSD's `wc -l` pads its number with spaces**, so the stand-in waits for a file named `go-       1` | Reproduced with a padded `wc` |
| `core/sessions/discover`: SES-1 | **New: the disk ignores case.** The test writes the same id in upper case, over the first file | Reproduced by writing the same name twice |
| `core/control/server`: "a call writes its request by rename…" | **New: the watch of a folder just made first reports the folder's own name**, and the test expects only names ending in `.json` | The facts script saw it: "rename new" in a folder named `new`, and nothing like it in one made 3 s before |
| `main/agents/codex/namer`: "the watch calls back when the rollout appears…". **Only in the second run** | **New: a change made right after `watch()` can be lost** (below). The test makes a folder at once and waits 1 s for an event that never came | libuv's source; the loss itself was not reproduced |

Only the last one points at `src/`.

**Product gap for block 2, beyond L24: on macOS a watch can miss changes.** In libuv's source (`v1.x`,
`src/unix/fsevents.c`, read 2026-12-07) `watch()` on a folder returns before its stream exists: another
thread creates it, from "now". Each new watch also destroys and recreates the one stream that all the
watches of the process share, so a watch already running may miss a change then too (inferred from the
code, not seen). On Linux a watch is in place when the call returns, and Menkar relies on that. Read in
`src/`:

| Watch | When an event is lost |
|---|---|
| Codex's rollout (`codex/namer.ts`) | **The rollout is not missed**: the join poll looks every 1.5 s while the pane waits. The session is bound and named later, perhaps after Codex gave it a title. This needs 3.2's `openFiles`: today's early bind finds nothing without `/proc` |
| `main/control.ts`, `core/control/files.ts`, `main/remote-live.ts` | Nothing is missed: they also poll, every 1 s, 100 ms and 5 s |
| **`main/pane-starts.ts`** | **No poll. After `/clear` or a resume inside the session, the tab keeps the old session** until another record is written |
| `core/sessions/service.ts` | No poll of its own. A new or changed session is not listed until the next event or refresh |
| `main/context.ts`, `main/project-files.ts`, `main/files.ts` | No poll. The reading, the list of files or the open file stays old until the next change |
| `cursor/waker.ts` | It also looks when the pane's screen changes, but only while it holds a wake |

Proposed for block 2, not decided: on macOS, each watch without a poll reads its folder again shortly
after any watch starts, and at a slow interval. `pane-starts.ts` goes first.

**Passing for the wrong reason (L21).** `alive()` is always false there, so these pass without checking
that anything ended: "on quit it stops" and one wait in "a server that dies with no tab left…" in
`opencode/server`, and `serversGone` in `tests/factories/opencode.ts`, which `prepare` and `proxy` also
use. Block 2's `processAlive(pid)` must replace them under `tests/` too, not only under `e2e/`. The runner
ended three leftover processes after the job, two `node` and one `bash`. They are probably these tests'
own, which the log does not prove.

**Skipped there:** the real reaper test (Linux only, 3.2 changes it) and one that needs `dpkg`.

**What the facts change in 3.2**

- macOS 26.7.2 on arm64. `ps` takes 48 ms in the middle of 10 runs (37 to 68) for 510 processes; in the
  second run, 21 ms for 492.
- **The columns:** `ps -axww -o pid=,ppid=,pgid=,tpgid=,stat=,lstart=,comm=`, with `comm` last because it is
  a path and may hold spaces. `sess` is 0 for every process, so rejecting `ps -o sess` was right.
- `lstart` is "Mon Dec  7 15:21:42 2026" under `LC_ALL=C TZ=UTC`, the format of 3.2's test. It has no
  fraction of a second, so a pid reused within the same second would look like the same process.
- **`comm` and `ucomm` differ for a program started through a link.** `comm` is the name it was started
  by, a path (`…/other-name`) or a bare name (`node`, for the script itself), and `ucomm` the name of the
  real file (`node`). So a `claude` that is a link to
  `versions/2.1.337` should show `claude` in `comm` and the version in `ucomm`. Block 2 reads `comm`. Not
  seen with Claude Code itself.
- `tpgid` is 0 without a terminal, where Linux has -1; `foregroundGroup` already asks for more than 0.
  `stat` may carry more letters (`S<s+`): only the first is the state.
- **Not answered: a foreground group different from the shell's [measure 2].** With `bash -mc`, macOS's
  bash left the job in its own group. With an interactive zsh fed through a pipe, `ps` no longer found the
  `script` process that held the terminal, and the log does not say why it ended. Block 2 measures it
  with a real pty (node-pty), as the app has, before `foregroundGroup` relies on `tpgid`.
- **`lsof` is fast enough for Codex's early bind:** 12 ms for one process and 15 ms for four (10 and 7
  in the second run), against the limit of 200 ms. So `openFiles` uses it on macOS. It answers with
  resolved paths (`/private/var/…`), so they are compared with the sessions folder's real path.

**What the facts change in 3.9**

- The runner has a logged-in desktop. An Electron window opened, was visible and had the focus without
  asking for it. One worker per job stays.
- **New: its screen is 1024 × 768, with 1024 × 677 free.** Linux's Xvfb is 1280 × 1024, and the app's first
  window is 1280 × 800 (LOOK-1 asserts it), so it does not fit. Block 2 decides between a larger
  resolution on the runner, if it can be set, and what each spec that sizes a window does there.

**For 3.7:** `/System/Library/Sounds` has Basso, Blow, Bottle, Frog, Funk, Glass, Hero, Morse, Ping, Pop, Purr,
Sosumi, Submarine and Tink.

### Block 2, first delivery (menkar-t310, 2026-12-11): the product and the unit tests

Built on Linux against `main` 4974e29. **Green on a Mac in its first run** (PR #68, run 48840140576): 2873
passed, 8 skipped, 210 files; the job took 2 min 52 s.

**The facts**

- **[measure 2] The terminal, with node-pty.** At its prompt the zsh has `tty` `ttys001` and `tpgid` its own
  group. With a job running, the shell, the job and its child show the same `tty` and the job's group as
  `tpgid`; the child that called `setsid` shows `??` and 0. So the hang-up reads the right group.
- **1.5 s after the shell's SIGHUP** the job is there with parent 1, `tty` `??` and `tpgid` 100000. Nothing
  ties it to its terminal any more: recording before the signal is the only way, and "the same `tty`"
  tells nothing later. **The gap stays:** a child born after the hang-up in a group of its own is missed.
- **No lost change was seen:** 10 of 10 reached the watch at 0, 50, 200 and 500 ms after it started, one
  watch at a time. The loss is known from libuv's source and from two tests that failed now and then
  (`codex/namer`, `cursor/waker`).
- The screen goes to 1920 × 1080 when asked, and stays so for the next programs of the job.
- `ps` took 57 ms in the middle of 10 runs (27 to 88) for 490 processes, and `lsof` 11 to 12 ms.

**The 8 tests skipped there:** `workflows.test.ts`, 3 (Ubuntu's bash 4); `paths.test.ts`, 2 (what an `XDG_*`
name does, which macOS does not read); `r10.test.ts`, 1 (the bytes are Linux's); `reap.test.ts`, 1 (Linux's
own session reader; `hangup.test.ts` closes a real terminal on both); `check-package.test.ts`, 1 (needs
`dpkg`, as in block 1). The report of this delivery named the first four as its deviations and left out the
other four: the two of `paths.test.ts`, new in it, and the last two, which were skipped before.

**Deviations from the plan**

- **The reaper follows the shell's terminal, not its descendants** (approved by `set`, 2026-12-11; 3.2
  is corrected). `codex` confirmed the case from Codex 0.169.0's source: its daemon calls `setsid`, is
  a child of the `codex` that started it while that one lives, and serves every client of its home.
- **`Platform` has `descendants(root, levels)`, not `processes()`.** A reading of every process on each
  poll would have changed what Linux does; its `/proc` reader goes on reading only the pane's own
  processes.
- **`tests/core/r10.test.ts` has one skip on macOS** (approved by `set`, 2026-12-11; section 6 is
  corrected). The file's other tests run there.
- **On macOS `MENKAR_DIRS_ROOT` takes the place of the `XDG_*` names** for Codex's and Cursor's MCP
  server, and is not added beside them: nothing that server reads uses them there.
- **The steps of `release-probes.yml` are not tried on macOS** (three tests of
  `tests/scripts/workflows.test.ts`, new since block 1): they run in Ubuntu's bash 4, and macOS's is 3.2.

**What the plan did not say, chosen here**

- A foreground group gets SIGHUP only when a recorded process is in it, so a wrong `tpgid` reaches
  nobody else. [measure 2] is asked by the facts script in the same delivery.
- The folder is read again 500 ms after any watch starts or ends, and every 5 s; the sessions' folders
  every 60 s, the context readings every 15 s, and Codex's rollout folders every 60 s, since the waiting
  pane is also looked at every 1.5 s. Who polls by itself gets no second timer.
- A record the reading finds is followed only when it is later than the last one that pane followed.
- The facts script also asks whether the screen can be larger, for the second delivery.

**Found**

- node-pty, once rebuilt for Electron, loads in plain Node: a Vitest test closes a real terminal on each
  system.
- A signal to another user's process (a `sudo` left in a pane) fails with EPERM, and Linux's reaper threw
  it from a timer, where nothing caught it. Both systems now log it and go on (`set`, 2026-12-11).
- A reading of the session starts still running when its watch was closed acted afterwards. It now follows
  nothing once stopped. Found by a test that failed now and then beside others.
- The second cause of block 1's list that points at `src/` was seen again: Cursor's waker missed a change
  in run 48788285467.

### Block 2, second delivery: the first e2e run on a Mac (menkar-t310, 2026-12-11)

**Run 48843616508 (PR #70):** the three `macos / e2e` jobs were stopped at their 90 minutes after 65, 66 and 65 of their 159,
159 and 158 tests. **All but three were red, for one cause:** each took about 80 s, its own
few seconds, then 15 s in the harness's close, then "Worker teardown timeout of 60000ms exceeded": the
app never ended. That is L11: `app.quit()` closes the window, whose handler holds the first close, so
Electron gives the quit up; Linux quits again when the last window closes, macOS did not. The three green
ones bear it out: two end the app with nothing that holds a close (Restart now with nothing running, and a
window closed by its own shell), and the third starts no app. Read from the run's timings and the code; no error text was printed, since the list reporter prints errors at its end and
the job never got there.

- L11's fix came into this block (above).
- **The harness kills an app that does not end when its test closes it**, by its pid, and fails the test
  saying so (`set`, 2026-12-11). One stuck quit costs its test, not 80 s and the worker. On Linux, with the
  defect put back, three tests failed in 17 s each with that sentence, and no worker was lost; without it,
  76 tests of the specs that quit passed.
- The job now prints each failure as it comes (`--reporter=line`), keeps `test-results/` when it is stopped
  too, and has 60 minutes.

**`macos / unit` was red in the same run, not for this delivery:** "SES-4 a folder created later is watched
after the scan that found it" (`tests/core/sessions/service.test.ts`) timed out. The test built the sessions
service with Node's bare watch, which on macOS can miss a change made right after it starts; the app gives
it `platform().watch`, which reads the folder again then. The test now gets the app's watch. With a watch
that never tells, it fails the same way on Linux, and passes with the reading again.

### Block 2, the second e2e run on a Mac (menkar-t310, 2026-12-11)

**Run 48861432917 (PR #70, with L11's fix):** each part ran to its end: 141 passed of 159 in 17 min, 152 of 159
in 14 min, 151 of 158 in 11 min; 30 red, 2 skipped. `macos / unit` green. By cause:

| Cause | Tests | Block |
|---|---|---|
| **The command typed into a pane's shell is cut at 1,024 bytes**: the terminal's line buffer before the shell's line editor takes over is that long on macOS (4,096 on Linux), and Codex's command with a macOS temporary path is longer | 17: `codex`, `codex-bind`, `codex-naming`, `codex-team`, `codex-worker`, `orchestration-codex` (4), `send-message` (1); and probably `cursor`'s limit-screen resume (1) | Block 2, built (`set`, 2026-12-11, option a of two): on macOS the command goes into a file of the pane's own and the shell is typed `. '<file>'` |
| The last window closed, the test waiting for the app to end: D8 keeps it in the Dock | `hangup` (2), `chat` CHT-9 | 4 |
| The menu bar, the window buttons and the title bar's height | `titlebar` LOOK-55, LOOK-56; `ui-size` | 4 |
| Ctrl+C / Ctrl+V in a field, Ctrl+click on a link | `titlebar` LOOK-59; `links` | 4 |
| No font list (L16) | `preferences-rows` PRF-7 | 4 |
| The test compared with Electron's `getPath('home')`, which on macOS ignores `HOME` | `settings` Files | 2, fixed in the test |
| A long temporary path wraps the warning over two terminal rows | `terminal` TRM-11 | 2, fixed in the test; reproduced on Linux with a long `TMPDIR` |
| `running` read right after the tab goes, while macOS's hang-up waits for one reading of the processes | `projects` PRJ-16 | 2, fixed in the test with a poll |

### Block 3 (menkar-t310, 2026-12-11)

- **3.3 corrected:** the step's condition is macOS, no terminal on stdout and not under the e2e suite, not
  "packaged" (`set`, 2026-12-11), so the block's spec can see it on the app the suite runs. A unit test holds
  that only those facts decide.
- The shell gets `-l -i -c` and a script that prints `/usr/bin/env -0` between two random markers; its
  group is killed at 5 s. Its stand-ins in `tests/main/loginenv.test.ts` run on Linux too.
- The pane's shell starts with `Platform.shellArgs`: `-l` on macOS, none on Linux.
- **Not yet on a Mac.** The spec `e2e/login-shell.spec.ts` runs there only.

**Run 48972285590 (PR #74):** `e2e/login-shell.spec.ts` passed on the Mac both ways: found with the step,
"No sessions found" without it. `macos / unit` green. 13 red in all: the 9 of block 4, as before, and:
- r10 "startPaneHeld's assembly" (×2): the pane's login shell takes its PATH from macOS's `/etc/paths`, so the
  recorded environment shows a PATH Menkar did not set. On macOS the PATH is now the shell's, as `PWD` is.
- scroll TRM-59: a login bash's `/etc/bashrc` sets a prompt of the machine's name and folder. The harness gives
  the test HOME a `.bash_profile` with bash's own prompt on macOS, as Linux's has.
- terminal TRM-11: the screen shows no `. '<file>'` on the Mac, also in #72's own run, before the `-l`. Not
  explained without a Mac: it stays red, logged for block 7 (`set`, 2026-12-12), and section 8 lists it.


**Run 48976467172 (PR #74, merged as 9636a3d):** r10 ×2 and scroll TRM-59 passed on the Mac; block 3 is closed.
11 red: block 4's 9 and TRM-11, as before, and `cursor` "a Cursor worker on its free-requests limit screen is
not restarted by wakes in a loop" (the resume after the Backspaces did not come in 20 s), green on the Mac in
#74's two earlier runs and on Linux.

### Block 4 (menkar-t310, 2026-12-12)

**The `cursor` red of run 48976467172:** red again in its re-run (attempt 2), so two probes ran on 9636a3d with
only that test, five times each, keeping the app's log: with the test HOME's `.bash_profile` 5 of 5 green
(run 48980579944), without it 2 of 5 red (run 48980577308). Not the `.bash_profile`. Each red logs "a session not
found in its agent's files is not restarted" for the worker at the emptied box, about 7 s after its start: the
sessions list had not yet found its Cursor transcript. On the Mac that list rests on watches that can miss a
change, and its own reread is every 60 s. A product defect, intermittent. The probes' branches are deleted.
- Taken (`set`, 2026-12-12): when the session is not in the list, the restart for wakes asks for one rescan, once
  per session and wake, logged, before it gives up. In this block's PR, with `workspace.ts`, after task 296.
- Not taken: a shorter reread of the sessions' watches on the Mac (60 s to 5 s), a full scan of every agent's
  folders every 5 s for a lag only a new session shows.
- For block 7's list, unchanged: the other readers of `sessionInfo` that a session not yet seen reaches in
  `src/main/workspace.ts`: `replyOf` (last_reply answers no reply), the parent's wake at a turn end and the
  team updates' routing (no transcript to read), `resumeSpec` (restored as missing: a shell with one line), the
  orchestrator's inbox (no transcript), `sessionName` (the started name, else the id's start).

**The Mac's own behaviour in the specs (`set`, 2026-12-12):** a test whose expected value is Linux's keeps its
lines and is skipped on the Mac, naming its twin; the twin, Mac only, writes the Mac's values out. Done for
Settings' keycaps, LOOK-55 (the menu), hangup ×2 and CHT-9 (the app runs on with no window). The four tooltips
follow with the catalogs' change. The drawer's key is Ctrl+` on both, so its test needs no twin.

**The restart's rescan:** `knownAfterRescan` (`src/main/known.ts`) reads the agents' folders once more when the
session is not in the list, logged, before the restart gives up. `cursor.spec.ts:569` is expected green from this
block's run on, read there 3 times out of 3.

**3.7, from the facts' probe (run 48982316834, 2026-12-12):**
- `afplay` played Tink.aiff to its end in 2391 ms, exit 0: it is started and not waited on, one at a time for
  each sound (`src/main/platform/sound.ts`), as `paplay` now is on Linux.
- The sounds: Ping.aiff for a blocked session, a call to look, and Glass.aiff for a done one, a soft close.
  Proposed as my choice; kept by the human (decision 1.244, 2026-12-12).
- `queryLocalFonts()` in a window loaded from a file: 528 fonts in 180 families, with no gesture, with one, and
  with a handler, which was asked `check local-fonts` alone: nothing asks a person. The families whose i and W
  are as wide: Andale Mono, Ayuthaya, Courier New, Menlo, Monaco, PT Mono and Wingdings 2. Wingdings 2 draws
  pictures of one width, which no width tells apart, so `monospaceFamilies` drops it by name, as it drops
  emoji and symbol fonts on Linux (wingdings, webdings and dingbats added). Linux's list on the build machine
  is the same seven families before and after.
- A notification the system did not show: logged once, and the Dock bounces in its place.

**Checked on Linux, 2026-12-12, in a clean clone of main b8875ed with this block's paths:** `npm run ci`, every
step passed (Vitest 2969 passed, 2 skipped). The touched specs and those that read what changed, 2 workers: 300
passed, 10 skipped (the Mac twins). `npm run captures`: none of this block's images changed. `usage-spend`, both
languages, is taken while the view still loads, on main as well: it is not this block's. The Mac twins and
`cursor.spec.ts:569` are first read on the Mac in this block's PR run.

**#76's run on the Mac (48986141613):** the twins, `last-window`, `full-screen` and `option-key` passed.
`cursor.spec.ts:570` (the limit test, was 569) passed: 1 of 3. 12 red:
- Corrected in the next PR: FIL-14 (its first key is the terminal's own Ctrl+S, not the file's save); PRF-7 (no Mac
  has DejaVu: a twin with Menlo); LOOK-13 (a twin: the header keeps the buttons' 78 px); `pending-starts` ×2 (the
  app outlives its last window there: the test quits it as a Mac does, so its relaunch runs).
- For block 7, on the real Mac: the 270 px sidebar of `work-view` ×2, clipped by those 78 px (the sidebar's minimum
  on a Mac goes to the human once the real look is seen); LOOK-56 and `ui-size`, the buttons' strip, which macOS
  draws and sizes itself; `cursor.spec.ts:355`, restarted where its message was to ride the SLOW turn's end, read as
  the test's race on a slow runner; TRM-59, where macOS bash printed "child setpgid … Operation not permitted" in
  the output.

**#77's run on the Mac (48988319453):** `pending-starts` ×2 passed: the restart of a first prompt lost to a
closed Menkar works on the Mac too. FIL-14, LOOK-13's twin and PRF-7's twin passed. `cursor.spec.ts:570`: 2 of 3.
Red, for block 7: the five above, and TRM-23/24, whose find bar did not scroll to its match (green in #76).

**#79's run on the Mac (48994829049):** `unit` green (the package targets' default is Linux's). `cursor.spec.ts:570`
passed: 3 of 3, settled. Red, all of them block 7's list above: TRM-11, LOOK-56, `ui-size`, `work-view` ×2.

**#84's run on the Mac (49120595391, plans and probes only):** the five above, and PRF-7's Menlo twin
(`preferences-rows.spec.ts:95`): the Font select never offered Menlo within 30 s ("did not find some options"),
green in #77. For block 7: whether the font list can come late or without Menlo on a Mac.

**#93's run on the Mac (plan 50 block 8):** the five above, and `codex-team.spec.ts:148` once: the resumed Codex
worker's second start did not come within 15 s (green on Linux in the same run). For block 7: a slow runner or a
real wait.

### Block 5 (menkar-t310, 2026-12-12)

- Three probes on `macos-26` (runs 48988613909, 48989481383, 48990564331), each read before the next:
  - the executable is `Contents/MacOS/menkar`, and electron-builder's own `CFBundleVersion` is `1.0.1.638`, not
    a valid one: the bundle's is the commit count alone (`packager` agreed);
  - `codesign --verify --deep --strict` passes, every Mach-O file is signed ad hoc with the hardened runtime,
    `spawn-helper` unpacked and `0755`;
  - the launcher, through a link, prints `menkar --version` and runs `usage` as plain Node;
  - node-pty's `darwin-x64` and `win32-*` prebuilds were packaged: `mac.files` leaves them out of the `.dmg`
    (`packager`'s (b); the `.deb` and `.rpm` are task 318's).
- `tests/data/package/mac/` is the third probe's own `--record`. The `.deb` lists the same 319 files with the same
  modes before and after (clean clones of main); the `.rpm` was not built here (no `rpmbuild`).
- In the third probe's `package` job the four specs ran on the app copied out of the `.dmg`: version and hang-up
  passed; three integrations specs were refused, correctly, because the copy was outside Applications. The job
  now copies it into `/Applications`, and the refusal applies to a packaged app alone. TRM-11 is block 7's.

**#78's run on the Mac (48992641923):** with `CSC_FOR_PULL_REQUEST` the pull request's `.dmg` is signed and
verifies ("1.0.1 (640), 820 entries, arm64, signed ad hoc, verified"); version, hang-up and the three integrations
specs pass on the app in `/Applications`. TRM-11 and TRM-23/24 (find; red at two different lines in #77 and here)
fail on the Mac packaged or not: the `package` job leaves them out until block 7 (`set`, 2026-12-12); the e2e job
still runs them.
Linux's packages with block 5: the release rehearsal 48992347971 built `.deb` 319 entries and `.rpm` 323, as
main's last rehearsal (48084343016) did; `package:check` passed on both. The `.deb` was also compared file by
file, modes included, in clean clones: the same.

### Block 6 (menkar-t310, 2026-12-12)

- **One workflow for the `.dmg`, `package-macos.yml`** (`packager` and `set`, 2026-12-12), called by
  `checks-macos.yml`'s `package`, `release.yml`'s `package-mac` and `release-check.yml`'s `build-mac` (a
  rehearsal only): the Mac's steps in one place, not three copies that drift. `contents: read`, no secret, no
  environment, asserted by a test. `CSC_FOR_PULL_REQUEST` only on a pull request's build (`packager`).
- Its artifacts: `packages-macos-<label>` (`Menkar_<version>_arm64.dmg`, `Menkar_arm64.dmg`, `SHA256SUMS-macos`,
  each named, so no `.blockmap`) and `package-check-macos-<label>` (`package-listing/`, `test-results/`, also when
  red); the label is the tag, or the commit's first 8 hex digits. A pull request's run no longer has `macos-dmg`.
  `SHA256SUMS-macos` is checked on the Mac before the upload, and again in `draft`.
- **D6a:** `draft` needs `package-mac` and runs when it failed. A red Mac, or Mac files that fail their sums,
  leave the `.dmg` out, with a warning and a line in the step summary. `release-workflow.test.ts` runs the draft
  step's own script with a `gh` that records its arguments: a green Mac, a red one, tampered files. Linux's jobs
  and their names are unchanged; `draft` is the only one that waits for the Mac. `SHA256SUMS` and `publish.yml`
  name no Mac file.
- **Missed in block 5:** no check read what the `.dmg`'s `app.asar` holds. `mac.files` held only an exclusion,
  so electron-builder added `**/*` and the `.dmg` of #78 carried the whole repository (1718 entries). Found by
  `packager`; its task 318 fixes `mac.files`, adds the `app.asar` rule to `check-package-mac` and records the data
  again.


### Block 7, the preparation (menkar-t310, 2026-12-13)

- `scripts/real-mac/`: `prepare.sh` and `run.sh` run on the Mac, `collect.sh` (`send`, `fetch`, `teardown`) on the
  human's machine, and `teardown.sh`, streamed to the Mac by `collect.sh teardown`. The host and the key are
  arguments. `checks.md` holds the checks: each row of section 8 has an id, plus `run.sh`'s steps.
- The agents are installed by the consultants' answers of 2026-12-13, each at its descriptor's validated version
  (a test keeps them equal), each against a sum. Claude Code: its installer, which checks the binary against the
  version's manifest itself; prepare also compares the binary with the manifest and reads its signature. The
  manifest's GPG signature is not checked, since a stock Mac has no `gpg`. Codex: the standalone package against
  a pinned sum. OpenCode 2: the release's zip against a pinned sum, because its installers check nothing. Cursor:
  its installer's own steps at the pinned version, against the `.sha256` beside the tarball, which Cursor serves
  but does not document. Claude Code is kept at its version with `DISABLE_UPDATES=1`. Cursor's TUI may still
  update itself (1.213): AGENT-1 reads `--version` again.
- **Not as the shape said:** prepare installs no app. DMG-1 installs it, from Safari, so its first opening is
  Gatekeeper's real one. The `.dmg` is served by `python3 -m http.server` on the Mac.
- `run.sh` does not resize the screen, since the human watches it. A spec that fails on the window's size is run
  again after `macos-screen.swift`.
- The specs need ec2-user logged in on the screen. `run.sh` checks the console's user and skips them otherwise.
- **Tried on a runner**, two probes on `macos-26` (macOS 26.7.3), with the scripts as the human will run them,
  without Screen Sharing and with no agent logged in:
  - **49113327351:** prepare stopped at its own signature check. `codesign -dv` prints no `Authority` line; it
    takes `-dvv`. Fixed.
  - **49114254517, green:**
    - prepare checked the `.dmg`'s sums and Node v22.24.0's. It installed Claude Code 2.1.346, codex-cli 0.169.0,
      opencode v2.5.1 and cursor-agent 2026.11.13-eacade1, each passing its sum.
    - The login shell found all four, with `DISABLE_UPDATES=1`.
    - `run.sh`: facts, package and app passed. The app is `Signature=adhoc`, "valid on disk", and Gatekeeper
      answers "rejected".
    - `reds` failed on TRM-11, LOOK-56, `ui-size` and `work-view` ×2, the hosted Macs' known reds. TRM-23 and
      TRM-59 passed. `packaged`: 45 passed, 4 skipped, and TRM-11 failed.
    - teardown left nothing.
  - **Not tried on a runner:** Screen Sharing, `collect.sh` (no ssh) and every by-hand check.
