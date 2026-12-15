// The site's two Markdown extensions and the generated shortcuts table, for the HTML build (a
// Sätteri mdast plugin, Astro's Markdown processor) and for each page's `.md` alike, so what an
// agent copies says what the page says:
//   ![](shot:<slug>)  a capture from the registry, in the page's locale
//   :ui[<key>]        a label of the app, from the app's own catalog
//   ::shortcuts       the keyboard table, from the keys the app handles
//   ::card{href=…}    a small card linking to another page of the site, with that page's title
// Anything unknown throws: a page that names a missing label or capture must not build.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CAPTURES, THEMES } from '../../../e2e/captures/registry.ts'
import { en as shotEn } from '../../../e2e/captures/strings/en.ts'
import { es as shotEs } from '../../../e2e/captures/strings/es.ts'
import { en as appEn } from '../../../src/core/i18n/en.ts'
import { es as appEs } from '../../../src/core/i18n/es.ts'
import { SHORTCUTS, shownChords } from '../../../src/core/shortcuts.ts'
import siteEn from '../content/i18n/en.json'
import siteEs from '../content/i18n/es.json'

const APP = { en: appEn, es: appEs }
const SITE = { en: siteEn, es: siteEs }
// The captures' one theme, dark: a page shows it whatever its own theme.
const [THEME] = THEMES

/** @param {string} path a page's file path; Spanish pages live under `docs/es/` */
export function localeOf(path) {
  return path.split(sep).join('/').includes('/content/docs/es/') ? 'es' : 'en'
}

/** Where a page's Markdown is served, from its route id (`''` is the splash). */
export function markdownPath(id) {
  return `${id.replace(/\/$/, '') || 'index'}.md`
}

/** The app's label for a key in a locale; a key Spanish lacks shows the English text, as the app does. */
export function uiLabel(key, locale) {
  if (!Object.hasOwn(appEn, key)) throw new Error(`:ui[${key}] is not a key of the app's catalog`)
  return APP[locale]?.[key] ?? appEn[key]
}

const BASE = '/menkar/'

/**
 * The route id a site link points at (`''` is the splash); a link of another shape throws.
 * @param {string} href as a page writes it, `/menkar/…/`
 */
export function routeOf(href) {
  if (!href.startsWith(BASE) || !href.endsWith('/'))
    throw new Error(`::card needs a page's link, as ::card{href="/menkar/…/"}, not ${href}`)
  return href.slice(BASE.length, -1)
}

/**
 * The title of the page a site link points at, from its frontmatter; a link to no page throws.
 * @param {string} href
 * @param {string} docs the docs folder
 */
