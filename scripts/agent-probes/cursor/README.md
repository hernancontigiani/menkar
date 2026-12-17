# Cursor probes

These check that a Menkar build and the installed `cursor-agent` still work together the way
Menkar relies on: a Cursor worker of a Claude orchestrator in the orchestration mode. Run them by
hand on a new Cursor version, or on a Menkar build that changes Cursor's support. They are outside
`npm run ci` and outside `npm run ui-check`, whose test folder is `e2e/` (`docs/agent-versions.md`,
"On a new version").

**Each run spends the human's real Cursor requests.** Cursor has no stand-in model (decision
1.213): the probes run the real `cursor-agent` on the human's own Cursor login, with the human's
approval for that run. A full run is several dozen model turns. On the Free plan, the probes of one
month (task 226, 2026-11-24) used up its requests before they finished. Run only the probe you
need, and ask before running any.

## Running them

The probes run the build installed for the release check, the daily flavour:

```
MENKAR_E2E_EXECUTABLE=/opt/Menkar/menkar scripts/agent-probes/cursor/run.sh [probe]
```

A build not installed is extracted first, never installed:

```
mkdir -p /tmp/menkar-build && dpkg-deb -x <menkar_….deb> /tmp/menkar-build
MENKAR_E2E_EXECUTABLE=/tmp/menkar-build/opt/Menkar/menkar scripts/agent-probes/cursor/run.sh
```

The flavour comes from the executable's name: `menkar-sandbox` (a sandbox build,
`opt/Menkar-sandbox/menkar-sandbox`) is the sandbox, and anything else is the daily Menkar. It names
the app's config and cache folders and Menkar's MCP server in Cursor (`plugin-menkar-menkar`, or
`plugin-menkar-sandbox-menkar`). Every folder is the run's own, so the human's running Menkar and its
data are never touched.

- **One probe:** name its file, such as `waker`.
- **A given `cursor-agent`:** set `CURSOR_BIN` to its path. Otherwise the one at
  `~/.local/bin/cursor-agent` is used.
- **Results:** each check prints `PASS` or `FAIL` with what it saw, and the run's notes go to a
  `menkar-probe-cursor-<random>/` folder (see "What it leaves behind"). A probe's own Playwright
  result passes unless it crashed: the checks are soft, so one run reports every point.
- **At Cursor's requests limit** ("You've hit your free requests limit", later "usage limit"), a
  probe stops: its results end with a `STOPPED` line, the screen goes to
  `<probe>-screen-limit.txt`, and Playwright reports the test failed. Every turn after the limit
  ends in an error with the refused prompt put back in the box, so the checks would fail for that
  reason alone.

| Probe               | What it checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `worker.spec.ts`    | The two integrations items turned on: in `~/.cursor/hooks.json` and `cli-config.json` only Menkar's part is added, the user's own entries kept. A worker from `start_session`: `--new-session-id`, `--add-dir`, `--plugin-dir`, `--`. The trust prompt read as `blocked`. The team block obeyed (it names itself and its orchestrator). Menkar's tools found by `GetDynamicTools` and run with no card. A skill read by its `SKILL.md`. The hook program's records, with no email in Menkar's files. Esc mid-turn. A message during a turn sent as Cursor's followup; a multi-line one whole. A team update held. `/summarize`. `last_reply`. Usage's tokens. `/new` and `/resume` followed by the tab. Both items off: hooks.json byte-identical, the permissions as the user had them. |
| `waker.spec.ts`     | The waker, with waits on the hook log: a team update held, and handed over by the idle wake (hangup and `--resume` with the text). A draft in the box waited out, nothing typed. `/new` and `/resume` followed by the tab.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `alone.spec.ts`     | Without the items: the real "Run this MCP tool?" card read as `blocked`, and the screen kept in the notes. A Cursor orchestrator starting a Claude worker, woken by that worker's messages: one resume per idle wake, the followup while it works; skipped unless `ALONE_ORCHESTRATOR=1`, since it needs a build whose Cursor descriptor orchestrates.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `summarize.spec.ts` | `/summarize` on a resumed pane (both items on): Menkar's whole team block told again as a `[Menkar] Team update` text after the summary, and how it went (a followup or a resume). Four or five turns, where `worker.spec.ts` takes several dozen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## What a run hands on

The run's folder is made under `MENKAR_PROBE_ROOT`, else the system's temporary folder. `lib.ts`'s `RESULT_FILES` lists the files of the run's folder that may leave it, such as the release
check's copy: the checks' `PASS`/`FAIL` lines, the notes, the command lines, Menkar's hook records,
`hooks.json` and the `permissions` key as Menkar's items left them, Usage's view, the screens and screenshots.
Nothing else: Cursor's own `cli-config.json` holds the account's email, and transcripts hold the
model's text.

## When the Cursor kit changed

`kit-paths.json`, a JSON array of path prefixes, lists the paths a Cursor run is worth repeating for (decision 1.221, D4): the kit,
the agents' shared code, and Cursor's part of the team block. `git diff --name-only <prev-tag>
<tag> -- <paths>` says whether a release touched them; a break elsewhere in shared code is the e2e
stand-in's to catch.

## How it stays away from the human's data

- **Folders:** e2e's `launchApp` gives the app a fresh `HOME` and XDG set under `TMPDIR`. `run.sh`
  sets it to `/tmp/menkar-cursor-probe` (mode 700), short enough for Electron's singleton socket.
  Cursor's `~/.cursor`, its `cli-config.json`, its chats and transcripts all land there, never in
  the human's.
- **Credentials:** the human's `~/.config/cursor/auth.json` is copied into the run's own XDG config
  folder, where Cursor looks for it, and removed with the app's root when the app closes. If a root
  outlives a run (a crash, a probe stopped by hand), `run.sh` says so: remove it at once, it holds
  that copy.
- **The agent:** a wrapper on the run's PATH records each `cursor-agent` command line in the run's
  HOME (`cursor-args.txt`) and runs the real one.
- **Network:** only Cursor's own traffic, to Cursor's servers, as anywhere.
- **Processes:** every one ends with the app's close. A probe stopped by hand can leave
  `cursor-agent` processes whose environment names a `menkar-e2e-*` HOME: check
  `/proc/<pid>/environ`, and stop them by PID.

## What it leaves behind

- **`$TMPDIR/menkar-probe-cursor-<random>/`**, one per probe file. It holds:
  - its notes and `PASS`/`FAIL` lines (`<probe>.txt`, `<probe>-results.txt`);
  - the hook log and the command lines it saw;
  - screens and screenshots.
- **`$TMPDIR/menkar-probe-cursor-results/`**: Playwright's traces of a crash.

Nothing there is removed, so a failure can be read. Delete them by hand.
