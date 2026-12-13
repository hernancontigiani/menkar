# Packaging — the Ubuntu .deb

How the package is built and why that way. The commands are in `README.md`.

## What builds it

**electron-builder** (`electron-builder.yml`) builds a `.deb` for amd64 into `release/`. The app id
is `io.github.hernancontigiani.Menkar`, the product name Menkar, and the executable `menkar`. The
category is Development.

- **Contents:** the app in `/opt/Menkar/`, with `app.asar` and node-pty unpacked beside it; it is
  rebuilt for Electron during the package build. node-pty's prebuilt binaries for macOS and Windows
  are left out (`linux.files`, 2026-12-12): Linux runs the rebuilt `build/Release`, so they were
  never loaded. Also the launcher,
  `/usr/share/applications/menkar.desktop` (`StartupWMClass=menkar`, kept in step with
  `desktopName` in `package.json`), and the icon at
  `/usr/share/icons/hicolor/512x512/apps/menkar.png`.
- **Menkar's skills plugin** goes in `/opt/Menkar/resources/plugin/`, outside `app.asar`
  (`extraResources`), because `claude --plugin-dir` reads plain files and cannot read inside an
  asar. `package:check` fails when its manifest, guide or any of its skills is missing.
- **The post-install** (`build/linux/after-install.tpl`) links `/usr/bin/menkar` through
  `update-alternatives` to the launcher script `/opt/Menkar/bin/menkar` ("The launcher", below)
  and sets `chrome-sandbox` to `0755`. When the system's AppArmor understands `abi/4.0` it also
  copies `resources/apparmor-profile` to `/etc/apparmor.d/menkar` and loads it. **The post-remove**
  (`build/linux/after-remove.tpl`) removes the launcher's alternative and unloads and deletes the
  profile, and does nothing on an upgrade. Both are electron-builder 26.18.0's templates with those
  changes alone; each file says so at its top.
- **The package's version is the app's with a revision of its build** (decided 2026-11-10):
  `<version>-<commits>.g<hash>`, and `.dirty.<UTC time>` when the tree has changes not committed.
  `scripts/package.mjs` computes it from git (`debianRevision`) and hands it to electron-builder as
  `buildNumber`, which becomes fpm's `--iteration`. Every build sorts after the one before it for
  dpkg, with no state kept, so `apt install` of a newer build is an upgrade, not "0 upgraded". The
  file name carries only the app's version, the one in `package.json`:
  `release/menkar_<version>_amd64.deb`. Read a build's version with `dpkg-deb -f <the .deb> Version`.
- **The local install scripts take `package.json`'s version** (2026-12-07): `install-local.sh` and
  `sandbox-install.sh` install that version's `.deb` from `release/` and no other. A new version
  leaves the previous one's `.deb` there, so without its own they stop and name the ones they did
  not take. They read the version with `sed`, so they need no Node.
- **`Depends`** is electron-builder's own list plus `libasound2t64 | libasound2` (2026-11-16):
  Electron links `libasound.so.2`, which electron-builder does not list, and on a system without a
  desktop sound stack the app died at start with "libasound.so.2: cannot open shared object file"
  (seen in a minimal Ubuntu 24.04 container). `package:check` fails a package without it.
- **`publish: null`**: no update feed and no `app-update.yml` in the package. Nothing leaves the
  machine.
- **What connects to the network is the agents Menkar runs**, as they would without it. That
  includes the `opencode serve` Menkar runs for its OpenCode tabs (`docs/agents.md`), which fetches
  OpenCode's model catalog from https://models.opencode.ai at its start and every five minutes
  while it runs (measured by `opencode` on 2.3.0, 2026-11-21): OpenCode's own traffic, as with the
  user's own OpenCode, and only while an OpenCode tab exists. Menkar does not set
  `OPENCODE_DISABLE_MODELS_FETCH` (decision 1.206, the human, 2026-11-21).
- `build/icons/512x512.png` is **provisional**, drawn for Menkar (a prompt and a star) until the
  human picks an icon.

## Chromium's sandbox

Ubuntu 24.04 sets `kernel.apparmor_restrict_unprivileged_userns=1`. An unconfined program cannot
use the user namespace Chromium's sandbox needs, and without that a development build only starts
with `--no-sandbox`. The package solves it as Ubuntu does for VS Code, Slack and Obsidian, whose
profiles ship in `/etc/apparmor.d`:

```
profile "menkar" "/opt/Menkar/menkar" flags=(unconfined) { userns, … }
```

The profile grants the namespace to that one executable and confines nothing else.

- **Ubuntu 22.04:** its AppArmor rejects `abi/4.0`, so the post-install skips the profile. That
  release does not restrict user namespaces, so the sandbox works without it.
- **The setuid helper is not used.** The template sets `chrome-sandbox` to `4755` only when user
  namespaces do not work at all. Its test runs as root, where they always work, so on a current
  kernel the helper stays `0755`.

**Rejected:** a post-install of our own forcing `chrome-sandbox` to `root:root 4755`. That adds a
setuid-root binary, which is what Ubuntu is moving away from, and leaves a script for us to
maintain (decided 2026-11-08). **The AppImage:** it cannot carry a setuid helper or install a
profile, so on Ubuntu 24.04 it starts only with `--no-sandbox`; deferred at 1.0 (the human,
2026-11-19), with its trigger in `docs/NOT_BUILT_YET.md`. **Snap and Flatpak:** each is a sandbox
of its own, with `claude` and `~/.claude` outside it.

## The command in a terminal

Decision 1.27 (2026-11-09): `/usr/bin/menkar` run from a terminal gives it back at once, as VS
Code's `code` does. When stdout is a terminal, the process starts a copy of itself with an internal
`--menkar-detached` first argument, in a session of its own (`setsid`, so closing the terminal
sends it no SIGHUP) with stdin, stdout and stderr on `/dev/null`, and exits 0. The copy then runs
as any start does, single-instance hand-off included. The decision is `shouldDetach` in
`src/core/launch.ts`.