export function pageTitle(href, docs) {
  const path = routeOf(href)
  const files = path ? [`${path}.md`, `${path}/index.md`] : ['index.md']
  const file = files.map((name) => join(docs, name)).find((name) => existsSync(name))
  if (file === undefined) throw new Error(`::card{href="${href}"} is no page of the site`)
  const title = /^---\n[\s\S]*?^title: *(.+?) *$/m.exec(readFileSync(file, 'utf8'))?.[1]
  if (title === undefined) throw new Error(`${file} has no title`)
  return title.replace(/^(['"])(.*)\1$/, '$2')
}

/** mdast for the HTML page: a bordered link with a label, the page's title and an arrow. */
export function cardForPage(href, locale, docs) {
  const span = (className, value) => ({
    type: 'menkarCardPart',
    data: { hName: 'span', hProperties: { className: [className] } },
    children: [{ type: 'text', value }],
  })
  return [
    {
      type: 'menkarCard',
      data: { hName: 'a', hProperties: { href, className: ['menkar-card', 'not-content'] } },
      children: [
        {
          type: 'menkarCardText',
          data: { hName: 'span', hProperties: { className: ['menkar-card-text'] } },
          children: [
            span('menkar-card-label', siteString('menkar.card', locale)),
            span('menkar-card-title', pageTitle(href, docs)),
          ],
        },
        {
          type: 'menkarCardArrow',
          data: {
            hName: 'span',
            hProperties: { className: ['menkar-card-arrow'], ariaHidden: 'true' },
          },
          children: [{ type: 'text', value: '→' }],
        },
      ],
    },
  ]
}

/** mdast for the `.md`: a paragraph with the link, the page's title as its text. */
export function cardForMarkdown(href, title) {
  return [
    {
      type: 'paragraph',
      children: [{ type: 'link', url: href, children: [{ type: 'text', value: title }] }],
    },
  ]
}

function siteString(key, locale) {
  const text = SITE[locale]?.[key] ?? SITE.en[key]
  if (text === undefined) throw new Error(`the site has no string ${key}`)
  return text
}

/**
 * The extensions over one registry. A test passes its own registry and alt texts; the build uses
 * the real ones.
 */
export function createMenkar({
  captures = CAPTURES,
  alts = { en: shotEn, es: shotEs },
  capturesDir = fileURLToPath(new URL('../assets/captures', import.meta.url)),
} = {}) {
  const slugs = new Set(captures.map((capture) => capture.slug))

  function alt(slug, locale) {
    if (!slugs.has(slug)) throw new Error(`shot:${slug} is not in the capture registry`)
    const text = alts[locale]?.[`alt:${slug}`]
    if (!text) throw new Error(`shot:${slug} has no alt text in ${locale}`)
    return text
  }

  /** The file of a capture, absolute. */
  function captureFile(slug, locale) {
    return join(capturesDir, locale, THEME, `${slug}.png`)
  }

  /** mdast for the HTML page: the capture of the page's locale. */
  function shotForPage(slug, locale, pagePath) {
    const text = alt(slug, locale)
    const url = relative(dirname(pagePath), captureFile(slug, locale)).split(sep).join('/')
    return [{ type: 'image', url, alt: text }]
  }

  /** mdast for the `.md`: the same image, at the URL `imageUrl(path)` gives for its path under the
   *  captures folder (`<locale>/<theme>/<slug>.png`). */
  function shotForMarkdown(slug, locale, imageUrl) {
    return {
      type: 'image',
      url: imageUrl(`${locale}/${THEME}/${slug}.png`),
      alt: alt(slug, locale),
    }
  }

  return { shotForPage, shotForMarkdown, captureFile }
}

export function uiNode(key, locale) {
  return { type: 'strong', children: [{ type: 'text', value: uiLabel(key, locale) }] }
}

const KEY_SYSTEMS = ['linux', 'mac']

/** The keyboard table: a heading and a table per group, in the order the app lists them. */
export function shortcutsNodes(locale) {
  const groups = [...new Set(SHORTCUTS.map((shortcut) => shortcut.group))]
  const cell = (children) => ({ type: 'tableCell', children })
  return groups.flatMap((group) => [
    {
      type: 'heading',
      depth: 2,
      children: [{ type: 'text', value: uiLabel(`shortcutGroup.${group}`, locale) }],
    },
    {
      type: 'table',
      align: [null, null, null],
      children: [
        {
          type: 'tableRow',
          children: [
            cell([{ type: 'text', value: siteString('menkar.shortcuts.action', locale) }]),
            ...KEY_SYSTEMS.map((system) =>
              cell([{ type: 'text', value: siteString(`menkar.shortcuts.${system}`, locale) }]),
            ),
          ],
        },
        ...SHORTCUTS.filter((shortcut) => shortcut.group === group).map((shortcut) => ({
          type: 'tableRow',
          children: [
            cell([{ type: 'text', value: uiLabel(shortcut.description, locale) }]),
            ...KEY_SYSTEMS.map((system) =>
              cell(
                shownChords(shortcut, system).flatMap((caps, index) => [
                  ...(index > 0 ? [{ type: 'text', value: ', ' }] : []),
                  { type: 'inlineCode', value: caps.join('+') },
                ]),
              ),
            ),
          ],
        })),
      ],
    },
  ])
}

function directiveKey(node) {
  const text = (node.children ?? []).map((child) => child.value ?? '').join('')
  if (!text) throw new Error(':ui needs a key, as :ui[key]')
  return text
}

/**
 * Replaces each extension in an mdast tree through `replace(node, nodes)`; shared by the HTML
 * plugin and the `.md` endpoint. `shot(slug)` returns the nodes for a capture, `card(href)` those for
 * a card.
 */
export function transformNode(node, { locale, shot, card }) {
  if (node.type === 'textDirective') {
    if (node.name !== 'ui') return undefined
    return [uiNode(directiveKey(node), locale)]
  }
  if (node.type === 'leafDirective') {
    if (node.name === 'shortcuts') return shortcutsNodes(locale)
    if (node.name !== 'card') return undefined
    const href = node.attributes?.href
    if (!href) throw new Error('::card needs a link, as ::card{href="/menkar/…/"}')
    if (!card) throw new Error('::card is not rendered here')
    return card(href)
  }
  if (node.type === 'image' && node.url.startsWith('shot:')) {
    const nodes = shot(node.url.slice('shot:'.length))
    return Array.isArray(nodes) ? nodes : [nodes]
  }
  return undefined
}

/** The docs folder a page's file lies in. */
function docsOf(pagePath) {
  const posix = pagePath.split(sep).join('/')
  const at = posix.indexOf('/content/docs/')
  if (at < 0) throw new Error(`${pagePath} is not under content/docs/`)
  return posix.slice(0, at + '/content/docs/'.length)
}

/** The Sätteri mdast plugin of the HTML build. */
export function menkarPlugin(options) {
  const menkar = createMenkar(options)
  return ({ fileURL }) => {
    if (!fileURL) return null
    const pagePath = fileURLToPath(fileURL)
    const locale = localeOf(pagePath)
    const context = {
      locale,
      shot: (slug) => menkar.shotForPage(slug, locale, pagePath),
      card: (href) => cardForPage(href, locale, docsOf(pagePath)),
    }
    const visit = (node, ctx) => {
      const nodes = transformNode(node, context)
      if (nodes) ctx.replaceNode(node, nodes)
    }
    return { name: 'menkar', textDirective: visit, leafDirective: visit, image: visit }
  }
}
