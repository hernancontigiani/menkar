# Plan 48 — the release check, automated (1.219)

> **Status:** written 2026-11-28 by `menkar-t240` (task 240); reviewed by `menkar-t241` (task 241,
> `prompts/reports/menkar-t241-review-48.md`); the review folded in by `menkar-t244` (task 244),
> checked against `4c2cb44` (the triggers on, 4 e2e workers). **D1–D14 open** (§3): each has
> options and one recommendation, for `set` to bring to the human. **Blocks 1 and 2 depend on no D-item.**
> Block 0 needs D2. Block 3 needs D3, D6 and D12. Blocks 4–8 name the D-items they wait on.
>
> **Comes from:** decision 1.219 (`plans/00-STATUS.md` §1, the human, 2026-11-28, topic 114);
> `menkar-t239`'s classification of today's checklist (a file outside the repository; what this plan
> uses from it is named in §2.7); answers of `packager`, `claude-cli`, `codex`, `opencode` and
> `cursor` to `menkar-t240` and `menkar-t244` (2026-11-28), quoted where used.
>
> **Modifies:**
> - `docs/release-checklist.md`: rewritten.
> - Plan 28 §6 step 15: "run `docs/release-checklist.md` on the draft's files" becomes "read the
>   release-reviewer's report, then Publish".
> - `.github/workflows/release.yml`: `package` hands its files on as a run artifact; a job `check`;
>   with D11 = gate, the draft moves to a job `draft`.
> - `.github/workflows/publish.yml`: a job `repository`, and with D8 a job `site`.
> - `tests/scripts/workflows.test.ts`: its write and `publish.yml` rules change (block 4, block 5).
> - `e2e/app.ts`: a `sandbox` option. `e2e/captures/captures.run.ts`: a release mode.
> - With D8 = (a) only, `.github/workflows/docs.yml` (the site's file: `set` hands that edit to
>   whoever owns the site).
>
> **Exit — where each part goes when executed:**
>
> | Part | Goes to |
> |---|---|
> | What the human still does at a release (Publish; Remote Control from a phone, optional; the one-time acts of §2.8) and what the machine does instead | `docs/release-checklist.md`, rewritten; the old text verbatim to `docs/history/release-checklist.md` |
> | How `release:check` checks, installs, starts, smokes, photographs and removes; why a runner VM and not a container; the sandboxed start; the repository install after Publish; the runner's measured values | `docs/packaging.md`: "Checks" and "Cutting a release" rewritten (the sentences "The sandbox itself is the human's check" and "a session never installs the package" leave for its history, replaced by the throwaway-host rule) |
> | `release-check.yml`, the `check`/`draft`/`repository`/`site` jobs, the rehearsal, the evidence artifact, `release:probes` | `docs/toolchain.md`: the hosted CI table and a "Release check" section |
> | Which agent probes run on every release and which on a new agent version; the real-model runs (D5) | `docs/agent-versions.md`, a section "On a Menkar release" beside "On a new version of an agent"; each probe folder's `README.md` |
> | The release-reviewer's role: what it reads, what it must look at, what a finding is, its baseline | `.claude/skills/release-reviewer/SKILL.md` (a role skill, like `packager`'s) |
> | The D-items' answers | `plans/00-STATUS.md` §1, one row each (or one row for all), dated |
> | What is dropped and deferred with its trigger (notifications on a real server, a real Claude model, a pixel diff, agent probes on runners, `prompt-hook` on the release's own `statusline.js`, per D10 the Wayland session, per D2 the KVM image) | `docs/NOT_BUILT_YET.md` |
> | Rejected alternatives (§2.6) | `docs/packaging.md` "Checks" (runtime) and `docs/toolchain.md` (workflow), one line each |
> | The rest | `git log` |

## 1. Decided, used as given

- **1.219** (the human, 2026-11-28): the release check is automated before 1.0. A script,
  `npm run release:check`, takes the draft release's packages and, on a throwaway host with a
  virtual display, installs them, starts the installed app, runs the package's smoke against it,
  and removes it; after Publish it installs from the repository. The real-agent probes
  (`scripts/agent-probes/`) run in throwaway homes with copies of the human's logins. Screenshots
  of the key screens are taken. A **release-reviewer** session reads the screenshots and logs and
  reports pass or findings. **The human's part is Publish**, plus Remote Control from a real phone
  when they want it. Codex with a real OpenAI model only if ready before 2026-12-14, else in 1.1;
  1.0 does not wait for Cursor (1.216).
- **1.216**: Cursor ships in 1.0 as a worker, not as an orchestrator. Its re-check after 2026-12-14
  is `cursor`'s task 226, not this plan's.
- **1.218**: 1.0 is Linux only; macOS is 1.1's (out of scope).
- **1.213**: Cursor has no stand-in model; its probes spend the human's real requests, asked for
  per run.
- **1.210**: the human has no model provider credentials for OpenCode; its probes use the stand-in.
- **Plan 28, as of `4c2cb44`:** the triggers are on.
  - `release.yml` runs on a pushed `v*` tag and makes the draft; `publish.yml` runs on a published
    release (not a prerelease) and uploads to Cloudsmith from the `packages` environment; `pr.yml`
    runs on pull requests. Anything else runs by hand or is called.
  - `tests/scripts/workflows.test.ts` asserts each file's triggers.
  - The e2e suite runs with **4 workers** on the `ubuntu-24.04` runner (4 vCPU, 15.7 GB): green
    twice, in 320 s and 327 s (plan 28's log; `checks.yml` sets `MENKAR_E2E_WORKERS: '4'`).
  - Still to land: the 1.0 commit and the tag.
  - **Running a workflow by hand is the human's** (plan 28 §6: "No session does any of these"),
    unless the human gives the go for one run, as for the OIDC check of 2026-11-23.
- `AGENTS.md`:
  - The agents' data is never rewritten.
  - The human's `~/.claude`, config and sessions are not touched to set up a test.
  - A session sees the UI through Playwright under `xvfb-run`, never on the human's display.
  - Processes are stopped by PID.
  - Workers do not commit.

## 2. Goal, what exists, and the design

### 2.1 Goal

At a release, the human's only act is Publish. Everything today's checklist asks of the human is
either done by a machine, with its evidence kept and **tied to the bytes it judged**, or dropped
with its why (§2.7). A release-reviewer session reads the evidence and writes pass or findings,
including the half that runs after Publish. `set` brings the report to the human, and the human
publishes. **The first real run of every stage happens before the 1.0 tag**, on a rehearsal
(§2.4 D).

### 2.2 What exists (verified in the tree at `4c2cb44`)

- `.github/workflows/release.yml`:
  - Jobs `verify` → `checks` (calls `checks.yml` on the tag) → `package`.
  - `package` builds the `.deb` and the `.rpm` with `MENKAR_FLAVOR_BUILD: menkar` and
    `fetch-depth: 0`, runs `package:check` and **`package:smoke`**, writes `SHA256SUMS`, and runs
    `gh release create --draft`. It is the only job with `contents: write`
    (`workflows.test.ts:106`).
  - Triggers: `push: tags: ['v*']` and `workflow_dispatch` with an input `tag`.
- `.github/workflows/publish.yml`:
  - One job, `upload` (environment `packages`, `contents: read` + `id-token: write`): it downloads
    the release's packages, runs `sha256sum --check --strict`, tries OIDC (`id: oidc`,
    `continue-on-error`) with the API key as fallback, echoes which credential uploads, then
    `cloudsmith push deb|rpm --republish`.
  - **`workflows.test.ts:198-210` requires every job of `publish.yml` to be in `packages` with
    exactly those permissions.** A `repository` or `site` job breaks it, so block 5 rewrites it.
- `.github/workflows/docs.yml`: `workflow_dispatch` only. Job `build` (`site:check -- --release`),
  then `deploy` in the `github-pages` environment with `pages: write` and `id-token: write`. Its
  checkout has no `ref`: run by hand, it builds the ref it is run on.
- `workflows.test.ts:66-93`: `push`, `pull_request` and `release` are each allowed in one file
  only; any other workflow may have `workflow_dispatch` or `workflow_call` and nothing else. A
  new `release-check.yml` (call and dispatch) passes as is.
- `npm run package:smoke` runs `MENKAR_E2E_EXECUTABLE=release/linux-unpacked/menkar xvfb-run -a env
  MENKAR_E2E_XVFB=1 playwright test`.
  - `e2e/app.ts:79-88` launches `executablePath` with `--ozone-platform=x11`, a throwaway
    `HOME`/XDG, `WAYLAND_DISPLAY` removed and `XDG_SESSION_TYPE=x11`.
  - `launchApp` has no sandbox option.
  - **Playwright adds `--no-sandbox` itself** unless `chromiumSandbox` is set
    (`node_modules/playwright-core/lib/coreBundle.js:46093-46094`, 1.65.1, checked by `packager`
    and `menkar-t241`). So every smoke test today runs unsandboxed.
- `playwright.config.ts`: `testDir: './e2e'`, so any `*.spec.ts` under `e2e/` joins `ui-check`.
  `workers` comes from `MENKAR_E2E_WORKERS`, default 4. `retries: 0`.
  `playwright.captures.config.ts`: `testDir: './e2e/captures'`, `testMatch: 'captures.run.ts'`.
- The site's captures, `e2e/captures/captures.run.ts`, walk `SCENES` and write the `CAPTURES` of
  `registry.ts:27-47` (21 slugs) per locale and theme to `RAW = /tmp/menkar-captures/raw` (`:24`).
  The walker is tied to the tree's build in five places:
  - `:69`: it refuses `MENKAR_E2E_EXECUTABLE`.
  - `:138`: `identify` asserts `app.getAppPath()` is the tree (`resolve('.')`).
  - `:74-79`: the seed is laid at `FIXED_NOW`, 2026-11-18 15:00 UTC (`:34`).
  - `:81` with `fixed-clock.cjs`: the clock shift goes in by `-r`.
  - `:91` and `:112-135`: `fixedClock` fails the run unless main, a worker thread and the window all
    read within 10 minutes after `FIXED_NOW`.

  The signed-off images live in `site/src/assets/captures/<locale>/<theme>/<slug>.png`.
- The probes (`scripts/agent-probes/*/README.md`):
  - `claude/`: six `.mjs` probes on the installed `claude` against a stand-in API. **None runs the
    built app**: `permission.mjs` loads `src/core/agentstate/detect.ts`, and `prompt-hook.mjs` runs
    `src/core/context/statusline.ts` through Vite (`claude-cli`, 2026-11-28). `all.mjs` takes
    4 min 25 s.
  - `opencode/`: the Playwright specs `alone`, `worker` and `usage`, driving a packaged build
    (`MENKAR_E2E_EXECUTABLE`) with the real `opencode` and a loopback stand-in; about 2 min. They
    import `e2e/app` and `e2e/fixtures` by relative path (`lib.ts:18-19`), so they test the tree
    they sit in.
  - `cursor/`: `worker`, `waker` and `alone`, on the human's real Cursor login (a copy of
    `~/.config/cursor/auth.json` in the run's XDG config, removed with it). **`lib.ts` hardcodes
    the sandbox flavour in four places** (lines 24, 160, 163, 165). **What one run costs is not
    measured** (`cursor`, 2026-11-28): Cursor shows no count, and task 226's runs used up the Free
    month before they finished.
  - `codex/`: only `responses-standin.mjs`. **Task 167's real-check specs are not in the tree**:
    they lived in a scratchpad that was wiped (`codex`).
    `docs/agent-versions.md:159-161`'s `rc/*.spec.ts` is in **OpenCode's** row and is stale there
    (now `scripts/agent-probes/opencode/`). Codex's "How to repeat" names task 167's lost specs.
- `src/main/startup.ts:19-27`: the first window shown logs the `start timings` notice, with
  `first_window_shown=` in its fields at the default level. **The app writes no line at a clean
  exit.**
- A fresh `HOME` shows "No session open" (`src/core/i18n/en.ts:187-188`), with no terminal.
- `tests/data/package/apparmor-profile` is the recorded rendering of the AppArmor profile.
  **`resources/apparmor-profile` does not exist**: electron-builder renders the profile when it
  packages.
- `docker` 28.5.1 is installed here, and the human's user is in the `docker` group. Claude Code's
  permission classifier allowed one `docker run` on 2026-11-28 and refused an earlier worker's. A
  design that needs local `docker run` cannot count on it. There is no `podman`.
- `prompts/reports/` is not tracked by git (0 files in `git ls-files`). A report there lives as long
  as the human's tree does.

### 2.3 What contradicts the task's premise (reported, not patched)

1. **A container cannot run the installed app the way the human's Ubuntu runs it.**
   - AppArmor profiles do not load inside a container, and Docker's default seccomp refuses
     `unshare --user`, so the post-install sets `chrome-sandbox` to **4755** there (`packager`,
     measured 2026-11-20; `$MENKAR_FILES/packager-t132-containers.txt:60-68`).
   - A sandboxed start in a container worked only with `--security-opt seccomp=unconfined` and as
     a non-root user (same file, `:89-104`).
   - A container start proves the setuid helper, not the human's path (the profile plus a user
     namespace).
   - 1.219 says "in a throwaway container". This plan reads it as **"on a throwaway host"**: a
     GitHub runner VM for the `.deb` (D1), with containers kept for what does not depend on the
     kernel (Depends on a stock image, Fedora, the repository).
