// Claude Code's state rules: a simplified port of herdr's agent-detection rules (https://herdr.dev,
// Apache-2.0).
import type { RawState } from '../../agentstate/raw'
import { bottom } from '../shared/screen'
import type { StateRules } from '../types'

// Claude Code's busy title: a Braille spinner, or the half circles it draws since 2.1.228, then a
// space. Its idle title begins with "✳ ".
const TITLE_WORKING = /^[⠀-⣿◐-◓] /u

// Claude Code's footer pill while background work runs (decision 1.105), as its 2.1.323 program
// writes it: "1 shell", "2 monitors", "↳ 3 background", "◇ 1 cloud session"… Claude Code's own
// housekeeping ("saving memories", "dreaming", "auto-mode scan", "memory import") has no count and
// is left out. The pill starts the footer's line or follows a " · ", after at most one symbol
// that is not the input box's prompt, so a count typed in the box or said in the conversation is
// not read as one.
const BACKGROUND_PILLS = [
  'shells?',
  'monitors?',
  'artifact comment monitors?',
  'local agents?',
  'teams?',
  'mcp tasks?',
  'background', // "↳ 2 background", "2 background tasks", "2 background dynamic workflows"
  'cloud sessions?',
  'remote dynamic workflows?',
] as const
// The footer's lines: the last non-empty lines of the screen.
const FOOTER_LINES = 3
const BACKGROUND = new RegExp(
  `(?:^|·)\\s*(?:[^\\p{L}\\p{N}\\s>❯]\\s*)?[1-9][0-9]*\\s+(?:${BACKGROUND_PILLS.join('|')})(?![\\p{L}\\p{N}_])`,
  'mu',
)

// Auto mode's card on a first read outside the working directories (2.1.327). Its question has no
// "do you want to", and the screen ends at the cursor on a choice, so its footer is not read: the
// question is matched on a line of its own with the first choice right under it, which a mention in
// the conversation does not have.
const READ_OUTSIDE_CARD = /^\s*allow this read outside the working directories\?\n\s*(?:❯\s*)?1\./mu

// AskUserQuestion's card (2.1.337). Its text and choices are the model's and any number of lines, and
// the screen ends at the cursor on a choice, so only its head is matched: a rule in the first column,
// then the questions' tabs (" ☐ pick", "←  ☒ pick  ☐ size  ✔ submit  →"). A reply is indented, so a
// card quoted in one has no rule there. An input box below the head means the card is gone.
const QUESTION_CARD = /^─.*\n(?: |← +)[☐☒] (?![\s\S]*^─.*\n❯(?!\s\d+\.))/mu

// Since 2.1.339 that card's choices are indented as a reply's lines are, so its head carries it: a rule
// in the first column, then "  ask · pick", or "  ask  pick ✔   colour   submit". The card that stops a
// session resumed under another login, and the question each of its two last choices opens, have the
// same shape and no numbers; a narrow pane wraps their headings. A choice must follow, and no other
// rule: below one is the input box.
const CARD_HEADS = [
  'ask(?= *$| ·| {2,}\\S)',
  'this session belongs to another ',
  'copy this session to ',
  'continue this session as ',
].map((head) => head.replaceAll(/(?<=[a-z]) /gu, '\\s+'))
const HEADED_CARD = new RegExp(
  `^─.*\\n {2}(?:${CARD_HEADS.join('|')})(?=[\\s\\S]*^ {2}❯ )(?![\\s\\S]*^─)`,
  'mu',
)

// The dialog of a folder Claude Code has not run in: a rule in the first column, its heading one space
// in (the last one is 2.1.352's), any number of lines, and the cursor on a choice at the screen's end.
// A quoted one is indented further, and the input box below it ends the screen.
const TRUST_DIALOG =
  /^─+\n (?:trust\s+this\s+(?:folder|repository)\?|accessing\s+workspace:)\n(?:(?!─).*\n)* ❯ (?:no, exit|yes, i trust).*$(?![\s\S])/mu

// The 2.1.337 question card in a pane too short for it, its head scrolled off: the screen ends on a
// numbered choice in the first column. The input box's text starts there too, but under the box's
// rule.
const CARD_CHOICE = /(?:^|\n)(?!─)[^\n]*\n❯\s\d+\.[^\n]*$|^❯\s\d+\.[^\n]*$/u

// The plan card of an empty plan (2.1.337): its sentence, then choices down to the cursor. With a
// plan in it, the card asks "would you like to proceed?".
const EMPTY_PLAN_CARD =
  /^\s*claude wants to exit plan mode\n(?:\s*\d+\..*\n)*\s*❯\s\d+\.[^\n]*$(?![\s\S])/mu

// The line a running turn draws above the input box, whatever its verb: "✻ frolicking… (3s · ↓ 10
// tokens)", with no count in its first seconds. The title's busy mark can be turned off; this line
// stays. It starts in the first column, where a reply, a message and the box's text never put a
// symbol of these, and the line a finished turn leaves ("✻ cooked for 14s") has no "…".
const SPINNER_LINE = /^[·✢✳✶✻✽*] \S.*…(?: \(.*\))?\s*$/mu

// What that line says while a failed request waits for its next try: "✻ api error · retrying in 2s ·
// attempt 2/10".
const RETRY_LINE = /^✻ \S.* · (?:retrying|will retry in|next try in)(?![\p{L}\p{N}_])/mu

// With reduced motion its symbol is the "●" a reply starts with, so it needs its count and its place:
// right above the input box but for a tip and the label at the right. A finished turn leaves its
// summary in between.
const STILL_SPINNER_LINE =
  /^● \S.*… \(\d+[smh][^)\n]*\)\s*(?:\n\s+⎿\s+tip: .*)?(?:\n\s{20,}\S.*)?\n─/mu

function detect(title: string, screen: string): RawState {
  const recent = bottom(screen, 14)
  if (recent.includes('select model') && recent.includes('enter to set as default')) {
    return 'idle' // the /model picker, not a question from the agent
  }
  if (
    recent.includes('do you want to proceed?') ||
    recent.includes('waiting for permission') ||
    recent.includes('do you want to allow this connection?') ||
    recent.includes('review your answers') ||
    READ_OUTSIDE_CARD.test(recent) ||
    QUESTION_CARD.test(bottom(screen, Number.POSITIVE_INFINITY)) ||
    HEADED_CARD.test(bottom(screen, Number.POSITIVE_INFINITY)) ||
    TRUST_DIALOG.test(bottom(screen, Number.POSITIVE_INFINITY)) ||
    CARD_CHOICE.test(recent) ||
    EMPTY_PLAN_CARD.test(recent) ||
    (recent.includes('esc to cancel') &&
      (recent.includes('enter to confirm') ||
        recent.includes('enter to select') ||
        recent.includes('enter to continue'))) ||
    ((recent.includes('do you want to') || recent.includes('would you like to')) &&
      recent.includes('yes'))
  ) {
    return 'blocked'
  }
  if (
    TITLE_WORKING.test(title) ||
    recent.includes('esc to interrupt') ||
    SPINNER_LINE.test(recent) ||
    RETRY_LINE.test(recent) ||
    STILL_SPINNER_LINE.test(recent) ||
    BACKGROUND.test(bottom(screen, FOOTER_LINES))
  ) {
    return 'working'
  }
  return 'idle'
}

export const state: StateRules = { detect }
