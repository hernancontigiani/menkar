# History of `docs/packaging.md`

## The release check

> Replaced 2026-12-07: the repository install also runs before a release, on the version already published, and after Publish it reads `main`'s commands (task 289). It was:
release:check --repository --tag vX.Y.Z [--out <dir>]
- **After Publish**, `release:check --repository --tag <tag>` (`scripts/release-check/repo.mjs`)
  runs the install blocks of "Installing from the repository" below, as they are, in fresh
  to 15 minutes (`MENKAR_REPO_RETRY_MS` shortens it for a trial run). A doc that loses a block, or
  drifts from what works, fails here.

## The package repository

> Replaced 2026-12-07: an upload with the API key turns the run red in a job of its own (task 289). It was:
  `CLOUDSMITH_API_KEY` stored in that environment, and says so with a warning on the run. The key
  is deleted once a real run shows OIDC working; then the fallback step fails, as it should.

## Installing from the repository

> Replaced 2026-12-07: a test holds the copies to these commands (task 289). It was:
The source of truth for these commands: `README.md` and the site's Install page copy them. They are

## Checks

> Replaced 2026-11-28: cli.js joins the programs package:check requires (decision 1.220). It was:
  Electron's binary runs is missing from it: `out/main/index.js`, and the three agents run as plain
  Node, `statusline.js` and `mcp-server.js` (Claude Code), `codex-notify.js` (Codex's `notify`) and
  `cursor-hook.js` (Cursor's hooks).

## What builds it

> Replaced 2026-11-28: the post-install and post-remove are our own, for the launcher (decision 1.220). It was:
- **The post-install** (electron-builder's own template) links `/usr/bin/menkar` through
  `update-alternatives` and sets `chrome-sandbox` to `0755`. When the system's AppArmor understands
  `abi/4.0` it also copies `resources/apparmor-profile` to `/etc/apparmor.d/menkar` and loads it.

## The RPM

> Replaced 2026-11-28: the templates are our own (decision 1.220). It was:
- **The post-install is the `.deb`'s**, from electron-builder's one template for both formats
  (`tests/data/package/rpm/scripts` holds it, and a test asserts it equals the `.deb`'s). On

## Checks

> Replaced 2026-11-28: the launcher's checks (decision 1.220). It was:
  link, its `0755` and its profile install and load, or the profile's `userns`. An update feed in

## Chromium's sandbox

> Replaced 2026-11-20: the AppImage is deferred at 1.0 (the human, 2026-11-19, plan 28's D4), its trigger in `docs/NOT_BUILT_YET.md`. It was:
maintain (decided 2026-11-08). **AppImage first:** it cannot carry a setuid helper or install a
profile, so it needs `--no-sandbox`; it can come later as a second target. **Snap and Flatpak:**
each is a sandbox of its own, with `claude` and `~/.claude` outside it.

## The sandbox package

> Replaced 2026-11-17: the sandbox's icon is variant A, the star on an amber tile (1.166, task 53). It was:
- **Its own icon** (1.166): `build/icons-sandbox/`, a copy of Menkar's until the human picks a
  variant from a mock-up.

## The command in a terminal

> Replaced 2026-11-20: `--version` printed nothing and started the app (task 138); it now prints the package's version and ends, `-v` with it. It was:
- **Stays attached:** `menkar usage …`, `menkar open` with no file (it prints how to use it),
  `--help`, `--version`, `--foreground` / `-f`, and any start whose stdout is not a terminal (the
  launcher, a pipe, Playwright).

## The programs agents run

> Replaced 2026-11-23: Cursor's hook program, `cursor-hook.js`, ships as a fourth (plan 39 P3.3, task 220). It was:
Three programs ship inside app.asar beside the app, each its own `electron.vite.config.ts` entry
Node, `statusline.js` and `mcp-server.js` (Claude Code) and `codex-notify.js` (Codex's `notify`).

## Checks

> Left on 2026-11-28: the release check proves the sandbox on a throwaway runner VM (decision 1.219, plan 48).
- **The sandbox itself is the human's check**: install, start Menkar from the launcher, and see a
  terminal. A session never installs the package.

## Cutting a release

> Left on 2026-11-28: the release check and a release-reviewer replace the human's checklist (decision 1.219, plan 48).
A release is cut by a session and checked by the human; nothing is published anywhere.
3. `npm run package`, then `npm run package:check` and `npm run package:smoke` against that build.
   `package:check` reads the `.deb` named after `package.json`'s version.
4. The `.deb`'s size and entry count go in the release's log, to compare with the next one.
5. `README.md` "Install" names the version; `docs/release-checklist.md` names it too.
6. The human goes through `docs/release-checklist.md` on their own desktop. Until every step passes
   the build is a release candidate; a session never installs the package.

## Checks

> Left on 2026-11-28: the Wayland start was dropped, D10 (`set`): weston starts but does not reliably host the app.
    a screenshot of what held it (`shots/after-sigterm.png`) and a failed `start.exit`. On the VM
    the same launcher again under a headless Wayland compositor (`weston --backend=headless`, no
    X display): shown, no `--no-sandbox`. The main is the binary whose parent is not; the others
  `start.wayland-window`, `remove.apparmor-unloaded`) read `skipped`, "dev container".
  --backend=headless` starts. So the profile path is tested on the VM itself and no human start is
    are its descendants by `PPid`, because a sandboxed child's `exe` link is unreadable from
    outside its namespace, and Chromium's children rewrite their command line as one
    space-separated string.

## Checks

> Left on 2026-11-30 (the human, task 261): the install became one block to paste, the key check optional, and the single file a fixed name from the latest release.
  - **verify**: `sha256sum --check --strict SHA256SUMS`; the `.deb`'s Version (`dpkg-deb -f`)
  runs the two fenced blocks of "Installing from the repository" below, as they are, in fresh
  `ubuntu:24.04` and `fedora:latest` containers. It adds only what a stock image lacks (`sudo`,

## Installing from the repository

> Left on 2026-11-30 (the human, task 261): the install became one block to paste, the key check optional, and the single file a fixed name from the latest release.
curl -fsSL -o /tmp/menkar.key https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key
gpg --show-keys /tmp/menkar.key
sudo gpg --dearmor --yes -o /usr/share/keyrings/menkar-archive-keyring.gpg /tmp/menkar.key
sudo apt update
sudo apt install menkar
`gpg --show-keys` must print the fingerprint `4D80 2D23 F528 B669 95C6  529D 32B2 97F2 B56D 38CD`.

**The single file**, for a machine that should not contact Cloudsmith: the `.deb` or `.rpm` and
`SHA256SUMS` from `https://github.com/hernancontigiani/menkar/releases/latest`, checked with
`sha256sum --check --ignore-missing SHA256SUMS`, then `sudo apt install ./menkar_*_amd64.deb` or
`sudo dnf install ./menkar-*.x86_64.rpm`. apt installs a file under the home folder as root and
says so with a notice, because its `_apt` user cannot read it there; a copy in `/tmp`, or `sudo
dpkg -i` followed by `sudo apt -f install`, avoids the notice. A single file gets no updates: each
new version is installed the same way.

> Replaced 2026-12-03 (task 275): Cloudsmith never serves `deb/any-distro any-version` as an APT distribution; the documented line names `deb/debian any-version`.
the manual steps, not Cloudsmith's `curl … | sudo bash` script: the reader sees each thing added to
their system. The lines are those Cloudsmith serves for this repository
(`…/config.deb.txt?distro=any-distro&codename=any-version`,
`…/cfg/setup/config.rpm.txt?distro=any-distro&codename=any-version`, read 2026-11-23), with the
echo "deb [signed-by=/usr/share/keyrings/menkar-archive-keyring.gpg] https://dl.cloudsmith.io/public/menkar/menkar-packages/deb/any-distro any-version main" | sudo tee /etc/apt/sources.list.d/menkar.list

## What builds it

> Replaced 2026-12-07 (task 293): the file name follows `package.json`'s version, and the install scripts read it there; they had kept 0.1.0's name after the version became 1.0.0.
  `0.1.0-<commits>.g<hash>`, and `.dirty.<UTC time>` when the tree has changes not committed.
  dpkg, with no state kept, so `apt install` of a newer build is an upgrade, not "0 upgraded". The
  app itself stays `0.1.0` (About, `package.json`), and so does the file name,
  `release/menkar_0.1.0_amd64.deb`, so the install command never changes. Read a build's version
  with `dpkg-deb -f release/menkar_0.1.0_amd64.deb Version`.

## The package repository, Cutting a release

> Replaced 2026-12-07: the right to upload is tried at the tag by `release.yml`'s `upload-rights`, the second job that reaches the credential (decision 1.231, task 294). It was:
  refs are `v*` tags, so no PR workflow reaches it, and a run by hand must be started from the tag
  ("Use workflow from"), not from `main`. The upload goes by **OIDC** first: Cloudsmith's service
   then the release check on a throwaway runner VM ("Checks"). Only a green check makes the draft.

## The .dmg

> Replaced 2026-12-12: node-pty's other platforms' prebuilds left the .deb and .rpm too (task 318). It was:
  rebuilt for Electron during the package build. Also the launcher,
  `build/Release`. The `.deb` and `.rpm` still carry all four.

## The .dmg (macOS, Apple silicon)

> Replaced 2026-12-12: one workflow, `package-macos.yml`, builds the `.dmg` for a pull request, a tag and a rehearsal; its artifacts and `SHA256SUMS-macos` (plan 49, block 6). It was:
signs and packs it with the Mac's own tools. CI's `package` job in `checks-macos.yml` builds it on
every pull request, checks it, and runs the version, terminal, hang-up and integrations specs on the
app copied out of it (`MENKAR_E2E_EXECUTABLE`); the `.dmg` is that run's artifact `macos-dmg`.
  there unless `CSC_FOR_PULL_REQUEST` is set, which the `package` job sets on its build step alone (the
  identity is ad hoc and the workflow reaches no secret). electron-builder signs ad hoc only when asked