2. **Only Cursor's probes use the human's login.** Claude's, Codex's and OpenCode's run against
   stand-ins and need none. "With copies of the human's logins" applies today to Cursor alone;
   whether a real-model run joins it is D5.
3. **Claude's probes do not test the release, and Codex has no probe runner.** Running "the probes
   on the installed build" needs three things:
   - for Cursor, a fix (the flavour);
   - for Codex, a port (a worker-day, `codex`);
   - for every probe, running it from an export of the tag (L5 of the review), not from the shared
     tree.
4. **No session runs a workflow** (plan 28 §6). The `check` job inside `release.yml` needs nobody,
   because a pushed tag starts it. **The rehearsals before the tag** (block 0 and §2.4 D) need the
   human's run or the human's go (D2).

### 2.4 The design

There are two halves, because they need different hosts.

**A. The machine half — `npm run release:check`** (`scripts/release-check.mjs`, with its modules
under `scripts/release-check/`). It takes a folder of packages, never a tag to download, so it
never needs a token (D11).

```
release:check --packages <dir> (--tag vX.Y.Z | --rehearsal <sha> | --local) [--out <dir>] [--only <stage,…>]
release:check --repository --tag vX.Y.Z [--out <dir>]
release:check --bind <evidence-dir> --probes <probes-dir> --sums <SHA256SUMS>
```

