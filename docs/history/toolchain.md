# History of `docs/toolchain.md`

> Replaced 2026-11-10: e2e runs in parallel, each worker on its own X server. It was:
  retries and a trace only on a retry. `e2e/app.ts` launches with a temporary `HOME` and XDG set.

> Replaced 2026-11-16: the test-integrity baseline became the merge base of `main` and `HEAD`, for a
  long-lived branch that merges `main`. It was:
| `scripts/check-test-integrity.mjs` | Against `main` (or `MENKAR_TEST_BASELINE`): the number of test declarations in `tests/` and `e2e/` never goes down, and no `expect(` line is removed or rewritten. No override |
The test-integrity check compares against `main`, so on `main` itself it measures the uncommitted
work against the last commit. It writes both sides to temporary directories and diffs those:
`git diff <ref>` sees only tracked files, and a session's new tests are untracked until `set`
commits them.

> Replaced 2026-11-20: Biome also lints the public site's scripts and TypeScript. It was:
- **Biome** lints and formats, with `noExplicitAny` as an error. It looks only at code
  (`src/`, `tests/`, `e2e/`, `scripts/`, root configs), never at the Markdown documents.

> Replaced 2026-11-23: plan 39 P3.2 built the exception for Cursor's R10 rows. It was:
| `scripts/ci.mjs`, its "R10 unchanged" step | Off `main`, every file under `tests/core/r10/` holds `main`'s bytes, none missing and none added ("A long-lived branch", below) |
them with the change, and reaches the branch with the next merge. The one planned exception, the
`cursor-*` files rewritten on the branch when Cursor's own phase changes its command, is not built:
that phase adds it to the step.

> Replaced 2026-11-27: plan 28 block 7 added the site's job and the measured run's temporary input
  to `pr.yml`. It was:
| `.github/workflows/pr.yml` | A branch against `origin/<base>` (by hand: the branch it is run on, `base` default `main`); drafts skipped and an older run of the same PR or ref cancelled, ready for when `pull_request` is added |
**No path filter on the PR jobs**: a required check that a filter skips stays "Expected — waiting"

> Replaced 2026-11-28: plan 28 block 7 measured the e2e workers on the runner and turned the
  triggers on; the multi-agent branch merged for good, so the R10 step and the long-lived branch's
  rules left. It was:
- **`npm install` may not fetch Electron's binary**; `node node_modules/electron/install.js` does.
| `scripts/ci.mjs`, its "R10 unchanged" step | Off `main`, every file under `tests/core/r10/` holds `main`'s bytes (Cursor's rows aside), none missing and none added ("A long-lived branch", below) |
**Three variables point the checks that compare against a base at another commit** (2026-11-20),
for a checkout that has no local `main` or whose tree is its `HEAD`, as the hosted CI's is:
`MENKAR_TEST_BASELINE` (test integrity's baseline), `MENKAR_HISTORY_BASE` (`nothing-lost.mjs`
compares the tree with that commit instead of `HEAD`; on a clean checkout `HEAD` would compare
nothing) and `MENKAR_R10_BASE` (the ref R10's files are compared with instead of the local `main`;
when it is set, being on `main` skips nothing). Unset, each check behaves as the table says.
## The hosted CI (2026-11-20)

The repository is public on GitHub Free, so its Actions run on free standard runners (4 vCPU,
16 GB). **Until the first official release every workflow runs only by hand**
(`workflow_dispatch`): no push, pull request or tag starts one, and `npm run ci` stays the gate
(the human, 2026-11-19, topic 72). `tests/scripts/workflows.test.ts` fails a workflow with any
other trigger; the first release turns the triggers on and changes that assertion with them.

