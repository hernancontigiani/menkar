---
paths:
  - "**/*.test.ts"
  - "tests/**/*.ts"
  - "e2e/**/*.ts"
---

# Writing a TypeScript test

A checklist, not an explanation. If it contradicts `AGENTS.md`, `AGENTS.md` wins and this file is
out of date.

## Before writing

- **Find the closest existing test and extend it** — a new case in a `test.each` is cheaper than a
  new test, a new test cheaper than a new file.
- **Vitest only** for `src/core/` and `src/main/` logic; Playwright on the real Electron app only for
  what the user sees (`npm run ui-check`).
- **Name the test as the sentence it proves** (`"Claude's name wins over the folder name"`), not
  after the function it calls.

## The data

- **Data is built by shared factories in `tests/factories/`** (a transcript line, a project). A helper
  copied into a test file is the next one to drift.
- **Real files in a temporary directory**: a transcript is a real `.jsonl`, the state a real
  `state.json`. A fake is only for what a test cannot run (a live `claude`, a pty) and lives in one
  place, driven from recorded output in `tests/data/`.
- **Recorded output from a real session is scrubbed before it is committed**: a transcript carries
  prompts, paths and code.

## The environment

- **Never read the developer's machine**: not `~/.claude`, not `~/.claude.json`, not the app's own
  directories. Tests point the paths module at a temporary directory; a forgotten one reads an empty
  directory, never the human's files.
- **No Electron in a unit test**: logic a window calls lives in `src/core/` and is tested there.
- **No real clock**: inject the time; cover midnight, a span over two days, and a `TZ` other than
  the developer's.

## What the test asserts

- **If it discovers what it compares** (files, lines, channels), **it first asserts a floor** of what
  it found — a loop over nothing passes.
- **If it asserts that something is not written** (into a transcript, into `~/.claude`), **it asserts
  by invariance** — the bytes are identical before and after.
- **Seen red once**: break the code under test from the test or invert the assertion, watch it fail,
  then put it back.
- **Tests run in parallel**: no test depends on another having run first.

## An e2e test (Playwright)

- **A pane in a hidden tab draws no rows** (xterm skips a hidden element): read its output from
  main (`paneOutput`, `panesOutput` in `e2e/app.ts`), not from the DOM.
- **`expect.poll` does not retry a read that throws**: make the read return an empty value until
  the file exists.
- **`writeFileSync` truncates before it writes**, so the app can read the file empty: write a
  temporary file and rename it into place.
- **A move links then unlinks**, so both names exist for a moment: poll each name, never read it
  once.
- **A tab is drawn before its pane exists**: poll for the pane's id before reading its output.
- **Data seeded "N minutes ago" is yesterday's just after midnight**: a spec that reads today calls
  `atMidday()` (`e2e/midday.ts`).
- **A typed command is echoed**: wait for what it prints, never for text that is also in the command.

## When done

- The file alone first (`npx vitest run <file>`), then `npm run ci`.
- Format and lint-fix only your own files.