- **Stays attached:** `menkar usage …`, `menkar open` with no file (it prints how to use it),
  `--help`, `--version` / `-v`, `--foreground` / `-f`, and any start whose stdout is not a terminal
  (the launcher, a pipe, Playwright).
- **`menkar --version`** (or `-v`, 2026-11-20) prints the version on stdout and exits 0: the
  package's whole Version (`0.1.0-<commits>.g<hash>`, what `dpkg-deb -f` and `rpm -q` show), which
  `scripts/package.mjs` writes into the asar's `package.json` as `packageVersion`; run from the
  tree, `package.json`'s `version`. It opens no window, takes no single-instance lock and makes none
  of the app's folders (`asksVersion` in `src/core/launch.ts`, `e2e/version.spec.ts`, which under
  `package:smoke` also asserts the build's revision).
- **Never detaches:** under `ELECTRON_RUN_AS_NODE` (the statusline helper), the UI checks
  (`MENKAR_E2E_XVFB`, `MENKAR_E2E_EXECUTABLE`), the dev server (`ELECTRON_RENDERER_URL`), and on
  Windows.
  On macOS the UI checks set `MENKAR_E2E_ISOLATED` instead, which counts the same.
- **The log** is `$XDG_CACHE_HOME/menkar/menkar.log` however the app starts (warnings and errors
  unless `MENKAR_LOG` asks for more). Its copy on stderr goes to `/dev/null` once detached. From
  the launcher it goes wherever GNOME sends a launched app's output: on the human's Ubuntu 24.04,
  no Menkar line was found in the user journal (2026-11-09). `menkar -f` shows it in the terminal.
- **The test** (`e2e/detach.spec.ts`) runs the built app under a pseudo-terminal with those
  variables removed, and against the packaged one under `package:smoke`.

## The launcher

Decision 1.220 (the human, 2026-11-28, topic 115): `/usr/bin/menkar` reaches
`/opt/Menkar/bin/menkar`, a shell script (`build/linux/launcher.sh`, shipped as it is through
`extraFiles`, named after the executable so the sandbox's is `/opt/Menkar-sandbox/bin/menkar-sandbox`).
It runs `--version` / `-v`, `usage …` and `open` with no file as plain Node,
`ELECTRON_RUN_AS_NODE=1 /opt/Menkar/menkar <app.asar>/out/main/cli.js …`, and execs the binary
with every argument as given for anything else. It reads the leading options as the app does
(switches starting with `--`, and `-f`).

- **Why before the binary:** Chromium sets up its sandbox and its platform as the binary starts,
  before any of the app's code runs. Where user namespaces are refused (a container with Docker's
  default seccomp, some CI, a sandboxed service) that start died with "Zygote process exited
  prematurely", exit 133, for `menkar --version` and `menkar usage` alike, even after the app
  itself learned to re-run those commands as plain Node (seen 2026-11-28 on 0.1.0-564). The
  binary keeps that re-run for whoever calls it directly.
- **The .desktop's `Exec` stays the binary**, `/opt/Menkar/menkar %U`, which is what the AppArmor
  profile names; the launcher execs that binary, so a start through `menkar` is confined the same
  way and no script is left in the process tree. Nothing new is installed outside `/opt/Menkar`.
- **Our own post-install and post-remove rather than renaming the binary.** electron-builder's
  templates link `/usr/bin/<executable>` to `/opt/<product>/<executable>` and name that same path
  in the AppArmor profile and the `.desktop`. Renaming the binary so the script could take
  `/opt/Menkar/menkar` would move the profile, the `.desktop`, the icon's name and the window's
  class with it, or need overrides for each; changing one line of each template changes nothing
  else. The cost is two files to keep in step with electron-builder's: `package:check` reads their
  lines in the built package, and an upgrade of electron-builder is the time to compare them with
  its new templates (the files name the version they came from). The 2026-11-08 rejection of a
  post-install of our own was of one that forced `chrome-sandbox` setuid; this one keeps the
  template's behaviour.
- **An upgrade removes nothing.** rpm runs the old version's `%postun` (with `1`) after the new
  version's `%post`, so the template's unconditional removal would take away `/usr/bin/menkar`
  and the profile the new version had just put in place. dpkg's old `postrm upgrade` runs before
  the new `postinst`. Upgrading from a package built with electron-builder's own templates still
  runs that package's old removal, which takes away the old alternative only.
- **Checked** (2026-11-28, 0.1.0-567, stock `ubuntu:24.04`): an upgrade from 0.1.0-514 leaves one
  alternative, `/usr/bin/menkar` → `/opt/Menkar/bin/menkar`. As a normal user with Docker's default
  seccomp and no display, `menkar --version`, `-v`, `-f --version`, `usage now --json`, and a
  1.36 MB `usage export` to a file, a slow pipe and a fast pipe all exit 0 with every byte, and
  `open` with no file exits 2 with its usage line. `apt remove` takes away the link and
  `/opt/Menkar`. With user namespaces allowed (`seccomp=unconfined`), xvfb and a session bus, the
  app starts with no `--no-sandbox` both from the `.desktop` (`gtk-launch menkar`) and from
  `menkar`. Not tried: an `.rpm` upgrade, and the profile loaded on a real AppArmor host.

## The programs agents run

Four programs ship inside app.asar beside the app, each its own `electron.vite.config.ts` entry
under `out/main/`, and each run by an agent as `ELECTRON_RUN_AS_NODE=1 <electron> <app.asar>/out/main/<program>.js`:
Electron serves the script from the archive, so none is unpacked (`asarUnpack` is only for native
modules and for files another program opens itself).

- `statusline.js`: Claude Code's statusline and Menkar's hooks, through `--settings`.
- `mcp-server.js`: Menkar's MCP server, through `--mcp-config`.
- `codex-notify.js`: Codex's `notify`, through `-c notify=[…]`, its argv starting
  `/usr/bin/env ELECTRON_RUN_AS_NODE=1` so the variable never enters Codex's own environment.
- `cursor-hook.js`: Cursor's turn hooks, through the entries the user accepted in
  `~/.cursor/hooks.json` (Settings, Cursor), the same `/usr/bin/env` way. Those run in every Cursor
  session, so a package that loses the file leaves entries Cursor skips, silently.

