# Codex probes

These check that a Menkar build and the installed `codex` still work together the way Menkar relies
on. `worker` and `orchestrator` run on every Menkar release (the release check runs them), and by
hand on a new Codex version. They are outside `npm run ci` and outside `npm run ui-check`, whose test
folder is `e2e/` (`docs/agent-versions.md`, "On a new version").

They drive a packaged build of Menkar with Playwright under `xvfb-run`, using the e2e suite's
`launchApp`. The build runs the real `codex`, behind a wrapper in the run's own `bin/` that logs each
call's arguments, against `responses-standin.mjs` as the model. No real model turn is spent and no
login is used.

## Running them

Extract the build to check, without installing it:

```
mkdir -p /tmp/menkar-build && dpkg-deb -x <menkar_….deb> /tmp/menkar-build
```

Then, from the repository's root:

```
MENKAR_E2E_EXECUTABLE=/tmp/menkar-build/opt/Menkar/menkar \
  xvfb-run -a env MENKAR_E2E_XVFB=1 \
  npx playwright test -c scripts/agent-probes/codex/playwright.config.ts worker orchestrator
```

- **A given `codex`:** set `CODEX_BIN` to its path. Otherwise the first `codex` on the PATH is used,
  resolved to its versioned binary.
- **Where the run's folder goes:** under `MENKAR_PROBE_ROOT`, else the system's temporary folder.
- **Time:** about 40 seconds for the two.
- **Results:** Playwright says passed or failed per probe, with the failing line. The files safe to
  publish with a release are `RESULT_FILES` in `lib.ts`: the notes and screenshots.

| Probe                  | What it checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `worker.spec.ts`       | A Codex worker of a Claude orchestrator (the e2e suite's Claude stand-in), started by `start_session` for a task. (a) Its first request carries, as the first text of its second developer message, exactly the `-c developer_instructions` Menkar passed; Menkar's tools are a direct namespace with their schemas, and `mcp__menkar` is not in the deferred list. Its `task_review` wakes the orchestrator once, at the turn's end, and `last_reply` reads its last answer. (b) `send_message` from Claude goes through `codex queue` and arrives byte-exact as a user message; the worker's `send_message` reaches Claude. A team update is a turn of its own that wakes nobody. (c) Its thread has one name, Menkar's. (d) Every `app-server` and `queue` call Menkar makes has `--disable plugins`, and no `.tmp/git-*` appears in Codex's home. (f) Menkar's context reading is 36% of 258,400 for 100,000 tokens (Codex's `/status` said "64% left" for the same, on 0.169.0), and its usage equals the thread's `token_usage_record`s. |
| `orchestrator.spec.ts` | (e) A Codex orchestrator started from the first-time card. Its prompt, after `--`, names the orchestrator skill's path in the build and arrives whole; the skill is read by that path with no approval card; its first request carries the team block and Menkar's tools directly; its thread has one name, `orchestrator`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `login.spec.ts`        | The guard of the real-model run's login copy (`login.ts`), on fixtures with no real token: an access token 59 minutes from expiry is refused and 61 minutes away allowed; a missing or unreadable expiry is refused; a `last_refresh` 9 days old is refused; the copy is mode 700, refused while an earlier `menkar-codex-login-*` is there, its rewrite seen, and removed. It needs no build.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## Seeing them fail

Before trusting a change to a probe, see it fail. `MENKAR_PROBE_DEFECT` makes the wrapper change
Codex's arguments the way a regression in Menkar would. Each failed as shown on build
0.1.0-514 with codex-cli 0.169.0 (2026-11-28):

| `MENKAR_PROBE_DEFECT` | What the wrapper does                                     | Fails                                                                           |
| --------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `no-team`             | drops `-c developer_instructions`                         | `worker`, `orchestrator`: the team block                                        |
| `no-direct`           | drops `-c features.code_mode.direct_only_tool_namespaces` | `worker`, `orchestrator`: the direct tools                                      |
| `no-notify`           | drops `-c notify`                                         | `worker`: no wake at the turn's end                                             |
| `queue-text`          | appends a character to `codex queue --message`            | `worker`: the queued text                                                       |
| `plugins`             | drops `--disable plugins` from `app-server` and `queue`   | `worker`: a `.tmp/git-*` is left                                                |
| `no-name`             | makes `app-server` exit at once                           | `worker` (`last_reply` finds no session by that name), `orchestrator`: the name |
| `window`              | adds `-c model_context_window=128000`                     | `worker`: the context reading                                                   |

The usage check was seen failing with its expected input changed by one token. `login.spec.ts`'s
checks each failed against the guard with a 50-minute margin, no expiry check, no 8-day rule, and no
refusal of an earlier copy.

## `responses-standin.mjs`: a stand-in for the Responses API

Codex sends every model request to a stand-in on 127.0.0.1 instead of OpenAI. That lets a probe or
an end-to-end run drive the real `codex` TUI with no login and no network, and script what the
"model" does: call Menkar's tools, run a command, stream a reply, or report enough tokens to force a
compaction.

