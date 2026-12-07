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
| Only if the check is green | The job `draft` makes the draft release with the very files checked | GitHub | the draft |
| Before Publish | The release-reviewer: the evidence, the agent probes on the draft's own `.deb` (`npm run release:probes`, `docs/agent-versions.md` "On a Menkar release"), the binding of both to the draft's `SHA256SUMS` | the human's machine, in throwaway homes | `$MENKAR_FILES/release-<tag>-<sha8>/report.md` |
| Publish (the human) | `publish.yml`: the upload to Cloudsmith, then `repository` (the doc's install commands in fresh Ubuntu and Fedora) and `site` (the public site deployed from `main`) | GitHub | the artifact `release-check-repo-<tag>`; the reviewer's "After Publish" |

A red check leaves no draft: there is nothing to publish until it is fixed and the tag's run is
re-run ("Re-run failed jobs" re-runs `check`, then `draft`, on the same packages).

**What no rehearsal covers** (learnt at 1.0.0): a rehearsal (`gh workflow run release-check.yml -f
ref=main`, which `set` may run at any version: decision 1.230) stops before the draft and before the upload, so neither `release.yml`'s `draft` job nor
the right to push to Cloudsmith is tried. And `publish.yml`'s `repository` job reads
`docs/packaging.md` at the tag: a fix to the install commands made after the tag is checked from
`main` with `npm run release:check -- --repository --tag <tag> --out <folder>`, and the site is then
deployed by hand (`gh workflow run docs.yml --ref main`).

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

- **Wayland, and the human's own desktop.** The release check starts the installed app on X11
  only (a virtual display); a Wayland-only break would show after Publish.
- **GNOME's drawing** of the launcher's icon in the applications grid; the launcher file and icon
  themselves are checked.
- **The real model providers**: the probes run on stand-ins, except a Cursor or real-model Codex
  run the human approves.
- **Notifications** through GNOME's server and the sound device (deferred, `docs/NOT_BUILT_YET.md`).
- **Remote Control's bridge** (step 4).