## Checks

- **`npm run package:check`** (`scripts/check-package.mjs`) installs nothing. It reads the `.deb`
  with `dpkg-deb` and fails when one of these is missing: the app, `chrome-sandbox`, node-pty's
  native module, the launcher (whose `Exec` passes no extra flag), the icon, the post-install's
  link to the launcher, its `0755` and its profile install and load, the profile's `userns`, the
  launcher script and its plain-Node commands, or the post-remove's upgrade guard and launcher
  alternative. An update feed in
  the package also fails it. Vitest runs the same check on the post-install, profile and launcher
  recorded from a real build (`tests/data/package/`), so an upstream template change shows as a red.
  It fails a package that carries node-pty's prebuilt binaries for another platform, and an
  `app.asar` that holds anything beyond `out/`, `node_modules/` and `package.json`.
  It also fails a Version that is not the app's plus a build revision.
  **It reads app.asar's header** (the first megabyte of the archive, out of the package, parsed by
  hand: a pickle holding the header's size, then the JSON tree) and fails when one of the programs
  Electron's binary runs is missing from it: `out/main/index.js`, `cli.js` (the commands the
  launcher runs as plain Node), and the three agents run as plain Node, `statusline.js` and
  `mcp-server.js` (Claude Code), `codex-notify.js` (Codex's `notify`) and `cursor-hook.js`
  (Cursor's hooks).
- **`npm run package:smoke`** runs the e2e suite against `release/linux-unpacked/menkar`, under
  `xvfb-run` with Playwright's `--no-sandbox`. It proves the packaged app starts, loads node-pty
  from the asar and keeps Chromium's data out of the config directory. It cannot prove the sandbox.
- **The sandbox itself is proved by the release check** (below), on a throwaway runner VM: the
  installed `.deb` started from its launcher with no `--no-sandbox` and its renderer's seccomp on,
  and a terminal run inside a sandboxed start. **A session installs the package only on a
  throwaway host**: a GitHub-hosted runner without Menkar, or a container it starts and removes;
  never on the human's machine.
- `apparmor_parser --skip-kernel-load --debug` accepts the packaged profile (AppArmor 4.0.1, checked
  2026-11-08).
- Neither runs in `npm run ci`: the package takes about a minute to build.

### The release check

**`npm run release:check`** (`scripts/release-check.mjs`, its stages in `scripts/release-check/`)
takes a folder of packages (the `.deb`, the `.rpm`, `SHA256SUMS`), never a tag to download, so it
needs no token. `release.yml` runs it on every tag through `release-check.yml`; `release-check.yml`
run by hand is a **rehearsal** on a ref (`docs/toolchain.md`, "Release check").

```
release:check --packages <dir> (--tag vX.Y.Z | --rehearsal <sha> | --local) [--out <dir>] [--only <stage,…>]
release:check --repository (--tag vX.Y.Z | --published) [--out <dir>]
release:check --bind <evidence-dir> --probes <probes-dir> --sums <SHA256SUMS>
```

- **Every check it makes is one table in code** (`EXPECTED_CHECKS`, `scripts/release-check/checks.mjs`).
  A check a run did not report reads `fail` ("did not run"), so a stage that dies early cannot
  pass. In a release any `skipped` check fails the run; in a rehearsal or a local run a skip is
  allowed and the summary says "not a release result".
- **Why a runner VM and not a container**: AppArmor profiles do not load in a container, and
  Docker's default seccomp refuses `unshare --user`, so there the post-install sets
  `chrome-sandbox` to `4755`. A container proves the setuid helper, not Ubuntu 24.04's path (the
  profile plus a user namespace). The containers are kept for what does not depend on the kernel:
  stock Ubuntu's libraries, Fedora, the repository.
- **The throwaway-host guard** (`scripts/release-check/host.mjs`): a host stage runs only where
  `GITHUB_ACTIONS=true` and `RUNNER_ENVIRONMENT=github-hosted`, and refuses when `dpkg -s menkar`
  finds Menkar installed. In local mode (`--local`) the host stages run in a dev container
  (`ubuntu:24.04`, `--security-opt seccomp=unconfined`, a user `tester`) through `docker exec`,
  each stage the same shell script (`scripts/release-check/sh/<stage>.sh`) the runner runs; the
  VM-only checks (`deb.sysctl`, `deb.apparmor-file`, `deb.apparmor-loaded`,
  `remove.apparmor-unloaded`) read `skipped`, "dev container".
- **The stages**, in the order a run takes them:
  - **verify**: `sha256sum --check --strict SHA256SUMS`; with `--tag`, `SHA256SUMS` also lists the
    fixed-name copies (`menkar_amd64.deb`, `menkar.x86_64.rpm`), each with its versioned twin's
    hash, and `--bind` holds the draft's to the same; the `.deb`'s Version (`dpkg-deb -f`)
    equals the `.rpm`'s Version-Release (read from its header) and, with `--tag`, the tag's version
    plus a build revision. Each file's name, SHA-256 and full Version go into `summary.json`.
  - **depends**: the `.deb` in a stock `ubuntu:24.04` container; `ldd` on every ELF file under
    `/opt/Menkar` (chosen by the ELF magic, so node-pty's macOS and Windows prebuilds are left out)
    prints no `not found`, and `menkar --version` as a normal user prints the Version. A missing
    `Depends` never fails an install; it fails the first start.
  - **rpm**: in `fedora:latest`, unconfined as a Fedora host is: `dnf install`, `rpm -q` equal to
    the Version-Release, `/usr/bin/menkar` inside `/opt/Menkar`, `chrome-sandbox` `0755`, the window
    shown under `xvfb-run` with no `--no-sandbox`, and `dnf remove` taking `/opt/Menkar` and the
    link.
  - **deb**, on the runner VM: `kernel.apparmor_restrict_unprivileged_userns` set to 1 and read
    back (stock Ubuntu 24.04's value, whatever the image's); `apt-get install`; the launcher (its
    `Exec` the binary), the icon, `/usr/bin/menkar` resolving inside `/opt/Menkar`,
    `/etc/apparmor.d/menkar`, `aa-status` listing `menkar`, `chrome-sandbox` `0755`, and
    `menkar --version` equal to the Version.
  - **start**: a normal user with a fresh `HOME`, under `xvfb-run` and `dbus-run-session`,
    `gtk-launch menkar` (the launcher's own `Exec`); `first_window_shown=` in the app's log within
    60 s and a visible window (`xdotool`); every Menkar process's `/proc/<pid>/cmdline` without
    `--no-sandbox` and the renderer's `/proc/<pid>/status` with `Seccomp: 2`; a screenshot
    (`shots/first-start.png`); SIGTERM to the main process and its exit within 10 s, else SIGKILL,
    a screenshot of what held it (`shots/after-sigterm.png`) and a failed `start.exit`. The start
    is on X11 only: under headless weston the app runs but its first window is not reliably shown
    (no seat; rehearsal 2, 2026-11-28), so the Wayland start is not checked (D10, `set`). The main
    is the binary whose parent is not; the others are its descendants by `PPid`, because a
    sandboxed child's `exe` link is unreadable from outside its namespace, and Chromium's
    children rewrite their command line as one space-separated string.
  - **sandboxed**, on the VM: `e2e/release/sandboxed.run.ts` (`playwright.release.config.ts`,
    outside `ui-check`) launches `/opt/Menkar/menkar` with Playwright's `chromiumSandbox`, whose
    absence adds `--no-sandbox` to every e2e launch: the app starts with no `--no-sandbox`, each
    renderer with seccomp, a terminal runs a command and shows its output, a second window opens.
  - **smoke**: the whole e2e suite on `/opt/Menkar/menkar`, unsandboxed as Playwright runs it,
    with 4 workers.
  - **shots**: the site's captures walker (`npm run captures`' own) on the installed binary, for
    8 screens in en and es, dark as the site's (`scripts/release-check/shots.mjs`), into the evidence;
    `index.md` says what each must show. The seed is laid at the run's own instant, not the site's
    fixed one: a packaged binary does not honour `-r` (measured 2026-11-28 on 0.1.0-514, extracted:
    main's clock unshifted), so the fixed clock cannot reach it.
  - **remove**: `apt-get remove`; the launcher, `/opt/Menkar`, `/usr/bin/menkar` and the profile
    gone, `aa-status` no longer listing `menkar` (the after-remove's unload ends in `|| true`, so
    the kernel's list is what tells), the start's `~/.config/menkar` and `~/.local/share/menkar`
    kept.
  - In **local** mode smoke and shots run on a `dpkg-deb -x` extraction on the developer's
    machine, and sandboxed is skipped ("needs the runner").
- **The install from the repository**, `release:check --repository` (`scripts/release-check/repo.mjs`),
  runs the install blocks of "Installing from the repository" below, as they are, in fresh
  `ubuntu:24.04` (the key check first, then Debian's block) and `fedora:latest` containers; the
  section's five blocks are read in their order, so one added or removed fails the stage. It adds only what a stock image lacks (`sudo`,
  `curl`, `gpg`) and a yes to every prompt (`APT::Get::Assume-Yes`, `assumeyes=1`); it checks that
  `gpg --show-keys` prints the fingerprint named here, that the doc's commands print no `W:` or
  `E:` line, that this version installs with apt and dnf, and that rpm imported the key with that
  fingerprint. Cloudsmith re-indexes after an upload, so the install is tried every minute for up
  to 15 minutes (`MENKAR_REPO_RETRY_MS` shortens it for a trial run). A doc that loses a block, or
  drifts from what works, fails here. The summary names the commit whose commands ran
  (`docsCommit`, `-dirty` for a tree with changes). It runs at two moments (2026-12-07, from what
  1.0.0 found only after Publish):
  - **Before a release, on the version already published** (`--published`): the job
    `documented-install` of `release-check.yml`, in every rehearsal and, called by `release.yml`,
    before the draft. It tries the ref's commands on what users install today, so a wrong line or a
    path no longer served shows before the tag. It finds the version where GitHub's
    `releases/latest` redirects, which needs no token, and waits 2 minutes, not 15: nothing new is
    being indexed. **It says nothing about the new packages**, and its failure says so: a Cloudsmith
    outage holds a release here until the job is run again.
  - **After Publish, on the version just uploaded** (`--tag <tag>`): `publish.yml`'s `repository`.
    **The commands are `main`'s, not the tag's**: users read `README.md` on `main` and the site
    deployed from it, and a fix to them after the tag is checked by running the job again.
- **The evidence** (`release-check/<name>/`, uploaded as an artifact, which any GitHub user can
  download for a public repository): `summary.json` and `summary.md` (mode, packages and their
  hashes, each container image's digest, the runner's image, every check), `logs/`, `shots/`,
  `index.md`. Everything reaches it through one writer (`scripts/release-check/evidence.mjs`):
  only those paths, never a file named `auth.json`, `.credentials.json` or `credentials*`, never a
  text holding a token-shaped string. `--bind` compares the summary's and the probes' hashes with
  the draft's `SHA256SUMS`; a mismatch, or a rehearsal's summary, is "the evidence is not about
  this draft".
- **The runner, measured** (block 0's run, 2026-11-28, image `ubuntu24` 20261122.23.1, kernel
  7.0.0-1020-azure): `kernel.apparmor_restrict_unprivileged_userns = 1`; `aa-status --enabled`
  exits 0; `unshare --user true` exits 0; the recorded profile loads with `apparmor_parser -r` and
  `aa-status` lists it even with its binary absent; `/dev/kvm` exists; `weston 13
  --backend=headless` starts, though the app on it is not reliably shown (above). So the profile path is tested on the VM itself and no human start is
  needed before Publish.
- **The dev container, measured** (2026-11-28, the 0.1.0-514 `.deb`): `depends` finds 8 ELF files
  with no library missing; under `seccomp=unconfined` `unshare --user` works, so the post-install
  leaves `chrome-sandbox` `0755` and the start is sandboxed through a user namespace without
  AppArmor (renderer `Seccomp: 2`) — not the human's path, which is why the VM-only checks exist.
- **Rejected for the release check** (2026-11-28):
  - **A local VM** (QEMU, Multipass): a new tool to maintain that still needs a session at each
    release, where a runner VM is free for a public repository and runs with nobody.
  - **The whole e2e suite sandboxed**: it never ran sandboxed, so a red there could not be told
    from a sandbox issue; a small sandboxed spec proves the sandbox, the suite proves the package.
  - **"Inside a container" as a pass of the throwaway-host guard**: the script drives containers
    and never runs inside one, so `/.dockerenv` would only open a hole.
  - **A deny-list of login file names as the evidence's only guard**: a token inside a hook log
    passes it, so each probe declares its result files and the deny-list is a second net.

## The sandbox package

The multi-agent branch is tried in a second **flavour**, Menkar Sandbox, that cannot touch the
human's daily Menkar (1.155 Q3) and duplicates everything it needs to run on its own (1.158).

- **The flavour is a build-time constant** (`src/core/flavor.ts`, defined by
  `electron.vite.config.ts`): `MENKAR_FLAVOR_BUILD` when set, else `menkar` on `main` and `sandbox`
  on any other branch, so a build in the branch's worktree is never a `menkar` package by mistake.
  The build writes it to `out/main/flavor.txt`, and `scripts/package.mjs` packages that flavour,
  refusing a `--flavour` that differs. `npm run package:sandbox` builds and packages a sandbox;
  `npm run package:check -- --flavour sandbox` checks it. `ui-check` builds as `menkar` on any
  branch: the e2e suite tests the app as it ships.
- **A checkout on a detached HEAD builds a sandbox.** `git rev-parse --abbrev-ref HEAD` prints
  `HEAD` there, not `main`, so a clean clone of a `main` commit (the way to package one while
  others edit the live tree) needs `MENKAR_FLAVOR_BUILD=menkar npm run package`. Without it,
  `package.mjs` follows `out/main/flavor.txt` and builds `menkar-sandbox` (seen 2026-11-18).
- **Its own package**, from `electron-builder.sandbox.yml` (`extends: ./electron-builder.yml`):
  `menkar-sandbox`, in `/opt/Menkar-sandbox/`, built into `release/sandbox/` so its
  `linux-unpacked` never replaces the daily one's. The post-install, post-remove and AppArmor
  templates follow the executable and product names, so its command, alternatives name, profile,
  launcher and icon file are its own. **Four names do not follow and are set explicitly**: the
  package name (without it apt installs the sandbox as an upgrade that replaces the daily Menkar),
  the launcher's `desktopName`, the artifact name and the app id. `package:check` and its test
  fail when the package is not `menkar-sandbox` or shares any installed file with `menkar`'s.
- **Outside `/opt/Menkar`, as the human allowed (1.157 P1):** `/usr/bin/menkar-sandbox` and
  `/etc/apparmor.d/menkar-sandbox`, plus its launcher and icon under `/usr/share`. Each package's
  post-remove unloads only its own profile.
- **Its own icon** (1.166, variant A): Menkar's star, dark (`#1e1e2e`), on an amber tile
  (`#f5a524`) instead of the dark one. `build/icons-sandbox/menkar-sandbox.svg` is its source and
  `512x512.png` is rendered from it (Playwright's Chromium, a screenshot of the SVG at 512 px with a
  transparent background); a change to the SVG is rendered again by hand.
- **What the flavour changes in the app:** its state directories (`menkar-sandbox` under the XDG
  config, cache and data homes, so its own state, records, logs, usage history and single-instance
  lock), its files folder (`~/Menkar-sandbox`), its name wherever the app shows one ("Menkar
  Sandbox"), and its panes carry `MENKAR_FLAVOR=sandbox`. Both flavours strip an inherited
  `MENKAR_FLAVOR` first. The statusline and MCP server programs are built with the same constant
  and ship in its own package with its own plugin copy.

**What it still shares, because it cannot own it, and how each stays safe:**

| Shared | How it stays safe |
|---|---|
| The agents' own data (`~/.claude/projects`, `~/.cursor/projects`) | It acts only on the sessions it started (`started_sessions` in its own `state.json`): its windows list no other, and every action naming another is refused before it does anything (1.159 B1) |
| Claude Code's messaging registry | Sandbox projects take names no daily project has (a hand check); wakes go by session id |
| `~/.claude/settings.json` | No flavour chains to a Menkar statusline of any flavour; the sandbox shows the statusline and retention items read only, "managed by Menkar", and its own sessions get its statusline through `--settings` |
| Cursor's `~/.cursor/hooks.json` and `cli-config.json` (its integrations items) | Each flavour's entries name its own program and its own server; its Cursor section says to turn them off before uninstalling. Entries left by an uninstalled flavour are harmless: Cursor skips a hook whose program is missing, with no delay and nothing on screen, since no entry sets `failClosed` (`cursor`, measured 2026-11-23) |
| The agents' logins | Never read or copied |
| The classifier's account use | Off in the sandbox, its setting hidden (1.159 S11) |

**The install check is in a throwaway container**, never on the human's machine: both .debs
installed side by side, `dpkg -L menkar` and `/opt/Menkar` unchanged by the sandbox's install, and
both apps running at once with their own windows. AppArmor profiles cannot be loaded inside a
container, so there only their files are checked. The human installs the sandbox at the end of the
branch's first phase.

## The RPM

The same app as the `.deb`, for Fedora and the other RPM systems, built by the same command with
`--targets deb,rpm`: `npm run package -- --targets deb,rpm` writes `release/menkar_<version>_amd64.deb`
and `release/menkar-<version>.x86_64.rpm`. With no `--targets` only the `.deb` is built, so a
local build needs no `rpmbuild` (`sudo apt-get install rpm` provides it on Ubuntu). The sandbox is
never released and stays a `.deb` alone: `package.mjs` refuses `rpm` with its flavour.

- **Its version** is the `.deb`'s: Version is the app's, and Release is the build's revision
  (`<commits>.g<hash>[.dirty.<UTC time>]`), which `package.mjs` hands to electron-builder as the
  build number for both formats. `dnf` orders builds as `apt` does.
- **Requires**: electron-builder's own list plus `alsa-lib`, for the same reason as the `.deb`'s
  ALSA line: Electron links `libasound.so.2`.
- **It owns `/opt/Menkar`** (`fpm: ['--directories', '/opt/Menkar']` in `electron-builder.yml`).
  fpm lists only files in an `.rpm`, so before it `dnf remove menkar` took every file and left
  `/opt/Menkar`'s directories behind, empty (seen 2026-11-20 on Fedora 45).
- **The post-install is the `.deb`'s**, from our one template for both formats, and so is the
  post-remove (`tests/data/package/rpm/scripts` holds both, and a test asserts each equals the
  `.deb`'s). On
  Fedora, `update-alternatives` is `alternatives` and links `/usr/bin/menkar`; there is no
  AppArmor, so the profile branch is skipped without a word; SELinux does not restrict
  unprivileged user namespaces, so the template leaves `chrome-sandbox` `0755` and Chromium's
  sandbox works without a profile. On a distribution with AppArmor 4 (openSUSE) the profile is
  installed as on Ubuntu: not tried.
- **A container is not a host**: Docker's default seccomp profile refuses `unshare --user`, so in
  a plain `docker run` the template sets `chrome-sandbox` to `4755` (seen 2026-11-20). With
  `--security-opt seccomp=unconfined`, as a Fedora host behaves, it stays `0755`.
- **`package:check -- --targets deb,rpm`** checks both; on the `.rpm` it reads `rpm -qp --info`,
  `--requires`, `--scripts` and `rpm2cpio | cpio -t` (so it needs `rpm` and `cpio`) and fails when
  the Name is not `menkar`, the Version is not the app's, the Release is not a build revision,
  `alsa-lib` is not required, `/opt/Menkar` is not the package's, or anything the `.deb` must hold
  is missing (the same files, post-install lines, profile and launcher, and no update feed).
  Vitest runs it on the recorded `tests/data/package/rpm/` (the packager's address scrubbed from
  `info`).
- **Checked in containers** (2026-11-20): built in Ubuntu 24.04 with `rpm` installed, then in
  `fedora:latest` (Fedora 45) `dnf install ./menkar-*.rpm`, `rpm -q menkar` with the revision,
  `/usr/bin/menkar` → `/opt/Menkar/menkar`, `chrome-sandbox` `0755`, the app's window shown under
  `xvfb-run`, and `dnf remove menkar` taking `/opt/Menkar` and the link away.

## The package repository

Users who install from the repository get every later version with `apt upgrade` or `dnf upgrade`.
It is hosted by **Cloudsmith** on its free open-source plan (the human, 2026-11-19): workspace
`menkar`, repository **`menkar-packages`** (the slug `menkar` stayed reserved after a first,
private repository was deleted), visibility Open source, licence GPL-3.0-or-later. One repository
holds both formats, uploaded as `any-distro/any-version`, so one package serves every Debian,
Ubuntu, Fedora and RPM release.

- **What reaches it**: only a published GitHub Release's own `.deb` and `.rpm`, the files the human
  checked on the draft. `.github/workflows/publish.yml` downloads them with `gh release download`,
  checks them against the release's `SHA256SUMS`, and pushes them with `cloudsmith push deb|rpm
  menkar/menkar-packages/any-distro/any-version … --republish` through
  `cloudsmith-io/cloudsmith-cli-action` (pinned by commit). `--republish` lets a run by hand finish
  an upload that failed halfway: the file already there is replaced by the same bytes. A
  prerelease is never uploaded.
- **The right to upload is tried at the tag, before the draft** (decision 1.231, 2026-12-07):
  `release.yml`'s job `upload-rights` signs in as `publish.yml`'s `upload` does and runs the same two
  pushes with `--dry-run`, on the packages the run built. At 1.0.0 the service account lacked Write,
  and it showed only after Publish. A refusal fails the job, so there is no draft: the right is fixed
  in Cloudsmith, then "Re-run failed jobs". If OIDC is refused and the API key signs in, the job passes
  with a warning, as the upload would go. A test holds its sign-in and pushes equal to `publish.yml`'s.
  - **`--dry-run` uploads nothing**, `--republish` beside it included: the CLI asks Cloudsmith to
    validate the package's parameters and the file's name and checksum, and returns before it
    requests an upload (`push.py:972` at 1.32.0). That binary, run against a stand-in server, sent
    those two requests alone, and ended with an error on a 403 (2026-12-07).
  - **The CLI's version is ours, not the action's**: every sign-in step names `cli-version: '1.32.0'`,
    so an update of the action does not change which CLI runs, and a test holds them equal. **Moving
    that number means checking `--dry-run` again**: a dry run that uploads would put an unpublished
    package in front of every user.
  - **It does not try** the upload itself, the plan's storage and traffic limits, or the indexing.
- **Its credential** is reachable only from the GitHub environment `packages`, whose only allowed
  refs are `v*` tags, so no PR workflow reaches it, and `release.yml` or `publish.yml` run by hand must
  be started from the tag ("Use workflow from"), not from `main`. Two jobs name it: `publish.yml`'s
  `upload`, and `release.yml`'s `upload-rights`, which a test allows only pushes with `--dry-run` and
  none of our own code. The upload goes by **OIDC** first: Cloudsmith's service
  account `sa-menkar` (Write on `menkar-packages` only) and its OIDC provider `github-actions` accept
  a GitHub token only with the claims `repository` = `hernancontigiani/menkar` and `environment` =
  `packages`, so no long-lived secret is used. The action verifies the exchange (`verify-auth`)
  before any push; only if it is refused does the job fall back to the API key
  `CLOUDSMITH_API_KEY` stored in that environment, and says so with a warning on the run. The job
  `credential` then turns the run red, on its own: the packages are up, so the install check and the
  site's deploy go on. The key is deleted once a real run shows OIDC working; then the fallback step
  fails, as it should.
- **The signing key** is Cloudsmith's, generated for the repository; it signs APT's `InRelease` and
  RPM's metadata. Fingerprint **`4D80 2D23 F528 B669 95C6  529D 32B2 97F2 B56D 38CD`**, RSA 3072,
  created 2026-11-23, **no expiry**, no subkeys (read 2026-11-23 with `gpg --show-keys` from the
  key served at `https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key`;
  Cloudsmith's web app does not show it). The same key is served at `…/gpg.key` and
  `…/cfg/gpg/gpg.32B297F2B56D38CD.key`. A key that is rotated or given an expiry changes this line
  and every user's keyring; `docs/release-checklist.md` checks `apt update` with no signature
  warning at every release.
- **Its limits**: the free plan gives at least 50 GB stored and **200 GB delivered a month**, across
  the owner's open-source repositories, about 1,900 downloads of a 102 MB package, upgrades
  included. What happens past it is not documented. Reaching it is the trigger to ask Cloudsmith for
  sponsorship or to self-host (`docs/NOT_BUILT_YET.md`, "A self-hosted package repository").
- **What Cloudsmith sees**: every download is logged for the maintainer with its time, user agent,
  IP address and its location. Installing from the repository means apt or dnf contacts
  Cloudsmith; Menkar itself still connects to nothing. The single file from GitHub Releases is the
  way to avoid it.
- **Its URLs name `dl.cloudsmith.io`**: a custom domain is not on the free plan, so leaving
  Cloudsmith means every user changes their source line and key once. The GitHub Releases keep
  every file.
- **The attribution** the free plan requires: README and the site say "Package repository hosting
  is graciously provided by Cloudsmith", linking to cloudsmith.com.

## Installing from the repository

The source of truth for these commands: `README.md` and the site's Install page, in both languages,
copy them, and `tests/site/install.test.ts` fails when a copy's commands or fingerprint differ. They are
the manual steps, not Cloudsmith's `curl … | sudo bash` script: the reader sees each thing added to
their system. The `.repo` file is the one Cloudsmith serves for this repository
(`…/cfg/setup/config.rpm.txt?distro=any-distro&codename=any-version`, read 2026-11-23). **The APT
line is not the one Cloudsmith serves**: its `config.deb.txt` gives `deb/any-distro any-version`,
but Cloudsmith accepts `any-distro/any-version` only as an upload target and never serves it as an
APT distribution (404 on its `dists/`, as on other public Cloudsmith repositories), so 1.0.0's
first install check failed on it (`packager`, task 275, 2026-12-03). A package uploaded as
`any-distro/any-version` is listed under every real distribution, so the line names
`debian any-version`: one line for every Debian derivative (a codename line fails on Mint and
elementary). Both use the
keyring and the files named after Menkar instead of `menkar-menkar-packages`, and the `.repo` file
keeping only the architecture's section (Menkar ships no `noarch` package and no source package).
The single files are fetched into `/tmp` because apt installs a file under the home folder as root
and says so with a notice, its `_apt` user being unable to read it there. Their fixed names are
copies `release.yml` attaches beside the versioned packages ("Cutting a release").

**Debian, Ubuntu and their derivatives:**

```sh
curl -fsSL https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key | sudo gpg --dearmor --yes -o /usr/share/keyrings/menkar-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/menkar-archive-keyring.gpg] https://dl.cloudsmith.io/public/menkar/menkar-packages/deb/debian any-version main" | sudo tee /etc/apt/sources.list.d/menkar.list
sudo apt update && sudo apt install menkar
```

**Fedora and other dnf systems:**

```sh
sudo rpm --import https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key
sudo tee /etc/yum.repos.d/menkar.repo > /dev/null <<'EOF'
[menkar]
name=Menkar
baseurl=https://dl.cloudsmith.io/public/menkar/menkar-packages/rpm/any-distro/any-version/$basearch
enabled=1
gpgcheck=1
repo_gpgcheck=1
gpgkey=https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key
EOF
sudo dnf install menkar
```

**To check the key first** (optional): this must print the fingerprint `4D80 2D23 F528 B669 95C6  529D 32B2 97F2 B56D 38CD`,
and dnf's offer to import a key must show the same.

```sh
curl -fsSL https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key | gpg --show-keys
```

**Without the package repository**, for a machine that should not contact Cloudsmith, which logs the
address of each download: every release also carries its packages under fixed names, so the latest
one is always at the same URL. A package installed this way gets no updates: each new version is
installed the same way.

```sh
cd /tmp
curl -fLO https://github.com/hernancontigiani/menkar/releases/latest/download/menkar_amd64.deb
sudo apt install ./menkar_amd64.deb
```

```sh
cd /tmp
curl -fLO https://github.com/hernancontigiani/menkar/releases/latest/download/menkar.x86_64.rpm
sudo dnf install ./menkar.x86_64.rpm
```

## The .dmg (macOS, Apple silicon)

`node scripts/package.mjs --targets dmg` builds `Menkar_<version>_arm64.dmg`, on a Mac alone: a Mac
builds it by default and nothing else, and Linux refuses it with a sentence, since electron-builder
signs and packs it with the Mac's own tools. `package-macos.yml` builds it on every pull request
(`checks-macos.yml`), on a tag (`release.yml`'s `package-mac`) and in a rehearsal, checks it, and
runs the version, terminal, hang-up and integrations specs on the app copied into `/Applications`
(`MENKAR_E2E_EXECUTABLE`). The `.dmg`, its fixed-name copy `Menkar_arm64.dmg` and `SHA256SUMS-macos`
are the run's artifact `packages-macos-<tag or sha8>`; what the check read, `package-check-macos-<…>`.
`SHA256SUMS-macos` is a file of its own: `SHA256SUMS` lists the Linux packages alone, since
`publish.yml` checks it strictly on the files it downloads. The `.dmg.blockmap` serves updates Menkar
does not have, and stays out of the artifact and the release.

- **Signed ad hoc** (`identity: '-'`), in a pull request's build too: electron-builder skips signing
  there unless `CSC_FOR_PULL_REQUEST` is set, which `package-macos.yml` sets on a pull request's
  build step alone (the identity is ad hoc and the workflow reaches no secret). electron-builder
  signs ad hoc only when asked
  by that name. Every
  binary, `spawn-helper` included, carries the ad-hoc signature with the hardened runtime, and
  `codesign --verify --deep --strict` passes on the bundle. Gatekeeper still asks the person once,
  the first time it opens: an ad-hoc signature is not a notarized one.
- **The bundle's build number (`CFBundleVersion`) is the commit count alone**
  (`-c.mac.bundleVersion=<count>`): Apple allows at most three numbers joined by dots, and
  electron-builder's default joins the version and the build number (`1.0.1.638`). The count is the
  same number the `.deb`'s revision starts with, so the two packages of one commit match. Two builds
  of one commit, one with uncommitted changes, get the same number, which the `.deb`'s `.dirty.<time>`
  tells apart and a bundle cannot. `CFBundleShortVersionString` is `package.json`'s version.
- **The launcher** is `Contents/Resources/bin/menkar` (`build/mac/launcher.sh`), with Linux's three
  rules; it starts `Contents/MacOS/menkar`. A `.dmg` has no post-install, so the person links it
  onto their PATH themselves.
- **node-pty's prebuilt binaries for other platforms are left out of the `.dmg`** (`mac.files`):
  `darwin-x64` and `win32-*`. `darwin-arm64`'s stay, node-pty's fallback after the rebuilt
  `build/Release`.
- **A platform's `files` repeats `out/**` and `package.json`** before its exclusions. With
  exclusions alone electron-builder adds `**/*`, and the first `.dmg` carried the whole repository
  in `app.asar`: the sources, tests, docs and plans. Both checks
  now fail an `app.asar` that holds anything beyond `out/`, `node_modules/` and `package.json`.
- **It opens on macOS 26 or later** (`mac.minimumSystemVersion`, decision 1.244): an older Mac refuses
  it, since Menkar is validated on 26 alone. The check holds `LSMinimumSystemVersion` to `26.0`.
- **The integrations that write the app's path** into a person's files (Claude Code's statusline,
  the agents' items) are refused while the app runs outside Applications
  (`app.isInApplicationsFolder()`): opened from the `.dmg` or from Downloads, its path changes.
- **`scripts/check-package-mac.mjs`** mounts the `.dmg` and checks the files a user needs, the
  programs in `app.asar`, the plugin, `spawn-helper` unpacked and executable, the launcher, arm64
  alone in every Mach-O file, each one signed, the strict verify, the version and build number, the
  category, and no update feed. `--record <folder>` writes what it read; its logic is tested on Linux
  over such a recording in `tests/data/package/mac/`, whose README names the run it came from.
  Record again from a real build when the package changes, never by hand.

## Cutting a release

A release is cut by a session, checked by the machine and a release-reviewer, and published by
the human.

1. The version in `package.json` (and the two matching fields of `package-lock.json`), one change.
   The package's name follows it: `release/menkar_<version>_amd64.deb`.
2. `npm run ci` and `npm run ui-check` green on the tree being released.
3. The pushed `v*` tag runs `release.yml`: the packages built, `package:check`, `package:smoke`,
   then the release check on a throwaway runner VM ("Checks") and, beside it, the upload tried with
   `--dry-run` ("The package repository"). Only with both green is the draft made.
   The draft carries each package twice, versioned and as `menkar_amd64.deb` /
   `menkar.x86_64.rpm` (byte-identical copies, listed in `SHA256SUMS`), so
   `releases/latest/download/<fixed name>` always serves the latest; Cloudsmith gets only the
   versioned files.
4. The release-reviewer compares the packages' size and entry count, and the app's `warn` lines,
   with the previous release's `baseline.json` (`.claude/skills/release-reviewer/SKILL.md`).
5. `README.md` "Install" names the version.
6. The reviewer reports Pass or Findings on the draft; the human reads `set`'s summary and
   publishes (`docs/release-checklist.md`). Until then the draft is a release candidate.

**Rejected for the pipeline** (2026-11-19):

- **Path filters on the required PR jobs**: a required check skipped by
  a path filter stays "Expected — waiting" and the PR cannot merge. A docs-only PR runs the full
  checks; at the PR volume of a single maintainer that is cheaper than a filter job to maintain.
- **`ubuntu-latest`**: the label moves to a new Ubuntu without a change in the tree; pinning
  `ubuntu-24.04` makes the move a reviewed PR.
- **A DCO GitHub App** (probot/dco): one more app with access to the repository; a short script
  with a test does the same.
- **`pull_request_target`**: it runs fork code with the base's secrets; the PR checks need none.
- **Uploading to the package service from the tag workflow directly**: the APT repository would
  carry a build the human has not checked; `apt upgrade` would deliver it to every user.
- **GitHub Pages as the APT repository**: the 100 MB file limit.
- **A `-dev` or `-rc` upstream version on `main`**: dpkg sorts `1.0.0~rc1` before `1.0.0` only
  with `~`, which RPM spells differently; the commit revision already orders every build with no
  second scheme.
- **A tag-specific version (`X.Y.Z-1`)**: a tag branch in `package.mjs`, and a local build of
  the same commit would carry another Version than the shipped one.
- **Candidate tags `vX.Y.Z-rc.N`**: the final tag rebuilds the same commit, so the shipped
  bytes are a rebuild, not the ones checked. **Burning a failed candidate's number**: version
  gaps for no user's benefit, since nobody installed the deleted draft.
- **Rebase or merge commits into `main`**: rebase lands more commits per change; merge
  commits stop the history being linear, which `debianRevision`'s commit count assumes.
- **Buildkite Package Registries** (packagecloud's successor): 1 GB a month free, which a
  single release exhausts. **Self-hosting the repository now**: a bill, a domain and the
  signing key in our hands; it stays the later option (`docs/NOT_BUILT_YET.md`).
- **A gitleaks step in `release.yml`**: by the time a tag exists its commits are already pushed
  to the public repository, so a scan at release time reports a leak only after it happened. The
  whole history was scanned on 2026-11-19 (two false positives, test fixtures); a scan earns
  its place before a push, not after.