**The mode** is `release` (with `--tag`, run only by `release.yml`), `rehearsal` (run by
`release-check.yml` by hand) or `local` (a developer's machine). It is written in `summary.json`.
**In `release` mode any `skipped` check fails the run**; in the other two a skip is allowed and the
summary says "not a release result".

**Where each stage runs.** Host stages install on the machine they run on. Container stages
install only inside a throwaway container they start.

| Stage | Kind | `release` / `rehearsal` (runner) | `local` |
|---|---|---|---|
| verify | none | runs | runs |
| deb, start, remove | host | on the runner VM | in a dev container, VM-only checks `skipped` |
| depends, rpm, repo | container | Docker on the runner | Docker here |
| sandboxed | host | on the runner | `skipped` ("needs the runner") |
| smoke, shots | host | on `/opt/Menkar/menkar` | on a `dpkg-deb -x` extraction, unsandboxed |

**The throwaway-host guard** (`host.mjs`), checked before any host stage runs a command:
- it requires `GITHUB_ACTIONS=true` and `RUNNER_ENVIRONMENT=github-hosted`;
- it refuses when `dpkg -s menkar` reports the package installed (L6), so stage remove can never
  reach a machine that already has Menkar;
- a container stage never runs `apt`, `dnf` or `sysctl` except as arguments of `docker run`;
- in `local` mode, host stages go to a dev container. That container is started with
  `--security-opt seccomp=unconfined` (a Fedora-like host, and the only setting under which a
  container start was sandboxed, §2.3.1). In it, a non-root user `tester` (made with `useradd`,
  commands run with `su`) runs the stage's shell script through `docker exec`, with no Node
  inside. The script installs `xvfb`, `xauth`, `x11-utils`, `dbus-x11` and `xdotool` with apt
  (`packager`'s measured recipe).

Each host stage is a shell script, `scripts/release-check/sh/<stage>.sh`, run directly on the
runner and through `docker exec` in a dev container, so both runs execute the same commands.

Stages, each writing its checks to the evidence folder (§2.5):

1. **verify** — in `--packages <dir>`:
   - `sha256sum --check --strict SHA256SUMS`;
   - the `.deb`'s `Version` (`dpkg-deb -f`) and the `.rpm`'s `Version-Release` agree with each
     other and, with `--tag`, with the tag's version plus a build revision;
   - **each file's SHA-256, name and full Version are recorded in `summary.json`'s `packages`**
     (H5).

   With `--rehearsal` or `--local`, `verify.version-matches-tag` is `skipped`.
2. **deb** — on the runner VM:
   - `kernel.apparmor_restrict_unprivileged_userns` is set to **1** and read back as 1, whatever the
     image's default, so the condition is stock Ubuntu 24.04's;
   - `apt-get install -y ./menkar_*.deb`;
   - asserts: the launcher file, the icon, `/usr/bin/menkar` → `/opt/Menkar/menkar`,
     `/etc/apparmor.d/menkar`, **`aa-status` lists `menkar`**, `chrome-sandbox` mode `0755`, and
     `menkar --version` equal to the `.deb`'s Version.
   - VM-only checks, `skipped` in a dev container: `deb.sysctl` and `deb.apparmor-loaded`.
     `deb.chrome-sandbox-0755` holds in the dev container too, because it runs with
     `seccomp=unconfined`, where `unshare --user` works (`packager`, measured 2026-11-28; in a
     default container it is 4755, §2.3.1). There it proves the user-namespace path without
     AppArmor, not the human's.

   If the runner has no AppArmor, D2's fallback decides.
3. **depends** — the same `.deb` in a stock `ubuntu:24.04` container, started with
   `--security-opt seccomp=unconfined`. A missing `Depends` never fails an install; it fails the
   first start (the `libasound` case of 2026-11-16, `docs/packaging.md:30-33`). So the stage checks
   the libraries, not apt (H1):
   - `apt-get install -y ./menkar_*.deb`;
   - `ldd` on every ELF file under `/opt/Menkar` (chosen with `file`, so node-pty's darwin and win32
     prebuilds, which `ldd` calls "not a dynamic executable", are left out), with no `not found`
     line. That covers `menkar`, `chrome-sandbox`, `chrome_crashpad_handler`, `libffmpeg.so`,
     `libvk_swiftshader.so`, the bundled `libvulkan.so.1` and node-pty's Linux `.node` files.
     `packager` measured zero `not found` on 0.1.0-514 (2026-11-28), so there are no exceptions;
   - `menkar --version` as a non-root user in that container prints the Version.

   **Why `seccomp=unconfined`:** `menkar --version` still starts Chromium's zygote, which in a
   default-seccomp container dies with exit 133 ("Failed to move to new namespace … Operation not
   permitted", `packager`, measured 2026-11-28). The stage would then fail for a reason that is not
   `Depends`. The seccomp profile does not change which libraries resolve.
4. **start** — as a normal user with a fresh `HOME`, under `xvfb-run` and `dbus-run-session`:
   - `gtk-launch menkar` (the launcher's own `Exec`, not a command we type);
   - wait for `first_window_shown=` in `$XDG_CACHE_HOME/menkar/menkar.log` (at most 60 s, a constant
     its test asserts) and for the window (`xdotool search --onlyvisible --class menkar`);
   - read `/proc/<pid>/cmdline` of the main process and every child: **no `--no-sandbox`**;
   - **and a renderer's `/proc/<pid>/status` shows `Seccomp: 2`** (L7: the sandbox present, not
     only a flag absent);
   - take a full-screen shot, `shots/first-start.png`: it proves a window, not a terminal (M2);
   - stop the app by PID with SIGTERM and **wait for the process to exit**, at most 10 s, then
     SIGKILL and a failed check (L1).

   Chromium aborts at start when no sandbox is usable, so a window with no `--no-sandbox` and
   seccomp on is the proof.
5. **sandboxed** — `e2e/release/sandboxed.run.ts` (new), launched with `launchApp({ sandbox: true
   })`, which sets Playwright's `chromiumSandbox: true`, against `/opt/Menkar/menkar`
   (D3). It checks that the app starts, that **a terminal pane runs a command and shows its
   output**, that a second window opens, and that the renderer's cmdline has no `--no-sandbox`. It
   runs with its own config, `playwright.release.config.ts` (`testDir: './e2e/release'`,
   `testMatch: '*.run.ts'`), like the captures, so `ui-check` never picks it up (L4).
6. **smoke** (D12) — the full e2e suite on the installed binary, as `package:smoke` runs it:
   `MENKAR_E2E_EXECUTABLE=/opt/Menkar/menkar`, unsandboxed as Playwright does it, with 4 workers
   (the count measured on this runner).
7. **shots** — the captures walker on the installed binary in its **release mode** (block 3):
   - `MENKAR_CAPTURE_OUT=<evidence>/shots` allows `MENKAR_E2E_EXECUTABLE` and writes there;
   - `identify` expects `<dirname(executable)>/resources/app.asar` as the app path;
   - the seed is laid at the run's real instant, and `fixedClock` asserts the three clocks near
     that instant, unless block 3 measures that the packaged binary honours `-r`, in which case
     the fixed instant is kept;
   - `CAPTURE_ONLY` is set to D6's slugs.

   Without `MENKAR_CAPTURE_OUT`, `npm run captures` stays as it is today.
8. **remove** — `apt-get remove -y menkar`:
   - the launcher, `/opt/Menkar`, `/usr/bin/menkar` and `/etc/apparmor.d/menkar` are gone;
   - the profile is no longer listed by `aa-status` (VM-only). electron-builder's after-remove
     runs `apparmor_parser --remove … || true` and then deletes the file (`packager`,
     2026-11-28). The `|| true` means a failed unload does not fail the remove, so the check reads
     `aa-status`, not the file;
   - the user's `~/.config/menkar` and `~/.local/share/menkar` from stage 4 are still there.
9. **rpm** — in a `fedora:latest` container with `--security-opt seccomp=unconfined` (a Fedora
   host's behaviour, `docs/packaging.md`):
   - `dnf install -y ./menkar-*.rpm`;
   - `rpm -q menkar` equal to the `.rpm`'s Version-Release;
   - `/usr/bin/menkar` → `/opt/Menkar/menkar`, `chrome-sandbox` `0755`;
   - as a non-root user under `xvfb-run`, the window shown (the log's marker) with no
     `--no-sandbox`;
   - `dnf remove -y menkar` takes `/opt/Menkar` and the link.

**The container images are recorded** (L8): each container stage writes its image's digest
(`docker image inspect --format '{{index .RepoDigests 0}}'`), and the runner's
`ImageOS`/`ImageVersion`, into `summary.json`'s `hosts`. The reviewer can then tell "Fedora
changed" from "the package changed".

**After Publish, `release:check --repository --tag <tag>`** (stage **repo**) runs in fresh
`ubuntu:24.04` and `fedora:latest` containers. It runs **the commands of `docs/packaging.md`
"Installing from the repository", extracted from that file's fenced blocks**, so the doc itself is
what is tested and a drifted doc fails. Without changing a byte of them, it handles three things
(M7):
- a stock image lacks `sudo`, `curl` and `gpg`: the container first installs those three. `sudo` as
  root runs the command as given;
- with no terminal the prompts would stop it: the container's package managers are set to
  assume yes in their own configuration, `APT::Get::Assume-Yes "true";` in
  `/etc/apt/apt.conf.d/90assume-yes` and `assumeyes=1` in `/etc/dnf/dnf.conf`;
- what it asserts: `gpg --show-keys` prints the fingerprint the doc names; `apt update` reads the
  Menkar source with no `W:` or `E:` line; `apt install menkar` and `dnf install menkar` install the
  tag's version; and the key `dnf` imports has that fingerprint.

Cloudsmith re-indexes after an upload, so the stage retries the install for up to 15 minutes, a
constant its test asserts. It runs as the job `repository` at the end of `publish.yml`, which
fails unless `upload`'s OIDC step's outcome is `success` (an output of `upload`, not a log grep).

**B. The agents' half — `npm run release:probes <tag>`** (`scripts/agent-probes/release.mjs`). The
release-reviewer session runs it on the human's machine, because the agents are installed and
logged in there. It never installs:
1. **One tree for every probe** (L5). It exports the tag with `git archive <tag> | tar -x -C
   <tmp>/tree` and runs `npm ci` there. Every probe (Claude's `.mjs`, OpenCode's and Codex's
   specs, Cursor's) then runs from that tree, never from the shared tree's HEAD.
2. It downloads the draft's `.deb` and `SHA256SUMS` with the human's `gh` (push access sees a
   draft), checks them, and extracts the `.deb` with `dpkg-deb -x` into `<tmp>/pkg`: the same
   bytes the human will install.
3. It runs the every-release set (D4) with `MENKAR_E2E_EXECUTABLE=<tmp>/pkg/opt/Menkar/menkar`,
   each probe in its own throwaway homes. It logs each agent's `--version` beside its result
   (`opencode`'s caution: a silently upgraded agent changes what is checked).
4. It writes `probes.json`: `{tag, deb: {file, sha256, version}, probes: [{agent, version, id,
   status}]}`.
5. It writes **only the files each probe declares as its results** (an allow-list in each probe's
   `lib`, M10), plus `probes.json`, into the release folder `$MENKAR_FILES/release-<tag>-<sha8>/`
   (`<sha8>`: the first 8 hex digits of the `.deb`'s SHA-256). Anything else a probe leaves (hook
   logs, configs, notes) stays in `<tmp>` and goes with it.

The Cursor and real-model runs (D5) are separate commands, `--cursor` and `--real-model codex`.
They exit 2 before starting any agent unless given `--approved-by-human`, and their message names
the probe and whose plan it spends, with no number (L10). **`--approved-by-human` stops an
accident; it is not the approval** (M10): the skill says the session may pass it only after `set`
relays an approval the human gave for that run.

**C. The release-reviewer** — a session `set` starts per release, with the role skill
`.claude/skills/release-reviewer/SKILL.md`, as a task.
1. It downloads the `check` run's evidence artifact (`gh run download <run> -n
   release-check-<tag>`) and runs `release:probes`.
2. **It binds the evidence to the draft** (H5): `release:check --bind` compares the `.deb`'s and
   the `.rpm`'s SHA-256 in `summary.json`, the `.deb`'s in `probes.json`, and the draft's
   `SHA256SUMS`, downloaded at that moment. Any mismatch is a **blocking** finding, "the evidence
   is not about this draft".
3. It reads everything and writes `$MENKAR_FILES/release-<tag>-<sha8>/report.md`: **Pass**, or
   **Findings**, each with its evidence path and whether it blocks. The report states the
   packages' hashes and full Versions. What it must look at is in block 7. It then calls
   `task_review` waiting on `release` (M6).
4. **After Publish**, `set` wakes it on the `publish` run. It reads the `repository` and `site`
   jobs' outcome and evidence, adds a "After Publish" section to the same report, and only then is
   its task done.

It decides nothing: `set` brings the report to the human, who publishes or not.

**D. The rehearsal, before any tag** (H3). `release-check.yml`, run by hand with an input `ref`:
- a job `build` checks out `ref` (`fetch-depth: 0`, `MENKAR_FLAVOR_BUILD: menkar`, the steps of
  `release.yml`'s `package` up to `SHA256SUMS`) and uploads the packages as an artifact;
- the `check` job then runs `release:check --packages <dir> --rehearsal <sha>`: every stage, on
  the same runner as a release;
- its evidence artifact is named `release-check-rehearsal-<sha8>`, and its summary says
  "rehearsal: not a release result".

A rehearsal installs only on the runner. It needs the human's run or go (D2), and it is run as
many times as it takes before the 1.0 tag. Block 0's measurement is its first run.

### 2.5 The evidence folder

`release-check/<tag>/` on the runner is uploaded as the artifact `release-check-<tag>` (or
`release-check-rehearsal-<sha8>`), kept 30 days. **Artifacts of a public repository can be
downloaded by any GitHub user**: the folder holds only the seeded world's data, the throwaway
`HOME`'s logs and the package metadata, never a login. It contains:

- `summary.json`: `{mode, tag?, rehearsalOf?, packages: [{file, sha256, version}], hosts: [{stage,
  image, digest}], runner: {imageOS, imageVersion}, startedAt, checks: [{id, stage, status:
  "pass"|"fail"|"skipped", detail}]}`, and `summary.md`, its table for a person;
- `logs/`: each stage's command output, the installed app's `menkar.log`, Playwright's report;
- `shots/first-start.png` and `shots/<locale>/<theme>/<slug>.png`;
- `index.md`: every shot with what the reviewer must see in it (generated from block 7's list).

**Every expected check is listed in one table in code** (`EXPECTED_CHECKS`). A check absent from
`summary.json` is reported as `fail` ("did not run"), so a stage that dies early cannot read as a
pass. **The evidence writer takes an allow-list**: it writes only under `summary.*`, `index.md`,
`logs/` and `shots/`, refuses a file named `auth.json`, `.credentials.json` or `credentials*` at
any depth, and refuses any file whose text matches a token pattern (`sk-`, `ghp_`, `gho_`,
`"access_token"`, `"refresh_token"`).

### 2.6 Rejected, and why

- **Local Docker as the release host** (1.219's wording). It proves the setuid helper, not the
  profile and user-namespace path the human's Ubuntu uses (§2.3.1). It needs a session and a
  permission the classifier may refuse, and it runs only when someone remembers. It is kept for the
  container stages and for developing the host stages.
- **A local VM** (QEMU, Multipass). None is installed here. It would be a new tool the human
  maintains, and it still needs a session at each release. A runner VM is free for a public
  repository and runs inside `release.yml` with nobody.
- **Running the full e2e suite sandboxed** (`chromiumSandbox: true` everywhere). The suite was
  never run sandboxed, and a red there could not be told from a sandbox issue (`packager`). A
  subset proves the sandbox; the full suite proves the package, as today.
- **A pixel diff of the release shots against the site's captures.** The release binary and the
  tree's `out/` differ in clock, fonts and data, so a diff would be red from noise. The reviewer
  compares side by side. Deferred with its trigger.
- **Agent probes on GitHub.** Cursor needs the human's login, which never goes into a GitHub
  secret. Claude's, Codex's and OpenCode's would need each agent installed at a pinned version on
  the runner: a second place to keep versions in step with `docs/agent-versions.md`. Deferred.
- **The check downloading the draft with a token** (the first draft of this plan). A draft is
  listed only to a token with push access, so the job that installs and runs the app would hold
  `contents: write`. The packages reach `check` as a run artifact instead (D11).
- **A throwaway tag for the first run** (plan 28 rejected it, plan 28 lines 390–394). The
  rehearsal (§2.4 D) builds from a `ref` instead.
- **"Inside a container" as a pass of the throwaway-host guard** (the first draft). The script
  never runs inside a container; it drives them. So `/.dockerenv` would only open a hole.
- **A deny-list of login file names as the only guard of the evidence** (the first draft). A
  token inside a hook log passes it. An allow-list of result files per probe is used, with the
  deny-list kept as a second net.

### 2.7 Today's checklist, step by step (from `menkar-t239`'s classification)

| Step | Becomes |
|---|---|
| 1 Install | stages verify, deb, depends, rpm. **Dropped** (D14): the icon in GNOME's applications grid. The launcher file and icon are asserted by `package:check` and stage deb, and `gtk-launch` runs the launcher's own entry; GNOME's drawing of it is GNOME's |
| 2 First start | stage start (from the launcher, sandbox on, on a stock Ubuntu 24.04 kernel setting) and stage sandboxed (a terminal under the sandbox). The human's own Wayland session: D10 |
| 3 A day of work | **Dropped** (D14), covered by stage smoke: restored after a restart (`projects.spec.ts` PRJ-59/66, `groups.spec.ts`, `row-drag.spec.ts`, `look.spec.ts` LOOK-8/9/11, `window.spec.ts`, `background-workers.spec.ts`, `preferences.spec.ts` PRF-24); closing a window with agents asks (`window.spec.ts` TRM-49/PRJ-45, `hangup.spec.ts`); nothing typed into an agent (`paste.spec.ts`, `terminal.spec.ts` TRM-26, `activity.spec.ts`, `cursor.spec.ts`, `send-message.spec.ts`); a second window and splits (`panes.spec.ts`, `detach.spec.ts`, `project-tabs.spec.ts`) |
| 4 Usage | stage smoke (`usage*.spec.ts`, `usage-pipe.spec.ts`) and the shots `usage-spend`, `usage-your-time` on the live clock (§2.4 stage 7). **Dropped** (D14): the human's real plan limits (Claude's own numbers, shown as reported) |
| 5 The classifier | stage smoke (`integrations.spec.ts`, `classifier.spec.ts`, a stand-in `claude -p`). The real Haiku call: D5 |
| 6 Notifications | stage smoke (the tray logic, `orchestration.spec.ts`'s Mute, `preferences.spec.ts` PRF-19). The desktop server and the sound: D7 |
| 7 Remote Control | **The human's, optional** (1.219): the bridge needs a real claude.ai login and a phone. `remote.spec.ts` and `remote-live.spec.ts` run in stage smoke |
| 8 Markdown preview | the shots `markdown-preview` en/es × light/dark at scale 2, read by the reviewer; FIL-23/24/25/30 and FIL-27/28 (remote images never fetched) in stage smoke |
| 8b Team block | `claude/` probes on a new Claude version (they test Claude's side); the real model's answer: D5 |
| 8c Kits (P0) | **Dropped** (D14): the sandbox flavour is never released, and the e2e suite runs on the kits |
| 8d, 8e Codex | the Codex probes, once ported (D4); a real OpenAI model: D5 |
| 8f OpenCode | the `opencode/` probes on every release (stand-in); a real model is not possible (1.210) |
| 8g Cursor | the `cursor/` probes only on a new Cursor version or a change to the kit's paths, with the human's approval per run (D4); 1.216 for the rest |
| 9 (none) | deleted |
| 10 Remove | stage remove (VM) and stage rpm (Fedora) |
| 11 The site | the recapture and the roadmap read stay `set`'s before the tag; `site:check -- --release` stays in `docs.yml`; the deploy: D8 |
| 12 Install from the repository | stage repo, as the job `repository` in `publish.yml`, read by the reviewer after Publish |

### 2.8 What the human does, once and per release

**Once, before 1.0** (each listed again in `docs/release-checklist.md`):
- D2's go for block 0 and for the rehearsals (or their own runs from Actions);
- with D8 = (a) only, a `v*` tag rule in the `github-pages` environment's deployment rules;
- plan 28 §6 step 13 (Pages' source and the site's first deploy), already plan 28's.

**Per release:**
- push the tag, or ask `set` to;
- answer the per-run approvals for a Cursor or real-model run, when `set` asks;
- only if block 0 shows the runner without AppArmor and D2 = (ii): one start of the draft's `.deb`
  from the launcher on their own Ubuntu, before Publish;
- read `set`'s summary of the reviewer's report and press Publish;
- Remote Control from a phone, optional.

## 3. Decisions needed (D-items)

Each is for the human, through `set`, with one recommendation.

- **D1 — Where the machine half runs.**
  - (a) **A GitHub job.** A new `release-check.yml` (`workflow_call` from `release.yml` after
    `package`, and `workflow_dispatch` with `ref` for a rehearsal) on the `ubuntu-24.04` runner VM.
    The `.deb` is installed natively, the container stages run in Docker on the runner, and the
    evidence is an artifact. It runs on every release with no session and no local permission,
    and the runner is a real VM where AppArmor can load (D2). Cost: debugging is a push-and-run
    loop through `set`, which the rehearsal makes possible before the tag. The runner image is not
    stock, which stage depends covers.
  - (b) Local Docker, run by a session. It is fast to iterate, but it cannot prove the sandbox path
    (§2.3.1), it needs `docker run` past the permission classifier, and it runs only when a session
    does.
  - (c) A local VM: a new tool, still a session per release.

  **Recommend (a)**, with `local` mode for development only.
- **D2 — The runner's measurement, the rehearsals, and what if the runner does not match.**
  - *Who runs block 0 and the rehearsals:* (a) the human, from Actions; (b) the human gives `set`
    a standing go for `gh workflow run release-check.yml` (rehearsals only, never `release.yml` or
    `publish.yml`) until 1.0. **Recommend (b)**: the rehearsal is a loop, and one go per run would
    put the human in it.
  - *If the runner's kernel has no AppArmor* (block 0 shows it), stage deb cannot see the profile
    load. Three options:
    - (i) **A Ubuntu 24.04 cloud image booted under KVM on the runner**, where stages deb, start
      and remove run over SSH. The human stays at Publish. It costs an image download of about
      600 MB, cloud-init, and SSH or serial plumbing: a couple of minutes per run and a script to
      maintain (`packager`, not measured). `packager` calls it too heavy for 1.0. Block 0 prints
      `ls -l /dev/kvm` to see whether it is possible.
    - (ii) A one-minute human start from the launcher on their own Ubuntu, before Publish.
    - (iii) Assert the profile's file and drop its loading. With the sysctl at 0 the sandbox works
      without any profile, which is Ubuntu 22.04's path, not 24.04's (`docs/packaging.md:47-59`).
      **A profile that installs but does not load would leave Menkar unable to start for every
      Ubuntu 24.04 user, and nothing would see it.** It trades the check for the letter of 1.219.

    **Recommend (ii) for 1.0, and (i) deferred** with the trigger "the human wants that step
    gone", in `docs/NOT_BUILT_YET.md`; not (iii). (ii) is one minute and proves exactly the
    human's path. The runner very likely has
    AppArmor with the sysctl at 1 (Chrome's widely reported "No usable sandbox" on `ubuntu-24.04`
    runners is that restriction), so this may never be needed.
- **D3 — The sandboxed start.**
  - (a) A small sandboxed spec on the installed binary (a start, a terminal that runs, a second
    window) plus the suite unsandboxed (`packager`'s recommendation).
  - (b) The full suite sandboxed.
  - (c) Only stage start's `gtk-launch` check. **This loses the terminal under the sandbox**: a
    fresh `HOME` shows no terminal (M2), so nothing would prove a pty runs inside the sandboxed
    app.

  **Recommend (a).**
- **D4 — Which agent probes run on every release.** All run from the tag's exported tree (§2.4 B).
  - OpenCode: `alone`, `worker` and `usage` on every release (about 2 min, stand-in; `opencode`
    agrees), after one confirming run on the daily flavour.
  - Claude: `permission.mjs` and `prompt-hook.mjs` on every release. They catch Menkar's side: the
    state rules, the hook command, `statusline.ts`. The other four run on a new Claude Code version
    (`claude-cli`'s recommendation).
  - Codex: port task 167's scenarios to `scripts/agent-probes/codex/*.spec.ts` (a worker-day;
    `codex` offers to write them).
    - On every release, its list (a)–(f): the team block in the first request, direct tools,
      `task_review` waking once, `last_reply`, `send_message` both ways through `codex queue`, one
      naming line per thread, no `.tmp/git-*` left, a Codex orchestrator from the card, context
      and usage.
    - On a new Codex version, the rest, plus the queue with a running daemon (no real model
      needed).
  - Cursor: **never on every release**. `worker` runs on a new Cursor version, and when the
    release changes one of the kit's paths since the previous tag (`git diff --name-only
    <prev-tag> <tag> -- <paths>`, the paths in `scripts/agent-probes/cursor/kit-paths.json`, owned
    by `cursor`, L9). Always with the human's approval per run, and `lib.ts` is made flavour-aware
    first (`cursor`). **What one run costs is not measured** (`cursor`). Which paths count:
    - (narrow) `src/core/agents/cursor/`, `src/core/agents/shared/`, `plugin/team/cursor.md`. A
      break in shared code is caught by the e2e stand-in (`cursor.spec.ts`) instead of a real run.
    - (wide) the kit, everything it imports in `src/core/` (agents' shared modules, agentstate,
      chat, context, control, sessions, usage, team…), `src/main/team.ts`,
      `agent-integrations.ts`, `workspace.ts`, `plugin/team/`, `plugin/skills/`, its probes and
      fixtures. This fires on most releases, so the per-run approval is what keeps the cost down.

    **Recommend narrow** (`cursor`'s recommendation).

  Options for Codex: (a) as listed; (b) OpenCode and Claude only at 1.0, Codex's port in 1.1.
  **Recommend (a)** if `set` can give `codex` the port before the 1.0 tag; otherwise (b), and
  Codex's row stays as measured on 0.169.0. **(a) is new probe work that rides on this plan**
  (beyond 1.219's letter): the human decides it knowingly.
- **D5 — Real-model runs with the human's logins, at 1.0.**
  - Codex: one scenario, 3–6 turns at `model_reasoning_effort="low"`: a Claude stand-in
    orchestrator, one Codex worker on a small real task, and one `send_message` round trip. It
    uses a copy of `~/.codex/auth.json` in a throwaway `CODEX_HOME`, under these conditions (M10):
    - the copy is in a folder made by `mkdtemp` under `/tmp`, mode 700;
    - the folder is removed in a `finally`;
    - the run refuses to start while an earlier `menkar-codex-login-*` folder exists, and says
      its path;
    - the run refuses when the copied access token expires within 60 minutes, so Codex's own
      refresh, which it makes 5 minutes before expiry, cannot happen during the run. The test
      reads, with no network, the `exp` of `tokens.access_token` decoded as a JWT, the field Codex
      itself checks. It refuses when `exp` is missing or unparseable, and when `last_refresh` is
      older than 8 days, Codex's fallback rule (`codex`, read in codex-rs `rust-v0.169.0`,
      `login/src/auth/manager.rs:3658-3676`, `token_data.rs:157`, `:232-233`; not measured);
    - its hash is compared after the run. **A change means a refresh happened, and the human's
      own Codex will be logged out**: refresh tokens are single-use, so the human's `auth.json`
      keeps a refresh token the server has already seen used (`codex`, inferred from its error
      mapping `refresh_token_reused`, `manager.rs:236`, `:1868`; not tested against the server).
      The run then tells the human plainly that `codex login` is needed. Copying the new tokens
      back would write the human's Codex data, which is their decision, never a default;
    - a refresh after a 401 from the API happens whatever the margin (`manager.rs:1843`). That is
      the risk left, and the human accepts it with the run.

    Ready once D4's port exists. `codex`: low risk for a short run; two such runs on 2026-11-14
    left the human's login working.
  - Claude: a smoke of 6–10 turns (the model naming itself from the team block, a skill loaded by
    name on a peer turn, the classifier's real `claude -p`). `claude-cli` warns that copying
    `.credentials.json` can invalidate the human's own login if refresh tokens rotate, and
    recommends a long-lived token from `claude setup-token` instead.
  - Cursor: as D4 (already the practice). OpenCode: none (1.210).

  Options:
  - (a) Codex once before 1.0 if ready by 2026-12-14 (1.219), and Claude not at 1.0 (the team's
    daily use of the real Claude Code is the evidence);
  - (b) both, Claude with a `setup-token` token the human creates and keeps outside the repository;
  - (c) neither at 1.0.

  **Recommend (a)**. The Claude smoke goes to `docs/NOT_BUILT_YET.md` with its trigger (a release
  that changes the team block or the skills' text).
- **D6 — Which screens are photographed.**
  - (a) `markdown-preview`, `board-default`, `settings-look`, `settings-integrations`,
    `usage-spend`, `usage-your-time`, `hero-orchestration`, `first-time-card`, in en and es × light
    and dark: 32 images, plus `first-start.png`. All 8 slugs exist in the 4 variants
    (`site/src/assets/captures/`, checked by `menkar-t241`).
  - (b) Every capture slug: 21 × 4 = 84.

  **Recommend (a)**: the ones the checklist names, plus the two the human sees first. (b) doubles
  the reviewer's reading for screens the e2e suite already asserts.
- **D7 — Notifications (step 6).**
  - (a) Dropped. The tray logic is tested; what is untested is GNOME's notification server and the
    sound device, not Menkar's code. Deferred with the trigger "a report of a missing
    notification".
  - (b) A check in stage sandboxed: `dbus-monitor` catches `org.freedesktop.Notifications.Notify`
    when a stand-in agent finishes in an unwatched tab.

  **Recommend (a)** for 1.0.
- **D8 — The site's deploy (step 11).**
  - (a) `publish.yml` calls `docs.yml` (`workflow_call`) after `repository`. It has three costs
    (M4):
    - the `github-pages` environment allows deployments from the default branch only by default,
      so the run on the tag is refused until the human adds a `v*` rule there, and its first try
      would be 1.0's Publish, after the upload;
    - `docs.yml` is the site's file (plan 28 lines 342–343), so that edit goes to the site's owner;
    - `workflows.test.ts:198-210` changes (block 5 rewrites it anyway).
  - (b) **A job `site` in `publish.yml` with only `actions: write` runs `gh workflow run docs.yml
    --ref main`.** A `workflow_dispatch` sent with `GITHUB_TOKEN` does start a run (GitHub's
    stated exception for `workflow_dispatch`). The deploy runs on `main`, which the `github-pages`
    environment accepts, and `docs.yml` is not edited. It deploys `main`'s site, not the tag's;
    the tag is on `main`, and anything merged to `site/` since is meant to be live anyway.
  - (c) `set` runs `docs` after Publish, with the human's go.
  - (d) The human runs it.

  **Recommend (b)**: one act, no one-time setting, no edit to the site's workflow.
- **D9 — Who runs the agents' half and reviews.**
  - (a) One release-reviewer session per release, started by `set` with the skill. It runs
    `release:probes`, reviews, **and stays open until it has read the `publish` run** (§2.4 C step
    4, M6).
  - (b) The consultants run their own probes and the reviewer only reads.

  **Recommend (a)**: one session, one report. The consultants are asked only when a probe fails.
  The reviewer's own cost (33 images, each beside its signed-off twin, plus the logs, on the
  human's Claude plan, M8) is **not measured**: block 7's verification measures one run (its
  turns and context) and records it in the skill.
- **D10 — The human's desktop.** Ubuntu 24.04's default session is Wayland, and every e2e test and
  stage start force X11 (`e2e/app.ts:79-84`, Xvfb).
  - (a) Dropped, stated honestly: **before Publish the only Wayland cover is the human's daily
    build of `main`**, the same code but not the same bytes. A Wayland-only break would show after
    Publish.
  - (b) A one-minute start by the human on their own desktop before Publish.
  - (c) A start under a headless Wayland compositor on the runner: in stage start, `weston
    --backend=headless` and the launcher's `Exec` with `WAYLAND_DISPLAY` set and no `DISPLAY`;
    the window seen through the log's marker and the absent `--no-sandbox`. Block 0 prints whether
    `weston` starts headless on the runner.

  **Recommend (c)** if block 0 shows `weston` starting, else (a). The GNOME grid icon is D14's.
- **D11 — How `check` gets the packages, and whether a red check stops the draft** (M5).
  - *The packages:* (a) **`package` uploads its three files as a run artifact
    (`packages-<tag>`), and `check` downloads it**, with no token at all; (b) `check` downloads the
    draft with `contents: write`, which `workflows.test.ts:106` allows only to `release.yml`'s
    `package`. **Recommend (a)**: the job that installs and runs the app holds no write token.
    It adds one step to `package` (§6 lists it).
  - *A red check:* (gate) the draft is created by a new job `draft` (`needs: [package, check]`,
    which takes `contents: write` and `gh release create` from `package`), so a red check leaves
    no draft to publish, and "Re-run failed jobs" re-runs `check` and then `draft` on the same
    artifact; (advisory) the draft is created by `package` as today, and the reviewer reports the
    red. **Recommend gate**: under advisory, a red check sits beside a draft the human can publish.
- **D12 — Stage smoke: a third full e2e run per release** (M8). `checks` runs the suite on the
  tree, `package:smoke` on `release/linux-unpacked`, and stage smoke on `/opt/Menkar/menkar`; the
  last two differ only by fpm's packing and the post-install. Each run is about 6 min at 4 workers,
  green twice on this runner, with `retries: 0`.
  - (a) Keep it full: 1.219 says "runs the package's smoke against [the installed app]".
  - (b) A subset (terminal, panes, files, usage).
  - (c) None: stages start and sandboxed prove the installed binary.

  **Recommend (a)**: it is what 1.219 says, and it is cheap on the runner. (b) and (c) amend 1.219.
- **D13 — Where the reviewer's baseline lives** (M9). The reviewer compares the packages' size and
  entry count, and the `warn` lines of `menkar.log`, with the previous release. The artifact is
  gone after 30 days, and `prompts/reports/` is not tracked.
  - (a) **The release folder, `$MENKAR_FILES/release-<tag>-<sha8>/`, holds the report and a
    `baseline.json`**: sizes, entry counts, the distinct `warn` messages with their identifiers
    stripped, and the list of checks. The next reviewer reads the newest earlier one, and sizes
    can also be re-read from the previous release's assets.
  - (b) `summary.json` and the log attached to the release as assets: public, on the page users
    download from.
  - (c) Artifact retention at 90 days, the most a public repository allows: still shorter than the
    gap between two releases may be.

  **Recommend (a)**. 1.0 has no previous release: its report says "no baseline" and compares
  nothing.
- **D14 — What leaves the checklist for good** (silent in the first draft): the GNOME grid icon,
  step 3's day of work (covered by the specs named in §2.7), step 4's real plan limits, and step
  8c (the kits on the sandbox flavour).
  - (a) Dropped with the why written in §2.7.
  - (b) Kept as one by-hand look.

  **Recommend (a)** (1.219: only Publish).

## 4. Product decisions the code must hold, with their tests

Each test is written in its block before the code, and seen failing.

1. **`release:check` never installs on a machine that is not a hosted runner.**
   `tests/scripts/release-check.test.ts`, with the host probe and the command runner injected:
   - with `GITHUB_ACTIONS` unset, `run(['--packages', dir, '--local', '--only', 'deb'])` sends the
     stage's script to `docker exec` and records no `apt`, `apt-get`, `dnf`, `dpkg -i` or `sysctl`
     outside a `docker` command;
   - with the runner's variables set but `dpkg -s menkar` reporting it installed, any host stage
     rejects with "Menkar is already installed here".
2. **A check that did not run is a failure, and a skip fails a release.** Same file:
   - a summary holding every `EXPECTED_CHECKS` id but `start.no-no-sandbox` reads `fail`, with the
     detail "did not run", and the script exits 1;
   - in `release` mode, a summary with `deb.apparmor-loaded` `skipped` exits 1;
   - in `rehearsal` mode the same summary exits 0 and says "not a release result".
3. **A start with `--no-sandbox` or without seccomp fails.** `sandboxProblems(procs)` on recorded
   `/proc/<pid>/cmdline` and `status` fixtures (`tests/data/release-check/`, recorded from a
   sandboxed start in a dev container, §2.4):
   - the real start passes;
   - the same with `--no-sandbox` inserted in one renderer's cmdline fails, naming that process;
   - a renderer whose `Seccomp:` is `0` fails.
4. **The repository stage runs the doc's own commands.** `installBlocks(docs/packaging.md)`:
   - it returns the two fenced blocks under "Installing from the repository" byte for byte, and
     the fingerprint after "must print the fingerprint";
   - a copy of the doc with a changed key URL changes the extracted command. The test reads the
     real file, so a doc edit that loses a block fails here;
   - the container's prelude adds only the assume-yes configuration and the installs of `sudo`,
     `curl` and `gpg`, and never edits a command.
5. **`npm run captures` still photographs only the tree.** `captureMode(env)` in
   `e2e/captures/mode.ts` (a pure function, imported by `captures.run.ts` and tested in Vitest as
   `tests/e2e/capture-mode.test.ts`):
   - with `MENKAR_E2E_EXECUTABLE` and no `MENKAR_CAPTURE_OUT`, it throws;
   - with neither, it returns `{ out: RAW, appPath: <tree>, instant: 'fixed' }`;
   - with both, it returns `{ out: MENKAR_CAPTURE_OUT, appPath: <dirname(exe)>/resources/app.asar,
     instant: 'live' | 'fixed' }` (the second only if block 3 measures that `-r` is honoured).

   Vitest's `include` is `tests/**/*.test.ts`, so the test file lives under `tests/`.
6. **No login reaches the evidence.** `writeEvidence`:
   - `writeEvidence('probes/cursor/auth.json', …)` throws, and so does `.credentials.json` at any
     depth;
   - a log whose text holds `"refresh_token"` throws;
   - a path outside the allow-list (`summary.*`, `index.md`, `logs/`, `shots/`) throws.

   `release.mjs` writes only the result files each probe declares.
7. **Paid runs ask first.** `release:probes --cursor` and `--real-model codex` without
   `--approved-by-human` exit 2 before starting any agent. The message names the probe and whose
   plan it spends, and holds no digit.
8. **The workflows' permissions stay narrow.** `tests/scripts/workflows.test.ts`, extended:
   - `release-check.yml`'s jobs have `contents: read` and no `GH_TOKEN` in any step;
   - with D11 = gate, `contents: write` is allowed to `release.yml`'s `draft` alone, and `package`
     has `contents: read`;
   - no job outside `publish.yml`'s `upload` names `packages` or has `id-token`;
   - `publish.yml`'s `repository` has `contents: read` and no environment, and `site` (D8 = b)
     has exactly `actions: write`. These replace the rule of `workflows.test.ts:198-210` (every
     job in `packages`) with "`upload` in `packages`, with `contents: read` + `id-token: write`,
     and no other job".
9. **The evidence is about the draft.** `bind(summary, probes, sums)`:
   - with matching hashes it returns no finding;
   - with the `.deb`'s hash in `probes.json` differing from `SHA256SUMS`, it returns one blocking
     finding naming the file and both hashes;
   - a summary of a rehearsal given with a release's `SHA256SUMS` is a blocking finding.
10. **The repository install waits for Cloudsmith, then stops.** `REPO_RETRY_MS === 15 * 60_000`,
    and with a fake clock the stage tries again until then and then fails with "version not
    found".

## 5. Out of scope

- macOS and Windows (1.218, 1.190); the sandbox flavour (never released).
- Remote Control's bridge (the human's, optional).
- Cursor as an orchestrator and the points left by task 226 (1.216; `cursor`'s re-check).
- A real model for OpenCode (1.210).
- Agent probes on GitHub runners; a pixel diff; signing the packages.
- Changing what `package:check` or `package:smoke` assert today.
- ARM (`docs/NOT_BUILT_YET.md`).

## 6. Do not touch

- `e2e/*.spec.ts` as `npm run ui-check` runs them (the count of tests run stays the same), and
  `npm run captures`' output for the site (test 5 guards it).
- `publish.yml`'s `upload` steps and the `packages` environment. `upload` gains only an
  `outputs:` entry for its OIDC step's outcome.
- `release.yml`'s `verify` and `checks`. `package` changes only as D11 says: one
  `actions/upload-artifact` step and, with gate, losing its draft step and `contents: write` to
  `draft`.
- `docs.yml`, unless D8 = (a), and then only by the site's owner.
- The human's machine: no package installed on it, no `sysctl`. Their `~/.claude`, `~/.codex`,
  `~/.cursor` and `~/.config/cursor` are only ever **copied from**, with the approval D5 or D4
  records, and never written.
- The shared tree's HEAD: every probe runs from an export of the tag (`git archive`), never from a
  checkout.

## 7. Order with plan 28

Plan 28's block 7 has already changed `release.yml`, `publish.yml` and `workflows.test.ts`
(`4c2cb44`: the triggers on, 4 workers). Its remaining items, the 1.0 commit and the status rows,
touch none of them. So:

- **Blocks 4 and 5 land before the 1.0 commit is tagged**, in an order `set` picks. Never two
  sessions on those three files at once.
- **The rehearsal (§2.4 D) passes on `main` before the 1.0 tag.** A tag pushed before blocks 4 and
  5 land makes a release with no check.
- Block 8 amends plan 28 §6 step 15 and its verification ("the release checklist's repository
  install" becomes the `repository` job, read by the reviewer).
- Who executes is `set`'s call (1.55). `packager` owns the package scripts,
  `docs/packaging.md` and `docs/release-checklist.md`; `codex` and `cursor` own their probe
  folders.

## 8. Execution blocks

### Block 0 — measure the runner (needs D2)

- [ ] Its first form: `release-check.yml` with only `workflow_dispatch` (input `ref`) and one job
  `probe` on `ubuntu-24.04`, `contents: read`. It prints:
  - `sysctl kernel.apparmor_restrict_unprivileged_userns`;
  - `aa-status --enabled; echo $?`;
  - `unshare --user true; echo $?`;
  - `ls -l /dev/kvm` (D2's fallback (i));
  - whether `weston --backend=headless` starts within 10 s after `apt-get install -y weston`
    (D10 (c));
  - `sudo apparmor_parser -r tests/data/package/apparmor-profile; echo $?` and `sudo aa-status |
    grep menkar` (the recorded profile; whether it loads with its binary absent is part of what
    the run shows).
- [ ] The run (the human's, or `set`'s with the go), and its output with its date in
  `docs/packaging.md` "Checks". Block 4 replaces the job.
- **Verification:** the run's log shows the six values; `npm run ci` green (the workflow test
  accepts a dispatch-only file); `actionlint` clean.

### Block 1 — the script's frame, verify, the evidence, the binding (no D-item)

- [ ] Tests 1, 2, 6 and 9 written first (`tests/scripts/release-check.test.ts`) and seen failing.
- [ ] `scripts/release-check.mjs` with the arguments of §2.4 A, and
  `scripts/release-check/{host,evidence,checks,verify,bind}.mjs`:
  - the modes and the throwaway-host guard;
  - `EXPECTED_CHECKS`;
  - the summary writer (json and md, with `packages`, `hosts`, `runner`);
  - the evidence writer's allow-list;
  - stage verify;
  - `--bind`.

  Commands run through one injectable runner, so the tests record them.
- [ ] `package.json`: `"release:check": "node scripts/release-check.mjs"`.
- **Verification:**
  - `npm run ci`.
  - `npm run package -- --targets deb,rpm`, then `npm run release:check -- --packages release
    --local --only verify --out /tmp/rc-dev` on this machine: verify passes, the summary holds
    both hashes, every other stage reads `fail: did not run`, exit 1 (test 2), and nothing was
    installed.
  - `--bind` on that summary with an edited `SHA256SUMS` reports the mismatch.

### Block 2 — deb, depends, start, remove, rpm (no D-item for the code; D1 for where)

- [ ] `packager`'s answers of 2026-11-28 (§2.4 stages 3 and 8, the dev container) go into
  `docs/packaging.md` "Checks" with the block. Its probe script is in a session's scratchpad, so
  the block re-measures what it relies on instead of citing the script.
- [ ] Test 3 with fixtures recorded from a sandboxed start in the dev container
  (`tests/data/release-check/proc-*.txt`), seen failing with `--no-sandbox` injected and with
  `Seccomp: 0`.
- [ ] `scripts/release-check/sh/{deb,start,remove}.sh` and
  `scripts/release-check/{deb,depends,start,remove,rpm,containers}.mjs` as §2.4 stages 2–4, 8 and 9.
  `start` waits at most 60 s for `first_window_shown=`, then waits at most 10 s for the process to
  exit after SIGTERM. Each container stage records its image digest.
- [ ] VM-only checks (`deb.sysctl`, `deb.apparmor-loaded`, `remove.apparmor-unloaded`) report
  `skipped` with "dev container" in `local` mode.
- **Verification:**
  - `npm run ci`.
  - A `local` run, by a script file, not a compound command: `--packages release --local --only
    deb,depends,start,remove,rpm`. Every non-VM check passes, the VM checks are `skipped`, and the
    summary says "not a release result".
  - Then break one thing and see it fail: a copy of the `.deb` with `libasound2t64` removed from
    `Depends` (`dpkg-deb -R`, edit, `-b`) makes `depends.ldd` fail and name `libasound.so.2`.
  - Paste the `summary.md` into the block's log.

### Block 3 — sandboxed, smoke, shots (D3, D6, D12)

- [ ] Test 5 written first and seen failing.
- [ ] `e2e/captures/mode.ts` (`captureMode`); `captures.run.ts` uses it for its output folder,
  `identify`'s app path, the seed's instant and `fixedClock`'s expected instant.
- [ ] Measure whether `<extracted>/opt/Menkar/menkar -r e2e/captures/fixed-clock.cjs` applies the
  shift: launch it, read `Date.now()` in main through Playwright, and compare with the shift.
  Record the answer in the execution log and in `docs/packaging.md`, and set `captureMode`'s
  `instant` from it.
- [ ] `e2e/app.ts`: `launchApp`'s option `sandbox?: boolean` passes `chromiumSandbox: true`.
  Nothing else changes.
- [ ] `e2e/release/sandboxed.run.ts` (D3's subset) and `playwright.release.config.ts` (`testDir:
  './e2e/release'`, `testMatch: '*.run.ts'`, `workers: 1`).
- [ ] `scripts/release-check/{sandboxed,smoke,shots}.mjs`. In `local` mode smoke and shots run on
  a `dpkg-deb -x` extraction under `/tmp`, and sandboxed is `skipped`.
- **Verification:**
  - `npm run ci`.
  - `npm run ui-check` green, with an unchanged count of tests run.
  - `npm run captures` unchanged (no image changed, `git status site/` clean).
  - A `local` run of `--only smoke,shots` writes the D6 images and a usage window with today's data.
  - Open four of them (markdown-preview en light and dark, board-default es dark, usage-spend en
    light) and say what they show. Save them to `$MENKAR_FILES/<session>-release-shot-*.png`.
  - Stage sandboxed is first seen on the runner in block 4's rehearsal.

### Block 4 — the workflow and the rehearsal (needs D1 = (a), D2, D11; before the 1.0 tag)

- [ ] Test 8 first, seen failing.
- [ ] `.github/workflows/release-check.yml`:
  - `workflow_call` (inputs `tag`, `artifact`) and `workflow_dispatch` (input `ref`);
  - job `build`, only on a dispatch: it checks out `ref` with `fetch-depth: 0` and
    `MENKAR_FLAVOR_BUILD: menkar` (the workflow test's package rule), runs `npm ci`, `npm run
    package -- --targets deb,rpm` and `SHA256SUMS`, and uploads `packages-<sha8>`;
  - job `check` on `ubuntu-24.04`, `contents: read`:
    - the checkout of the tag or the `ref`, then `npm ci`;
    - `node node_modules/electron/install.js` and the libraries, Xvfb and `dbus` packages, as
      `checks.yml`'s e2e job has them before `ui-check`;
    - `actions/download-artifact` (pinned by SHA) of the packages;
    - `npm run release:check -- --packages <dir> (--tag "$TAG" | --rehearsal "$SHA") --out
      release-check/<name>`;
    - `actions/upload-artifact` of the folder with `if: always()`, retention 30 days.
  - `timeout-minutes` set from the first rehearsal's wall time × 1.5, written with that time in
    the log.
- [ ] `release.yml`:
  - `package` uploads `packages-<tag>` (the three files);
  - a job `check` (`needs: package`, `uses: ./.github/workflows/release-check.yml`);
  - with D11 = gate, a job `draft` (`needs: [package, check]`, `contents: write`) downloads the
    artifact and runs `gh release create` as `package` did, and `package` drops to `contents:
    read`.
- [ ] `actionlint` (the container command of `docs/toolchain.md`).
- **Verification:**
  - `npm run ci`.
  - After `set` pushes the branch and the human's go (D2), rehearsals on the branch's head until
    green: every stage passes on the runner, and the artifact is downloaded and its `summary.md`
    and four shots read.
  - **Then one deliberate red**: a rehearsal on a commit with `--no-sandbox` added to the
    launcher's `Exec` must fail `start.no-no-sandbox`. That commit is never merged.

### Block 5 — the repository stage (needs D1, D8; before the 1.0 tag)

- [ ] Tests 4 and 10 first.
- [ ] `scripts/release-check/repo.mjs`: the prelude (assume-yes, `sudo`/`curl`/`gpg`), the doc's
  blocks run in `ubuntu:24.04` and `fedora:latest`, the fingerprint, no `W:`/`E:` line, the version,
  the 15-minute retry.
- [ ] `publish.yml`:
  - `upload` gains `outputs: { oidc: ${{ steps.oidc.outcome }} }`;
  - a job `repository` (`needs: upload`, `contents: read`, no environment) runs `npm run
    release:check -- --repository --tag "$TAG"`, uploads its evidence as
    `release-check-repo-<tag>`, and fails unless `needs.upload.outputs.oidc == 'success'`;
  - with D8 = (b), a job `site` (`needs: repository`, `permissions: { actions: write }`) runs `gh
    workflow run docs.yml --ref main`.
- [ ] `workflows.test.ts:198-210` replaced as test 8 says.
- **Verification:**
  - `npm run ci`.
  - A `local` run of `--repository --tag v0.0.0` against today's Cloudsmith with the retry
    constant overridden to 30 s by an environment variable the test also covers. The repository is
    empty, so `InRelease` is 404 and `apt update` errors (plan 28's log, lines 840–843). The run
    must therefore pass the key and fingerprint checks and fail at `apt update` with an `E:` line
    the evidence keeps. That is the expected result before the first upload.
  - The real run is 1.0's Publish.

### Block 6 — the agents' half (needs D4, D5)

- [ ] Test 7 first.
- [ ] `scripts/agent-probes/release.mjs` and `"release:probes"`:
  - the export of the tag with `npm ci`;
  - the draft's `.deb` checked and extracted;
  - the D4 every-release set from the exported tree, with each agent's `--version` logged;
  - each probe's declared result files and `probes.json` written into
    `$MENKAR_FILES/release-<tag>-<sha8>/probes/`;
  - `--packages <dir>` for a local build.
- [ ] Each probe's `lib` declares its result files (the allow-list): Claude's, OpenCode's here;
  Cursor's and Codex's in their owners' items below.
- [ ] OpenCode: one confirming run of the three specs on the daily flavour (the extracted
  `/opt/Menkar/menkar`), recorded in its README.
- [ ] Cursor (`cursor`'s task):
  - `lib.ts` derives the flavour from the executable's folder, and its README's paths are for the
    daily build;
  - `kit-paths.json` with D4's list;
  - `release.mjs` reads it for the "kit touched since `<prev-tag>`" line it prints.

  No paid run in this block.
- [ ] Codex (`codex`'s task, if D4 = (a)):
  - `scripts/agent-probes/codex/{lib.ts,worker.spec.ts,orchestrator.spec.ts,playwright.config.ts}`
    with D4's every-release list, seen failing against a defect;
  - `docs/agent-versions.md`'s Codex "How to repeat" points at them;
  - D5's expiry guard: a test with a fixture `auth.json` whose access token's `exp` is 59 minutes
    away (refused), 61 minutes away (allowed), missing (refused), with `last_refresh` 9 days old
    (refused).
- [ ] `--cursor` and `--real-model codex` wired behind `--approved-by-human`, with D5's conditions
  for the Codex copy (mkdtemp 700, `finally`, a refusal while an earlier copy exists, a refusal
  near expiry).
- **Verification:**
  - `npm run ci`.
  - `npm run release:probes -- --packages release` on a local build: OpenCode's three and Claude's
    two pass (and Codex's, if ported), with their results, versions and `probes.json` in the
    folder, and nothing else there.
  - `--cursor` without approval exits 2.

### Block 7 — the release-reviewer (needs D9, D13)

- [ ] `.claude/skills/release-reviewer/SKILL.md`:
  - who it is: started by `set` per release as a task, a worker under it, it decides nothing;
  - **an approval for a paid run is one the human gave, relayed by `set`**;
  - its inputs:
    - `gh run download <run> -n release-check-<tag>`;
    - `npm run release:probes <tag>`;
    - `release:check --bind`;
    - the `CHANGELOG.md` section;
    - the newest earlier `$MENKAR_FILES/release-*/baseline.json` (D13);
  - **what it must look at:**
    - the binding: any mismatch blocks;
    - `summary.json`: every check `pass`;
    - `logs/menkar.log` of stages start and smoke: every `error` line, and every `warn` message
      not in the baseline;
    - the `.deb`'s and `.rpm`'s size and entry count against the baseline (reported, with the
      delta);
    - each shot against the site's signed-off image of the same slug, locale and theme. **A
      finding** is:
      - text cut, overlapping or overflowing;
      - a raw i18n key, or English text in an `es` image;
      - a missing section, icon or image the signed-off one shows;
      - unreadable contrast in a theme;
      - a remote image loaded in `markdown-preview`;
      - **an empty "Today" or "7 days" in the usage shots** (the seed is laid at the run's
        instant);
      - `first-start.png` showing no Menkar window, a blank window, or an error dialog. It is not
        expected to show a terminal: stage sandboxed proves that.

      Different data or clock is not a finding.
    - each probe: a `FAIL` line, or an agent version newer than its `docs/agent-versions.md` row (a
      finding, non-blocking: "not validated");
  - each finding: what it is, the evidence path, blocking or not, and the session that owns the
    area;
  - the report and `baseline.json` in `$MENKAR_FILES/release-<tag>-<sha8>/`, then `task_review`
    waiting on `release`;
  - **after Publish**: on `set`'s message, read the `publish` run's `repository` (and `site`) jobs
    and their artifact, add "After Publish" to the report, and call `task_review` again.
- [ ] `index.md` generated by stage shots from the same list (one line per image: what must be
  visible).
- **Verification:**
  - A fresh session loads the skill on block 4's rehearsal evidence and block 6's probes, and
    writes a report; `set` reads it.
  - Record that run's turns and context in the skill (D9's cost).
  - Then inject two defects and see the reviewer report both, as blocking: an `es` string replaced
    by its key in a local build's shots, and a `probes.json` whose hash differs from the
    `SHA256SUMS`.

### Block 8 — the docs (the exit)

- [ ] `docs/release-checklist.md` rewritten:
  - what runs where;
  - §2.8's one-time and per-release acts;
  - the human's Publish (and Remote Control, optional);
  - how to read the reviewer's report.

  The old text goes verbatim to `docs/history/release-checklist.md`.
- [ ] `docs/packaging.md`:
  - "Checks": the release check, the runner's measured values from block 0, the dev container's
    recipe and limits, the sandboxed subset, the `-r` measurement;
  - "Cutting a release": steps 3–6 now end in the reviewer's report and Publish;
  - the replaced sentences to its history.
- [ ] `docs/toolchain.md`: the hosted CI table (`release-check.yml`, the `check`/`draft` jobs of
  `release.yml`, `repository`/`site` of `publish.yml`), a "Release check" section with the
  rehearsal, and the rejected alternatives.
- [ ] `docs/agent-versions.md`: "On a Menkar release" (D4, D5); the Codex row's "How to repeat"
  names block 6's specs; OpenCode's row's stale `rc/*.spec.ts` becomes
  `scripts/agent-probes/opencode/` (L2).
- [ ] `docs/NOT_BUILT_YET.md`, each with its trigger: the Claude real-model smoke, the
  notifications check (if D7 = a), a pixel diff, agent probes on runners, `prompt-hook` on the
  release's `statusline.js`, the Wayland start (if D10 = a), and the KVM cloud image (if D2's
  fallback was needed and (ii) chosen).
- [ ] Plan 28 §6 step 15 and block 7's verification amended (its row in `00-STATUS.md` §3 too); the
  D-items' rows in `plans/00-STATUS.md` §1.
- **Verification:** `npm run ci`; the history check passes with the old texts in their histories.

## Execution log

### `menkar-t246` (task 246), 2026-11-28

D1–D14 as recommended (1.221). Blocks 0–8 executed in one session; what reached `main` went by
PRs #12 and #14 (`set`).

**Block 0** (run 46164371250, image `ubuntu24` 20261122.23.1, kernel 7.0.0-1020-azure):
`kernel.apparmor_restrict_unprivileged_userns = 1`, `aa-status --enabled` exit 0,
`unshare --user true` exit 0, `/dev/kvm` present, the recorded profile loads and is listed with
its binary absent, `weston --backend=headless` starts. So D2's fallback is not needed (no human
start before Publish, no KVM image) and D10 is (c).

**Deviations and what the plan did not anticipate:**
- **`package:smoke` fails on the runner without Electron's own binary**: three `menkar open`
  tests run the CLI with `node_modules/electron/dist/electron` and the tree's `out/`, which no job
  fetched or built (run 46165051677). Pre-existing in `release.yml`'s `package` job, a release
  blocker: an `install.js` step was added there (beyond §6's "package changes only as D11 says"),
  and the check job builds `out/` before stage smoke.
- **Packages are named `menkar_0.1.0_amd64.deb` and `menkar-0.1.0.x86_64.rpm`**, not with the
  full Version: verify reads the Version from inside each file (`dpkg-deb -f`, the `.rpm`'s
  header parsed by hand, since this machine has no `rpm`).
- **Processes of a sandboxed start** are found by `PPid` from the main, not by `exe`: a sandboxed
  child's `exe` link is unreadable from outside its namespace, and Chromium's children rewrite
  their cmdline as one space-joined string (the fixtures of test 3 show it). In Fedora's container
  root cannot read another user's `exe` (no `CAP_SYS_PTRACE`), so stage rpm reads `cmdline`.
- **Headless weston's default renderer is a no-op** that never paints, so no window was ever
  "shown": `--renderer=pixman`.
- **`newWindow` with one project opens no window**: the sandboxed spec uses `newWindowWithProject`.
- **The packaged binary does not honour `-r`** (measured on 0.1.0-514, extracted: main's clock
  unshifted after a ten-day shift): release shots are seeded at the run's instant
  (`RELEASE_INSTANT = 'live'`).
- **rpm 6 names an imported key by its full fingerprint**, not by the short id; the repo stage
  accepts both (a test each).
- **Test 8's "no `id-token` outside `upload`"** would refuse Pages' deploy in `docs.yml`, which
  needs it: that job is allowed too.
- **Removed `expect` lines**: `check-test-integrity` refuses them, so the replaced
  `workflows.test.ts` and `release-workflow.test.ts` rules keep their lines and narrow what they
  loop over.
- **The captures went dark-only mid-plan** (1.222, `menkar-t252`): D6's 32 images became 16
  (8 screens × en/es, dark).
- **`/usr/bin/menkar`** is asserted to resolve inside `/opt/Menkar` (my choice), so it holds before
  and after 1.220's launcher (`/opt/Menkar/bin/menkar`).
- **A SIGTERM hang** seen on 0.1.0-514 in the dev container (main alive > 40 s, windows gone) did
  not happen on the runner with current `main`: `start.exit` passes there. Withdrawn.
- **Codex's stand-in refused a log folder outside `$TMPDIR`**, which `release:probes` sets short
  for Electron's socket: fixed by `codex` in its folder.
- **Block 7's verification** (a fresh reviewer session on the rehearsal's evidence, its cost, two
  injected defects) is run by sessions `set` starts: the clean folder and two blind copies, each
  with one defect (tasks 258 and 259); this session prepared them and holds the key.

**Local runs** (the dev container, 0.1.0-514): deb, depends (8 ELF files, none missing), start
(sandboxed: no `--no-sandbox`, renderer `Seccomp: 2`), remove pass; the VM checks skipped.
`--repository --tag v0.0.0` against today's empty Cloudsmith, the retry at 30 s: both
fingerprints pass, `apt update` fails with `E: … does not have a Release file`, kept in the
evidence, as expected before the first upload. `release:probes v0.1.0 --packages` on rehearsal 1's
`.deb` (0.1.0-570): Claude's two and OpenCode's three pass; Codex's two failed (the stand-in, above).

**Rehearsal 1** (run 46168641889, b4d82853): 32 of 37 checks pass on the runner, AppArmor loaded
and unloaded, the sandbox on. The four failures were the bugs above, fixed in PR #14.

**Rehearsal 2** (run 46171214472, 00de10c8, 0.1.0-573): 36 of 37 pass — the sandboxed spec (a
terminal ran sandboxed, a second window opened), smoke 464/464 on `/opt/Menkar/menkar`, 16 dark
shots, rpm. Build 10 min 19 s, check 10 min 2 s: `timeout-minutes` 16 and 15. The one failure was
`start.wayland-window`: under headless weston (pixman renderer too) the app runs but its first
window is never "shown" on the runner, and shown only sometimes in a local container, GTK finding
no seat. **D10 became (a)** (`set`, 2026-11-28, under 1.221's "weston if it starts, else X11"):
the Wayland start is dropped and said plainly (`docs/release-checklist.md`, `docs/NOT_BUILT_YET.md`).

**The deliberate red** (branch `test/deliberate-no-sandbox`, never merged): `linux.desktop.Exec`
is refused by electron-builder (run 46173915931); with `executableArgs: ["--no-sandbox"]`
(run 46174209799) `package:check` already fails the build ("menkar.desktop … passes extra
flags"), so the defect never reaches a draft. The release check's own reds were then seen locally
on rehearsal 2's `.deb`, repacked with one defect each (`dpkg-deb -R`, edit, `-b`, a new
`SHA256SUMS`): `libasound2t64 | libasound2` dropped from `Depends` fails `depends.ldd`
("libasound.so.2 => not found") and `depends.version`; `--no-sandbox` in the launcher's `Exec`
fails `deb.desktop-file` and `start.no-no-sandbox`, naming the main, both zygotes, the GPU,
utility and renderer processes.

**`release:probes v0.1.0 --packages`** on rehearsal 2's `.deb` (0.1.0-573), tree `main` @fcb9400:
Claude's `permission` and `prompt-hook` (2.1.332), OpenCode's three (v2.3.0) and Codex's
`worker` and `orchestrator` (0.169.0) pass; the folder holds `probes.json`, each probe's output
and only the declared files; no `/tmp/menkar-release-probes-*` or `menkar-codex-login-*` left.
`--cursor` without `--approved-by-human` exits 2.

**Rehearsal 3** (run 46177991476, PR #20's branch @ef7944fa, the final code; build 9 min 40 s,
check 9 min 9 s): 35 of 36 pass. The one failure is stage smoke's PRF-20 (`preferences-rows.spec.ts:222`),
the app hanging at a test's teardown, `menkar-t253`'s task 253, not the release check. The
reviewer's folder, `$MENKAR_FILES/release-rehearsal-6ebb300f/`, holds that run's evidence, a
`release:probes` run on the same `.deb` from the tree at ef7944fa (all pass), and its
`SHA256SUMS`; `--bind` there prints one blocking line, by design for any rehearsal ("a rehearsal
result, not a release's"), and no hash mismatch.
