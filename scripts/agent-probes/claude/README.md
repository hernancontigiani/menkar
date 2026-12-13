# Claude Code probes

Checks that the installed `claude` still behaves the way Menkar relies on. They are run by hand on a
new Claude Code version, outside `npm run ci` (`docs/agent-versions.md`, "On a new version").

```
node --experimental-strip-types scripts/agent-probes/claude/all.mjs
```

Or one probe at a time: `node --experimental-strip-types scripts/agent-probes/claude/<probe>.mjs`.
Each prints `PASS` or `FAIL` per check with the run's folder, and exits 1 when one failed. `all.mjs`
takes about eight minutes.

| Probe              | What it checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `permission.mjs`   | Seven cards are read as `blocked` by main's `detectState` at every burst end: the Bash card (manual mode), auto mode's confirmation card (the classifier answering "block" three times), the notice about classifier billing that auto mode shows through a gateway, AskUserQuestion's card with one question and with several, and the plan card with no plan and with one. A running turn with the title's busy mark off is read as `working`, and as `idle` once it ended                                                                                                                                            |
| `add-dir.mjs`      | Whether `--add-dir` shows the trust dialog (recorded, not judged), and that `permissions.additionalDirectories` in `--settings` grants the folder with no dialog                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `team-block.mjs`   | `--append-system-prompt-file` text is in the first request's system prompt; a missing file stops Claude Code before any request                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `wake.mjs`         | A one-line post to the session's messaging socket wakes it into a new turn, and its transcript records a peer user turn from `menkar`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `prompt-hook.mjs`  | The orchestrator's prompt hook, declared as `promptSubmitHooks` writes it and run by `statusline.ts` over an inbox for pane `p1`: the model gets the inbox's lines on each prompt, the transcript records them as `hook_additional_context`, the screen shows nothing                                                                                                                                                                                                                                                                                                                                                   |
| `peer-turn.mjs`    | A resumed session whose first turn is a `[Menkar]` post: its first request lists no plugin skill (a peer turn gets no attachments), the Skill tool still finds the skill by name, and the listing comes after the first tool call; the same resume with a prompt lists it at once                                                                                                                                                                                                                                                                                                                                       |
| `account-card.mjs` | With two invented accounts, a session resumed under another login stops at "This session belongs to another account": the card, on its first and last choice, and the question the last one opens are read as `blocked`; the prompt given to that resume is sent after Continue and lost after Exit                                                                                                                                                                                                                                                                                                                     |
| `cache-ttl.mjs`    | The prompt cache's lifetime on a stand-in that answers like the API: the `cache_control` ttl the main conversation asks with an API key and no setting (5m), with `CLAUDE_CODE_PROMPT_CACHE_TTL=1h` and with `promptCacheTtl` in `--settings` (1h); the transcript keeps `usage.cache_creation`'s `ephemeral_5m_input_tokens` and `ephemeral_1h_input_tokens`; the status line gets `prompt_cache` with `ttl` and `expires_at`. With `--expiry` (about six minutes more) the status line runs again past `expires_at` with `warm` false and no request made. Real hits and expiry are the server's and are not measured |

## How it stays away from the human's data

- Every run makes its own throwaway `HOME` under the system's temporary folder and refuses to start
  if it is the real home. Claude Code writes only there.
- The environment is built from nothing: no variable of the session that runs the probe, no
  `XDG_RUNTIME_DIR`, so the messaging socket is bound under `/tmp`, and `wake.mjs` refuses any
  other.
- No credential is ever copied in. The API key is a fake one the throwaway `.claude.json` marks as
  approved; every model request goes to a stand-in API on 127.0.0.1 inside the probe.
- `account-card.mjs` needs a login, so it writes two invented ones; every host but 127.0.0.1 goes to a
  local proxy that refuses, so they are never tried against the real service.
- Each `claude` runs under `script` (util-linux) in its own process group, which is killed at the
  end.

To see a check fail before trusting it, point `PROBE_DETECT` at a module whose `detectState` returns
`'idle'`; every check of `permission.mjs` but the ended turn's then fails.

## What it leaves behind

One folder per run, `menkar-probe-claude-<probe>-<random>/`, under `MENKAR_PROBE_ROOT` when it is
set and under the system's temporary folder otherwise. Each holds:

- the throwaway `home/` and `work/`;
- `pty.raw`, the exact bytes the terminal received;
- for `permission.mjs`, `card.txt`, the screen text judged on the card, and `title.txt`, the
  terminal's title at that moment.

Only the files in `lib.mjs`'s `RESULT_FILES` (`card.txt`, `title.txt`) may be published with a
release's evidence, beside a probe's PASS and FAIL lines: they hold the run's folder, the stand-in's
address and the probe's own words, and no account. `pty.raw` holds the whole session and stays out.

A run by hand removes nothing, so a failure can be read; delete the folders by hand. The release
check (`release:probes`) sets `MENKAR_PROBE_ROOT` to a folder of its own,
`/tmp/menkar-release-probes-<random>/`, and removes it at its end.
