# History of `docs/agent-state.md`

## The shape

> Left on 2026-11-11: agent-tablet leaves Menkar; what named it is said in Menkar's own terms or dropped (decision 1.68).
  - `detect.ts` holds Claude Code's and Cursor's rules over (agent, title, screen), agent-tablet's
    port of herdr's.

## Why

> Left on 2026-11-11: agent-tablet leaves Menkar; what named it is said in Menkar's own terms or dropped (decision 1.68).
  10 and 6 for Cursor) mean the same lines they meant in agent-tablet.

## The shape

> Left on 2026-11-17: each agent's state rules and Remote Control reading are its kit's (plan 39, P0.5).
  - `detect.ts` holds Claude Code's and Cursor's rules over (agent, title, screen), ported from
    herdr's.

## Background work is working (decision 1.105, 2026-11-12)

> Left on 2026-11-17: each agent's state rules and Remote Control reading are its kit's (plan 39, P0.5).
- **Read from the footer's pill**, like every other rule: `CLAUDE_BACKGROUND_PILLS` in `detect.ts`,

## Why

> Left on 2026-12-11: Claude Code 2.1.339 redrew its question card and dropped the read-outside one; the other login's card is read too (task 305).
  2.1.257 on, captured on 2.1.327): the question on its own line with the first choice under it,
  since the screen ends at the cursor and its footer is not read.
- **Claude Code's question card is blocked whatever it asks** (2.1.337, captured 2026-12-07): the
  question and its choices are the model's text, and the footer is below the cursor, so the rule
  reads the card's head, a rule in the first column with the questions' tabs (`☐`, `☒`) under it.
  In a pane too short for the card the head scrolls off; there, a screen that ends on a numbered
  choice in the first column with no input box's rule above it is the card. **Not covered:** a pane
  so short that the selected choice is scrolled off too. The text to the cursor then holds nothing
  of the card, and the session reads idle until the cursor moves.
  choices, so they stay idle.

> Left on 2026-12-12: the sound went behind `Platform`, with `afplay` on a Mac and one player at a time per sound.
- **The sound through `paplay`**, which Ubuntu's PulseAudio and PipeWire both provide, with
  Electron's `shell.beep()` when the theme's file or the player is missing. Electron's main process
  has no audio of its own.
