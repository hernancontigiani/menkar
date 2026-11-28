// The screens photographed on the installed build, each with what the reviewer must see in it. Each
// is compared side by side with the site's signed-off image of the same slug, locale and theme.

export const LOCALES = ['en', 'es']
// The site's captures are dark only (decision 1.222), and the walker writes what it captures.
export const THEMES = ['dark']

/** @type {readonly { slug: string, see: string }[]} */
export const SHOTS = [
  {
    slug: 'hero-orchestration',
    see: 'the orchestrator and its workers in the sidebar, a terminal with text, the header whole',
  },
  {
    slug: 'first-time-card',
    see: "the orchestration mode's first-time card, its text and buttons whole",
  },
  {
    slug: 'board-default',
    see: 'the Board with its columns and task cards, no text cut or overlapping',
  },
  {
    slug: 'markdown-preview',
    see: 'a rendered Markdown file (headings, a list, code); no remote image loaded',
  },
  { slug: 'settings-look', see: "Settings' Look page: themes, font and scale rows" },
  {
    slug: 'settings-integrations',
    see: "Settings' Integrations page: each integration's row and its state",
  },
  {
    slug: 'usage-spend',
    see: "the Usage window's spend: Today and 7 days not empty (the seed is laid at the run's instant)",
  },
  { slug: 'usage-your-time', see: "the Usage window's time: Today and 7 days not empty" },
]

/** The evidence's index.md: every shot and what must be visible in it. */
export function indexMarkdown() {
  const lines = [
    '# Shots',
    '',
    "Each image beside the site's signed-off one (`site/src/assets/captures/<locale>/<theme>/<slug>.png`).",
    'A finding: text cut, overlapping or overflowing; a raw i18n key, or English in an `es` image; a',
    'missing section, icon or image the signed-off one shows; unreadable contrast; a remote image in',
    'the Markdown preview; an empty Today or 7 days in the usage shots. Different data or clock is not',
    'a finding.',
    '',
    '- `shots/first-start.png`: a Menkar window (not blank, no error dialog) on the virtual screen,',
    '  started from the launcher with the sandbox on. No terminal is expected: a fresh HOME shows',
    '  "No session open".',
  ]
  for (const { slug, see } of SHOTS)
    for (const locale of LOCALES)
      for (const theme of THEMES) lines.push(`- \`shots/${locale}/${theme}/${slug}.png\`: ${see}`)
  return `${lines.join('\n')}\n`
}
