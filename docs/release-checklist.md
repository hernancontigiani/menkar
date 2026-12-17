# Release checklist — what the human does to make a draft a version

The human's part of a release is **Publish** (decision 1.219, 2026-11-28). Everything the
checklist once asked of a person on their own desktop is done by a machine, with its evidence
kept and tied to the bytes it judged, or was dropped with its reason (`docs/history/release-checklist.md`
keeps the old steps). A release-reviewer session reads the evidence and writes **Pass** or
**Findings**; `set` brings that report to the human, who publishes or not.

## What runs where

| When | What | Where | Its evidence |
|---|---|---|---|
| A pushed `v*` tag | `release.yml`: the tag verified, the tagged tree gated (`checks.yml`), the `.deb` and `.rpm` built, `package:check`, `package:smoke` | GitHub's runner | the run's log |
| Then | **The release check** (`release-check.yml`, called as the job `check`): verify, depends, rpm, deb, start, sandboxed, smoke, shots, remove (`docs/packaging.md` "Checks") | a throwaway `ubuntu-24.04` runner VM, and Docker on it | the artifact `release-check-<tag>`, 30 days |
| Beside it | **The published version's documented install** (`release-check.yml`'s job `documented-install`): the tag's install commands on the version users have today, in fresh Ubuntu and Fedora | Docker on a runner | the artifact `documented-install`, 30 days |
| Beside it | **The right to upload** (`release.yml`'s job `upload-rights`): `publish.yml`'s sign-in and its two pushes to Cloudsmith, with `--dry-run`, so nothing is uploaded | GitHub's runner | the run's log; a warning on the run when only the API key signs in |
| Beside them | **The `.dmg`** (`release.yml`'s job `package-mac`, through `package-macos.yml`): built from the tag, `check-package-mac.mjs`, the version, terminal, hang-up and integrations specs on the app copied into `/Applications`, then `SHA256SUMS-macos` for the `.dmg` and its fixed-name copy `Menkar_arm64.dmg` | a `macos-26` runner | the artifacts `packages-macos-<tag>` (the files) and `package-check-macos-<tag>` (what the check and the specs left, kept when red), 30 days |
| Only if Linux's are green | The job `draft` makes the draft release with the very files checked. While macOS is experimental, a red `package-mac`, or Mac files that do not match `SHA256SUMS-macos`, leave the `.dmg` out: the draft is made with Linux's files alone, and the run carries the warning "The draft has no .dmg" | GitHub | the draft |
| Before a minor or major tag (`X.Y.0`), started by `set`; never for a patch (decision 1.261) | **The code analysis**: Archify's `code-analysis prepare` on a `git clone --local` of `main` (never the working tree: Archify reads no `.gitignore`, and `out/` alone was 70% noise), with the config and the recipe kept in `/home/hernan/git/archify-tools/`, diffed against the previous run. New import cycles, boundary findings and complexity hotspots go to the human before the tag | the human's machine, about 10 s | its findings in `$MENKAR_FILES`, the counts in the release's summary |
| Before Publish, started by `set` | **The agent probes** (`release-probes.yml`, with the tag and its `release` run): the real Claude Code, Codex and OpenCode, at the tag's validated versions and on stand-in models, against that run's `.deb` (`docs/agent-versions.md` "On a Menkar release") | GitHub's runner, never the human's PC (decision 1.236) | the artifact `release-probes-<tag>`, 30 days |
| Before Publish | The release-reviewer: the evidence, the probes' results, the binding of both to the draft's `SHA256SUMS`; a paid probe run only with the human's go | the human's machine | `$MENKAR_FILES/release-<tag>-<sha8>/report.md` |
| Publish (the human) | `publish.yml`: the upload to Cloudsmith, then `repository` (`main`'s install commands in fresh Ubuntu and Fedora) and `site` (the public site deployed from `main`); `credential` is red when the upload used the API key instead of OIDC, and holds nothing back | GitHub | the artifact `release-check-repo-<tag>`; the reviewer's "After Publish" |

A red check leaves no draft: there is nothing to publish until it is fixed and the tag's run is
re-run ("Re-run failed jobs" re-runs `check`, then `draft`, on the same packages). **A red "the
published version's documented install" is not about the new packages**: it is Cloudsmith, or the
documented commands. If Cloudsmith was down, re-run it once it answers; if a command is wrong, fix it
on `main` and tag again. **A red `upload-rights` is not about the packages either**: Cloudsmith refused
the sign-in or the right to push, or did not answer, and the job's log has which. Fix it in
Cloudsmith, then "Re-run failed jobs": nothing is built again.
**A red `package-mac` is not a red check**: while macOS is experimental, the draft is made without
the `.dmg`. Publishing it releases Linux alone. A rehearsal
builds the `.dmg` too (its job `build-mac`), so a red Mac shows before the tag.

**What no rehearsal covers** (learnt at 1.0.0): a rehearsal (`gh workflow run release-check.yml -f
ref=main`, which `set` may run at any version: decision 1.230) tries the documented install on the
version already published, and stops before the draft and before the upload. `release.yml`'s `draft`
job and the right to push to Cloudsmith are first tried at the tag, the right by `upload-rights`
before the draft (decision 1.231). The upload itself and Cloudsmith's indexing are first tried after
Publish. A fix to the install
commands made after Publish goes to `main`, and `publish.yml`'s `repository` is run again ("Re-run
failed jobs"): it reads `main`'s commands, its evidence names the commit, and `site` deploys after it.
The run of a tag older than 2026-12-07 (1.0.0) still reads the tag's.

## Per release

1. Push the tag, or ask `set` to.
2. When `set` asks, answer the per-run approvals: a Cursor probe run (it spends your Cursor plan's
   requests) or a real-model Codex run (your OpenAI account). Each is asked for that one run.
3. Read `set`'s summary of the reviewer's report, and press **Publish** on the draft, or don't.
4. Optionally, Remote Control from your phone: it needs a real claude.ai login and a phone, so no
   machine checks it.

## Reading the reviewer's report

`report.md` starts with **Pass** or **Findings (N, B blocking)**, the tag, and each package's file,
full Version and SHA-256 — the same as the draft's `SHA256SUMS`, or the report says "the evidence
is not about this draft" and blocks. Each finding names its evidence (a path in the release
folder), whether it blocks, and the session that owns the area. A blocking finding means: do not
publish. A non-blocking one (a new `warn` line, a size change, an agent newer than the one
validated) is the human's call. After Publish the same report gains "After Publish": the install
from the repository and the site's deploy.

## What no machine covers, said plainly

- **A person's Mac.** The `.dmg` is built and its specs run on GitHub's `macos-26` runner, from
  the command line. Opening a downloaded `.dmg` (the system's message, Open Anyway), the Dock, the
  agents logged in and the keyboard are checked by hand on a real Mac, not on every release.
- **Wayland, and the human's own desktop.** The release check starts the installed app on X11
  only (a virtual display); a Wayland-only break would show after Publish.
- **GNOME's drawing** of the launcher's icon in the applications grid; the launcher file and icon
  themselves are checked.
- **The real model providers**: the probes run on stand-ins, except a Cursor or real-model Codex
  run the human approves.
- **Notifications** through GNOME's server and the sound device (deferred, `docs/NOT_BUILT_YET.md`).
- **Remote Control's bridge** (step 4).