| Workflow | What it runs |
|---|---|
| `.github/workflows/checks.yml` | Called by the others (`ref`, `base`): `ci` runs `npm run ci` with the three base variables above set from `base`; `e2e` runs `npm run ui-check` under Xvfb (4 workers, the default, until measured on the runner), keeping `test-results/` for 7 days on failure; `dco` runs `scripts/check-dco.mjs` over `base..HEAD` |
| `.github/workflows/pr.yml` | A branch against `origin/<base>` (by hand: the branch it is run on, `base` default `main`); drafts skipped and an older run of the same PR or ref cancelled, ready for when `pull_request` is added. Its `site` job runs `npm --prefix site ci` and the site's check on Node 22.23.x when the branch changed `site/` against its base, and passes doing nothing otherwise; it is not a required check. A temporary input, `e2e_workers` (2, 3 or 4), reaches the e2e job as `MENKAR_E2E_WORKERS` for the measured run, which also writes the suite's wall time and peak memory (`free -m` every 10 s, kept as the `e2e-memory` artifact) |

The release workflow checks its tag with `scripts/release-version.mjs` (the tag is `v` +
`package.json`'s version, no pre-release) and writes its notes with `scripts/release-notes.mjs`
(the version's section of `CHANGELOG.md`, the notes' only source; a release without one is
refused).

Every job runs on `ubuntu-24.04`, not `ubuntu-latest`: the label would move to a new Ubuntu with
no change in the tree, and pinned, the move is a reviewed change. Every action is pinned to a full
commit SHA with its version in a comment; Dependabot's weekly `github-actions` updates move them.
**No path filter on the PR jobs** but the site's, which filters in a step, not on the trigger: a required check that a filter skips stays "Expected — waiting"
and the PR cannot merge, and at one maintainer's PR volume the full run costs less than a filter
to maintain. The sign-off check is a script of ours rather than a DCO GitHub App, so nothing is
installed on the account. Workflows are linted locally with `actionlint` in a container
(`docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:1.7.12 -no-color`), since nothing
runs them before they are pushed.
## A long-lived branch (1.136, 1.160)

The multi-agent work is built on a branch that lives for weeks, `multi-agent`, in its own worktree
(`/home/hernan/git/menkar-multi-agent`), created by `set` from `main`. These rules hold while it
exists; they leave for their history when it merges for good.

- **Nobody checks out another branch in the shared tree.** The worktree has its own
  `node_modules` (`npm ci`, which rebuilds node-pty for Electron), `out/`, `release/` and
  `test-results/`.
- **One full `npm run ui-check` at a time across both trees**: they share the machine's CPU, and a
  session asks `set` before starting one while the other tree runs one.
- **Fixes flow in, never out.** A fix lands on `main` (and ships); `set` merges `main` into the
  branch. The branch's first phase merges into `main` early, with its own .deb, and the branch goes
  on from there.
- **The test-integrity baseline is the merge base** (`git merge-base main HEAD`), unless
  `MENKAR_TEST_BASELINE` names one. On `main` that is `HEAD`. On a branch that merged `main`, `main`
  itself would report each test line `main` removed and the merge brought in; the merge base
  reports only the lines the branch removed. `tests/scripts/check-test-integrity.test.ts` holds both
  cases.

### R10: what Claude and Cursor sessions get, byte for byte (2026-11-16)
**R10 is written on `main` only, and guarded byte for byte.** `npm run ci` runs Vitest with
`CI=1`: Vitest 5.1.0 then writes no missing snapshot and fails on it instead (checked 2026-11-16).
Its "R10 unchanged" step compares every file under `tests/core/r10/` with `main`'s and fails on a
difference, a missing file or an added one; on `main` it compares nothing. So a change that alters
what a session gets is made on `main`, where `set` refreshes the files (`npx vitest run -u
tests/core/r10.test.ts`; `MENKAR_R10_WRITE=1` after deleting the e2e file that changed) and commits
them with the change, and reaches the branch with the next merge. **The one exception is Cursor's
rows** (a file whose name starts with `cursor-` or holds `-cursor-`): they guarded Cursor's start
until the branch completed Cursor (plan 39 P3.2, 2026-11-23), so on the branch they may differ from
`main`'s, rewritten there with `set`'s sign-off, but none may go missing; a merge of `main` keeps the
branch's.

> Replaced 2026-11-30: decision 1.224 gave test integrity an override on a pull request, from an
  author with write access. It was:
| `scripts/check-test-integrity.mjs` | Against the merge base of `main` and `HEAD` (or `MENKAR_TEST_BASELINE`): the number of test declarations in `tests/` and `e2e/` never goes down, and no `expect(` line is removed or rewritten. No override |
| `.github/workflows/checks.yml` | Called by the others (`ref`, `base`): `ci` runs `npm run ci` with the two base variables above set from `base`; `e2e` fetches Electron's binary, then runs `npm run ui-check` under Xvfb with 4 workers (measured, below), keeping `test-results/` for 7 days on failure; `dco` runs `scripts/check-dco.mjs` over `base..HEAD` |

> Replaced 2026-12-07: `release-check.yml` also tries the documented install on the published
  version, and `publish.yml`'s API key check has its own job (task 289). It was:
| `.github/workflows/release-check.yml` | Called by `release.yml` with `tag` and `artifact`, or run by hand with `ref` for a rehearsal: `build` (a rehearsal only: `release.yml`'s package steps on that ref, uploaded as `packages-<sha8>`), then `check`: `npm run release:check` on the runner VM, its evidence uploaded as `release-check-<tag>` or `release-check-rehearsal-<sha8>` for 30 days. Both jobs `contents: read`, no token ("Release check", below) |
| `.github/workflows/publish.yml` | A published release: `upload` (the only job in the `packages` environment, `contents: read` and `id-token: write`) checks the files against `SHA256SUMS` and pushes them to Cloudsmith; `repository` (`contents: read`) runs `release:check --repository` and fails when the upload fell back to the API key; `site` (`actions: write` only) starts `docs.yml` on `main` |
  write token, and only a green check lets `draft` make the release. "Re-run failed jobs" re-runs
  `check` and then `draft` on the same artifact.

> Replaced 2026-12-07: `pr.yml` also calls `checks-macos.yml`, on `macos-26` (plan 49, block 1). It was:
| `.github/workflows/pr.yml` | A pull request against `origin/<its base>`, or, by hand, the branch it is run on against `origin/<base>` (default `main`); an older run of the same PR or ref cancelled. Its `site` job runs `npm --prefix site ci` and the site's check on Node 22.23.x when the branch changed `site/` against its base, and passes doing nothing otherwise; it is not a required check |
Every job runs on `ubuntu-24.04`, not `ubuntu-latest`: the label would move to a new Ubuntu with

## The hosted CI, Release check

> Replaced 2026-12-07: the right to upload is tried at the tag by `release.yml`'s `upload-rights`, the second job that reaches the credential (decision 1.231, task 294). It was:
| `.github/workflows/release.yml` | A pushed `v*` tag: `verify` (the tag, its branch, its `CHANGELOG.md` section), `checks` (`checks.yml` on the tag), `package` (the `.deb` and `.rpm` built, `package:check`, `package:smoke`, uploaded as the run artifact `packages-<tag>`; `contents: read`), `check` (`release-check.yml` on that artifact), and only after it `draft`, the one job with `contents: write`, which makes the draft release from the same files |
| `.github/workflows/publish.yml` | A published release: `upload` (the only job in the `packages` environment, `contents: read` and `id-token: write`) checks the files against `SHA256SUMS` and pushes them to Cloudsmith; `repository` (`contents: read`) runs `release:check --repository --tag <tag>` with `main`'s commands; `credential` (no permission) fails when the upload fell back to the API key, and no job waits for it; `site` (`actions: write` only), after `repository`, starts `docs.yml` on `main` |
  `draft`; `id-token` only in `publish.yml`'s `upload` (and Pages' deploy in `docs.yml`); the
  `packages` environment only on `upload`.

## Release check, Rejected

> Replaced 2026-12-08: every release's probes run on GitHub (decision 1.236, task 302). It was:
- **The agents' half runs on the human's machine**, not here: `npm run release:probes <tag>`
  (`scripts/agent-probes/release.mjs`), run by the release-reviewer (`docs/agent-versions.md`, "On
  a Menkar release").
- **Agent probes on GitHub's runners**: Cursor needs the human's login, which never goes into a
  secret, and the others would need each agent pinned on the runner, a second place to keep
  versions in step with `docs/agent-versions.md` (deferred, `docs/NOT_BUILT_YET.md`).

> Replaced 2026-12-11: a Vitest test starts a real terminal (plan 49, block 2). It was:
  builds is for Node's ABI and does not load in Electron. Nothing under Vitest loads node-pty.

> Replaced 2026-12-11: the e2e suite runs on macOS too (plan 49, block 2). It was:
| `.github/workflows/checks-macos.yml` | Called by `pr.yml` alone: `unit`, on `macos-26`, runs `npm ci`, then the type check, Vitest, the build and `scripts/macos-facts.mjs`, each one whichever of the others failed. `contents: read`, no secret |

## The hosted CI

> Replaced 2026-12-12: the `.dmg` is built by one workflow, `package-macos.yml`, for a pull request, a tag and a rehearsal; a red Mac leaves the draft without it (plan 49, block 6). It was:
| `.github/workflows/release.yml` | A pushed `v*` tag: `verify` (the tag, its branch, its `CHANGELOG.md` section), `checks` (`checks.yml` on the tag), `package` (the `.deb` and `.rpm` built, `package:check`, `package:smoke`, uploaded as the run artifact `packages-<tag>`; `contents: read`), `check` (`release-check.yml` on that artifact), beside it `upload-rights` (in the `packages` environment, `contents: read` and `id-token: write`: `publish.yml`'s sign-in and pushes with `--dry-run`, no checkout), and only after both `draft`, the one job with `contents: write`, which makes the draft release from the same files |
| `.github/workflows/release-check.yml` | Called by `release.yml` with `tag` and `artifact`, or run by hand with `ref` for a rehearsal: `build` (a rehearsal only: `release.yml`'s package steps on that ref, uploaded as `packages-<sha8>`), then `check`: `npm run release:check` on the runner VM, its evidence uploaded as `release-check-<tag>` or `release-check-rehearsal-<sha8>` for 30 days. Beside them, `documented-install`: `release:check --repository --published`, the ref's documented commands on the version already published, its evidence uploaded as `documented-install`. Every job `contents: read`, no token ("Release check", below) |
| `.github/workflows/checks-macos.yml` | Called by `pr.yml` alone, on `macos-26`: `unit` runs `npm ci`, then the type check, Vitest, the build and `scripts/macos-facts.mjs`, each one whichever of the others failed; `e2e`, in three parts, sets the screen and runs the suite on the built app ("The suite on macOS", below), keeping `test-results/` for 7 days on failure. `contents: read`, no secret |

> Replaced 2026-12-30 (task 399, decision 1.280): Node 24 LTS with npm 11, `.nvmrc`, `.npmrc`'s guards and `allowScripts`; the site on the same Node. It was:
- **Node `>=22.15.0`** (`package.json`'s `engines`): Codex's compressed rollouts are read with
  zlib's zstd stream (`createZstdDecompress`), which Node has from 22.15.0 on. The app itself runs
  on Electron's Node (24 with Electron 45); the floor is for Vitest and the scripts, which run on
  the developer's Node.
- **The site needs a newer Node 22 than the app**: Astro sets the minimum, written in
  `site/package.json`'s `engines`, and `site/.npmrc`'s `engine-strict=true` makes `site:install`
  refuse an older one at once. The app's own `engines` is unchanged.
| `.github/workflows/pr.yml` | A pull request against `origin/<its base>`, or, by hand, the branch it is run on against `origin/<base>` (default `main`); an older run of the same PR or ref cancelled. Its `site` job runs `npm --prefix site ci` and the site's check on Node 22.23.x when the branch changed `site/` against its base, and passes doing nothing otherwise; it is not a required check. Its `macos` job calls `checks-macos.yml`, not required either |
