// The site's Markdown extensions, over a registry of the test's own: a capture resolves to its dark
// image in the page's locale, whatever the page's theme, a label to the app's text, and anything unknown throws, so a
// page that names it does not build.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  cardForMarkdown,
  cardForPage,
  createMenkar,
  localeOf,
  markdownPath,
  pageTitle,
  shortcutsNodes,
  transformNode,
  uiLabel,
} from '../../site/src/remark/menkar.mjs'
import { en as appEn } from '../../src/core/i18n/en'
import { es as appEs } from '../../src/core/i18n/es'
import { SHORTCUTS } from '../../src/core/shortcuts'

const CAPTURES_DIR = '/repo/site/src/assets/captures'
const menkar = createMenkar({
  captures: [{ slug: 'board-demo' }, { slug: 'no-alt' }],
  alts: {
    en: { 'alt:board-demo': 'The Board with three tasks' },
    es: { 'alt:board-demo': 'El Tablero con tres tareas' },
  },
  capturesDir: CAPTURES_DIR,
})

describe('shot:', () => {
  test('a page shows the dark image of its locale, in either theme, with nothing hiding it', () => {
    const nodes = menkar.shotForPage(
      'board-demo',
      'es',
      '/repo/site/src/content/docs/es/orchestration/board.md',
    )
    expect(nodes).toEqual([
      {
        type: 'image',
        url: '../../../../assets/captures/es/dark/board-demo.png',
        alt: 'El Tablero con tres tareas',
      },
    ])
  })

  test("a page's Markdown shows the dark image at the URL the build gives it", () => {
    const node = menkar.shotForMarkdown('board-demo', 'en', (path) => `https://example.com/${path}`)
    expect(node).toEqual({
      type: 'image',
      url: 'https://example.com/en/dark/board-demo.png',
      alt: 'The Board with three tasks',
    })
  })

  test('a slug outside the registry, or one without its alt text, fails the build', () => {
    expect(() => menkar.shotForPage('nowhere', 'en', '/repo/site/src/content/docs/a.md')).toThrow(
      'shot:nowhere is not in the capture registry',
    )
    expect(() => menkar.shotForMarkdown('no-alt', 'es', (path) => path)).toThrow(
      'shot:no-alt has no alt text in es',
    )
  })

  test('an image node with a shot: URL is replaced, any other image is left alone', () => {
    const context = {
      locale: 'en' as const,
      shot: (slug: string) => menkar.shotForMarkdown(slug, 'en', (path) => `/${path}`),
    }
    expect(transformNode({ type: 'image', url: 'shot:board-demo', alt: '' }, context)).toEqual([
      { type: 'image', url: '/en/dark/board-demo.png', alt: 'The Board with three tasks' },
    ])
    expect(transformNode({ type: 'image', url: './plain.png', alt: '' }, context)).toBeUndefined()
  })
})

describe(':ui[key]', () => {
  const context = { locale: 'es' as const, shot: () => [] }

  test("renders the app's label in the page's locale, bold", () => {
    expect(
      transformNode(
        { type: 'textDirective', name: 'ui', children: [{ type: 'text', value: 'board.button' }] },
        context,
      ),
    ).toEqual([{ type: 'strong', children: [{ type: 'text', value: appEs['board.button'] }] }])
    expect(uiLabel('board.button', 'en')).toBe(appEn['board.button'])
  })

  test('an unknown key fails the build', () => {
    expect(() =>
      transformNode(
        { type: 'textDirective', name: 'ui', children: [{ type: 'text', value: 'board.nope' }] },
        context,
      ),
    ).toThrow(":ui[board.nope] is not a key of the app's catalog")
  })

  test('another directive is left for Starlight', () => {
    expect(transformNode({ type: 'textDirective', name: 'kbd', children: [] }, context)).toBe(
      undefined,
    )
  })
})

