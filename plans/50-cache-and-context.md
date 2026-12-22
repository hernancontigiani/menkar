# Plan 50 — Cache and context: fewer, smaller sessions

> **Status:** written 2026-12-13 by `menkar-t322` (task 322). A fresh session reviewed it the same
> day (`prompts/reports/review-50.md`: 3 blocking, 14 important, 11 minor findings), and this
> version applies them. A second review (`prompts/reports/review-50-second.md`: 1 blocking, 9
> important, 10 minor, and a section on the approach) is applied too. Each finding of both has a
> line in the "Review applied" lists at the end of the plan.
> **§8's twenty-five decisions are all decided** (the human, 2026-12-13: topic 144, decision 1.246;
> D7, D10, D11 from the screenshots; topic 146, decision 1.248 for D3, D9, D20, D22–D25). The blocks
> are in D22's order. **All parts are built and tested together, with no hurry** (1.248); each
> block still leaves the tree green. Every decision is to be written into `plans/00-STATUS.md`
> before its block (1.246–1.248 already are).
> **Comes from:** decision 1.245 (the human, 2026-12-13, topic 143), and the cost ccai's
> orchestrator measured: about 376 USD a workday at API prices, half of it cache reads of large
> contexts and about 85 USD a day of cold cache rewrites.
> **Also designs decision 1.247** (the human, 2026-12-13, topic 145): the orchestrator renews by
> the ring's colours, an inbox line at each crossing, and `list_sessions` running sessions by
> default (§3.7, blocks 2 and 4).
> **Amends:** 1.22 (what the ring's percentages are of), 1.228 (what the ring and `list_sessions`'
> percentage count against when a maximum is set), 1.178 with 1.186 (what the orchestrator is posted
> for). The old text of each goes to `docs/history/plans/00-STATUS.md` in the block that changes it.

## Exit — where each part goes when it is executed

