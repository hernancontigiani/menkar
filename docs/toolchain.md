# Toolchain — what builds and checks Menkar, and why these tools

The versions are in `package.json`; the commands in `README.md` ("Development"). This file keeps
what neither says: why each piece, and what was rejected.

## The pieces

- **electron-vite** bundles main, preload and renderer, and serves the renderer from Vite in
  development. **The preload is built as CommonJS** (`index.cjs`): a sandboxed preload cannot be an
  ES module, and the renderer runs with `sandbox: true`.
- **TypeScript, one config per layer** (`tsconfig.core.json`, `.main`, `.renderer`, `.node`), so
  `src/core/` compiles without the DOM library and without Electron's types: a DOM or Electron
  call there is a compile error, not a review comment. `npm run typecheck` runs all four.
- **TypeScript 6, not 7.** TypeScript 7 (the native compiler) ships its compiler API only under
  `unstable/` entry points, and the code-rule and test-integrity checks parse the sources with that
  API. Moving to 7 is a version bump once its API is stable.
- **Biome** lints and formats, with `noExplicitAny` as an error. It looks only at code
  (`src/`, `tests/`, `e2e/`, `scripts/`, root configs, and the site's scripts and TypeScript),
  never at the Markdown documents or the site's pages.
- **Vitest** for `src/core/` and main-side logic. `tests/setup.ts` points `HOME` and the XDG
  directories at a temporary directory before any test runs.
  On macOS the three folders are
  `MENKAR_DIRS_ROOT`'s instead (read there only), and the temporary directory's path is the resolved
  one, since `/var` is a link there.
- **Node 24 LTS with its npm 11** (2026-12-30), pinned by `.nvmrc` (`nvm use` reads it) and
  `package.json`'s `engines` (`>=24.0.0 <25`): Electron 45 runs Node 24.23, so Vitest and the
  scripts run on the Node the app runs, and Node 24 is supported until April 2028 (22 ends in April
  2027). Not Node 26: newer than Electron's Node until Electron reaches it. `@types/node` follows the
  24 major. Every workflow's `setup-node` names `24` itself, not `node-version-file`: the release
  workflows check out a tag, and a fix tag cut from an older one has no `.nvmrc`
  (`tests/scripts/workflows.test.ts` holds every step to `.nvmrc`'s value). An older tag's
  `engines` (`<23`) only warns on 24 (`EBADENGINE`): `engine-strict` is off at the root.
- **npm's install-time guards, in `.npmrc`** (2026-12-30): `min-release-age=7` refuses to add or
  update to a version published less than 7 days ago (`ETARGET … with a date before …`); a range
  resolves to the newest older version, and `npm ci` installs the lockfile as it is. Dependabot's
  npm entry waits the same 7 days (`cooldown`), security updates excepted.
  `strict-allow-scripts=true` fails the install (`ESTRICTALLOWSCRIPTS`) when a dependency has an
  install script `allowScripts` in `package.json` neither allows nor denies: without it npm 11 runs
  such a script and only warns. `allowScripts` allows node-pty's, pinned to its version (`npm
  approve-scripts node-pty`), so a node-pty bump fails until its script is approved again; it denies
  `electron-winstaller`'s (Windows' Squirrel only) and `fsevents`'s (an optional macOS dev
  dependency that ships its binary; not installed on Linux, so written by hand). The root's own
  `postinstall` is not a dependency's and always runs. Not `ignore-scripts=true`: it overrides
  `allowScripts` (npm/cli#9450) and would skip the root's `postinstall`. npm 10 ignores both
  settings without a word.
- **Codex's compressed rollouts** are read with zlib's zstd stream (`createZstdDecompress`), which
  Node has from 22.15.0 on, below the floor.
- **Playwright's `_electron.launch`** on the built app, under `xvfb-run -a`, with `forbidOnly`, no
  retries and a trace only on a retry. `e2e/app.ts` launches with a temporary `HOME` and XDG set,
  on its worker's own X server (below).

## Running in parallel (2026-11-10)

- **One Xvfb per Playwright worker** (`e2e/display.ts`, `ensureDisplay()`), so no two tests share a
  screen. Several tests read the whole screen back or size and maximize their window.
  - **It runs once per worker process,** before its first launch.
  - **It picks a display** from its own band (`:100 + 10 × TEST_PARALLEL_INDEX`), skipping a number
    with a lock or a socket, as `xvfb-run -a` does. So another session's run on the machine never
    collides.
  - **It starts the server** as `Xvfb :<n> -screen 0 1280x1024x24 -nolisten tcp` with an xauth
    cookie, and waits for it on `-displayfd`.
  - **It sets `DISPLAY` and `XAUTHORITY`** in the worker's environment. Every app a test starts
    copies that environment: `launchApp`, the direct `menkar open` spawns, detach's pty.
  - **It stops the server** by PID when the worker exits.
- **The session bus is dropped** in the same place (`DBUS_SESSION_BUS_ADDRESS`), so a test's
  desktop notification never reaches the developer's own desktop. Chromium then marks the bus
  `disabled:`. `e2e/display.spec.ts` asserts the display and the bus.
- **`xvfb-run -a` and `MENKAR_E2E_XVFB=1` stay around the whole run** as the backstop. A worker
  that never reached `ensureDisplay` still lands on a virtual display, never the developer's.
- **The suite on macOS** (2026-12-11) runs on GitHub's runner only, on the runner's own screen: macOS
  has no Xvfb. `e2e/system.ts` holds what differs.
  - **`MENKAR_E2E_ISOLATED=1`** is what lets it open a window there. The workflow alone sets it
    (`tests/scripts/workflows.test.ts`), and it means nothing on Linux, where `MENKAR_E2E_XVFB` stays
    the only way. Without it, `launchApp` and `ensureDisplay` refuse.
  - **One worker per job**, since there is one screen and one focused app; three jobs share the suite
    (`--shard`), because GitHub runs at most five macOS jobs at once for all the pull requests.
  - **The screen is set to 1920 x 1080** (`scripts/macos-screen.swift`). It starts at 1024 x 768, less
    than the app's first window, 1280 x 800, and macOS shrinks a window that does not fit. Its menu
    bar and Dock take 109 pixels of height, so 1280 x 960 would leave no room around that window.
  - **Processes** are asked through `tests/factories/processes.ts` (`processAlive`, `processState`,
    `workingFolder`), never by reading `/proc` in a test: there a missing `/proc/<pid>` is true of
    every process, and a test that something ended passes whatever happened.
- **Workers:** `MENKAR_E2E_WORKERS`, 4 by default, with `fullyParallel: true`. `look.spec.ts` and
  `projects.spec.ts` hold about a quarter of the tests, and per-file workers would leave each in
  one worker.
  - Measured on 2026-11-10 on a 16-core machine with 27 GB, full suite, 260 tests:

    | Workers | Wall time | Result |
    |---|---|---|
    | 1 | 390 s | green |
    | 4 | about 107 s | green |
    | 6 | 84 s | load-sensitive tests fail |
    | 8 | 72 s | load-sensitive tests fail |

  - Memory in use peaked at 6.1 GB with 1 worker, 6.6 GB with 4, and 8.3 GB with 8.
- **Load shows races in tests:** a read made right after an action, before the window or main has
  caught up.
  - The fix is to wait for what the test means: `expect.poll` on the file, or the visible state that
    follows the write. Never a longer sleep, and never a retry (`retries: 0` stays).
  - A test that cannot be fixed goes to `e2e/FLAKY.md` with a date.
  - `FLAKY.md` is for a test that fails now and then. One that always fails on one system, for a known
    cause, takes `test.fail(<condition>, <reason>)` as its first line, as `test.fail(MAC, '…')`
    (2026-12-22). It still runs: its failure keeps the job green, and a pass turns it red, so the mark
    gets removed. Never on a flaky test, which would turn red whenever it passes.
- **The e2e launch forces X11** (`--ozone-platform=x11`, no `WAYLAND_DISPLAY`): on a Wayland desktop
  Electron otherwise opens its window on the developer's screen, whatever `xvfb-run` sets `DISPLAY`
  to. An e2e test asserts it. Playwright passes `--no-sandbox` to Electron, so these runs are
  unsandboxed.
- **Electron is never started bare for a check**: without `HOME` and the XDG variables pointed
  elsewhere it writes its profile to the developer's `~/.config/menkar/`.
- **node-pty is rebuilt for Electron** by `postinstall` (`@electron/rebuild`): the binary npm
  builds is for Node's ABI and does not load in Electron. Once rebuilt it loads in Node too, so
  `tests/main/platform/hangup.test.ts` closes a real terminal under Vitest (2026-12-11).
- **`npm install` may not fetch Electron's binary**; `node node_modules/electron/install.js` does.
  On a fresh install Electron 45 fetches it at its first `require`, so the hosted e2e job runs
  `install.js` before the suite: left to the suite, each Playwright worker fetched and unpacked it at
  once, one writing it while another ran it (ETXTBSY, 2026-11-28).
- **A runtime dependency ships in every installer, so it is pinned exactly.** `smol-toml` (BSD-3-Clause, no dependencies of its own) parses the user's Codex
  `config.toml`, read only: Menkar's `-c notify` replaces the user's own `notify` for its sessions,
  so the user's value is read and chained, and a wrong parse would chain a wrong command or drop
  their own instructions silently. A file it cannot parse means nothing is chained, never a
  refused start.

## The checks in `npm run ci`

| Script | What it holds |
|---|---|
| `scripts/check-code-rules.mjs` | No `Date.now()` / `new Date()` outside `src/core/clock.ts` (in `src/` and `tests/`); nothing under `src/core/` imports `electron` or a file outside `src/core/`; no `any` without a `biome-ignore` reason on its line or the one above |
| `scripts/check-code-rules.mjs`, the system's rule (2026-12-11) | Under `src/`, `process.platform` and `node:os`'s `platform` and `type` are read only in `src/main/platform/`, `src/main/index.ts`, `src/core/paths.ts`, `src/core/launch.ts` and the preload; everything else asks `platform()` |
| `scripts/check-code-rules.mjs`, the agent rules (1.135) | Outside an agent's folders (`src/core/agents/<id>/`, `src/main/agents/<id>/`), `ids.ts`, `descriptors.ts`, the two registries, `tests/` and `e2e/`: no string literal that is an agent's id or command (`agent-literal`); no property, key or element access named as an id (`agent-property`); no declared name with an id as a word part, `claudeArgs` (`agent-identifier`); no `DEFAULT_AGENT` or `CLASSIFIER_AGENT` compared or switched on, outside `ids.ts` and the registries (`agent-default`). An agent's folder is imported only by its registry, its own folders, and `descriptors.ts` for its `descriptor.ts`, never from another agent's or `agents/shared/` (`agent-import`, tests exempt). The descriptors import only descriptors and `ids.ts` (types aside), and the renderer and the MCP server program import no registry or kit (`descriptors-node-free`). The ids and commands are read from `ids.ts` and the descriptors |
| `scripts/check-code-rules.mjs`, the import-cycle rule (2026-12-15) | No import cycle among the files under `src/core/` nor among those under `src/main/`: a module that loads half-built breaks on a `const` read too early. `import type`, imports whose names are all `type`, and `import()` are left out, since none runs at load. The renderer's modules call back into `app.ts` on purpose and are not checked |
| `scripts/check-code-rules.mjs`, its `ALLOWED` map | The agent rules' known sites, counted per file and rule, each with its reason (the block that moves it, or why it stays): a file with more hits than its entry fails, so a count only goes down. The older rules have no allowance |
| `scripts/check-i18n.mjs` | Every `t()` key under `src/` is in the English catalog, and no translation has a key English lacks (`docs/foundations.md`) |
| `scripts/check-test-integrity.mjs` | Against the merge base of `main` and `HEAD` (or `MENKAR_TEST_BASELINE`): the number of test declarations in `tests/` and `e2e/` never goes down, and no `expect(` line is removed or rewritten. One override, on a pull request only (below) |
| `scripts/check-flaky.mjs` | A row of `e2e/FLAKY.md` whose date has passed fails the run |
| `scripts/nothing-lost.mjs` | Every line that left a decision document since `HEAD` is in its history under `docs/history/`, and no history lost a line |

**Two variables point the checks that compare against a base at another commit** (2026-11-20),
for a checkout that has no local `main` or whose tree is its `HEAD`, as the hosted CI's is:
`MENKAR_TEST_BASELINE` (test integrity's baseline) and `MENKAR_HISTORY_BASE` (`nothing-lost.mjs`
compares the tree with that commit instead of `HEAD`; on a clean checkout `HEAD` would compare
nothing). Unset, each check behaves as the table says.

The first two parse the sources with the TypeScript compiler API rather than grep, so a mention
inside a comment or a string does not count and one split over two lines does.

The test-integrity check compares against the merge base of `main` and `HEAD`, so on `main` itself
it measures the uncommitted work against the last commit. It writes both sides to temporary
directories and diffs those: `git diff <ref>` sees only tracked files, and a session's new tests
are untracked until `set` commits them.
On a branch that merged `main`, `main` itself would report each test line `main` removed and the
merge brought in; the merge base reports only the lines the branch removed.
`tests/scripts/check-test-integrity.test.ts` holds both cases.

**A pull request that removes tests or `expect(` lines on purpose says so in its body**
(2026-11-30, decision 1.224): a line `Test-integrity: removed on purpose — <why>`, the why not
empty, passes both halves of the check, **only when the PR's author has write access** (GitHub's
`author_association` OWNER, MEMBER or COLLABORATOR). `checks.yml`'s `ci` job reads both from the
event (`github.event.pull_request`) and hands them over as `MENKAR_PR_BODY` and
`MENKAR_PR_AUTHOR_ASSOCIATION`, so the access never comes from text the author wrote. An accepted
run still prints every removed line and the why, and says the override accepted it; a refused one
says why the line did not count. Locally, on a push or a tag there is no body and the check is as
the table says. `pr.yml` does not run on `edited`, and a re-run reuses the event it started with:
a line added to the body after opening counts from the next push (or a close and reopen).

`npm run ci` stops at the first red step. While a test-integrity failure is accepted but not yet
committed, the steps after it do not run: run `node scripts/check-flaky.mjs` and
`node scripts/nothing-lost.mjs` by hand and report them on their own (2026-11-12).

**UI work is reported after `npm run ui-check` runs whole**, not only the specs it touched: in
plan 34 only the full run caught a new popover icon taking the place of the button another spec
clicks. Specs write their screenshots to `/tmp/menkar-shots/` only; a worker copies its own into
`$MENKAR_FILES` by hand, because a spec that wrote there would fill the human's folder whenever a
Menkar session runs it (2026-11-12).

## The public site's checks (2026-11-20)

The site (`site/`, `docs/site.md`) has its own `package.json`, so `npm run ci` must not need its
`node_modules`:

- **`tests/site/*.test.ts` run in `npm run ci`** with the rest of Vitest, reading the site's
  sources, the capture registry and the committed images: the twins, the locale lists, the captures
  and their sign-off, the `:ui` keys, the headings, the seed, the Markdown plugin and the tracking
  scan's cases. `vitest.config.ts` names its tsconfig, because `site/tsconfig.json` extends a
  package installed only under `site/node_modules` (`tests/site/vitest-tsconfig.test.ts`).
- **`npm run site:check`** needs `npm run site:install` first and is not in `npm run ci`: the
  build with its links validator, then `site/scripts/check.mjs` (nothing loaded from another
  origin, every image in the build, the twins); `-- --release` also fails a page holding a pending
  `<!-- plan N: … -->` block. Run it after changing a page, the plugin or the captures.
- **The site runs on the app's Node 24** (2026-12-30; Astro needs 22.23.4 or later):
  `site/package.json`'s `engines` holds it, and `site/.npmrc`'s `engine-strict=true` makes
  `site:install` refuse another at once. The root's `.npmrc` guards do not reach `npm --prefix
  site`, which reads `site/.npmrc`.
- **The site's TypeScript is in no gate**: `tsc -p site` is run by hand.
- **`npm run captures`** is not a check of the app and not part of `npm run ui-check`
  (`playwright.captures.config.ts` matches only `e2e/captures/captures.run.ts`); it needs
  `xvfb-run`, like `ui-check`.

## The hosted CI (2026-11-20, on its triggers 2026-11-28)

The repository is public on GitHub Free, so its Actions run on free standard runners. **On a pull
request the hosted CI is the gate**; `npm run ci` is the same gate run locally. `pr.yml` runs on a
pull request (`opened`, `synchronize`, `reopened`, `ready_for_review`), a draft skipped;
`release.yml` on a pushed `v*` tag; `publish.yml` on a published release, a prerelease skipped.
Nothing runs on a push to a branch. Each can also be started by hand, and `docs.yml` only by hand.
`tests/scripts/workflows.test.ts` fails a workflow started by anything else.

| Workflow | What it runs |
|---|---|
| `.github/workflows/checks.yml` | Called by the others (`ref`, `base`): `ci` runs `npm run ci` with the two base variables above set from `base`, and on a pull request its body and its author's `author_association` for test integrity's override; `e2e` fetches Electron's binary, then runs `npm run ui-check` under Xvfb with 4 workers (measured, below), keeping `test-results/` for 7 days on failure; `dco` runs `scripts/check-dco.mjs` over `base..HEAD` |
| `.github/workflows/release.yml` | A pushed `v*` tag: `verify` (the tag, its branch, its `CHANGELOG.md` section), `checks` (`checks.yml` on the tag), `package` (the `.deb` and `.rpm` built, `package:check`, `package:smoke`, uploaded as the run artifact `packages-<tag>`; `contents: read`), `check` (`release-check.yml` on that artifact), beside it `upload-rights` (in the `packages` environment, `contents: read` and `id-token: write`: `publish.yml`'s sign-in and pushes with `--dry-run`, no checkout), beside them `package-mac` (`package-macos.yml` on the tag, uploaded as `packages-macos-<tag>`), and only after `check` and `upload-rights` `draft`, the one job with `contents: write`, which makes the draft release from the same files; while macOS is experimental a red `package-mac`, or Mac files that fail `SHA256SUMS-macos`, leave the `.dmg` out of the draft with a warning on the run |
| `.github/workflows/release-check.yml` | Called by `release.yml` with `tag` and `artifact`, or run by hand with `ref` for a rehearsal: `build` (a rehearsal only: `release.yml`'s package steps on that ref, uploaded as `packages-<sha8>`), and `build-mac` (a rehearsal only: `package-macos.yml` on that ref), then `check`: `npm run release:check` on the runner VM, its evidence uploaded as `release-check-<tag>` or `release-check-rehearsal-<sha8>` for 30 days. Beside them, `documented-install`: `release:check --repository --published`, the ref's documented commands on the version already published, its evidence uploaded as `documented-install`. Every job `contents: read`, no token ("Release check", below) |
| `.github/workflows/release-probes.yml` | By hand, with `tag` and `run` (the tag's `release` run): `probes` installs Claude Code, Codex and OpenCode at the versions the tag's descriptors say, each checked against its publisher's checksums, and runs `npm run release:probes` once on the run's `packages-<tag>` and the tag's code; its results are uploaded as `release-probes-<tag>` for 30 days, also when a probe fails. `contents: read` and `actions: read`, no secret, no environment |
| `.github/workflows/publish.yml` | A published release: `upload` (the only job that uploads, in the `packages` environment, `contents: read` and `id-token: write`) checks the files against `SHA256SUMS` and pushes them to Cloudsmith; `repository` (`contents: read`) runs `release:check --repository --tag <tag>` with `main`'s commands; `credential` (no permission) fails when the upload fell back to the API key, and no job waits for it; `site` (`actions: write` only), after `repository`, starts `docs.yml` on `main` |
| `.github/workflows/pr.yml` | A pull request against `origin/<its base>`, or, by hand, the branch it is run on against `origin/<base>` (default `main`); an older run of the same PR or ref cancelled. Its `site` job runs `npm --prefix site ci` and the site's check on Node 24 when the branch changed `site/` against its base, and passes doing nothing otherwise; it is not a required check. Its `macos` job calls `checks-macos.yml`, not required either |
| `.github/workflows/checks-macos.yml` | Called by `pr.yml` alone, on `macos-26`: `unit` runs `npm ci`, then the type check, Vitest, the build and `scripts/macos-facts.mjs`, each one whichever of the others failed; `e2e`, in three parts, sets the screen and runs the suite on the built app ("The suite on macOS", below), keeping `test-results/` for 7 days on failure; `package` calls `package-macos.yml`. `contents: read`, no secret |
| `.github/workflows/package-macos.yml` | Called by `checks-macos.yml`, `release.yml` and a rehearsal of `release-check.yml` (`ref`, `label`), on `macos-26`: the `.dmg` built (`CSC_FOR_PULL_REQUEST` on a pull request's build alone), `check-package-mac.mjs --record`, the version, terminal, hang-up and integrations specs on the app copied into `/Applications`, then `Menkar_arm64.dmg` and `SHA256SUMS-macos`, checked; uploaded as `packages-macos-<label>` (the `.dmg`, its copy and their sums, no `.blockmap`) and `package-check-macos-<label>` (the check's listing and `test-results/`, also when red), for 30 days. `label` is the tag, or the first 8 hex digits of the commit built: in a pull request, GitHub's merge commit, not the branch's head. `contents: read`, no secret, no environment |

**The e2e workers, measured on the runner** (2026-11-28, `ubuntu-24.04`, 4 vCPU and 15,701 MB of
memory as `free -m` reads it; 464 tests, the e2e job's `npm run ui-check` step):

| Workers | Wall time | Peak memory used | Result |
|---|---|---|---|
| 2 | 607 s | 2,034 MB | green, once |
| 3 | 391 s | 2,512 MB | green, once |
| 4 | 320 s, 327 s | 2,822 MB, 3,002 MB | green, twice |

4 is the fastest green; every failure seen at 4 while measuring was a race in a test, fixed, and 3
found as many. The e2e job's `timeout-minutes` is 15, about twice the job's measured 6.5 minutes.

**A red Mac stops nothing while macOS is experimental** (2026-12-07). The ruleset "CI green"
requires `checks / ci`, `checks / e2e` and `checks / dco`, so `macos / unit` may be red on a pull
request that merges, though the `pr` run as a whole then shows red. It has no `continue-on-error`,
which would show it green. It is a file of its own because `release.yml`'s `package` needs all of
`checks.yml`: a job there would stop a Linux release. `scripts/macos-facts.mjs` prints what that Mac
answers to the questions the macOS code depends on (`ps`, `lsof`, a folder's watch, the sounds, the
temporary folder, a window's focus). The script always ends well, asks nothing off the hosted
runner, and gives what it runs no token, because the log is public. The job's first run took 2 min
39 s; its limit is 15 minutes, as for the Linux jobs.
`macos / unit` is green since 2026-12-11 (run 48840140576: 2873 passed, 8 skipped).
Since 2026-12-11 the script also asks, with a real
terminal (node-pty), which terminal and foreground group `ps` shows before and after a shell ends, how
many changes a watch misses right after it starts, and whether the runner's screen can be larger.

The release workflow checks its tag with `scripts/release-version.mjs` (the tag is `v` +
`package.json`'s version, no pre-release) and writes its notes with `scripts/release-notes.mjs`
(the version's section of `CHANGELOG.md`, the notes' only source; a release without one is
refused).

Every Linux job runs on `ubuntu-24.04`, not `ubuntu-latest`, and every macOS one on `macos-26`, not
`macos-latest`: the label would move to a new system with
no change in the tree, and pinned, the move is a reviewed change. Every action is pinned to a full
commit SHA with its version in a comment; Dependabot's weekly `github-actions` updates move them.
**No path filter on the PR jobs** but the site's, which filters in a step, not on the trigger: a required check that a filter skips stays "Expected — waiting"
and the PR cannot merge, and at one maintainer's PR volume the full run costs less than a filter
to maintain. The sign-off check is a script of ours rather than a DCO GitHub App, so nothing is
installed on the account. Workflows are linted locally with `actionlint` 1.7.12 (the
`rhysd/actionlint:1.7.12` container, `docker run --rm -v "$PWD:/repo" -w /repo
rhysd/actionlint:1.7.12 -no-color`, or built with `go install
github.com/rhysd/actionlint/cmd/actionlint@v1.7.12`), since nothing runs them before they are
pushed.

## Release check (2026-11-28)

What `npm run release:check` checks, stage by stage, and why on a runner VM: `docs/packaging.md`
"Checks". Here, how it runs on GitHub.

- **On every tag**, `release.yml`'s `check` job calls `release-check.yml` on the packages the
  `package` job built, handed on as a run artifact: the job that installs and runs the app holds no
  write token, and only a green check lets `draft` make the release. "Re-run failed jobs" re-runs
  `check` and then `draft` on the same artifact. `documented-install` is part of that check, so a
  Cloudsmith outage holds the draft back until it is run again; its error says that the published
  version's install failed, not the new packages.
- **A rehearsal** is `gh workflow run release-check.yml -f ref=<ref>`: it builds that ref's
  packages as `release.yml` would and checks them on the same runner. Its evidence is
  `release-check-rehearsal-<sha8>` and its summary says "rehearsal of <sha>: not a release
  result". Until 1.0 `set` runs rehearsals under the human's standing go (decision 1.221, D2), never
  `release.yml` or `publish.yml`. A workflow must be on GitHub's `main` to be dispatched.
- **The `.dmg`** is not part of the check: `package-macos.yml` builds it, checks it and runs its
  specs on a Mac runner, at the tag (`package-mac`) and in a rehearsal (`build-mac`). The check
  reads only the Linux packages and `SHA256SUMS`, and `SHA256SUMS` names no Mac file:
  `sha256sum --check --strict` in `publish.yml` would fail on a file it did not download.
- **Its permissions are a test** (`tests/scripts/workflows.test.ts`): `release-check.yml`'s jobs
  have `contents: read` and no token in any step; `contents: write` only in `release.yml`'s
  `draft`; `id-token` and the `packages` environment only in `publish.yml`'s `upload` and
  `release.yml`'s `upload-rights`, the second with `--dry-run` on every push and none of our code
  (`id-token` also in Pages' deploy, `docs.yml`).
- **The agents' half is `release-probes.yml`** (decision 1.236, 2026-12-08), which `set` starts on the
  tag once its `release` run has packages: `gh workflow run release-probes.yml -f tag=<tag> -f
  run=<run>`. What it installs and from where: `docs/agent-versions.md`, "On a Menkar release". It takes
  the run's artifact and not the draft, which only a token with push access sees; the reviewer's
  `--bind` ties the result to the draft. `release.yml` does not call it.
- **A job's limit leaves room for a slow apt step**: at v1.0.1 it took 6 min 55 s instead of half a
  minute, and `check`, then limited to 15 minutes, was cut off. `check` has 25 minutes. The probes have
  45, so that a probe that hangs reaches its own limit and is reported.

## Opening a PR from the shared tree (2026-11-28)

Several sessions edit this one working tree while `set` reviews, so `set` cannot `git checkout -b`
here: the checkout would move their edits. `scripts/pr.mjs` (Node, no dependencies, run by `set`
only) builds the PR's commit and moves `main` without writing a working-tree file:

- **`node scripts/pr.mjs open <branch> --title <t> --body-file <f> -- <path>…`** fetches
  `origin/main`, reads its tree into a temporary index (`GIT_INDEX_FILE` in a temp directory), sets
  each named file to the working tree's version as it is now (`update-index --cacheinfo`, mode and
  symlinks kept) or removes it when it is gone (`--force-remove`), and writes one commit on
  `origin/main` (`commit-tree -p`). Its message is the title, the body, a `Signed-off-by:` line
  from the repository's `user.name` and `user.email` (what the DCO check reads) and an `Opened-by:
  scripts/pr.mjs` trailer. It pushes that commit to the branch with `--force-with-lease` on that
  branch only, then opens the PR with `gh pr create --base main --head <branch>`, **not as a
  draft** (`pr.yml` skips a draft, and its checks would not run), or, when one is already open for
  the branch, updates its title and body; it prints the PR's URL. Run again on the same branch, it
  replaces the branch's commit with a new one on the current `origin/main`.
- **It refuses** a named path that is not changed against `origin/main`, a directory (each file is
  named on its own), a path outside the repository, `main` as the branch, and a branch that already
  exists on the remote with any commit not carrying the `Opened-by:` trailer: someone else's work,
  to ask about before overwriting.
- **`node scripts/pr.mjs synced <pr-number>`**, once GitHub squash-merged the PR, fetches, checks
  with `gh pr view` that the PR is merged and that `origin/main` contains its merge commit, and moves
  `refs/heads/main` to `origin/main` with `update-ref` (guarded by its old value). When `HEAD` is
  `main` it then sets in the index only the entries the move changed (`diff-tree` old → new), so a
  path the PR carried reads as unchanged and every other edit, staged or not, stays as it was.
- **It refuses** to move `main` while local `main` has a commit `origin/main` does not carry, and
  prints them: a local commit counts as carried only when every path it touches is in the PR's
  files and reads the same on local `main` as on `origin/main`; an empty commit or a merge never
  does.

## R10: what Claude and Cursor sessions get, byte for byte (2026-11-16)

Before any of it moves behind per-agent code, what Menkar gives the sessions it starts is recorded
under `tests/core/r10/`:

- **`tests/core/r10.test.ts`** (Vitest, file snapshots beside it): `buildCommand` for Claude new,
  resume and fork and for Cursor new and resume (`cursor-*`), each with the mode off and with a
  team file; the `--settings` file; the MCP server's `initialize` and `tools/list` replies; the
  plugin a Claude session is given (`plugin/skills/`, `plugin/guide/`, `plugin/team/common.md` and
  `claude.md`: the list and each file); the team block for every variant its own tests cover, at two
  ring thresholds, and its posts; `wakeFrame` and `WAKE_DELAY_MS`; `withoutSessionEnv` on a fixed
  environment; the folders watched and the sessions scanned with Claude alone and with Claude and
  Cursor; the usage cache directory's files after a pass.
- **`e2e/r10.spec.ts`** (expected bytes in `tests/core/r10/e2e/`): `startPaneHeld`'s assembly as
  the stand-ins record it, argv and environment, for Claude new, resume, fork and Remote Control and
  Cursor new and resume, the mode off and on. The environment is written as what the pane sets and
  what it strips relative to the main process's own; the run's paths, the pane's id and new
  session ids are placeholders. And, with the stand-in `claude` alone on the PATH, the set of the
  app's descendant processes and that none of them listens on TCP, Playwright's own two ports
  (the inspector and Chromium's DevTools) aside. A missing expected file fails; it is written only
  with `MENKAR_R10_WRITE=1`.

R10's files are left out of Biome (`biome.json`): they are recorded bytes, and a formatter would
rewrite the JSON and Markdown among them.

**R10 is guarded byte for byte.** `npm run ci` runs Vitest with `CI=1`: Vitest 5.1.0 then writes
no missing snapshot and fails on it instead (checked 2026-11-16). A change that alters what a
session gets refreshes the files in the same change (`npx vitest run -u tests/core/r10.test.ts`;
`MENKAR_R10_WRITE=1` after deleting the e2e file that changed), and its review reads them.

## Rejected

- **ESLint + Prettier**: two tools and two configs where Biome is one.
- **`node:test`**: Vitest's fake timers (the clock rules), watch mode and parallel runs.
- **A UI framework**: nothing needs one for a terminal; a feature plan can justify one.
- **webpack or Electron Forge**: electron-vite is lighter, and Vite is what the human's other
  projects use.
- **The release check downloading the draft with a token**: a draft is listed only to a token
  with push access, so the job that installs and runs the app would hold `contents: write`. The
  packages reach it as a run artifact.
- **A throwaway tag for the release check's first run**: a rehearsal builds from a ref instead.
- **Cursor's probe on GitHub's runners**: it needs the human's login, which never goes into a secret.