describe('::card', () => {
  const docs = mkdtempSync(join(tmpdir(), 'menkar-docs-'))
  mkdirSync(join(docs, 'es/orchestration'), { recursive: true })
  writeFileSync(
    join(docs, 'es/orchestration/index.md'),
    '---\ntitle: Dejá que una sesión dirija\n---\n',
  )
  writeFileSync(join(docs, 'es/orchestration/board.md'), "---\ntitle: 'Mirá todo'\n---\n")

  test("shows the linked page's own title, from a folder's index or a page", () => {
    expect(pageTitle('/menkar/es/orchestration/', docs)).toBe('Dejá que una sesión dirija')
    expect(pageTitle('/menkar/es/orchestration/board/', docs)).toBe('Mirá todo')
  })

  test('a link to no page, or not to the site, fails the build', () => {
    expect(() => pageTitle('/menkar/es/nowhere/', docs)).toThrow('is no page of the site')
    expect(() => pageTitle('https://example.com/', docs)).toThrow("::card needs a page's link")
  })

  test('the page gets a link with the label, the title and an arrow; the .md a plain link', () => {
    const [card] = cardForPage('/menkar/es/orchestration/board/', 'es', docs)
    expect(card?.data).toEqual({
      hName: 'a',
      hProperties: {
        href: '/menkar/es/orchestration/board/',
        className: ['menkar-card', 'not-content'],
      },
    })
    expect(JSON.stringify(card)).toContain('"value":"Leé más"')
    expect(JSON.stringify(card)).toContain('"value":"Mirá todo"')
    expect(cardForMarkdown('/menkar/es/orchestration/board/', 'Mirá todo')).toEqual([
      {
        type: 'paragraph',
        children: [
          {
            type: 'link',
            url: '/menkar/es/orchestration/board/',
            children: [{ type: 'text', value: 'Mirá todo' }],
          },
        ],
      },
    ])
  })

  test('the directive goes through the context, and needs its link', () => {
    const context = {
      locale: 'en' as const,
      shot: () => [],
      card: (href: string) => cardForMarkdown(href, 'T'),
    }
    const node = {
      type: 'leafDirective',
      name: 'card',
      attributes: { href: '/menkar/' },
      children: [],
    }
    expect(transformNode(node, context)).toEqual(cardForMarkdown('/menkar/', 'T'))
    expect(() => transformNode({ ...node, attributes: {} }, context)).toThrow('::card needs a link')
  })
})

describe('::shortcuts', () => {
  test("lists every key the app handles, a heading and a table per group, in the app's order", () => {
    const nodes = shortcutsNodes('en')
    const groups = [...new Set(SHORTCUTS.map((shortcut) => shortcut.group))]
    const headings = nodes.filter((node) => node.type === 'heading')
    expect(headings.map((node) => (node.children as { value: string }[])[0]?.value)).toEqual(
      groups.map((group) => appEn[`shortcutGroup.${group}` as keyof typeof appEn]),
    )
    const rows = nodes
      .filter((node) => node.type === 'table')
      .flatMap((table) => (table.children as unknown[]).slice(1))
    expect(rows).toHaveLength(SHORTCUTS.length)
  })

  test("shows each row's keys on Linux and on a Mac, in two columns", () => {
    const text = (node: unknown): string =>
      typeof node === 'object' && node !== null
        ? ((node as { value?: string }).value ??
          ((node as { children?: unknown[] }).children ?? []).map(text).join(''))
        : ''
    const [table] = shortcutsNodes('es').filter((node) => node.type === 'table')
    const [header, ...rows] = (table?.children ?? []) as unknown[]
    expect(((header as { children: unknown[] }).children ?? []).map(text)).toEqual([
      'Acción',
      'Linux',
      'macOS',
    ])
    const newSession = rows.find(
      (row) => text((row as { children: unknown[] }).children[0]) === appEs['shortcut.newSession'],
    ) as { children: unknown[] }
    expect(newSession.children.slice(1).map(text)).toEqual(['Ctrl+Shift+T', 'Cmd+T'])
  })
})

describe('paths', () => {
  test('a Spanish page is one under docs/es/', () => {
    expect(localeOf('/repo/site/src/content/docs/es/start/install.md')).toBe('es')
    expect(localeOf('/repo/site/src/content/docs/start/install.md')).toBe('en')
  })

  test("a page's Markdown is served beside it, the splash's at index.md", () => {
    expect(markdownPath('')).toBe('index.md')
    expect(markdownPath('es')).toBe('es.md')
    expect(markdownPath('start/install')).toBe('start/install.md')
  })
})