| Part | Goes to |
|---|---|
| The per-session reading's tokens, baseline, last activity and cache (warm until, life): the statusline's `prompt_cache` first, the transcript fallback, the margin, F1–F7 with how each is known | `docs/context.md`, "The reading" |
| `list_sessions`' new fields, `start_session { topic }`, `park_session` for a topic session, the nudge post and its text, `topic_close`'s reply line, Menkar's own posts passed over by `last_reply` | `docs/session-control.md` |
| What a rewrite after idle is, the history table, its backfill, the report's fields, `menkar usage export --rows rewrites` and `rewrite_usd`, the prices rows added | `docs/usage.md` (a section "Rewrites after idle") |
| Where the Usage window shows them | `docs/usage.md`, "The Usage window", and `docs/spec/usage.md` if it still describes Spend |
| Who is nudged and when, the idle stretch, Menkar's own posts, the away post, topic sessions as a profile | `docs/orchestration.md` (a section "The cache-expiry nudge"; "Four profiles" gains the topic session) |
| The same, as the orchestrator and the agents read it | `plugin/guide/orchestration-mode.md` ("Four profiles", the skills list, `list_sessions`) |
| The crossing lines (`context:‹session›`), `context_level`, `list_sessions`' default and its levels | `docs/orchestration.md` (the inbox's keys) and `docs/session-control.md` (`list_sessions`, the inbox's keys) |
| The topic tie in `projects.json` | `docs/projects.md`, "The orchestration mode's marks" |
| The two new settings' rows | `docs/preferences.md`; the keys in `src/core/settings.ts` speak for themselves |
| The maximum context (global), the effective window, the ring past the maximum, Menkar's statusline bar under it | `docs/context.md`, "The levels" and "The window a Claude percentage counts against"; `docs/spec/context.md` where it still describes the ring's look |
| Menkar's new dependence on `prompt_cache` and on `cache_creation`'s split, and the probe that checks them | `docs/agent-versions.md` |
| The maintainer-pass skill | `plugin/skills/maintain/SKILL.md`; one line in `docs/session-control.md`, "The skills plugin" |
| Each decision of §8 as answered, and the amended 1.22, 1.228, 1.178/1.186 | `plans/00-STATUS.md`, decisions table, with the date; the replaced text verbatim to `docs/history/plans/00-STATUS.md` |
| Replaced paragraphs of the docs above | `docs/history/<doc>.md`, verbatim, in the same change |
| Keep-alive turns, rewrites and cache for other agents, nudging short caches (D2), a fresh session taking a cold one's task without a turn in it (§3.7) | `docs/NOT_BUILT_YET.md`, each with its trigger |
| What the user sees: the two settings, the nudge, the Usage line | `README.md`, one line each in the features list; `site/` pages that describe the ring, Settings or Usage, in both languages (`site/AGENTS.md`) |
| Screens the site captures that change | recaptured and signed off in the block that changes them (`AGENTS.md`, product rules) |
| The rest (how each block was cut) | `git log` |

Nothing goes to `AGENTS.md`: no rule here constrains code beyond what the docs above will say.

## 1. Goal, and what already exists

**Goal.** Make large idle contexts visible and cheap to drop: say per session how large its context
is and whether its prompt cache is still warm; measure what cold rewrites cost; ask an idle,
large session to renew shortly before its cache expires; tie discussion sessions to their topic so
none is left to be woken cold; give skills without a living maintainer a maintainer pass; and let
the human set the context size they want sessions to stay under.

Six parts, as the human first ordered them: part 1 = blocks 1–2, part 2 = blocks 5–6, part 3 =
block 7, part 4 = block 8, part 5 = block 9, part 6 = blocks 3 and 10. **The blocks run in D22's
order** (decided, 1.248): 1, 2, the maximum (3), renewing by the colours (4), rewrites (5–6), the
nudge (7), topic sessions (8), the maintainer pass (9), the ring's look (10). Part 3 needs part 1's
reading; part 4 adds the topic session to block 7's eligibility and its post to the orchestrator
only if block 7 is in; part 6 needs block 1's tokens. Decision 1.247 is block 4 (and part of block 2);
it needs block 2's `context_level`, and its colours mean what 1.247 says only once block 3's maximum
is in, which is why block 3 comes before it (D22).

**What exists (checked on main b9893a7 and the working tree of 2026-12-13; rechecked against the
review's citations):**

- **The reading** (`src/core/context/reading.ts`, Claude's `ContextSource` in
  `src/core/agents/claude/usage.ts`): `readingFor` reads Menkar's statusline session file
  (`percentage`, `window`, `input_tokens`, `model`, `updated_at`) and **always** reads the
  transcript's tail (`lastAssistantUsage`, 256 KiB, then the whole file) for the last `assistant`
  record's `input + cache_creation + cache_read` and its timestamp. `Reading` (`types.ts`, Node-free)
  is `{ percentage, window, source }`: no tokens, no time, no cache. An estimate is not clamped
  (`reading.ts:190`): it can pass 100 today for a session estimated over `DEFAULT_WINDOW`.
- `assistantUsage` does **not** skip sidechain records and ignores `usage.cache_creation`. The usage
  transcript parser does read it: `cacheWrite1h` from `cache_creation.ephemeral_1h_input_tokens`
  (`src/core/usage/transcript.ts:63-74`), and keeps `sidechain` per entry.
- **The statusline's session file** (`sessionRecord`, `src/core/context/statusline.ts:91-106`)
  writes every key of `SESSION_KEYS`, null when the payload lacks it. Its bar prints Claude's own
  percentage inside the pane (`:153-154`).
- **Codex's percentage is not tokens over window**: both sides lose `BASELINE_TOKENS` (12,000),
  as Codex's own footer counts (`src/core/agents/codex/context.ts:5-20`). OpenCode's read returns
  tokens, folder, provider and model, no time (`src/core/agents/opencode/context.ts:43-50`).
- **Who is tracked:** `readingsOf` (`src/main/workspace.ts:791`) starts following each member
  session of a project when a window shows it, and keeps following it (`tracked` is never emptied).
  A project's saved tabs start only once it is shown (1.32), so every running session has been
  followed. A window shows one project at a time while other projects' sessions keep running: the
  nudge looks at every mode-on project, not at the shown ones.
- **`list_sessions`** has two callers of `sessionsAnswer` (`src/core/control/files.ts`): the MCP
  server process reads `<cache>/control/snapshot/<project>.json` (`snapshotOfPane`), and main
  answers itself through `listText` (`src/main/workspace.ts:2037`, `:3069`). Main writes the
  snapshot, debounced 250 ms, when state, context, tab or membership change (`snapshotOf`, `:3042`;
  `src/main/control.ts:136-160`). **So a time-relative field ("warm until", "cold") cannot be
  written into the snapshot as text**: it must carry the moment, and the answer says warm or cold
  at answer time. A change of a setting does not republish snapshots today.
- **The usage cache** (`<cache>/usage.sqlite`, `src/core/usage/cache.ts`) keeps **per request**
  `entries (message_id, request_id, session_id, sidechain, at, model, input, output, cache_write,
  cache_write_1h, cache_read)`. It is derived, rebuilt from transcripts, and loses a session when
  Claude Code deletes its transcript. **The history** (`<data>/history.sqlite`, **`HISTORY_VERSION =
  6`**, `src/core/usage/history.ts:22`; `MIGRATIONS` is keyed by the version a step starts from, key
  5 being the panes' tables) keeps per turn `tokens (uuid, model, hour, …)`, summed by hour: it
  cannot tell a turn's first request from its others. Migration 4 shows the pattern this plan
  reuses: a table plus a backfill queue the pass works through while the cache still has the turn
  (`agent_backfill`, `backfillAgents`). A turn rewritten deletes its rows from a fixed list of
  tables first (`history.ts:304`).
- **Prices** (`src/core/usage/prices.ts`, `p(input, write5m, write1h, read, output)`): for
  `claude-opus-5-5` 4, 5, 8, 0.2, 20 USD per million; `claude-sonnet-5-5` 2, 2.5, 4, 0.1, 10. **The
  read is 1/40 of a 1-hour write on both.** **No row for `claude-fable-5-2` or `claude-mythos-5-2`**
  (the table was copied 2026-11-06); `priceFor` returns null for an unknown model (`:155-162`).
  Haiku 5.5's long prompts are priced under their own key (`requestModel`, `:122-126`).
- **Posts to a session** (`wakeSession` → `wakeTarget`, `src/main/workspace.ts:3376`): through the
  session's agent's `mainKit.waker` (Claude's posts one line to its messaging socket); no waker, no
  post; nothing typed. `wakeText` (`src/core/control/post.ts:25-28`) adds `[Menkar] ` before the
  text and the local time after it, and for the orchestrator the counts after that. **The hold
  behind a card (1.242) is only in `sendWake`**, for a wake addressed `orch:‹project›` through the
  batcher, which also sends what could not be posted to the inbox (`workspace.ts:3150-3175`);
  `wakeSession` itself holds nothing. The batcher joins every pending entry of a parent with "; "
  and moves a re-posted key to the end (`src/core/control/events.ts:85-113`).
- **Menkar's own posts in a turn** (`src/core/sessions/lastreply.ts:50-113`): Claude Code writes one
  line of its own before a peer's text; `teamUpdate` recognises a turn opener whose `origin` is a
  peer `menkar` and whose text starts with `TEAM_MARKER` (`[Menkar] Team update:`,
  `src/core/team/posts.ts:24`). `lastReply` passes over turns opened only by team updates;
  `wakesParent` and `route` (`events.ts:121-162`) give such a turn end no wake and no inbox line
  (`onlyTeamUpdates`, read through the agent's `catalog.turnEnd`). **Any other turn a post opens is
  an ordinary turn**: it becomes the session's last reply, its end puts "‹name› ended its turn
  without a report" in the orchestrator's inbox (or wakes another parent), and a reply while nobody
  looks turns the pane `done` (`src/core/agentstate/shown.ts:27-30`), which notifies for loose
  sessions and the orchestrator (`src/core/orchestration/notifies.ts:9-20`).
- **The orchestrator is posted for three things only** (1.178, with 1.186 for the third): a task to
  review, a question, the human wanting to discuss a topic. "The human is away" goes to its
  **inbox**, read with its next prompt (`presencePost`); presence is app-wide (`askPresence`,
  `workspace.ts:2338-2363`). While the human is away no prompt comes.
- **Profiles** (1.107): orchestrator; expert (child of the orchestrator with a role label);
  generalist worker (child without a label, `isWorker`, `src/core/orchestration/team.ts:15`; the
  start-time test is `startsWorker`, `workers.ts:53-57`; parking `mayPark`, `:78-93`; the background
  `backgroundable`, `team.ts:22-23`); consultant (loose, labelled). Menkar has no "operator": "standing
  experts and operators" is read here as the expert profile, and D4 decided that consultants are nudged too.
- **What sessions are told about renewing** (`src/core/team/block.ts:112-124`): a child, "Your
  parent decides when you renew"; a labelled loose session, "You decide when you renew … run
  distill, then renew" when it maintains a skill. The orchestrator's skill: "another session renews
  when you tell it … Your experts renew between tasks when you tell them, after distilling"
  (`plugin/skills/orchestrator/SKILL.md:47-49`); the worker's: "a worker renews when told to"
  (`worker/SKILL.md:140-141`).
- **Waits** (1.197, 1.199): a waiting task's `waiting_on` is `topic N`, a session's name, or `build`,
  `ci`, `release`, `pr-approval`, `pr-merge`, `other`; a task in To review carries `review_wait.on`
  (`orchestrator`, `human`, `pr-approval`, `pr-merge`). A worker's task closing stops it with no
  further turn (`hideOnClose`, `workers.ts:99-109`).
- **The ring** (`src/core/ring.ts` `ringOf`, `src/core/context/levels.ts` `level`): colour from
  `ring_warn`/`ring_full` (60/80) over `reading.percentage`; fraction clamped to 0–100. The same
  thresholds go into the team block's "when your context … passes 80%, tell it by name" — the "when
  a session is told to renew" of 1.22.
- **Settings** has a **Context** section holding only the ring group (`ringGroup`,
  `src/renderer/settings.ts:205`, mapped at line 432); `PREFERENCE_KEYS` and `validSetting` in
  `src/core/preferences.ts`.
- **The plugin** has four skills (`plugin/skills/{orchestrator,worker,distill,specialize}`);
  `package:check` requires exactly those four `SKILL.md` (`tests/scripts/check-package.test.ts`, the
  file lists under `tests/data/package/`); `tests/core/plugin.test.ts` holds the texts' rules. **No
  "lessons inbox" exists**: a worker's lesson for an expert's skill goes in its report, and a skill
  loaded by a session without the maintainer mark (only the human sets it, "Configure role…") is
  read only for it.
- **No test file exists yet** for `sessionsAnswer` (`tests/core/control/files.test.ts`) or prices
  (`tests/core/usage/prices.test.ts`); §4 marks them new. `src/core/clock.ts` has no override
  outside Vitest: the real app cannot run on a fixed clock.
- The site captures `settings-look` (Look, not Context), `usage-spend`, and several team views that
  draw rings (`e2e/captures/registry.ts`).

## 2. Facts from Claude Code (asked of `claude-cli`; each marked measured or read)

These decide block 1's reading and block 7's cost line. Answered by `claude-cli` on **Claude Code
2.1.346**, 2026-12-13. MEASURED = its probe `scripts/agent-probes/claude/cache-ttl.mjs` (throwaway
homes, an API key, a stand-in API returning the real API's usage shape; 11 checks pass). A real
cache lives on the server, so whether a real hit happens after a real gap is **not** measured. READ
= code.claude.com/docs (prompt-caching, statusline, env-vars, costs) and platform.claude.com/docs
(prompt caching, pricing).

| # | Question | Answer | How known |
|---|---|---|---|
| F1 | Transcript keys | Each `assistant` record's `message.usage` has `cache_creation_input_tokens`, `cache_read_input_tokens` and `cache_creation: { ephemeral_5m_input_tokens, ephemeral_1h_input_tokens }`, both keys always present; `src/core/usage/transcript.ts:63-74` already reads them | measured |
| F2 | A turn after a cold gap | The next request "recomputes the full input and re-establishes the cache": almost the whole prefix in `cache_creation`, read near 0; a warm turn reads about the previous context and writes the new tail | read (server behaviour, not measurable on a stand-in) |
| F3 | What sets the life | In order: `FORCE_PROMPT_CACHING_5M=1`; `CLAUDE_CODE_PROMPT_CACHE_TTL` (main conversation); `promptCacheTtl` setting; a subagent's `cacheTtl`; `ENABLE_PROMPT_CACHING_1H=1`; the default. Default: a subscription within its usage gives the main conversation 1h, the rest 5m; past the limit, an API key or a cloud provider, 5m everywhere | read; with an API key measured: no setting → 5m, the env variable → 1h, `promptCacheTtl` through `--settings` → 1h. The subscription default is not measured (needs a real login) |
| F3b | Mixing | Inside one main request every mark carries the same TTL. In the 1h runs one more request carried the whole conversation with 5m marks and left **no** record in the transcript and no change on the status line — `claude-cli`'s inference: the prompt suggestion | measured; the cause inferred |
| F4 | The statusline | **It carries the cache's state**: `prompt_cache: { warm, caching_observed, ttl ("5m"\|"1h"), expires_at (epoch s), requests, misses, expected_rebuilds, hit_ratio, cache_write_tokens, miss_recache_tokens, last_miss_at, last_miss_cause, miss_causes, recache_tokens_if_cold }`, absent before the first response; `expires_at` = the last main response + ttl (+300 s, +3600 s measured); `ttl` follows the reply's `cache_creation` split, not the request. `context_window.current_usage` has the four token counts, no 5m/1h split. Main conversation only | measured; "main only" read |
| F5 | A read refreshes the life | Yes: "Each request that hits the cache resets the timer"; on the stand-in `expires_at` moved to the warm response + ttl | read; the move measured |
| F6 | Prices | 5m write 1.25× input, 1h write 2×; read 0.1× in general but **0.05× on Opus 5.5 and Sonnet 5.5** and 0.025× on Fable 5.2/5.1 and Mythos 5.2/5.1: use the model's own row | read; prices.ts agrees for Opus and Sonnet 5.5 |
| F7 | Refresh with no record in the main transcript | A subagent has its own prefix and neither reads nor refreshes the main cache; a fork reads it. The prompt suggestion reuses it (measured: such a request came and `expires_at` did not move, so the status line can **under**-state the life — the safe side for a nudge). Session recap and idle compaction may also send requests while idle. A status line run is not activity: past `expires_at` it ran again by itself with `warm: false` and sent no request | read; the suggestion and the run measured |

**What this changes in the design:** the cache's life and expiry come **first from the statusline**
(`prompt_cache.ttl`, `expires_at`, `warm`), Claude Code's own figures, written into Menkar's session
file; the transcript inference stays as the fallback for a session without a fresh report and as
the definition the usage history needs (it has no statusline for the past). D1 now recommends this.
The read prices make the nudge's read 1/40 of a 1-hour rewrite on Opus and Sonnet 5.5, computed per
model from `prices.ts`, never from a "0.1×" rule; on Fable 5.2 the docs give 1/80, but `prices.ts`
has no row for it yet (block 5 adds it, §3.2).
**Not measured; the measurement is decided** (a real login, D16, 1.246): the subscription's 1h default, real
cold and warm numbers, and whether a real cache is still warm a few minutes before `expires_at`. The human's own history already shows 66.4M of 68.2M cache-write tokens in 3
days were 1 h, which is the default's footprint.

## 3. The design, and what was rejected

**Constants that are the designer's, not the human's** (reasoned here, asserted by tests, changed
without asking): `CACHE_MARGIN_S`, `NUDGE_LEAD_S`, `NUDGE_MIN_LEFT_S`, `NUDGE_TICK_MS`,
`NUDGE_SCAN_BYTES`, `NUDGE_MIN_TTL_S`, `REWRITE_SHARE`, `GAP_SLACK_S`, `REARM_MARGIN`, and the
floor's range (50K to 2,000K, 0 for never: option (a)'s values, taken as the designer's so that
block 7 does not wait on D7's row). The floor's default (150K) and its existence are the human's
(1.245); the row's words are D7's (decided).

### 3.1 Part 1 — the cache reading and `list_sessions`

**A reading gains optional fields** (`Reading` in `src/core/context/types.ts`, still Node-free):

- `tokens`: the context in tokens, the number the agent's own percentage is computed from. Claude:
  the fresh report's `input_tokens` (`total_input_tokens`, what Claude Code divides), else the
  estimate's sum from the transcript (after `/compact` the report is null until the next reply, so
  the estimate stands in). OpenCode: the tokens it already reads. Codex: its last request's prompt
  and output, as today's `usedPercent` takes them.
- `baseline`: the tokens the agent's percentage leaves out, 0 unless the agent says otherwise
  (Codex: `BASELINE_TOKENS`). Part 6 needs it so a maximum keeps Codex's own way of counting.
- `activeAt`: Unix seconds of the session's last reply. Claude: the last main-chain `assistant`
  record. OpenCode: its database read gains the last step's time (a change in that query, not
  something it reads today). Codex: the last token count's timestamp.
- `cache`: `{ until: number; ttl: number } | null`, seconds, `ttl` a plain number so no provider's
  values are named in shared code.

Each agent's `ContextSource` fills what it can, in its own kit's files (1.135); no agent other than
Claude gives `cache`. Shared code reads `cache !== null`, never an agent's name.

**Claude's cache, statusline first** (Claude's reader, `reading.ts`):

- **The report.** The statusline writes two more keys into its session file, `cache_ttl` (seconds,
  from `prompt_cache.ttl`: `"5m"` → 300, `"1h"` → 3600, any other string → null) and
  `cache_expires_at` (epoch seconds, `prompt_cache.expires_at` when it is a finite number, else
  null), added to `SESSION_KEYS`, and the reader's to `CONTEXT_READ_KEYS` (the parity test holds
  them). Like every key, they are written as null when `prompt_cache` is absent (before the first
  response, an older Claude Code) or malformed; the statusline never fails on them. The reader takes
  them when the report is fresh (its `updated_at` at or after the transcript's last assistant record,
  the rule the percentage already uses): `until = cache_expires_at − CACHE_MARGIN_S`.
- **The fallback** (no fresh report with them: a session outside Menkar's statusline, an older
  Claude Code, a report from before the last reply): from the same tail read, skipping
  `isSidechain` records, the last main-chain `assistant` record gives the time; the last one whose
  `cache_creation_input_tokens > 0` gives the life (a 1-hour part and no 5-minute part → 3600, else
  300, the shorter when both: never say warm too long); `until = that record's time + ttl −
  CACHE_MARGIN_S`. Skipping sidechain records leaves today's estimate where it was for a transcript
  with none (a test holds it).
- **`CACHE_MARGIN_S = 60`**: `expires_at` counts from the response, and the server refreshed the
  cache when it read the request, up to a long answer earlier. Argued, not measured: D16 is the
  measurement, and block 7's self-check (§3.3) catches a nudge that arrives cold. The prompt
  suggestion's unseen refresh (F7) errs on the safe side.

**What reaches whom.** The windows draw the ring from `percentage`, `window` and `source` only, so
`sameReading` keeps comparing those three and a reply does not push every window a new reading.
The snapshot needs the new fields: main republishes it when `tokens` (rounded to the thousand),
`activeAt` or `until` change, which is at most once per reply, through the existing 250 ms debounce.
That is a small file per reply, against no write at all when a cache expires (the answer computes
warm or cold).

**`list_sessions` gains, per session** (the snapshot carries numbers; both callers of
`sessionsAnswer`, the server and main's `listText`, pass `now` from `src/core/clock.ts`, and the
answer words them with `formatClock`, `src/core/format.ts:30`):

```json
{ "context": 41, "context_tokens": 212000, "last_active": "2026-12-13 14:05",
  "cache": "warm until 15:04", "cache_ttl": "1h" }
```

- `context_tokens`: `tokens`, or null. `last_active`: local `YYYY-MM-DD HH:MM`, or null — the date
  is there because a stopped session's last reply may be days old.
- `cache`: `"warm until HH:MM"` (the margin already taken off) while now < `until`, `"cold"` after,
  null when the agent gives no cache or the session has never replied. `cache_ttl`: `"5m"` for 300,
  `"1h"` for 3600, else the minutes (`"30m"`), or null.
- `topic` is added by block 8, not here. `context` keeps its meaning until block 3 (§3.6).

**Rejected:** writing the words into the snapshot (stale the moment the cache expires); a timer in
main rewriting snapshots at each expiry (a write with no new fact in it); inferring the life from a
setting or the account (the human: "measured, not assumed"; F3 lists six places that set it, and an
environment variable is invisible to Menkar); the transcript alone (it misses what Claude Code
itself reports); saving cache facts in `state.json` (D1).

### 3.2 Part 2 — rewrites after idle

**Definition (one, in `src/core/usage/rewrites.ts`, per main-chain request of a Claude session):** a
request `r` is a **rewrite after idle** when the session's previous main-chain request `p` exists,
`r.at − p.at ≥ life(p) − GAP_SLACK_S` (the life by 3.1's fallback rule, from the last write at or
before `p`: the history has no statusline report for the past; `GAP_SLACK_S = 30` because the
timestamps are the responses', not the requests'), and `r.cache_write ≥ REWRITE_SHARE × (r.input +
r.cache_write + r.cache_read)` with `REWRITE_SHARE = 0.5`. The share, not "read = 0": a cold session
can still read a prefix (tools, system prompt) that another session cached within its life (F2), and
that read must not hide a 300K rewrite. Its cost is `r.cache_write_1h` at the model's 1-hour write
price plus the rest of `r.cache_write` at the 5-minute price, priced by the request's own key
(`requestModel`, so Haiku 5.5's long row is kept) at the row in force on its day. A request with no
`p` (a session's first, a fork's first) is never one; a `/compact` rewrites a small new context right
after a turn, so the gap rule leaves it out; a model switch with no gap is out too (Out of scope).

**Prices first.** `prices.ts` gains `claude-fable-5-2` and `claude-mythos-5-2`, copied from `SOURCE`
with the day they were copied, before any rewrite is priced: the model this repository's sessions
run on would otherwise show every rewrite with no cost.

**Stored in the history**, since transcripts die and the cache with them: **`MIGRATIONS[6]`**, taking
the file to version 7, adds `idle_rewrites (message_id TEXT NOT NULL, request_id TEXT NOT NULL, uuid
TEXT NOT NULL, session_id TEXT NOT NULL, at REAL NOT NULL, model TEXT NOT NULL, tokens INTEGER NOT
NULL, tokens_1h INTEGER NOT NULL, gap REAL NOT NULL, PRIMARY KEY (message_id, request_id))` — `model`
the request's key as `requestModel` gives it — and `rewrite_backfill (uuid TEXT PRIMARY KEY)` filled
with every existing turn, worked by the pass while the cache still has the turn, as `agent_backfill`
is. Both tables join the delete list a rewritten turn goes through (`history.ts:304`).
`TurnSource` gains an optional `idleRewrites(sessionId, uuid)`; Claude's implements it over the
cache's `entries`; an agent whose source has none writes none. A turn written twice writes the same
rows.

**Reported** (`buildReport`/`buildSeries` nodes): `rewrites: { count, tokens, cost }` beside
`tokens` and `cost`, summed the same way, by the request's local day and its turn's session.
`menkar usage --json` adds the field (an added field needs no new `schema`). The window shows them
as D3 decided (block 6).

**For agents: `menkar usage export --rows rewrites`** (D3, 1.248: the full per-turn, per-session and
per-day detail is readable outside the window). One JSONL row (or CSV line) per rewrite after idle,
oldest first, in the range by its moment, with the period, `--project` and `--output` flags the
other row kinds take, and its own `schema`, 1, under the same rule:

| Field | What it holds |
|---|---|
| `schema` | 1 |
| `turn` | The turn the request belongs to |
| `session_id`, `session_name` | Its session, and its name or `null` |
| `project` | The project it was filed under, by its current name, or `null` |
| `day` | The request's local day, `YYYY-MM-DD` |
| `at`, `at_epoch` | The request's moment, local time with its offset, and Unix seconds |
| `gap_seconds` | Seconds since the session's previous main-chain request |
| `model` | The request's key as stored (Haiku 5.5's long prompts as `claude-haiku-5-5@long`) |
| `tokens`, `tokens_1h` | Its cache write, and the 1-hour part of it |
| `cost_usd`, `priced` | Its list-price cost, and whether the model is priced |
| `agent` | The agent whose files it was read from |

The `turns` rows gain `rewrite_usd` (that turn's rewrites' cost, 0 with none) so a per-turn reader
needs no join; per-session and per-day sums are `--json`'s nodes and the export's grouping.

**The fresh start's size, measured once.** Block 5 also prints, for the plan's successor docs, the
median cache write of the first request of sessions Menkar started in the last 30 days (`c0` in
§3.3's cost line), read from the history, so the floor's reasoning rests on the human's own number.

**Rejected:** detecting from the history's per-hour sums (a turn's first request is not there);
adding columns to `tokens` (its key is per model and hour, a request is neither); counting the whole
turn's cost (the human asked for the rewrite, and the rest of the turn would have been paid warm);
defining "whole context" as `cache_read = 0` (F2's shared prefix).

### 3.3 Part 3 — the cache-expiry nudge

**The cost line (the human's "with the ratio, not a guess").** A nudge is a turn: a read of the
whole context `C`, a write of the few new tokens (the post and the answer), a short output. A cold
rewrite writes `C`. On `claude-opus-5-5` and `claude-sonnet-5-5` a read is **1/40** of a 1-hour
write and **1/25** of a 5-minute one (prices.ts; F6); a test computes both from `TABLE`.

- **A nudge answered by a renew** costs `C × read` plus the fresh session's start, `c0 × write` (its
  system prompt, tools, skills, the handoff and what it reads again), plus the handoff's output. It
  saves `C × write` **only if the session would have been used again**. Net, when it is: about `(C −
  c0) × write − C × read`. When it is not (a worker waiting on `pr-merge` whose task then closes and
  stops it with no further turn; a topic session whose topic closes), the nudge and the renew are
  pure cost.
- **Break-even** is a chance of reuse of roughly `c0 / C` when the renewed session is reused
  warm, and about `c0 / (C − c0)` when it idles past its own life before the reuse (after a night or
  a long meeting it writes `c0` a second time: the saving is `(C − 2·c0) × write − C × read`). With
  `c0` 40K (an assumption until block 5 measures it) that is 0.27–0.36 at the 150K floor and
  0.11–0.12 at 363K, the human's average call: **the nudge pays on large sessions and is near a loss
  at the floor.** Block 5 prints `c0` and both break-evens before block 7 is built; if they put the
  floor's break-even above one half, the default goes back to the human (D25).
- **A nudge answered "stay"** costs `C × read` and helps only if the session is used within one
  more life.
- **The orchestrator's nudge delivers its inbox with it** (the prompt hook runs on a `[Menkar]` wake,
  `docs/context.md`), so its turn may act on queued lines and wake other sessions. The same lines
  would reach it with its next prompt anyway; the nudge only brings them forward.
- **Why once per stretch** (the human's rule; the numbers behind it): a keep-alive every life would
  cost `C × read` per life, cheaper than one rewrite only if the session is certainly used again
  within 40 lives — which nobody knows when it idles — while each one grows the context and draws on
  the plan's limits. The nudge exists to get a renew decision, not to keep caches warm. Keep-alive is
  deferred with a trigger.

**Eligibility, one pure function** (`src/core/orchestration/nudge.ts`, Node-free, `now` passed in):
a session is nudged when **all** hold —

1. its project's orchestration mode is on (every profile the human named is a mode concept);
2. it has a pane whose agent has a waker, and a reading with `cache`, whose `ttl ≥ NUDGE_MIN_TTL_S`
   (3600, D2: no nudge for 5-minute caches);
3. its shown state is `idle` or `done` (never `working`, never `blocked`);
4. it is not "with you"; and it is not held by a discussing topic (D17, decided: a
   discussing topic holds the nudge only while the human is here, and only for that topic's own
   sessions — its `from`, its tied session, its task's assignee — and the orchestrator);
5. it is not a session the human types into while the human is here (D18, decided:
   the orchestrator and consultants are nudged only while the human is away);
6. `nudge_floor > 0` (0 is off) and `tokens ≥ nudge_floor` (default 150,000);
7. it is one of: the orchestrator; an expert (D4: and consultants); a topic session (added by block
   6); a worker whose current task is waiting on `ci`, `pr-approval`, `pr-merge`, `topic N` or a
   session's name, or in To review with `review_wait.on` `pr-approval` or `pr-merge` (D14);
8. `until − NUDGE_LEAD_S ≤ now < until − NUDGE_MIN_LEFT_S`, with `NUDGE_LEAD_S = 600` ("about 10
   minutes") and `NUDGE_MIN_LEFT_S = 300`: **never after the cache expired**, nor so close to it that
   a long answer before it (`CACHE_MARGIN_S`) could have taken the rest — a post to a cold session
   triggers the very rewrite it exists to avoid. A machine waking from sleep past the window meets
   this rule;
9. this idle stretch has not been nudged (below).

**Menkar's own posts.** A turn opened only by Menkar's own posts — today's team updates and this
plan's posts, whose texts start with `CACHE_MARKER = "Cache:"` (the nudge, the away post) or
`TOPIC_SESSION_MARKER = "Topic session:"` (§3.4) after the `[Menkar] ` that `wakeText` adds — is **Menkar's doing, not the session's**:

- `teamUpdate` (`lastreply.ts`) generalises to `ownPost(line)`: the same peer-origin and
  first-line handling, matching `[Menkar] Team update:` or `[Menkar] Cache:`. `lastReply` passes over
  turns opened only by own posts, so a worker's report stays its last reply after a "stay".
- `catalog.turnEnd.onlyTeamUpdates` becomes `onlyOwnPosts` for every agent that implements it
  (Claude's reads its transcript; an agent whose reader has none keeps returning false), and
  `wakesParent`/`route` take it as they take team updates today: no wake, no inbox line.
- **Quiet:** a pane that was delivered an own post since its last turn end, and whose turn then
  ended with only own posts opening it, turns `idle`, not `done`, and raises no notice. Main already
  knows when it posted to a pane since its last turn end (`teamTurnEnded`); the nudge sets the same
  flag.

**The idle stretch.** It starts at a turn end whose openers are not all own posts. It is held in two
places, because neither alone is enough:

- **In memory, per session:** a mark set when Menkar tries a nudge (whatever the outcome: a post
  that failed with `no session`, `protocol` or `error` is not retried in this stretch, it is
  logged), when it sends the away post, and when the orchestrator calls `human_away` (its reply
  carries the nudge's sentence, §below, and is no turn opener). Cleared at a turn end whose openers
  are not all own posts, **except the end of the turn in which `human_away` was called**: that
  turn's opener is the human's prompt, and clearing there would undo the mark seconds after setting
  it (the orchestrator would be nudged again some 50 minutes later, which D6 rules out). The
  stretch then starts at that turn's end with the mark already set. This covers the 30 s between the post and the transcript, and a held
  message that opens no turn at once.
- **From the transcript, once per session per Menkar run:** the first time a session with no mark is
  eligible on every other condition, Claude's catalog reads backwards from the end (the `Reader`
  of `lastreply.ts`), at most `NUDGE_SCAN_BYTES = 8 MiB`, over the last turns whose openers are all
  own posts; the stretch is nudged when one of them starts with `[Menkar] Cache:`. The answer is kept
  as the mark. Past the bound with no answer: not nudged (my choice: a second nudge costs a read; a
  missed one may cost a rewrite). It is read only for idle sessions inside the window, never on
  every reading.

So "stay" closes the stretch without Menkar reading the answer, and a team update after a "stay"
does not re-arm it.

**When main looks.** A tick every `NUDGE_TICK_MS = 30_000` in main calls the pure function over
**every mode-on project's sessions with a pane**; time through `src/core/clock.ts`. Right before
posting, main reads the pane's shown state again; anything but idle or done drops the nudge for this
tick, with no mark.

**The post** goes **directly through `wakeSession`**, alone — not through the batcher (whose "; "
join would put another entry first) and not addressed `orch:` (whose fallback would put a stale
"expires at" in the inbox). It is not held behind a card (the re-check sends it only to an idle
pane). Undelivered, it is dropped and logged. The text (an agent reads it, so English, as every
wake), with `wakeText` adding `[Menkar] `, the time and, for the orchestrator, the counts:

> `Cache: your prompt cache expires at about 15:05; your context is 212K tokens. If nothing you hold needs this conversation, renew now with a handoff prompt (renew); otherwise answer "stay".`

The time is Claude Code's own `expires_at` (or the fallback's estimate), without the margin. The
variants per profile (a child; a session that maintains a skill, which distills first) and the
instruction texts that change with them are D19's.

**A post that meets a turn or a card.** The re-check means a nudge is only posted to an idle pane.
How Claude Code treats a peer message that lands in the milliseconds after, mid-turn or at a card,
is **not measured**: `docs/context.md` records that the prompt hook runs on "a message queued
mid-turn", not when it is delivered. Block 7 asks `claude-cli` to measure it on the validated
version before building, and writes the answer in `docs/session-control.md`. Either way the turn
would land on a warm cache.

**Self-check.** After each nudged turn ends, Claude's usage of that turn's first request says
whether it was a read or a rewrite by §3.2's share rule (read from the transcript's tail at that
turn end). A nudge that arrived cold is logged as a warning with the session and its tokens; one
such log is the signal to raise `CACHE_MARGIN_S` and `NUDGE_MIN_LEFT_S`. With block 5 in, the
rewrite also shows in Usage.

**The away post** (amends 1.178). When the human goes away (the chip, `Ctrl+B a`), each mode-on
orchestrator gets, instead of the inbox line, a direct post when it meets conditions 2 and 6 and
`now < until − NUDGE_MIN_LEFT_S` (a cache warm with at least 5 minutes left, **not** condition 8's
10-minute window: the human leaves at any time of the hour), over the floor, and is not blocked:

> `Cache: the human is away since 14:12; your context is 212K tokens. If nothing you hold needs this conversation, renew now with a handoff prompt (renew); otherwise answer "stay".`

- Working at that moment: it waits until it turns idle, posted then if the human is still away and
  the conditions still hold; otherwise the inbox line.
- Cold, unknown, under the floor or blocked: the inbox line as today (presence is app-wide, so an
  orchestrator cold for hours is the ordinary case).
- It sets the stretch's mark; whether that counts as the stretch's one nudge is D6.
- `human_away` (the orchestrator's own call) posts nothing; its reply gains the same sentence under
  the same conditions, and the call sets the mark (kept past that turn's end, above).

**Rejected:** a nudge typed into the terminal (a product rule); a Menkar tool `stay` (a tool call is
the same turn plus a tool, for a fact the transcript already says); nudging a cold session or one
inside `NUDGE_MIN_LEFT_S`; nudging every stretch of a 5-minute cache (D2); a timer per session in
main (the tick is one place, testable with a passed `now`); keeping the mark in `state.json` (the
transcript says it); posting through the batcher (its join breaks the marker at the start).

### 3.4 Part 4 — topic sessions

`start_session { topic: N }` (the orchestrator only, as `start_session` already is in the mode):
`N` must be an open or discussing topic of the project, else refused ("Topic N is not open in this
project."). It combines with `name`, `prompt`, `role`, `model`, `folder`; not with `task` ("A
session is started for a task or for a topic, not both.") and not with `loose` ("A topic session
reports to the orchestrator; it cannot be loose."). The tie is kept in `projects.json`'s
orchestration marks as **`topic_sessions: { [sessionId]: N }`** (not `topics`, which reads as the
topics store), followed through a renew, `/clear` and resume as `roles` is (`docs/projects.md`),
and leaves with the member.

- `list_sessions`' `topic`: the number, or null (added here).
- Its profile (D8, decided): **not a worker** — `startsWorker` is false for a start with
  `topic`, `isWorker`, `mayPark`'s worker test and `backgroundable` exclude tied sessions; so it is
  not counted by the cap, not hidden by a task's close, kept in an ordinary tab.
- `park_session` accepts a topic session at any time (it has no task to wait on); `resume_session`
  as for any parked session.
- **Its team block** gains one line: "You were started for topic N (‹title›); the orchestrator parks
  you when it is settled." (`src/core/team/block.ts`; §6 allows this line.)
- **When its topic closes** the tie stays until the session leaves: it is still a topic session, not
  a worker, and still nudged (it has nothing left to do). `topic_close` on a topic with a running
  tied session adds to its reply: "‹name› was started for this topic and still runs: park it, or
  tell it to renew."
- **Near expiry** (needs block 7): when a topic session is nudged, the orchestrator is posted too,
  directly through `wakeSession`, only if it is idle and its own cache is warm with at least
  `NUDGE_MIN_LEFT_S` left (B1):
  > `Topic session: ‹name› (topic N: ‹title›, open|closed) has 212K tokens and its cache expires at about 15:05: close the topic or park the session, unless it is still needed.`
  Otherwise — orchestrator cold, unknown, working or blocked, or the post undelivered — an inbox
  line under `topic-session:‹name›` without the time: "‹name› (topic N) was idle with 212K tokens:
  close the topic or park it." It is an own post (quiet: `ownPost` matches `[Menkar] Topic session:`
  too), and its prefix is not `Cache:`, so the transcript scan never takes it for the
  orchestrator's own nudge; it does not set the orchestrator's
  mark. A wake, not only an inbox line, is D15.
- The sidebar's mark is D9's (decided, option (a)): "Topic N · ‹title›" under the name, where a
  worker's task shows, with no pin mark.

### 3.5 Part 5 — the maintainer pass

A fifth skill, `plugin/skills/maintain/SKILL.md`, loaded as `menkar:maintain`, generic (no ccai
name, no project's name: `tests/core/plugin.test.ts` refuses them). A fresh session, started for one
skill and holding that skill's maintainer mark (D21: how it gets it):

1. reads the skill whole, its admission criterion first, and its **lessons** (D13, decided: a
   folder `lessons/` beside `SKILL.md`, one file per lesson, `<YYYY-MM-DD>-<session>.md`, so two
   sessions never write one file);
2. for each lesson: admit it into the skill (it passes the criterion), propose it as documentation
   for the repository (a project fact, as `distill` step 2 says), send it to memory (a preference of
   the human), or drop it with a one-line reason;
3. rewrites the skill as `distill` step 3 does (60–120 lines, delete what the docs say better);
4. deletes the lesson files it handled, leaving any it could not decide with its question added;
5. reports by name: lines added, changed, removed; docs proposed; lessons left and why. It does not
   commit and does not renew unless told.

It points to `distill` and `specialize` for the shared rules instead of repeating them.
**Its callers** (D13's second half, D21): the worker skill gains one line ("a skill you load read only
that has a `lessons/` folder: write your lesson there as a file of its own, not in your report");
`distill` one line (a session leaving a skill without a living maintainer writes lessons there); the
orchestrator skill one line (when a skill's `lessons/` has items and no task touches it, raise a
topic proposing a maintainer pass; on the human's answer, start the session as D21 says).

### 3.6 Part 6 — the maximum context wanted

**A setting `context_max`** (tokens; 0 = none, the default), **global**: one value in Settings for
every project (1.248). The ring's thresholds stay at 60/80 by default (1.248: the 24/32 stopgap is
not taken). One Node-free function,
`againstMax(reading, max)` in `src/core/context/levels.ts`, returns the reading every consumer of a
percentage uses — the ring, the tab's `fullest`, the tooltip, the snapshot — and an `over` flag. It
runs in main for the snapshot and in the window for the ring, both from the same settings; a change
of `context_max` republishes every snapshot and redraws the rings, as a change of the ring's
thresholds already redraws them.

- **No maximum, a maximum at or above the window, or a reading with no `tokens`:** the reading is
  returned **unchanged** and `over` is false — the percentage stays the agent's own (1.228), so
  nothing moves for a user who never sets it, including an unclamped estimate past 100.
- **A maximum below the window:** `percentage = round(100 × (tokens − baseline) / (context_max −
  baseline))`, not clamped; `over = tokens > context_max`. `baseline` keeps Codex counting as its
  own footer does; it is 0 for the others.
- **The ring:** fills against the effective window; `ring_warn`/`ring_full` are percentages of it
  (1.22 amended: "of what the ring fills against"); with `over` the arc stays full with a distinct
  look, a fourth level `over` that **only the flag sets**, never a percentage past 100 (D11 chooses
  the look from screenshots).
- **`list_sessions`' `context`** is the same effective percentage, **not clamped** (D12): 120 means
  20% past the maximum. The team block's sentence ("when your context … passes 80%, tell it by
  name") follows the maximum with no change to its words, as 1.22's "one definition" wants.
- **What 1.228 becomes:** "The context percentage follows Claude Code's — against the auto-compact
  window — unless the human set a maximum context below it; then it counts against that maximum,
  and may pass 100 while the model allows more." The tooltip names both: "62% of 400K (your maximum)
  · the model compacts at 1M" (exact words in the catalogs; the screenshots show them).
- **Menkar's statusline bar** (`src/core/context/statusline.ts`, Menkar's own program: name ·
  percent · cost) **counts against the maximum as the ring does** (D20 (b), decided 1.248). It reads
  Menkar's own settings — `settings.context_max` from `<config>/state.json`, through `appDirs()`,
  which it already imports — at each run, and never a new key for Claude Code. With `0 < max <
  context_window_size` and `total_input_tokens` known, the bar's percent is
  `round(100 × total_input_tokens / max)`, not clamped; otherwise Claude Code's
  `used_percentage` as today. A missing, unreadable or malformed `state.json` gives today's bar:
  the statusline never fails on it. The key's name is held equal to `src/core/settings.ts`'s by a
  parity test (the statusline cannot import `settings.ts`). The session file keeps Claude Code's own
  `percentage`: the reader applies the maximum itself, once.

**Rejected:** a maximum per agent or per model (one value "per session" was asked; a second dimension
waits for a consumer); clamping `list_sessions` at 100 with an `over` field (D12's alternative);
reading "over" from a percentage past 100 (an unclamped estimate would show it with no maximum);
changing Claude's own auto-compact setting (Menkar writes nothing under `~/.claude` for this).

### 3.7 Decision 1.247 — renewing by the ring's colours, and a shorter `list_sessions`

Decided by the human on 2026-12-13 (topic 145, decision 1.247). It answers §8's note on the maximum:
the orchestrator's skill needs no number, only the colours.

**The rule, in the orchestrator's skill** (`plugin/skills/orchestrator/SKILL.md`, "Renewing", which
replaces today's lines 47-50; and "Your own context"):

- Past yellow (`ring_warn`, a percent of the maximum wanted, or of the window when none is set), ask
  the session to renew **at its first natural break**: the end of a step, before parking on CI;
  never mid-run, never in the middle of a paid call. **Except a worker in its task's last step**: it
  finishes and goes with its task (a renew rebuilds about 80K at the write price and pays back only
  after some 13 calls on Opus 5.5, 27 on Fable 5.2).
- Past red (`ring_full`), **as soon as possible**.
- **Never a stop for context alone**: a renew carries the task (its handoff), a stop loses the
  conversation.
- The same holds for the orchestrator itself: past yellow it renews at its own natural break
  (nothing under discussion with the human), past red as soon as possible.
- A consultant renews itself (its team block says so); past red, the skill's existing "raise a topic
  for the human" stays.

**The skill reads colours, not percents.** So that it needs no number, `list_sessions` gives each
session **`context_level`** (the skill carries the one mapping: `warn` is yellow, `full` and `over`
are red; the inbox lines say yellow and red): `"ok"`, `"warn"`, `"full"`, or `"over"` (past the maximum, §3.6),
computed by the one `level()` from the effective percentage and the user's `ring_warn`/`ring_full`
(1.22's one definition), null without a reading. (My design choice: the decision says "the colours";
giving them by name keeps the thresholds out of the skill's text, and a change of them in Settings
reaches the orchestrator at once.) **Computed in main**, in `snapshotOf`, which has the settings,
and carried in the snapshot as `SnapshotSession.contextLevel`; the MCP server reads no settings and
only copies it. Because it depends on settings, a change of `ring_warn`, `ring_full` or
`context_max` republishes the snapshots (the same republish §3.6 adds). `"over"` exists only from
block 3. **An estimate** (a session that never reported, estimated over `DEFAULT_WINDOW`, unclamped)
gives its level in `list_sessions` like any reading, but raises no crossing line (below): on a 1M
model it can read red at 160K.

**An inbox line at each crossing** (main, beside the readings): for every session **with a pane**
whose parent is a mode-on project's orchestrator with an inbox, and for the orchestrator itself (my
choice: "the same holds for the orchestrator" needs a trigger it will see), from readings whose
source is the statusline (never an estimate), main keeps in memory the highest level already told
since the session was last re-armed. **A stopped, parked or hidden member never crosses**: readings
are followed for every member, running or not, and the human's four mode-on projects have 222, 132,
14 and 2 stopped children of the orchestrator, 48, 64, 4 and 0 of them past yellow under a 400K
maximum (read 2026-12-13, read only); counted, they would overflow the 30-line inbox and push out
the tasks to review that the inbox puts back at start.

- rising to `warn` → `context:‹session›`: "‹name›'s context passed yellow (62%, 248K tokens): ask it
  to renew at its first natural break." For the orchestrator: "Your context passed yellow (…): renew
  at your next natural break.";
- rising to `full` or `over` (from below red) → the same key, replacing the yellow line if unread:
  "‹name›'s context passed red (…): ask it to renew as soon as possible." (`over` is red: the arc is
  full either way);
- **once each per crossing**: not repeated while the level stays; **re-armed** only when the
  session's id changes (a renew, a `/clear`) or its percentage falls `REARM_MARGIN` (10 points)
  below yellow (a compaction) — my choice, so readings moving 59.8 → 60.1 → 59.9 or 79 ↔ 80 between
  the report and Claude Code's own trimming repeat neither line;
- **taken back** (`inboxes.retract`, as `turn:‹child›` already is) when it stops being true: the
  session's id changes (the key `context:‹old id›` would be orphaned; the orchestrator's own line
  would otherwise reach the fresh orchestrator its inbox follows), it stops, is parked, leaves the
  project, or its task closes;
- **never displaces a task to review**: a crossing line is not added while the inbox is full (30
  entries), and is logged instead; the levels stay in `list_sessions`;
- **after a Menkar restart**, the first statusline reading of a running session already past yellow
  counts as a crossing: the inbox is in memory and lost at quit. The orchestrator skill's "After a
  restart it holds only the tasks to review" gains "and the sessions past yellow";
- **when the orchestrator's mark moves**, the inbox is emptied (`Inboxes.moved`) and so is the
  memory of levels told, so the new orchestrator hears of the running sessions already past yellow;
- an orchestrator without an inbox (another agent's) gets no line and no wake: the levels are in
  `list_sessions`;
- the line is not a wake (1.178 kept): it reaches the orchestrator with its next prompt, which for a
  red session may be late; D19's nudge (block 7) and the session's own team line ("passes 80%, tell
  it by name") are the faster roads.

**`list_sessions` gives the context in tokens beside the percent**: `context_tokens`, already in
§3.1 (block 2).

**`list_sessions` returns only running sessions by default** (today 61–76 KB, most of it closed
sessions). **Running is having a pane** (`paneOfSession`: an ordinary tab, the background or the
peek, 1.176) — not `tab: true`, which a saved tab of a project not shown since start has with no
process (1.32). The answer always carries the project's `folders` and a count, `"not_running": N`,
so a reader knows others exist, and is written as compact JSON (no pretty-printing: about a third
less, the designer's). How the other sessions are asked for is **D23** (decided, option (b): `all: true`
adds the stopped sessions that still matter — a role, a parked worker, an open task — as short rows
of name, role, parent, `parked` and folder; `hidden: true` adds the hidden ones too, in full): the
readers moved off the default below are the orchestrator's most frequent ones (its load step runs at
every renew), and 222 of one project's 261 members are hidden workers of closed tasks. Both callers
honour the arguments: the server (`listSessions` in `src/core/control/server.ts`, which today
ignores them) and main's handler (`case 'list_sessions'`, `src/main/workspace.ts:2036`, whose
`listText` takes none today).

**Workers renew before they are parked** (the second review's approach, 5(a); D24, decided): a
worker past the floor is told to renew with its task in the handoff before the orchestrator parks it
on a long wait, since `resume_session` brings the whole context back cold (about 2.40 USD at 300K
against about 0.40 for a fresh start). One line in `workers.md`; it also takes most waiting workers
out of the nudge's case. A way to start a fresh session that takes a cold one's task, name and role
from its last report, with no turn in the old one, is deferred (`docs/NOT_BUILT_YET.md`, trigger:
block 5's split shows rewrites after `resume_session` as a large share).

**Every reader, checked (2026-12-13) for what the default breaks:**

| Reader | What it needs | Change |
|---|---|---|
| `plugin/skills/orchestrator/setting-up.md:14` — "`list_sessions` for the sessions there are", then "show the human every session" | Handed-in sessions may be stopped | `list_sessions { all: true }` |
| `orchestrator/SKILL.md:31-33` — experts and consultants by `role` and `parent` | A stopped expert or consultant still exists | "`all: true` for the ones not running" |
| `orchestrator/SKILL.md:55` — "look with `list_sessions` before you take it as gone" | A session missing from the default is not gone | `all: true` there |
| `orchestrator/SKILL.md:136-137` — after a restart, read `list_sessions`; "it holds only the tasks to review" | Parked workers have no pane; the inbox now also holds crossings | one clause: parked workers are in `task_list` (assignee) and in `all: true`; "and the sessions past yellow" |
| `orchestrator/SKILL.md:50, 81, 88` — red mark, `with_you`, `priority` | Running sessions only | none (line 50 becomes the colours) |
| `plugin/guide/orchestration-mode.md:146, 229` | Describes the answer | one sentence each: running by default, `all` for every session |
| The team block (`src/core/team/block.ts:118, 123`) — "your row in `list_sessions`" | The caller is running, so its row is there | none |
| `last_reply` and its callers | Names a session by name, never through the list | none |
| The tool's description and `inputSchema` (`src/core/control/protocol.ts:90-94`), shaped per caller (`shapes.ts`) | Must offer `all` | `properties: { all: { type: 'boolean' } }`, the description says the default |
| `tests/core/control/server.test.ts:77-90, 242-258`; the tools-list snapshots `tests/core/control/d3/*-tools-list.txt` and `tests/core/r10/mcp-tools-list.json` | The schema changed | refreshed deliberately, as earlier tool changes refreshed R10's snapshot; R10's copies of the skill and guide (`tests/core/r10/plugin/…`) refreshed with them |
| `e2e/session-control.spec.ts:266-268` (LISTS) and `e2e/codex-worker.spec.ts:180-182` | The listed sessions are running | none; the session-control spec gains a stopped session absent by default and present with `all` |
| `tests/core/control/server.test.ts:353-398`, `:432`, `:488` (whole answers with `toEqual`) | The answer's shape changed | updated with `not_running`, compact JSON and the new keys |
| `scripts/agent-probes/opencode/worker.spec.ts:113-122, 168-170` — "Stopped, the worker keeps its context in `list_sessions`" | A stopped row | calls `list_sessions { all: true }`; outside `npm run ci`, so block 2 runs it once by hand or names it for the next release check |
| `docs/agent-versions.md:164`, `docs/context.md:137`, `scripts/agent-probes/opencode/README.md:36` — "a stopped session keeps its figure in `list_sessions`" | Stated of the default | "…in `list_sessions { all: true }`" |
| The orchestrator skill's length | 202 lines, 199 counted by `tests/core/plugin.test.ts:36-41`; one more fails it | block 4 moves "Renewing" and "Your own context" into a reference file `plugin/skills/orchestrator/context.md`, named by `SKILL.md` in one line, and blocks 2, 7 and 9 add their clauses there or in it |

## 4. Decisions the code must hold, and their tests

Each test is written **before** its code, in the block named, with the concrete case; "new" marks a
test file that does not exist yet.

| Decision | Test (file · case → expected) | Block |
|---|---|---|
| The statusline's `prompt_cache` comes first, and never breaks the statusline | `tests/core/context/statusline.test.ts` · stdin `prompt_cache: {ttl:"1h", expires_at: E}` → `cache_ttl 3600`, `cache_expires_at E`; no `prompt_cache` → both null; `ttl:"2h"` → `cache_ttl` null; `expires_at:"x"` → null; each run prints its bar and exits 0 | 1 |
| A fresh report's expiry is used, a stale one is not | `tests/core/context/reading.test.ts` · fresh report with E → `until` E−60; a report older than the last assistant record → the fallback | 1 |
| The fallback infers the life from the last main-chain write, the shorter part governs | same file · write `{5m:0,1h:180000}` at 14:00 → `ttl 3600`, `until` 14:59; `{5m:2000,1h:0}` → 300; both parts → 300; a sidechain record after the main one → ignored; all writes 0 → `cache: null`, `activeAt` set | 1 |
| Skipping sidechains leaves today's estimate as it was | same file · a transcript with no sidechain record → the same `percentage` as before the change | 1 |
| `tokens`, `baseline` and `activeAt` per agent | `tests/core/agents/{opencode,codex}/context.test.ts` · OpenCode: tokens and the last step's time, `baseline` 0, no `cache`; Codex: `baseline` 12000, tokens and time | 1 |
| The longer reads write nothing in the agent's folder | `tests/core/agents/contract/nowrite.test.ts` · extended to `context.read` for each agent | 1 |
| The windows are pushed only on what they draw | `tests/core/context/reading.test.ts` · `sameReading` true for two readings differing only in `activeAt`/`until` | 1 |
| `list_sessions` says warm or cold at answer time | `tests/core/control/files.test.ts` (new) · `cacheUntil` 15:04; answer at 15:03:59 → `"warm until 15:04"`, at 15:04:00 → `"cold"`; until 00:20 asked at 23:50 → `"warm until 00:20"`; `cacheTtl` 1800 → `"30m"` | 2 |
| Old snapshots read as null; both callers pass `now` | same file · a snapshot without the new keys → all null; `listText` answers with the same words as the server for one snapshot and one `now` | 2 |
| A rewrite after idle needs the gap **and** the share | `tests/core/usage/rewrites.test.ts` (new) · p at 10:00 (1h write), r at 11:05, write 290K, read 20K, input 10 → rewrite, gap 3900; r at 10:59:40 → rewrite (slack 30 s); r at 10:50 → not; write 30K, read 270K → not; a session's first request → not; 5m life, r 6 min later with a whole write → rewrite | 5 |
| Its cost uses the 1h and 5m prices and the request's key, by day | same file · write 290K, 1h 290K on `claude-opus-5-5` → 290K × 8 / 1e6; a Haiku 5.5 long request priced at its long row; a rewrite at 00:10 after a 23:00 turn counts on the new day | 5 |
| Fable 5.2 and Mythos 5.2 are priced | `tests/core/usage/prices.test.ts` (new) · `priceFor('claude-fable-5-2', day)` not null | 5 |
| Migration 7 and its backfill lose nothing | `tests/core/usage/history.test.ts` · a v6 file → v7 with every turn queued; backfill with the cache writes rows; again → same rows; a turn the cache lost leaves the queue, no row; a turn rewritten deletes and rewrites its `idle_rewrites` rows | 5 |
| The export gives every rewrite to agents | `tests/core/usage/export.test.ts` · a fixture history with two rewrites in two sessions on two days → `--rows rewrites` gives two rows with every field of §3.2's table, `day` local across midnight, `cost_usd` 290K × 8 / 1e6 on Opus 5.5; CSV has the same columns; `--project` filters; the `turns` row of a turn with a rewrite has `rewrite_usd` > 0, others 0 | 5 |
| The report and `--json` carry `rewrites` | `tests/core/usage/report-parity.test.ts` · node `rewrites` sums equal across By day and Totals; `tests/core/usage/cli.test.ts` · `--json` has `rewrites` | 5 |
| The cost ratio the plan states | `tests/core/usage/prices.test.ts` · read/write1h = 1/40 and read/write5m = 1/25 for `claude-opus-5-5` and `claude-sonnet-5-5` | 7 |
| Never nudged | `tests/core/orchestration/nudge.test.ts` (new) · one case each, every other condition true: working; blocked; with you; held by a discussing topic per D17; the orchestrator while the human is here per D18; under the floor; floor 0; cold; inside 300 s of `until`; ttl 300 (D2); mode off | 7 |
| Nudged, each eligible profile, in the window | same file · orchestrator (human away), expert, consultant (D4), worker waiting on `ci`, `pr-approval` (review_wait), `topic 3`, a session's name → nudge at until−600 s; at until−299 s → none; worker waiting on `build` → none (D14) | 7 |
| Once per stretch, in memory and after a restart | same file · a mark → none; a failed post sets the mark; a turn end with a human opener clears it; a team update's turn end does not. `tests/core/control/lastreply.test.ts` · the backward scan: last turns opened by a team update then `[Menkar] Cache:` → nudged; by a human prompt after them → not; past 8 MiB → not | 7 |
| A clock jump past the window nudges nothing | `nudge.test.ts` · now jumps from until−900 s to until+30 s → none | 7 |
| A nudge's turn is Menkar's own | `lastreply.test.ts` · after a nudge answered "stay", `lastReply` → the report before it; `tests/core/control/events.test.ts` · `route` with `onlyOwnPosts` → `none`; `tests/core/agentstate/shown.test.ts` · a turn end with only own openers and the posted flag → `idle`, no notice | 7 |
| The re-check before posting | `tests/main/` (the nudge tick's unit, with `wakeSession` faked) · state turns `working` between the pure check and the post → no post, no mark | 7 |
| The away post | the presence test of `src/core/presence.ts` or the tick's unit · away, orchestrator warm at 212K with 40 minutes left → one direct post starting `Cache:`, no inbox `presence` line; with 4 minutes left → inbox line; cold at 212K → inbox line, no post; warm at 90K → inbox line; working → posted at its turn end while still away, inbox line if back first; `human_away` warm at 212K → reply carries the sentence, mark set, and still set after the end of the turn that called it | 7 |
| The topic-session post is not the orchestrator's nudge | `lastreply.test.ts` · an opener `[Menkar] Topic session: …` is not taken for the stretch's nudge by the scan | 7 |
| The self-check logs a nudge that arrived cold | the tick's unit · a nudged turn whose first request is a rewrite by §3.2's rule → one warning with the session and tokens; a read → none | 7 |
| The snapshot follows the new fields | the reading tracker's unit · `tokens` 212,100 → 212,400 (same thousand) → no republish; → 213,600 (another thousand) → one; `until` changing → one | 1 |
| The worker's and maintainer's variants of the line | `nudge.test.ts` · per D19's answer, the text for a child and for a maintainer | 7 |
| A topic session is tied, followed, not a worker | `tests/core/orchestration/workers.test.ts` and the tool's test · `{topic:4}` → mark; with `task` or `loose` → refused; closed topic → refused; renew, `/clear` and resume re-key it; leaving the project drops it; `startsWorker`, `isWorker`, `backgroundable` false; cap ignores it; `park_session` accepts it with no task | 8 |
| Its `list_sessions` field and team line | `files.test.ts` · `topic` 4; `tests/core/team/block.test.ts` · the topic line | 8 |
| `topic_close` reminds of a running tied session | the topics tool's test · closing topic 4 with its session running → reply carries the sentence | 8 |
| The orchestrator's post at a topic session's nudge | `nudge.test.ts` or the tick's unit · orchestrator idle and warm → a direct post; cold → inbox line without time; the post does not set the orchestrator's mark | 8 |
| The maintain skill obeys the texts' rules and ships | `tests/core/plugin.test.ts` (five skills); `tests/scripts/check-package.test.ts` and the file lists · `maintain/SKILL.md` required | 9 |
| No maximum leaves the percentage untouched | `tests/core/context/levels.test.ts` · `context_max` 0, reading 41% of 800K → identical, `over` false; max 1M ≥ window 800K → identical; an estimate at 130% with no maximum → identical, `over` false | 3 |
| Under a maximum, the percentage is of it and passes 100 | same file · tokens 300K, window 800K, max 400K → 75, not over; 480K → 120, over; Codex tokens 212K, baseline 12K, max 412K → 50 | 3 |
| `list_sessions` and the ring read one percentage | `files.test.ts` · `context` 120 for that case; `tests/core/ring.test.ts` · fraction 1 against the maximum | 3 |
| Menkar's bar counts against the maximum | `tests/core/context/statusline.test.ts` · `state.json` with `context_max` 400000, stdin `total_input_tokens` 248000, window 1M, `used_percentage` 25 → bar shows `62%`; 480000 → `120%`; max 0, max ≥ window, no `state.json`, malformed `state.json` → `25%` and exit 0; the session file's `percentage` stays 25; the key's name equals `settings.ts`'s | 3 |
| The look past the maximum | `tests/core/ring.test.ts` · the `over` flag → bright red with a filled centre (D11 (a)); a reading at 130% without the flag → today's red | 10 |
| Nothing reads a percentage raw | `tests/core/context/against-max.test.ts` (new) · parses `src/` with the TypeScript compiler API: `.percentage` of a `Reading` is read only inside `levels.ts`, `reading.ts` and the agents' readers | 3 |
| `list_sessions` gives running sessions by default | `tests/core/control/files.test.ts` · a snapshot with 3 sessions with a pane and 5 without (one of them with a saved tab and no pane) → 3 rows and `not_running` 5; the other levels per D23 · `server.test.ts` · the server passes the arguments through; a main-handler test · `listText` honours them too | 2 |
| `context_tokens` and `last_active` given | `files.test.ts` · `contextTokens` 212000, `activeAt` 14:05 → `212000`, `"2026-12-13 14:05"` | 2 |
| `context_level` names the colour, computed in main | `snapshotOf`'s unit · 62% with 60/80 → `"warn"`; 80 → `"full"`; no reading → null; thresholds 70/90 → 62% reads `"ok"` and the snapshot is republished; `files.test.ts` · the answer copies it | 2 |
| `"over"` from the flag | the same unit · the `over` flag → `"over"` | 3 |
| One inbox line per crossing, only for running sessions | `tests/core/orchestration/context-crossings.test.ts` (new, pure) · ok→warn → one yellow line; warn→warn → none; warn→full → red line on the same key; full→over → none; 59.8→60.1→59.9→60.2 → one line; 79↔80 after red → none; a fall to 49 then 61 → a yellow line again; a new id at 30 then 61 → a line; first statusline reading after start at warn → a line; an estimate at red → none; a stopped child past red → none; 64 stopped children past red at a restart → none; a child of a session that is not the orchestrator → none; an orchestrator without an inbox → none; the orchestrator itself → its own wording | 4 |
| Crossing lines are taken back and never displace reviews | main's unit with `Inboxes` · a renew retracts `context:‹old id›`; stop, park, leave, task close retract; the orchestrator's own line is gone after its renew; an inbox at 30 entries with review lines → no crossing added, the reviews kept; the mark moving empties the memory | 4 |
| The skill's rule is written | `tests/core/plugin.test.ts` · `orchestrator/context.md` names the colours' mapping, "never a stop for context alone", the last-step exception, and no percent figure; `SKILL.md` names `context.md` and stays under 200 lines | 4 |
| Workers renew before parking | `plugin.test.ts` · `workers.md` carries the line (D24) | 4 |
| The settings are whole numbers of tokens, 0 or in range | `tests/core/preferences.test.ts` · `context_max`: 0 → 0, 400000 → 400000, 50000 → null (D10's range), "x" → null; `nudge_floor`: 0 → 0 (off), 150000 → 150000, 49999 → null, 2000001 → null | 3, 7 |

## 5. Out of scope

- A cache reading, rewrites or nudges for agents other than Claude Code (deferred with the trigger
  "an agent's transcript or database records its cache writes with a life").
- Keep-alive turns that refresh a cache without asking for a decision (deferred; trigger: the Usage
  line shows rewrites after "stay" stretches costing more than a keep-alive would have).
- Rewrites caused by a model switch or a `/compact` with no idle gap.
- Nudging with the mode off; nudging a session without a pane.
- Changing Claude Code's TTL or auto-compact setting.
- Stopping or renewing a session on its behalf: Menkar only asks.
- Seeing what the human has typed but not sent in a pane (D18 avoids the case instead).

## 6. Do not touch

- Anything under `~/.claude` (read only; the cache facts come from the statusline's stdin and the
  transcripts).
- The statusline's existing keys and its other writes: block 1 only adds `cache_ttl` and
  `cache_expires_at`; block 3 changes only the bar's percent under a maximum (D20), and the session
  file keeps Claude Code's own `percentage`.
- The wake batcher, `sendWake` and the inbox's kinds: the nudge, the away post and the
  topic-session post go beside them, directly through `wakeSession`; block 7 only replaces the away
  inbox line when the away post goes.
- The history's existing tables and migrations 1–6; the cache's layout (block 5 adds a query, not a
  column).
- `ring_warn`/`ring_full`'s validation and their pair rule.
- The team block's existing lines, except what D19 changes and block 8's topic line.
- The plugin skills and the guide, except: the new `maintain`; the lines §3.5 adds to `worker`,
  `distill` and `orchestrator`; the lines D19 changes; 1.247's lines (§3.7: the orchestrator skill's
  renewing rules and its `list_sessions` readers, `setting-up.md`, the guide's two sentences).
- Before block 3, `context_level` never says `"over"` (there is no maximum yet); block 3 adds it.

## 7. Execution blocks

Each block ends with `npm run ci`, reported with its output. Blocks that change a screen also run
`npm run ui-check`, name the `e2e/*.spec.ts` they extend, and save their screenshots in
`$MENKAR_FILES` with the session's name first. **No block runs the release rehearsal or a container
install.**

### Block 1 — the reading carries tokens, baseline, last activity and cache (after D1)

- [x] Tests first (§4, block 1 rows), seen failing.
- [x] `Reading` gains `tokens?`, `baseline?`, `activeAt?`, `cache?: { until, ttl }`.
- [x] The statusline writes `cache_ttl` and `cache_expires_at`; `SESSION_KEYS`, `CONTEXT_READ_KEYS`
      and their parity test.
- [x] Claude's reader: skip sidechain records, read `cache_creation`'s parts, take the report's
      expiry when fresh, else the fallback.
- [x] OpenCode's database read gains the last step's time; OpenCode and Codex fill `tokens`,
      `baseline`, `activeAt`.
- [x] `sameReading` unchanged; main republishes snapshots when `tokens` (to the thousand),
      `activeAt` or `until` change.
- [x] `docs/context.md`, "The reading"; `docs/agent-versions.md`: the dependence on `prompt_cache`
      and `cache_creation`, and the probe `scripts/agent-probes/claude/cache-ttl.mjs` that checks it.
- Verify: `npm run ci`.

### Block 2 — `list_sessions` gives context tokens, last activity, cache

- [x] Tests first (§4, block 2 rows).
- [x] `SnapshotSession` gains optional `contextTokens`, `activeAt`, `cacheUntil`, `cacheTtl`,
      `contextLevel`, `running`; `snapshotOf` fills them (the level from `level()` and the settings).
- [x] `sessionsAnswer(snapshot, now, args)`; the server and main's handler (`listText`) pass the
      clock's `now` and the call's arguments; sessions with a pane only by default, `not_running`,
      compact JSON, `all: true` and `hidden: true` as D23 decided; the tool's `inputSchema` and description; the
      tools-list snapshots (`d3`, R10) and `server.test.ts`'s whole answers refreshed (1.247).
- [x] A change of `ring_warn`/`ring_full` republishes the snapshots (1.247).
- [x] The OpenCode worker probe and the three sentences of §3.7's table.
- [x] The readers of §3.7's table: `setting-up.md`, the orchestrator skill's lines 31-33, 55, 137,
      the guide's two sentences (their R10 copies refreshed); `e2e/session-control.spec.ts` gains a
      stopped session.
- [x] `docs/session-control.md`, `list_sessions`; `plugin/guide/orchestration-mode.md`'s
      `list_sessions` paragraph.
- Verify: `npm run ci`; one `list_sessions` call from a session of a throwaway project under
  `npm run ui-check`'s app, its answer pasted in the report.

### Block 3 — the maximum context, without its look (after D10, D12, D20; 1.248)

Third, before the colours (D22 (b)): with a maximum set, block 4's yellow and red mean what 1.247
says.

- [x] Tests first (§4, block 3 rows).
- [x] Setting `context_max` (global, for every project, 1.248); its row as D10 decided.
- [x] `againstMax` and the `over` flag and level in `levels.ts`; every consumer of a percentage
      goes through it (the source-reading test holds it); the ring fills against the maximum with
      today's three looks (`over` draws as red until block 10).
- [x] `snapshotOf` uses it for `context` and `contextLevel`; a change of `context_max` republishes
      the snapshots.
- [x] Menkar's statusline bar counts against the maximum (D20 (b), §3.6).
- [x] `plans/00-STATUS.md`: 1.22 and 1.228 amended as §3.6 words them, old text to history;
      `docs/context.md` "The levels" and "The window…".
- Verify: `npm run ci`, `npm run ui-check` with `e2e/preferences-rows.spec.ts` (the row) extended;
  screenshots of the row and the tooltip, both languages.

### Block 4 — renewing by the ring's colours (1.247; after blocks 2 and 3)

Fourth, right after the maximum (D22 (b)): it needs `context_level` and, for its colours to mean
what 1.247 says, block 3. Block 7's D19 clause is added later to the lines this block writes.

- [x] Tests first (§4, block 4 rows).
- [x] `src/core/orchestration/context-crossings.ts` (pure): the highest level told per session, the
      re-arm (new id, or `REARM_MARGIN` below yellow), statusline readings only, the lines' texts
      (English, for an agent).
- [x] Main: on each statusline reading change of a running session of a mode-on project whose
      parent is its orchestrator, or of the orchestrator, the crossing goes to the inbox under
      `context:‹session›` while the inbox has room; retracted on a new id, a stop, parking, leaving
      or the task closing; the memory starts empty at each start and when the mark moves.
- [x] `plugin/skills/orchestrator/context.md` (new, named from `SKILL.md`): "Renewing" and "Your own
      context" as §3.7 says, with the colours' mapping and the last-step exception; the restart
      line; `workers.md`'s renew-before-parking line (D24); their R10 copies refreshed.
- [x] `docs/orchestration.md` (the inbox's keys gain `context:‹session›`), `docs/session-control.md`
      (the inbox's keys), `plans/00-STATUS.md` 1.247's row points to the docs.
- Verify: `npm run ci`.

### Block 5 — rewrites after idle, measured and stored

- [x] Tests first (§4, block 5 rows).
- [x] `prices.ts`: `claude-fable-5-2` and `claude-mythos-5-2` from `SOURCE`, with the day copied.
- [x] `src/core/usage/rewrites.ts`: the definition; `REWRITE_SHARE`, `GAP_SLACK_S`.
- [x] `UsageCache.idleRewrites(sessionId, uuid)`; `TurnSource.idleRewrites?`; Claude's source wires
      it.
- [x] `MIGRATIONS[6]` (`idle_rewrites`, `rewrite_backfill`), `HISTORY_VERSION` 7, the delete list,
      the pass writing rows with each turn it copies, the backfill beside `backfillAgents`.
- [x] Report nodes' `rewrites`; `menkar usage --json`; `menkar usage export --rows rewrites` and the
      `turns` rows' `rewrite_usd` (§3.2's table); the text report unchanged; `docs/usage.md`'s
      export section gains the rows.
- [x] Print once, from the human's history, read only: the rewrites after idle split by profile
      (orchestrator, expert, consultant, worker, other), by "first request after Menkar started" and
      by "after `resume_session`", and both break-evens of §3.3 with the measured `c0`; the figures go
      in the report for D22 and D25.
- [x] Measure `c0` (§3.2) on the human's history, read only, and write it in `docs/usage.md` with
      the floor's reasoning.
- [x] `docs/usage.md`: "Rewrites after idle".
- Verify: `npm run ci`; `menkar usage --json` on a fixture history with one idle gap shows
  `rewrites`.

### Block 6 — the Usage window shows them (after D3)

- [x] As D3 decided, option (b): under Totals, one line with the period's rewrites after idle
      (cost, count, tokens), in the table's scope; each row's cost cell's tooltip gains that row's
      rewrites ("of it, rewrites after idle ~$5.30 (3)"), from the nodes' `rewrites`.
- [x] Strings through `t()`, English and Spanish.
- [x] Extend `e2e/usage-window.spec.ts` for the line and the tooltip.
- [x] If `usage-spend` changed: `npm run captures`, open each changed image,
      `npm run captures:reviewed`.
- Verify: `npm run ci`, `npm run ui-check`; screenshots: Totals with the line and a tooltip, in
  English and Spanish.

### Block 7 — the cache-expiry nudge (after D2, D4–D7, D14, D16–D19)

- [x] Before code: `claude-cli` measures on the validated version how a peer message is delivered
      mid-turn and at a card; the answer goes in `docs/session-control.md`. D16's real-login
      measurement is done (decided, 1.246).
- [x] Tests first (§4, block 7 rows), including the prices ratio.
- [x] Setting `nudge_floor` (default 150000, 0 off, 50000–2000000; `PREFERENCE_KEYS`,
      `validSetting`), its row as D7 decided (the human's words, §8).
- [x] `src/core/orchestration/nudge.ts`: `dueNudges(input, now)`, the constants, `CACHE_MARKER`,
      the texts (English constants) per D19.
- [x] `ownPost` in `lastreply.ts`; `onlyOwnPosts` in the agents' `catalog.turnEnd`; `route` and
      `wakesParent`; the quiet turn end (idle, no notice).
- [x] The backward scan for a session's stretch in Claude's catalog.
- [x] Main: the 30 s tick over every mode-on project's sessions with a pane, the in-memory marks,
      the re-check, the direct post, the self-check after a nudged turn.
- [x] The away post and `human_away`'s reply; `docs/orchestration.md`, "The human's presence".
- [x] D19's lines in the team block and the skills.
- [x] The floor is readable by the orchestrator (e.g. `nudge_floor` in `list_sessions`' header, or
      the line names where it is read), and `workers.md`'s D24 line ("a worker past the floor")
      points to it (`set`, 2026-12-13, task 329).
- [x] Decision 1.250: `workers.md` (beside D24's line) and `context.md` gain the rule "when a child
      reports a long wait (`pr-approval`, `pr-merge`, a topic) past the floor, decide then: renew it
      with its task in the handoff, or leave it; the cache nudge is only the safety net"; their R10
      copies and the plugin texts' test.
- [x] `plans/00-STATUS.md`: 1.178/1.186 amended (the nudge and the away post; block 8 adds the
      topic-session post), old text to history.
- [x] `docs/orchestration.md`, "The cache-expiry nudge"; `docs/session-control.md`, the post;
      `plugin/guide/orchestration-mode.md`.
- [x] `docs/NOT_BUILT_YET.md`: keep-alive turns; nudging short caches (D2). *(The two entries' text is in `prompts/reports/menkar-t335-plan50-b7.md`; added by task 378, 2026-12-22.)*
- Verify: `npm run ci`; `npm run ui-check` with `e2e/preferences-rows.spec.ts` extended for the
  floor's row (screenshot), and `e2e/orchestration.spec.ts` extended: a stand-in Claude session
  whose statusline session file the test writes with `cache_expires_at` = the real now + 9 minutes
  gets one post starting `[Menkar] Cache:`, and the next tick none.

### Block 8 — topic sessions (after D8, D9, D15)

- [x] Tests first (§4, block 8 rows).
- [x] `start_session { topic }` in `tools.json` and its handler, with the two refusals; the mark
      `topic_sessions` in `projects.json` and its follow; `list_sessions`' `topic`.
- [x] `startsWorker`, `isWorker`, `mayPark` and `backgroundable` exclude tied sessions (D8);
      `park_session` accepts them.
- [x] The team block's topic line; `topic_close`'s reply sentence.
- [x] The sidebar mark as D9 decided ("Topic N · ‹title›" under the name, where a task shows); strings through `t()`.
- [x] If block 7 is in: the topic session in the nudge's eligibility, and the orchestrator's post.
- [x] `docs/session-control.md`, `docs/orchestration.md` and `plugin/guide/orchestration-mode.md`
      ("Four profiles" gains the topic session), `docs/projects.md`.
- [x] If a team capture changes: recapture and sign off. *(None changed: the captures' seed has no topic session.)*
- Verify: `npm run ci`, `npm run ui-check` with `e2e/work-view.spec.ts` (the team's rows) extended
  for a topic session's row, and its screenshot.

### Block 9 — the maintainer-pass skill (after D13, D21)

- [x] `plugin/skills/maintain/SKILL.md` (§3.5), under 200 lines, with its admission criterion line.
- [x] The lines in `worker`, `distill` and `orchestrator` (§3.5).
- [x] `package:check`'s list and `tests/data/package/*` file lists gain the skill;
      `docs/session-control.md`, "The skills plugin": five skills; the guide's skills list.
- Verify: `npm run ci` (the plugin texts' test covers it).

### Block 10 — the ring's look past the maximum (after D11)

- [x] Tests first (§4, block 10 rows).
- [x] `ringOf` draws `over` as D11 decided: steady bright red with a filled centre.
- [x] Recapture any capture whose ring changed (the seed sets no maximum, so none should).
- Verify: `npm run ci`, `npm run ui-check` with `e2e/look.spec.ts` (the ring's looks) extended;
  screenshots of the four ring looks side by side, dark and light.

## 8. Decisions for the human

Each with options and one recommendation. **Note — answered by decision 1.247 (2026-12-13): the skill needs no number, only the colours**
(§3.7; `list_sessions` gives them as `context_level`). The analysis that led there: **does the
orchestrator's skill need to know the maximum context wanted?** What the texts say today: the team block gives each session its rule in
`list_sessions`' percent ("passes 80%, tell it by name" for a child; "past 60%" for a consultant,
`src/core/team/block.ts:112-124`), and the orchestrator's skill says of consultants "past the red
mark in `list_sessions`, raise a topic" (`plugin/skills/orchestrator/SKILL.md:47-50`); neither names
a token count or a window.

- **With D12 as decided (the percent is against the maximum, not clamped):** the rules above follow
  the maximum with no change to their words; the skill and the team block need nothing. What the
  skill could gain, optionally: that a percent past 100 means past the maximum while the model still
  allows more, so such a session is the first to renew; `context_tokens` already gives the size.
  Without that line, a reader may take 120 for an error.
- **If the percent stayed against the model's window** (D12 (b), or no maximum set): the "80%"
  rules would fire only near the model's limit, far above the maximum. Then the team block would need
  the maximum in tokens in its renew sentence ("when your context passes 400K tokens, or 80%…"),
  which makes the maximum a team fact (a change of it restarts the panes' settle, as the thresholds
  do, `teamFactsMayChange`), and the skill's "red mark" line would need the same token figure.
  When no maximum is set, both cases are today's texts.

**Screenshots the human needs** are listed at the end.

**Part 1**

- **D1 — Where the per-session cache facts live.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** (a) Derived from the transcript's tail only,
  held in main's memory and published in the snapshot. (b) Saved per session in `state.json`. (c)
  Menkar's statusline writes Claude Code's own `prompt_cache.ttl` and `expires_at` into its session
  file (`<cache>/sessions/<id>.json`, already Menkar's), the transcript's tail as the fallback, held
  in memory and published in the snapshot. **Recommended: (c)** — Claude Code reports the life and
  the expiry itself (F4, measured on 2.1.346), the file is Menkar's own and already read, and a
  restart reads it again; (b) adds state that can disagree with both sources.

**Part 2**

- **D3 — Where "Rewrites after idle" shows in the Usage window.** **Decided 2026-12-13 (the human, topic 146, decision 1.248): option (b) in the window, and the full detail for agents through `menkar usage export --rows rewrites` (§3.2).** The options as asked: (a) A fourth metric, "Rewrites",
  beside Exec, Tokens and Cost in Spend: By day shows its cost per day, Totals per project and
  session. (b) A line under Totals with the period's figure, and the per-session figure in each
  row's cost tooltip. (c) A section of its own in the left bar. **Recommended: (a)** — per day and
  per session, as asked, with a control that already exists.
  **Completed 2026-12-13 (the human, asked by `menkar-t333` through `set`):** the line uses the
  footer's dim style (not the mock's red), and a period with no rewrite after idle shows no line.

**Part 3**

- **D2 — Short caches (5 minutes).** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** (a) Not nudged (`list_sessions` still says warm or cold). (b)
  Nudged at half their life. **Recommended: (a)** — a 5-minute life would nudge after every short
  pause; the human's plan writes 1 hour (66.4M of 68.2M cache-write tokens in 3 days).
- **D4 — Consultants.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** "Standing experts and operators" is read as experts. Are consultants
  (loose, labelled) nudged too? **Recommended: yes** — they idle longest and hold large contexts;
  their renew is theirs to decide (the team block says so). Under D18 (a) only while the human is
  away.
  Consultants stay in Menkar until ccai's option-C trial (consultants replaced by skills loaded per
  task) says otherwise (the human, 2026-12-13, 1.246).
- **D5 — A worker renewing on the nudge.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** Its team block says "your parent decides when you renew".
  (a) The nudge line itself allows it, with a handoff that carries its task (tasks follow a renew).
  (b) The nudge goes to the orchestrator instead, which decides. **Recommended: (a)** — (b) costs
  the orchestrator a turn per worker, and parking does not save the rewrite: resuming a parked
  session rewrites its whole context. Note the cost line: a worker waiting on `pr-merge` is often
  never reused (its task closes and stops it), and then a renew is pure cost; D14 is where to weigh
  that.
  **Kept, with the orchestrator deciding first (the human, 2026-12-13, topic 148, decision 1.250).**
  When a child reports a long wait (`pr-approval`, `pr-merge`, a topic) past the floor, the
  orchestrator decides then, while it reads that report: renew it with its task in the handoff, or
  leave it. D5 (a)'s direct nudge stays as the safety net when the child is still idle near expiry.
  Not taken: Menkar posting the child's nudge to the orchestrator (option A of topic 148; reviewed in
  `prompts/reports/review-50-topic148.md`): it needed a fallback for an orchestrator cold, busy, at a
  card or not running, an earlier lead, a deadline and one post per tick — more than the rule above
  and the existing nudge together. `pr-merge` stays among D14's waits: a worker is kept to fix a
  review, and a renewed one can, its task following it.
- **D6 — The away post as the stretch's nudge.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** (a) It counts: no 10-minute nudge follows it in
  the same stretch. (b) It does not: the 10-minute nudge can still come once. **Recommended: (a)**
  — two asks in one stretch is what "once per stretch" rules out; a "stay" to the first is the
  answer to both.
- **D7 — The floor's row, range and off.** **Decided 2026-12-13 (the human, from the screenshots): option (a), with the human's own words.** The row, under the ring group: **"Warn idle sessions before their cache expires, from (K tokens)"** / **"Avisar a las sesiones inactivas antes de que venza su caché, a partir de (K tokens)"**; its help line: **"With less context it is let go cold: starting again costs little. 0: never warns."** / **"Con menos contexto, se la deja enfriar: volver a empezar cuesta poco. 0: nunca avisa."** The range (50 to 2,000, 0 for never) is the designer's (§3). The options as asked: (a) In Settings' Context section, under the ring group:
  "Ask idle sessions to renew from (K tokens)", a number field, 150 by default, 50 to 2,000
  accepted, 0 for never. (b) In the project's orchestration settings dialog, per project.
  **Recommended: (a)** — 1.245 says "a setting in Preferences"; 0 is the off switch the nudge needs.
- **D14 — Waits that qualify.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** The human listed `ci`, `pr-approval`, `pr-merge`, a topic, a
  session. (a) Exactly those. (b) Also `build` and `release`. (c) Without `pr-merge`, which usually
  ends with the task closing and the worker stopped, so a renew there is pure cost (§3.3).
  **Recommended: (a)** — as decided; (c) if the human weighs the break-even.
- **D16 — Measure a real cache before building the nudge.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** Whether a real cache is still warm a few
  minutes before `expires_at`, and the subscription's 1h default, are not measured (a stand-in
  cannot). (a) Before block 7, `claude-cli` runs its probe once with the human's login in a throwaway
  home, the human approving the credential copy. (b) Build block 7 and rely on its self-check
  (a nudge that arrived cold is logged). **Recommended: (a)** — one misfire costs 40 nudges' reads;
  the self-check stays either way.
- **D17 — What a discussing topic holds back.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** 1.245: "never to a session … in a topic being
  discussed". Taken literally, a topic session (whose topic is discussing for its whole life) is
  never nudged and the orchestrator never told, and one project's orchestrator has had a topic
  discussing since 2026-12-11. (a) Discussing holds the nudge only while the human is here, and only
  for that topic's own sessions (its `from`, its tied session, its task's assignee) and the
  orchestrator. (b) Literally: any discussing topic holds its own sessions, and the orchestrator
  while any topic is discussing. (c) Only "with you" holds a session; discussing holds nothing.
  **Recommended: (a)** — a discussion is the human talking with those sessions now; once the human
  is away, it waits like anything else.
- **D18 — Sessions the human types into.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** A renew hangs the session up as closing a tab does: a
  half-written prompt in the orchestrator or a consultant would be lost (the harm the rule on
  half-written messages guards, by another road). Menkar cannot see unsent input. (a) The
  orchestrator and consultants are nudged only while the human is away. (b) Nudged anyway; the line
  asks them not to renew if the human is mid-message (they cannot see it either). (c) Nudged anyway.
  **Recommended: (a)** — the away moment is also when the human said renewing is cheap.
- **D19 — The line's words, and the instructions that change with it.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** Today children are told
  "your parent decides when you renew", the orchestrator's skill says sessions renew "when you tell
  them … after distilling", the worker's "a worker renews when told to", and a skill's maintainer
  "run distill, then renew". (a) The line varies by profile — a maintainer: "run distill, then renew
  with a handoff"; a child: "…renew now with a handoff that carries your task; your parent agreed to
  this" — and each of those texts gains one clause: "unless Menkar's cache line asks you". (b) One
  line for all, the texts unchanged (the sessions resolve the conflict themselves). **Recommended:
  (a)** — a literal reading of (b) loses a maintainer's lessons; screenshot 5 shows the lines.

**Part 4**

- **D8 — Is a topic session a worker?** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** (a) No: not capped, not hidden on a task's close, an
  ordinary tab, parkable at any time. (b) Yes, as any child without a label. **Recommended: (a)** —
  the cap is about parallel work, a topic is paced by the human.
- **D9 — Its mark in the sidebar.** **Decided 2026-12-13 (the human, topic 146, decision 1.248): option (a).** **Completed 2026-12-13 (the human): the app's word, Item/Pendiente** ("Item 12 · ‹title›", es "Pendiente 12 · ‹título›"). (a) The line under its name, where a worker's task shows:
  "Topic 12 · ‹title›". (b) A "#12" badge after its name. (c) None beyond `list_sessions`.
  **Recommended: (a)** — the same place as 1.116's task line.
- **D15 — The orchestrator told at a topic session's expiry.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** (a) A direct post when the
  orchestrator is idle and warm, an inbox line otherwise. (b) Always an inbox line. **Recommended:
  (a)** — the inbox is read with the next prompt, often after the expiry; never a post to a cold
  orchestrator.

**Part 5**

- **D13 — The lessons.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** Where: (a) a folder `lessons/` beside the skill's `SKILL.md`, one file per
  lesson; (b) one `LESSONS.md` beside it; (c) a section at the skill's end. Who writes: (i) a worker,
  instead of its report, for a skill it loads read only, and `distill` for a skill left without a
  living maintainer; (ii) only the orchestrator, from reports. **Recommended: (a) with (i)** — (b)
  is one file several workers would append to at once; (c) is loaded by every session that loads the
  skill; (ii) keeps the orchestrator as the bottleneck.
  **Completed 2026-12-13 (the human, decision 1.252):** one route, whether or not the skill has a
  living maintainer (standing experts may disappear as skills are loaded per task): every session
  that learns something for a skill it loads without being its maintainer writes it as a file of
  its own in the skill's `lessons/` (created if missing) and names it in its report; the session
  holding the maintainer mark reads that folder when it distills; with none, the orchestrator
  proposes a maintainer pass (D21 (a)). Whoever handles a lesson judges it as §3.5 step 2 says.
- **D21 — Who starts a maintainer pass, and how it gets the right to edit the skill.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** A skill is
  read only for a session without its maintainer mark, which only the human sets. (a) The
  orchestrator raises a topic when a skill's `lessons/` has items; on the human's yes it starts a
  fresh session with the task, and the human sets the maintainer mark on it ("Configure role…").
  (b) The human starts the pass themselves. (c) Loading `menkar:maintain` for a named skill grants
  the pass by itself. **Recommended: (a)** — the human keeps the grant, the orchestrator does the
  rest; (c) lets any session's word stand for the human's.

**Part 6**

- **D10 — The maximum's row.** **Decided 2026-12-13 (the human, from the screenshots): option (a).** (a) In Settings' Context section, first row: "Maximum context wanted
  (K tokens)", empty for none, 100 to 2,000 accepted. (b) A choice list: None, 200K, 300K, 400K,
  500K, 750K. **Recommended: (a)** — any value; the range is asserted by a test.
- **D11 — The ring past the maximum.** **Decided 2026-12-13 (the human, from the screenshots): option (a), steady bright red with a filled centre.** (a) Steady bright red with a filled centre. (b) A slow pulse
  between red and bright red (steady when the system asks for reduced motion). (c) Magenta.
  **Recommended: (a)** — no motion in a list of many rings; the filled centre reads at 14 px.
- **D12 — `list_sessions`' `context` past the maximum.** **Decided 2026-12-13 (the human, topic 144, decision 1.246): as recommended.** (a) Not clamped: 120 means 20% past it.
  (b) Clamped at 100 with `over: true`. **Recommended: (a)** — one field, and the team block's
  "passes 80%" stays true.
- **D20 — Menkar's statusline bar under a maximum.** **Decided 2026-12-13 (the human, topic 146, decision 1.248): option (b).** The bar in the pane
  is Menkar's own (`src/core/context/statusline.ts`: name · percent · cost), so it counts against
  the maximum as the ring does, reading Menkar's own settings (§3.6), with no new key for Claude
  Code. The options as asked: (a) the bar keeps Claude Code's percentage while the ring shows the
  maximum's; (b) the bar shows the maximum's percentage too.

**Screenshots the human needs** (taken under `xvfb-run`, saved in `$MENKAR_FILES`):

1. D3: Spend with each option mocked (By day and Totals), on seeded data with rewrites.
2. D7 and D10: the Context section with both rows (option a), English and Spanish.
3. D9: the team sidebar with a topic session, options (a) and (b).
4. D11: the four ring looks side by side (ok, warn, full, over in each option), dark and light, and
   the tooltip under a maximum; D20: a pane whose bar and ring differ.
5. D19: the nudge as it shows in a session's terminal (a stand-in session), for each variant — D19
   is decided; this image is for the human to read the words when block 7 is built.

Screenshots 1–4 were taken on 2026-12-13 (task 325, `prompts/reports/menkar-t325-screens.md`).

**From the second review (2026-12-13)**

- **D22 — The blocks' order.** **Decided 2026-12-13 (the human, topic 146, decision 1.248): option (b), and the blocks are reordered to it.**
  The reasoning, from the human's figures: a cost is context size × calls (reads, about 188 USD a
  day) plus size × cold starts (rewrites, 85). Renewing by the colours under a 400K maximum could
  take the average call from 363K to about 200K, with no timer and no post; the nudge reaches part
  of the 85 at best. Measured 2026-12-13: all 505 of Menkar's session files report `window`
  1,000,000, and `input_tokens / percentage` is 1,000,000 ± 1.5% on every recent one (Claude Code
  2.1.346): the auto-compact window 1.228 counts against equals the full 1M there, so 60/80 without
  a maximum mean 600K and 800K. The options as asked: (a) the order as first written (reading,
  `list_sessions`, colours, rewrites, Usage, nudge, topic sessions, maintainer pass, maximum); (b)
  reading and `list_sessions`, then the maximum without its look and the colours, then rewrites and
  Usage to measure, then the nudge decided on their figures, then topic sessions, the maintainer
  pass and the ring's look; (c) as (a), with `ring_warn`/`ring_full` lowered to 24/32 until the
  maximum lands. **Not taken: the 24/32 stopgap** (1.248); the thresholds stay at 60/80.
- **D23 — `list_sessions`' levels.** **Decided 2026-12-13 (the human, topic 146, decision 1.248): as recommended.** By default, running sessions only (1.247). For the rest: (a)
  `all: true` returns every session in full, as today. (b) `all: true` adds the stopped sessions
  that still matter (a role, a parked worker, an open task) as short rows (name, role, parent,
  `parked`, folder); `hidden: true` adds the hidden ones, in full. (c) As (b), and every row leaves
  out its null and false keys. **Recommended: (b)** — the readers moved off the default are the
  orchestrator's load step and restart, which run at every renew; one project has 222 hidden
  workers of 261 members; (c) changes the keys every reader can count on.
  **Completed 2026-12-13 (the human, topic 147, decision 1.249):** `all: true` adds every stopped,
  not-hidden session, and its short row carries `context` and `context_tokens` too; `hidden: true`
  implies `all: true`; `not_running` counts what the answer left out.
- **D24 — Workers renew before they are parked.** **Decided 2026-12-13 (the human, topic 146, decision 1.248): as recommended.** (a) A worker past the floor renews with its task
  in the handoff before the orchestrator parks it on a long wait (one line in `workers.md`). (b) As
  today: parked with its context, resumed cold. **Recommended: (a)** — a resume of a 300K worker
  costs about 2.40 USD against about 0.40 for a fresh start, and it takes most waiting workers out
  of the nudge's case.
- **D25 — The floor's default if block 5 puts its break-even high.** **Decided 2026-12-13 (the human, topic 146, decision 1.248): as recommended.** (a) Block 5's report gives the
  floor's break-even with the measured `c0`; above one half, the human chooses a new default before
  block 7. (b) Keep 150K whatever it shows. **Recommended: (a)** — a wasted "stay" costs about 0.07
  USD at 363K, a wasted renew far more.

## Review applied (2026-12-13, `prompts/reports/review-50.md`)

Every finding was checked against the tree; all hold, and each is applied:
B1 (§3.3 away post, §3.4 near expiry: warm with time left, else inbox); B2 (§3.3 "Menkar's own
posts": `ownPost`, `onlyOwnPosts`, quiet turn end); B3 (§3.3 "The idle stretch": memory and
transcript, failed posts, the existing matcher, direct post, `human_away`, team updates, the bounded
backward scan); I1 (version 6 → 7, `MIGRATIONS[6]`, delete list); I2 (prices rows in block 5); I3
(D16, the self-check, `NUDGE_MIN_LEFT_S` 300); I4 (cost line with `c0`, break-even, inbox
delivered); I5 (D17); I6 (D18, D7's off and range); I7 (D19, §6); I8 (topic eligibility in block 8,
no fixed clock, every mode-on project, the away post's wait in a block and a test); I9 (direct
`wakeSession`, no hold, undelivered dropped); I10 (`tokens` defined, `baseline`, `over` from the flag
only, D20, where `againstMax` runs, republishing); I11 (§3.4 tie's life, `loose`, `startsWorker`,
`mayPark`, `backgroundable`, team line, `topic_sessions`); I12 (`sameReading` kept, snapshot only);
I13 (callers, D21, one file per lesson); I14 (§4 rows); M1–M11 (§1, §3.1, §4, blocks, exit table,
constants list, texts without `[Menkar]`, `idle_rewrites` key, citations, D6's options, null keys).

## Second review applied (2026-12-13, `prompts/reports/review-50-second.md`)

Every finding was checked against the tree; all hold, and each is applied. The claim on the window
was measured from the human's session files (D22): both the review and 1.228 are right — the
percentage counts against the auto-compact window, which on this machine is the full 1M.
B1 (§3.7: only sessions with a pane, statusline readings, retracted, never over a full inbox; §4
cases); I1 (D22, and the stopgap in its option (c)); I2 (§3.3 away post: 5 minutes left, not
condition 8; a case at 40 minutes); I3 (§3.3: the `human_away` mark survives its own turn's end; a
case); I4 (D23, compact JSON); I5 (the probe and three sentences in §3.7's table and block 2); I6
(`orchestrator/context.md`); I7 (re-arm on a new id or 10 points below yellow; retractions); I8
(`context_level` computed in main, `"over"` in block 3, estimates raise no line); I9 (the floor's
range taken as the designer's; block 7 no longer waits on D7, now decided anyway); M1 (`Topic
session:` prefix); M2 (§4 cases); M3 (leftovers reworded); M4 (header, parts, exit row); M5 (§3.7's
table); M6 (running = a pane); M7 (the restart line); M8 (constants list, §4 cases); M9 (the skill
carries the mapping); M10 (memory cleared when the mark moves). On the approach: 1–2 → D22; 3 →
§3.3's break-even and D25; 4 → block 5's split; 5(a) → D24, 5(b) deferred with its trigger; 6 → D23
and compact JSON; 7 → the last-step exception in §3.7; 8 → no change (D22 puts blocks 8 and 9 last).

## Decisions of 1.248 applied (2026-12-13, topic 146)

D3 (b) with `menkar usage export --rows rewrites` and `rewrite_usd` for agents (§3.2, block 5, a
test); D9 (a) (block 8); D20 (b): Menkar's statusline bar reads `context_max` from Menkar's own
`state.json` (§3.6, block 3, a test); D22 (b): the blocks renumbered and reordered, block 8's look
split off as block 10; D23 (b), D24 (a), D25 (a); the maximum is global; the ring's thresholds stay
at 60/80, no stopgap; all parts built and tested together.

## Execution log

*(Written by the executing session.)*

### Blocks 1 and 2 — `menkar-t327` (task 327), 2026-12-13

**Built.** Block 1: `Reading` gains `tokens`, `baseline`, `activeAt`, `cache`; the statusline
writes `cache_ttl` and `cache_expires_at`; Claude's reader skips subagent records, reads
`cache_creation`'s split and takes Claude Code's expiry when the report is fresh, else the last
main-chain write; OpenCode's context query gains the last step's `time.completed` (answered by
`opencode`: set in the same write as the step's tokens; `time.created` and the row's
`time_created` stay as fallbacks for an odd row); Codex fills tokens, baseline 12,000 and the token
count's timestamp. `ReadingTracker.onSnapshotChange` beside `onChange`: the windows are pushed
only what they draw, the snapshot is republished on tokens to the thousand, `activeAt` or the
cache. Block 2: the snapshot carries the context's numbers, `contextLevel` (computed in main,
`contextFields`), `running`, `parked`, `hidden`; `sessionsAnswer(snapshot, at, args)`
behind one `listSessionsText` that both the MCP server and main's handler call; compact JSON,
running sessions by default, `not_running`, `all`, `hidden`; the tool's schema; a change of the
ring's thresholds republishes the snapshots (`levelsMayChange` in `workspace.ts`).

**Deviations and what the plan did not anticipate.**
- §4's tracker row said "tokens moving by 1,500 → no republish; by 2,000 across a thousand → one",
  which does not hold for rounding to the thousand; `menkar-t322` corrected the row to the cases
  tested (212,100 → 212,400 none; → 213,600 one).
- `test integrity` refuses any edited `expect(` line, so the old readings' assertions on the three
  drawn fields stay verbatim: those tests' `read` helper now returns the drawn fields only, and
  the new fields have their own tests (`reading.test.ts`, `opencode/context.test.ts`).
- Compact JSON breaks three assertions of `e2e/codex-worker.spec.ts` (§3.7's table said none);
  rewritten to the compact form by `set`'s decision (option A), so local `npm run ci` fails its
  integrity step on exactly those three lines until the PR carries the human's override.
- D23's two contradictions with §3.7's table (stopped rows filtered to three kinds; short rows
  without `context`) went to the human as topic 147: decision 1.249, `all: true` adds every
  stopped session that is not hidden, as a short row carrying `context` and `context_tokens`.
  Built so; the snapshot's `openTask` field, needed only by the three-kind filter, was dropped.
- The OpenCode worker probe (`scripts/agent-probes/opencode/worker.spec.ts`) now asks
  `list_sessions { all: true }` and finds the stopped worker's short row by name. It runs outside
  `npm run ci` and was not run here (it needs the release's package and OpenCode): **named for the
  next release check**. It type-checks.
- `hidden: true` implies `all`; `not_running` counts the sessions the answer left out (decided
  with topic 147, 1.249).
- The snapshot needs `parked` and `hidden` for the server's rows: two fields the block's list did
  not name.
- `hidden: true` keeps the stopped rows short; only the hidden ones are full.
- `e2e/fixtures.ts` gains `LISTALL`; `e2e/session-control.spec.ts` reads long answers from the
  visible terminal joined (`shown`), since a compact answer wraps across rows.
- No unit test for the republish on a threshold change: it is wiring in `workspace.ts`, which no
  unit test loads; `contextFields` (the level against the thresholds) is tested.
- A write of the cache before the transcript's 256 KiB tail is not looked for (every request
  writes its new tokens, so the last write is almost always the last message): a design detail of
  mine, written in `docs/context.md`.
- Trap: opening a fixture database in place with `node:sqlite`, even read only, leaves `-shm` and
  `-wal` beside it and breaks `nowrite.test.ts`'s fixture; probes copy the fixture first.

### Block 3 — `menkar-t328` (task 328), 2026-12-13

**Built.** `context_max` (tokens, 0 = none, 100,000–2,000,000, `contextMaxOf` in `levels.ts`, read
by `parseSettings`, `validSetting` and the Settings row); its row first in Settings › Context, in
thousands, empty for none, an entry out of range refused with our sentence and the last value put
back (as the ring's pair is). `againstMax`, `Against { percentage, over, max }`, `levelOf` (the
level `over` only from the flag) and `fullestOf` in `levels.ts`; `ringOf(reading, thresholds, max)`
fills against it, draws `over` as today's red with a whole arc, and its title is `ring.max` /
`ring.maxEstimate` under a maximum ("62% of 400k (your maximum) · the model compacts at 1M");
the window's tab and group rings take their fullest through `fullestOf`; `contextFields(reading,
thresholds, max)` gives `context` (unclamped) and `contextLevel` (`over`); `snapshotOf` passes
`settings.context_max`, and `levelsMayChange` republishes on it. The statusline reads
`settings.context_max` from `<config>/state.json` at each run (`contextMax`, `appStateFile`), with
`CONTEXT_MAX_KEY` and `CONTEXT_MAX_RANGE` held equal to the app's by a test; the session file keeps
Claude Code's own `percentage`. 1.22 and 1.228 amended in `plans/00-STATUS.md`, old rows to its
history; `docs/context.md` ("The levels", a new "The maximum context wanted", the bar's line),
`docs/spec/context.md` (fill, tooltip, bar) and `docs/preferences.md` (the Context row, `set`'s
answer), replaced lines to their histories.

**Deviations and what the plan did not anticipate.**
- `docs/context.md` has no sections "The levels" and "The window…" (the Exit's names): they are
  bullets of "The shape"; the maximum got a bullet of its own after "The levels".
- `docs/preferences.md` and `docs/spec/context.md` were not in the block's list; `set` added them
  (2026-12-13).
- The statusline cannot import `levels.ts` (its imports are fixed by a test in
  `tests/core/orchestration/inbox.test.ts`), so it keeps its own copy of the key **and the range**,
  both held by the parity test: a `context_max` of 50,000 written by hand reads as none in the app
  and in the bar alike, rather than the bar counting against it alone.
- The source-reading test (`tests/core/context/against-max.test.ts`) looks at the type of what is
  read (the `Reading` interface of `types.ts`, also inside a union), on property reads and
  destructuring; seen red on exactly the eleven reads it was written for (`files.ts`, `ring.ts`,
  `app.ts`). `ringOf` and `contextFields` take the maximum as a third argument defaulting to 0, so
  the existing tests' calls stay as they were.
- `reading.ts`' `tooltip()` and `fullest()` are called by no module of `src/` (only by tests): they
  read the raw percentage, which their file may, and are left as they were.
- My choices: the window labels keep `windowLabel`'s lower-case `k` ("400k"), as every other
  tooltip; the D10 mock's capital K is not taken. The estimate's tooltip under a maximum reads
  "~62% of 400k (your maximum, estimate) · the model compacts at 1M". The row's field has the width
  of the ring's two fields, not the mock's wider one. The Spanish strings follow the mock's draft
  (`menkar-t325`).
- Nothing on the site captures the Context section; no capture changed. README's feature line and
  the site's pages on the ring and Settings wait for PR #83 (held files).

### Block 4 — `menkar-t329` (task 329), 2026-12-13

**Built.** `src/core/orchestration/context-crossings.ts` (pure, no clock): `ContextCrossings`
keeps per project the highest colour told per session (`yellow`, `red`); `observe(project,
{ orchestrator, warn, sessions })` returns the lines to add and the keys to retract;
`taskClosed` and `moved`; `REARM_MARGIN` 10; the lines' texts, the orchestrator's own wording for
itself. Main (`tellCrossings` in `workspace.ts`) runs it inside `publishSnapshots`, which every
reading, pane, membership, mark and threshold change already reaches, with each member's
statusline reading against the maximum (`againstMax`, `levelOf`); a session without a pane, or
with an estimate, gives no level. `Inboxes.addUnlessFull` adds a line only while the inbox has
room or in place of its own pending entry; a refused crossing is logged. `task_close` retracts the
assignee's line; `orchestratorMarkMoved` empties the memory beside `Inboxes.moved`.
`plugin/skills/orchestrator/context.md` (new): the colours' mapping, renewing others and itself
by colour, the last-step exception, never a stop for context alone, the consultant's topic, and
"Your own context" moved from `SKILL.md` (193 lines now); `SKILL.md` names it, its "Renewing"
item is two lines, the restart line gains "and the sessions past yellow", and the inbox list
gains the crossing line; `workers.md` gains D24's line. R10 copies refreshed (the list, `SKILL.md`,
`workers.md`, `context.md`). `docs/session-control.md` (the inbox's `context:‹session›` key; the
skills plugin's `context.md`), `docs/orchestration.md` (a paragraph after the posts' three
kinds), `plans/00-STATUS.md` 1.247's row points to both docs, its old row to the history.

**Answers from `set` (2026-12-13), applied:**
- An expert's line is retracted when its task closes, and it stays told: no new line until it
  re-arms (the plan names "its task closes").
- At a full inbox (30) a crossing is logged once and counts as told; no retry.
- A re-arm by a fall of 10 points below yellow also retracts the unread line.
- A red line replacing an unread yellow one goes in even at 30 (the inbox does not grow).
- The main-side design as one reconcile (a session told before that is no longer a running child
  or the orchestrator is retracted and forgotten) is accepted.
- D24's line says "past the floor" as 1.248 words it, though the floor is block 7's setting; block 7
  gains a checkbox to make the floor readable and point the line at it. All blocks ship together.

**Deviations and what the plan did not anticipate.**
- §4's "main's unit with `Inboxes`" row is split: the retractions (renew, stop, park, leave, task
  close, the mark moving) are cases of the pure test, since the reconcile is the pure module's;
  `tests/main/inbox.test.ts` holds the full-inbox cases on the real `Inboxes`. `tellCrossings` is
  wiring in `workspace.ts`, which no unit test loads.
- `docs/orchestration.md` has no list of the inbox's keys: the key went into a new paragraph
  there, and into `docs/session-control.md`'s key list as a bullet of its own (an insertion, so the
  existing "Keys:" line is unchanged).
- The tests' package listings under `tests/data/package/` are recorded from a real package and
  were not touched: `context.md` reaches the package through `extraResources` like the other
  reference files.

**My choices.** The memory is keyed by session id, so a renew's new id starts untold and the old
id's line is retracted by the reconcile; an orchestrator's own renew keeps its children's memory
(only a mark moving empties it). The lines round the percentage and give tokens in thousands
("(62%, 248K tokens)"), or the percentage alone without tokens. The log line for a refused
crossing is at info level.

### Block 5 — `menkar-t331` (task 331), 2026-12-13

**Built.** `prices.ts` gains `claude-fable-5-2` and `claude-mythos-5-2`, p(8, 10, 16, 0.2, 40),
copied from `SOURCE` on 2026-12-13 (answered by `claude-cli`, read from the page that day; it gives
no start day, so the rows apply to earlier days too, as every row copied without one).
`src/core/usage/rewrites.ts`: `REWRITE_SHARE` 0.5, `GAP_SLACK_S` 30, `lifeOf`,
`findIdleRewrites(requests, before)`, `rewriteCost`. `UsageCache.idleRewrites(sessionId, uuid)`
over `entries` (main chain only: the turn's requests, the session's request before the turn and
the last write at or before it, three indexed queries); `turnUsage`'s range moved into a private
`turnRange` both use. `TurnSource.idleRewrites?`; Claude's source wires it. History version 7:
`MIGRATIONS[6]` adds `idle_rewrites` (with indexes on `uuid` and `at`) and `rewrite_backfill`
filled with every turn; `write` deletes both by turn and writes the turn's rows;
`backfillRewrites` beside `backfillAgents`, called by the pass. Report nodes carry `rewrites:
{ count, tokens, cost }` (`Rewrites`, `ZERO_REWRITES`, `addRewrites` in `nodes.ts`), summed by
`sum`; `history.usage` adds them by the request's moment and its turn's key. `--json` gives
`rewrites: { count, tokens, cost_usd }`; the text report is unchanged. `menkar usage export --rows
rewrites` (`REWRITE_EXPORT_KEYS`, `exportRewriteRows`, `exportRewriteCsv`, `history.rewritesAt`);
the turns rows gain `rewrite_usd` (`ExportedTurn.rewrites`); the CLI's usage line and
`usage.cli.exportHelp` (both languages) name the new rows. `docs/usage.md`: a section "Rewrites
after idle" with "Rewrite rows", `c0` and the floor's reasoning; `rewrite_usd` in the turns'
table; the replaced synopsis line in `docs/history/usage.md`.

**Measured on the human's history** (a copy of `history.sqlite` and of the usage cache, read only,
deleted afterwards; the backfill over the copy took 5 s for 20,039 turns). Last 30 days: 538
rewrites after idle, 209.7M tokens, 1,736 USD at list price (57.87 USD a day); last 7 days: 177,
77.5M, 641 USD (91.59 a day). Every one had a 1-hour life. By profile, 30 days: orchestrator 336
USD (90), expert 369 (105), consultant 652 (208), worker 177 (81), other 204 (54). By moment, 30
days: the first request after Menkar started 801 USD (234), after a prompted resume 16 (7), within
one Menkar run 920 (297); 7 days: 341 (93), 0, 300 (84). Of 150K or more: 466 of 538, 1,683 USD.
`c0` = 24,182 tokens (median first-request write of 344 sessions Menkar started with a prompt in 30
days; quartiles 22K and 29K; that request also read a median 30K another session had cached, its
whole prompt a median 53K). Break-evens: at 150K, 0.161 (warm reuse) and 0.192 (idle reuse); at
200K, 0.121 and 0.138; at 363K, 0.067 and 0.071. **Both floor break-evens are well under one half,
so D25 does not fire**; with the shared prefix counted cold (`c0` 53K) they would be 0.354 and
0.547, the second above one half.

**Deviations and what the plan did not anticipate.**
- The measurement copied the usage cache (200 MB, the per-request rows derived from the
  transcripts) instead of the transcripts (5 GB): the same data, read the way the pass reads it.
- Profiles are the projects' current marks (orchestrator, a child with or without a role, a loose
  session with a role), extended by name to earlier ids of a renewed session; a session with no
  mark is "other". "After `resume_session`" can only be read as a prompted start of a session
  that had requests before (a resume with a prompt): a resume without one leaves no event, so it
  falls in the other two moments.
- `test integrity` fails locally on exactly two lines of the version-5-to-6 test,
  `expect(HISTORY_VERSION).toBe(6)` and `expect(history.handle?.userVersion()).toBe(6)`, now
  `toBe(7)`: the migration to 7 makes "6" untrue; the test keeps its meaning (version 5 migrates,
  every row kept). The PR needs the human's override line.
- `report-parity.test.ts` hashes the reports without the new `rewrites` key, so its hashes still
  say "the figures as before"; the new test there has a fixture of its own.
- `chart.test.ts`'s node factory gains `rewrites` (the field is required).
- The CSV header assertion of the turns' export gains `rewrite_usd` (not an `expect(` line).
- No test sees a turn's rows left behind if `idle_rewrites` left the delete list (`INSERT OR
  REPLACE` hides it unless a rewrite disappears from a turn); every other new test was seen red
  against an injected defect (the slack, the share, the life, the previous request, the
  main-chain filter) or before its code existed.

**My choices.** `--json` names the cost `cost_usd`, as every other cost there. A request with no
cache write, or whose session wrote nothing at or before its previous request, is never a rewrite.
`rewrite_usd` follows `cost_exact` in the JSONL rows and the CSV, so the CSV keeps
`response_seconds` last as existing readers and tests expect. "Rewrites after idle" sits after "By
model" in `docs/usage.md`, before the activity sections, since the export tests cut that file by
its headings. The backfill asks the source of the turn's agent, any source when the agent is not
known. `c0`'s sessions are those whose first main-chain request came within 10 minutes after a
prompted start of them.


### Block 6 — `menkar-t333` (task 333), 2026-12-13

**Built.** `src/renderer/usage-spend.ts`: under Totals' table, above the footer, one line with the
period's rewrites after idle summed over the table's rows (so in its scope), "Rewrites after idle in
this period: ~$2.32 · 1 rewrite · 290k tokens", in the footer's dim style (`data-key="rewrites"`);
none in the period, no line; By day never shows it. Each row's cost cell's tooltip ends, below its
models, with "of it, rewrites after idle ~$2.32 (1)" when the row has any; the tokens cell's
tooltip is unchanged. Strings `usage.rewritesLine`, `usage.rewritesOne`, `usage.rewritesMany`,
`usage.rewritesOfIt`, English and Spanish. `e2e/usage-window.spec.ts`: one case per language over
a session that idled 70 minutes and rewrote 290K on Opus 5.5 and one that did not: the line's
text, the idled row's and the project's tooltip ending with the rewrites, the steady row's without,
no line in By day; each saves `test-results/usage/rewrites-{en,es}.png` with the cell's title
drawn beside it (a native tooltip is not in a screenshot). `docs/usage.md`, "The Usage window",
gains the bullet; `docs/spec/usage.md`'s Spend line names it, the old line in
`docs/history/spec/usage.md`.

**Decided on the way.** `menkar-t322` settled the wording (the mock's), the place (between the table
and the footer), the tooltip (appended, only with rewrites) and Totals only. The human decided,
through `set`, the dim style instead of the mock's red and no line for a period with none (D3's
"Completed" line).

**Deviations and what the plan did not anticipate.**
- `usage-spend` was not recaptured: the captures' seed writes 2,000 cache tokens per request against
  about 25K read (a share near 7%), so no request is a rewrite after idle and the screen shows no
  line. `npm run captures` was not run.
- Both new cases were seen red: the line against a build that never drew it, the tooltip against one
  that never appended it (the received title was "Opus 5.5: 490k · ~$3.77").

### Block 10 — `menkar-t336` (task 336), 2026-12-13

**Built.** `RING_COLORS.over` (`rgb(255,45,45)`) and `RING_CENTRE_RADIUS` (3) in `ring.ts`; `Ring`
gains `centre`, the radius of a disc filled at the centre (0 for none). `ringOf` colours by the
level as is (`over` no longer maps to `full`) and sets `centre` only on the `over` flag; the window's
`ring()` (`app.ts`) draws the disc (`.ring-centre`) in the ring's colour at the arc's opacity. A
reading past 100 without the flag keeps `full`'s red and no centre. `docs/context.md` ("The shape")
and `docs/spec/context.md` (the fill, the Look table: the fourth colour and the centre) say it, the
replaced lines in their histories.

**Deviations and what the plan did not anticipate.**
- The colour and the radius come from the chosen mock's pixels (`menkar-t325-d11-a-*.png`: the
  bright red is `#FF2D2D`; the disc is 6 px across at 1×), not from a written value.
- An estimate past the maximum, which the mock did not show: the disc takes the arc's opacity, so it
  is faded like every estimate — `set`'s answer, 2026-12-13 (it follows the existing rule).
- The drawing is in `src/renderer/app.ts`'s `ring()`, not in a stylesheet: only that function
  changed.
- The e2e case (`e2e/look.spec.ts`, the last one) sends five readings to one tab under a 400k
  maximum in Classic dark and light, checks the arc's stroke and opacity, the disc's presence, fill,
  radius and opacity, and that the ring's middle pixel is the bright red only for a reported `over`.
  Seen red with `centre` forced to 0.
- No site capture changed: the seed sets no maximum; `npm run captures` was not run.
- Checks: `e2e/look.spec.ts` whole, 2 workers, under `xvfb-run`: 35 passed, 1 skipped (the Mac
  case). `npm run ci`: vitest, code rules, i18n, flaky and history green; Biome and `tsc` red only
  on `tests/core/orchestration/nudge.test.ts` (block 7, in flight); the test-integrity check flags
  the one `expect(` removed on purpose: block 3's "past the maximum … red" assertion, which this
  block replaces.

### Block 7 — `menkar-t335` (task 335), 2026-12-13

**Built.** Asked first: `claude-cli` measured on Claude Code 2.1.346 how a peer message lands
mid-turn and at a card (`scripts/agent-probes/claude/peer-delivery.mjs`, its own file): absorbed
into the running turn as a `queued_command` attachment, never a turn opener; held while a card is
open, then absorbed; the prompt hook runs at absorption. Written in `docs/session-control.md`.
`nudge_floor` (0 never, 50,000–2,000,000, 150,000 by default; `NUDGE_FLOOR_*` and `nudgeFloorOf`
in `src/core/settings.ts`, `PREFERENCE_KEYS`, `validSetting`), its row last in Settings › Context
in D7's words, refused and put back as `context_max` is. `src/core/orchestration/nudge.ts`: the
constants, `CACHE_MARKER`, `nudgeProfile`, `nudgeCandidates`/`dueNudges`, `awayAction`, the texts
per D19 (`nudgeText`, `awayNudgeText`, `awayToolSentence`). `lastreply.ts`: `ownPost` (team
updates and `[Menkar] Cache:`), `onlyOwnPosts` (renamed from `onlyTeamUpdates` through
`TurnEndReading`, `wakesParent`, `RouteInput`), `stretchNudged` (the backward scan, bounded by the
reader's 8 MiB), `lastTurnRewrote` (the self-check). `nextShown`'s `quiet` and `setQuietCheck` in
`src/main/agentstate.ts`: a pane posted to since its last turn end shows idle at once and turns
done, with its notice, only if its openers were not all own posts. `src/main/nudge.ts`
(`CacheNudger`): the tick, the marks, the once-per-run scan, the re-check before posting, the
direct post, the self-check's warning, the away post (and its wait for a working orchestrator),
`human_away`'s sentence and its mark kept past its turn. `src/main/team.ts`: `ownPostDelivered`,
`postedSinceTurnEnd`. `src/main/workspace.ts`: the deps, the 30 s tick, the turn-end hook,
`askPresence` and `human_away`, `nudgeFloor` in the snapshot (republished on a change).
`list_sessions` gives `nudge_floor`. D19's clause in the team block (child and maintainer lines),
the worker skill, the orchestrator's `SKILL.md` and `context.md` (with a section on the cache
line); 1.250's rule in `workers.md` and `context.md`; D24's line names the floor; the guide's "Away
or here" and a section "The cache line"; R10 copies refreshed. `plans/00-STATUS.md`: 1.178, 1.186
and 1.250 amended, their old rows in the history. `docs/orchestration.md` ("The cache-expiry
nudge", the away post in "The human's presence", the posts' kinds), `docs/session-control.md` (the
post, `list_sessions`, own posts, the measurement), `docs/preferences.md` (the row); replaced
lines in their histories.

**Answers from `set` (2026-12-13), applied:** `nudge_floor` in `list_sessions`' header; D19's
words as proposed, for the human to read in the screenshots and change before the merge; the
quiet turn end as above; the test-integrity override for D19's lines accepted by the human.

**Deviations and what the plan did not anticipate.**
- The floor's constants live in `src/core/settings.ts`, not `nudge.ts`: the Settings page imports
  them, and `nudge.ts` imports `tasks.ts`, which needs Node.
- `onlyTeamUpdates` is renamed `onlyOwnPosts` as §3.3 says; `lastreply.test.ts` imports it under
  its old name, so no `expect(` line of that file changed. The 4 team-block lines D19 changes are
  `test.each` data, not `expect(` lines: local test integrity does not flag them.
- The maintainer's team-block line takes the clause as "…then renew, also when Menkar's cache line
  asks you;": "unless" does not read in "You decide when you renew". The loose line without a
  maintained skill is unchanged (D19 names only the child's and the maintainer's).
- The plain variant goes to the orchestrator and to a consultant maintaining no skill; an expert
  that maintains a skill gets the child's line with distill first (a fourth variant, set's answer).
- The away post falls back to the inbox line when it is not delivered, and so does a working
  orchestrator's pending post when the human comes back first (my choice: the human's away news must
  still reach it; not asked).
- Tests were not all written before their code: `nudge.ts` and `src/main/nudge.ts` came first,
  then their tests, each seen red against injected defects (the window's end, the 1-hour floor, the
  topic hold, the waits, the words, the re-check, the mark, the kept mark, the self-check, the away
  wait and back, the expiry's margin, the scan); the e2e cases were seen red with an altered
  expectation.
- The `human_away` sentence ignores the caller's own state (it is working, calling the tool).
- `e2e/fixtures.ts`' stand-in Claude gains `FAKE_CLAUDE_SHOW_CACHE`: it prints a received cache post
  in its terminal, so the captures show the words.
- The e2e case uses experts and consultants (ordinary tabs) instead of a worker, whose tab would be
  in the background: the child's line is the expert's.
- Not built here: `docs/NOT_BUILT_YET.md` (held by PR #83), README's line and the site (held by
  #83).

### Block 8 — `menkar-t338` (task 338), 2026-12-13

**Built.** `orchestration.topic_sessions` (`Orchestration.topicSessions`, `setTopicSession`,
parsed leniently, kept to members, followed by `followOrchestration` through a renew, `/clear`,
resume and a name take-over, given in `orchestrationInfo` and `sessionMarks`). `readPlacement`
reads `topic` with its refusals (not open, with `task`, `loose`); `placeStarted` sets the mark;
`start_session`'s schema gains `topic` (R10 and D3 snapshots refreshed). `WorkerTeam.topicSessions`
and `isTopicSession`: `isWorker` (so `backgroundable`, the cap, `hideOnClose`) excludes tied
sessions, `startsWorker` is false for a start with `topic`, `mayPark` accepts a topic session at
any time; `park_session`'s reply names its topic. `list_sessions`' `topic`. The team block's topic
line (`TeamInput.topic`, from `teamInput`'s `topicTitle`; a title change re-settles the facts).
`topic_close`'s reply sentence per running tied session (`TopicCall.runningFor`). The sidebar line
`orch.topicSessionLine` under the name (`teamTopicLine`, `WindowState.topicTitles` for open and
closed topics). The nudge: profile `topic`, nudged with no wait, held by its discussing topic while
the human is here; `TOPIC_SESSION_MARKER`, `topicSessionText`, `topicSessionInboxText`,
`topicSessionPosted`; `CacheNudger.tellOrchestrator` posts to an idle (or done), warm orchestrator,
else the `topic-session:‹name›` inbox line; `ownPost` matches `[Menkar] Topic session:`. Docs:
`docs/session-control.md`, `docs/orchestration.md`, `docs/projects.md` (replaced lines in their
histories), the guide (R10 copy refreshed).

**Answers from `set` (2026-12-13), applied:** a topic session's nudge is the plain variant (no
"carries your task"), with no new words; the sidebar line uses the app's word for a topic — the
human chose "Item 12 · ‹title›" / "Pendiente 12 · ‹título›" (D9 completed above). `set` asked to
check that a topic session renewing on that line keeps its tie: `renew` → `followClear` →
`followNewId` → `followOrchestration`, which carries `topicSessions` (tested in
`tests/core/projects/orchestration.test.ts`).

**Deviations and what the plan did not anticipate.**
- The UI calls topics "items" ("Pendiente" in Spanish), so D9's "Topic N" became "Item N" (above).
- `park_session`'s reply for a topic session is new words ("… resume it with resume_session if
  topic N needs it again."): the worker's reply would have read "when task  can go on" (my choice,
  not asked).
- A topic session with a role is profiled `topic` by the nudge, not `expert` (my choice: it is tied,
  so the orchestrator hears of it).
- The orchestrator's post goes when it is idle **or done** (as the nudge's own condition 3; the plan
  says "idle"), and after the topic session's nudge was tried, whatever its outcome (my choice).
- The sidebar shows the topic line after a task line when a topic session also holds a task (my
  choice; `start_session` refuses both at start, but a task can be assigned later).
- `list_sessions`' `topic` is in the full rows only, not in `all`'s short rows.
- A stopped topic session folds under the orchestrator's "N earlier" like any stopped child; the
  e2e unfolds it.
- `plans/00-STATUS.md`'s amended 1.178 does not name the topic-session post yet (block 7 left it to
  block 8; the file is not among block 8's): reported to `set`.
- Tests were written beside their code, not all before it; each new one was seen red against an
  injected defect (the exclusions, parking, the start's topic, the follow, the parse, the closed
  topic, the team line, the field, the close reply, the hold, the profile, the post's window, the
  orchestrator's mark, the profile gate, the own post); the e2e with an altered expectation.

### Block 9 — `menkar-t339` (task 339), 2026-12-13

**Built.** `plugin/skills/maintain/SKILL.md` (about 75 lines, its admission criterion line): step 0
checks the team block says the session maintains the skill (only the human grants it) and that
the skill has boundaries and a criterion, else `menkar:specialize`; then read the skill and its
`lessons/`, decide each lesson (skill, documentation, memory, dropped with its reason; undecided
ones keep their question), rewrite as distill step 3, delete handled files, report as distill step
4; no commit, no renew unless told. It points to distill (steps 2–4) and specialize (step 5).
The callers, per **decision 1.252** (the human, 2026-12-13, completing D13 while this block was
built): `worker` SKILL.md's read-only line is unconditional (a lesson for a skill it does not
maintain goes to the skill's `lessons/`, created if missing, `<YYYY-MM-DD>-<name>.md`, named in the
report); `distill` gains that line for a read-only skill, and reads its own skill's `lessons/` at
step 1, judging each by step 2; the orchestrator's `SKILL.md` (194 lines now, no move needed)
raises a topic when a skill's `lessons/` has files and no session maintains it, and on the human's
yes starts a fresh session naming the skill and `menkar:maintain`, the human giving it the mark;
`workers.md`'s "A skill has one maintainer" and the guide's matching sentence follow the one
route. `package:check` (deb and mac lists), its test's fixture and the three
`tests/data/package/*` listings gain the skill; `docs/session-control.md`, "The skills plugin":
five skills, a `maintain` and a distill line, the worker's lesson line (replaced lines in its
history); the guide's skills list. `tests/core/plugin.test.ts`: five skills, and one test on the
maintainer pass and its callers' lines (seen red: the maintain text without "Delete each lesson
file", the worker line without "name the file in your report"; the mac listing without the file
turned `check-package-mac`'s tests red). R10 copies refreshed (`LIST.txt`, guide, distill,
orchestrator `SKILL.md` and `workers.md`, worker, the new maintain).

**Deviations and findings.**
- §3.5's worker line was conditional ("that has a `lessons/` folder") while D13 (i) read
  unconditional; asked, the human chose one route for every skill (1.252), so today's "the lesson
  goes in the report and the orchestrator hands it to the expert" is gone from `worker`,
  `workers.md`, the guide and `docs/session-control.md`. D13 gains its "Completed" line.
- The orchestrator's line says "no session maintains the skill" instead of §3.5's "no task touches
  it", following 1.252 (a maintained skill's lessons are read when its maintainer distills).
- `npm run ci` fails only at `history`, on a line of `plans/00-STATUS.md` §3 (plan 50's row)
  changed by the orchestrator, not by this block.

### The user's text — `menkar-t378` (task 378), 2026-12-22

Written: the four `docs/NOT_BUILT_YET.md` entries of the Exit (two had no pending text: other agents'
cache, and a fresh session taking a cold one's task), `README.md`'s lines, and the site's
`settings/look.md` (the maximum, "Choose when idle sessions renew") and `usage/window.md` (the line of
rewrites after idle), both languages. No capture changed.
