# History of `docs/site.md`

## The public site — how it is built, captured and checked, and why

> Left on 2026-11-28 (decision 1.222): the captures became dark only, one image per language.
The site is `site/`: Astro Starlight, English at `/` and Spanish at `/es/`, every image a capture of
the real app in both languages and both themes, the orchestration mode as its headline (decision
1.189).

## Pages

> Left on 2026-11-28 (decision 1.222): the captures became dark only, one image per language.
- **A shot in HTML is two images**, the page locale's light and dark capture, each wrapped in
  Starlight's `dark:sl-hidden` / `light:sl-hidden`, optimised by Astro's image pipeline. In the
  `.md` it is one image, the light one, at its absolute URL.

## The Copy page menu and `llms.txt`

> Left on 2026-11-28 (decision 1.222): the captures became dark only, one image per language.
locale); its `llms-full.txt` carries both images of a shot.

## Captures

> Left on 2026-11-28 (decision 1.222): the captures became dark only, one image per language.
`npm run captures` builds the app, runs `playwright.captures.config.ts` under `xvfb-run` (one launch
per locale × theme, in parallel) and imports the images. Raw images go to `/tmp/menkar-captures/`,
never into the tree or `$MENKAR_FILES`. Measured on 2026-11-20: about 105 s for the whole run, and
the committed images weigh about 5 MB.

> Left on 2026-11-28 (decision 1.222): the captures became dark only, one image per language.
- **One registry** (`e2e/captures/registry.ts`): every capture's slug, its scene and its locales
  and themes. The site resolves `shot:` slugs and alt text from it; there is no second list. Each

> Left on 2026-11-28 (decision 1.222): the captures became dark only, one image per language.
  does a flat image. A contact sheet per locale × theme is written for the human.

> Left on 2026-11-23 (task 192): the run took the real clock's day and hour, so eight captures changed with when they were taken; every run now takes one fixed instant.
- **Time is the seed's**: every timestamp derives from the `now` it is given. Today's events are
  squeezed in order after midnight when the day is young, so "Done today" holds whenever it runs;
  near midnight the run waits rather than straddle it.

## Pages

> Left on 2026-11-30 (the human, task 261): the hero's Ask an AI menu and the home's `::card` links.
- **One Markdown plugin** (`site/src/remark/menkar.mjs`) gives the pages three extensions, for the
  from the app's own catalogs, so a renamed label changes the docs with it) and `::shortcuts` (the
  keyboard page's tables, from `SHORTCUTS`, so they cannot drift from the keys). An unknown slug or
  key fails the build. **Astro 7's Markdown processor is Sätteri, not remark**: the plugin is a

## The Copy page menu and `llms.txt`

> Left on 2026-11-30 (the human, task 261): the hero's Ask an AI menu and the home's `::card` links.
## The Copy page menu and `llms.txt`
it opens without script. Each page's `.md` is built by `site/src/pages/[...slug].md.ts` through the

## 2026-12-07 — the site is published (`set`)

1.189). It will live at **`https://hernancontigiani.github.io/menkar/`** and is **not published
until the first release**. How its text is written — who reads it, the words, the twins, the

`site/dist` to Pages. It runs **only by hand** until the first release, like every workflow; the
repository is public, so a run deploys. **The first deploy is the human's, at the first release**
(Settings › Pages, source GitHub Actions, then run `docs` by hand); until then the site is
previewed locally. Turning on a trigger then is the release pipeline's step. The Install page links

> Replaced 2026-12-30 (task 399, decision 1.280): the site runs on the app's Node 24. It was:
Astro needs a newer Node 22 than the app: `site/package.json`'s `engines` holds its minimum, and
with `engine-strict` an install on an older Node stops at once (`EBADENGINE`) instead of leaving a
tree that cannot build.