```
node scripts/agent-probes/codex/responses-standin.mjs --port 18800 --log /tmp/<run>/api-log --script /tmp/<run>/script.json
```

Point a throwaway `CODEX_HOME` at it, in its `config.toml`:

```toml
model = "gpt-6.1-sol"
model_provider = "stub"

[model_providers.stub]
name = "stub"
base_url = "http://127.0.0.1:18800/v1"
wire_api = "responses"
env_key = "STUB_KEY"

[projects."/tmp/<run>/work"]
trust_level = "trusted"
```

Then start `codex` with `CODEX_HOME=/tmp/<run>/home STUB_KEY=x`. `STUB_KEY` can hold any value.

- **The model:** use a real catalog slug such as `gpt-6.1-sol`, so Codex applies that model's real
  capabilities (code mode, deferred MCP tools). The requests still go to the stand-in. A slug Codex
  does not know gets plain function tools instead.
- **Trust:** the `projects` entry skips the folder-trust prompt.
- **Typing:** when a probe types into the TUI, it sends the text, waits about a second, then sends
  Enter. Codex treats an Enter that comes right after the text as part of a paste.

### The script

The script is JSON, re-read on every request, so a probe can rewrite it between turns:

```json
{
  "rules": [
    {
      "match": "build the thing",
      "steps": [
        {
          "call": {
            "namespace": "mcp__menkar",
            "name": "task_review",
            "arguments": { "number": 1 }
          }
        },
        { "shell": "cat /abs/path/SKILL.md", "delayMs": 800 },
        { "text": "Done.", "stream": { "chunks": 10, "intervalMs": 200 } }
      ]
    }
  ],
  "default": "ok",
  "title": "Generated title",
  "titleDelayMs": 0,
  "usageTotal": 12
}
```

- **Matching:** the first rule whose `match` occurs in the turn's last user message answers that
  turn. Step 0 answers the user message, and step _k_ answers the _k_-th tool output after it.
  Past the last step, or with no rule matching, the answer is `default`.
- **Step kinds:**
  - `call` is a direct tool call. Use it for Menkar's tools when the session runs with
    `features.code_mode.direct_only_tool_namespaces=["mcp__menkar"]`, or on a model outside the
    catalog.
  - `exec` is the code-mode JavaScript tool. It reaches MCP tools only when they are not direct.
  - `shell` runs `exec_command`.
  - `text` is the final reply.
- **Timing, on any step:**
  - `delayMs` waits before any byte;
  - `createdDelayMs` waits after `response.created`;
  - `stream` sends a text reply as deltas.
- **Codex's hidden title request** is answered with `title` (with `null`, no title), after
  `titleDelayMs`.
- **Compactions:** `usageTotal` is the token count reported for each reply. With Codex started with
  `-c model_auto_compact_token_limit=50000`, a value of 200000 forces an automatic compaction. The
  compaction request itself gets a fixed summary.

## How it stays away from the human's data

- **Folders:** `launchApp` gives the app a fresh `HOME` and XDG set under the system's temporary
  folder, with a PATH of its own. Codex's home is that `HOME`'s `.codex`, set as `CODEX_HOME`: never
  `~/.codex`.
- **The binary:** the real `codex` is only executed, from where it is installed. Nothing in the
  user's Codex folders is read or written.
- **Credentials:** none is read or copied. The model is the stand-in on 127.0.0.1, which listens
  there only, writes only its log folder, and refuses one outside the system's temporary folder.
- **Network:** Codex's TUI, started without `--disable plugins` as Menkar starts it, syncs its
  plugin marketplace from GitHub at start, as it does anywhere. That is the agent's own traffic, not
  Menkar's, and it lands in the throwaway home.
- **Processes:** every one ends with the app's close and the stand-in is killed by the probe. A
  probe stopped by hand can leave `codex` processes: stop each by PID, after checking that
  `/proc/<pid>/environ` names a `CODEX_HOME` under the run's folder.
- **The real-model run's login** (`login.ts`) is the one exception, and only with the human's
  approval per run: a copy of `~/.codex/auth.json` in a mode-700 `menkar-codex-login-*` folder under
  the temporary folder, refused while an earlier one exists or when Codex could refresh it during
  the run, compared after the run (a rewrite means the human's own Codex must log in again), and
  removed.

## What it leaves behind

One folder per run, `menkar-probe-codex-<random>/`, under `MENKAR_PROBE_ROOT` or the system's
temporary folder. It holds:

- `worker.txt`, `orchestrator.txt`: the run's notes;
- `worker-reported.png`, `orchestrator-started.png`;
- `<probe>-api-log/`: the stand-in's `NNN.json` request bodies and `requests.jsonl`;
- `<probe>-script.json`: the stand-in's script;
- `codex-argv-<port>.jsonl`: every call of `codex` the app made, its arguments as a JSON array.

The app's own throwaway folder, `menkar-e2e-<random>/`, holds Codex's home: rollouts,
`session_index.jsonl`, `*.sqlite`, `.tmp/plugins`. Nothing is removed, so a failure can be read.
Delete them by hand. Called by hand, the stand-in leaves only its log folder.
