// T19 — main and the renderer agree on what a preparation to quit shows: every state of a project's
// line has its text in every catalog, and every variant of the close card main sends is one the
// renderer draws (decision 1.258).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, test } from 'vitest'
import { en } from '../../../src/core/i18n/en'
import { es } from '../../../src/core/i18n/es'
import {
  CLOSE_CARD_VARIANTS,
  QUIT_LINE_KEYS,
  QUIT_LINE_KINDS,
} from '../../../src/core/orchestration/quit-view'

const ROOT = join(import.meta.dirname, '..', '..', '..')

function source(path: string): ts.SourceFile {
  const text = readFileSync(join(ROOT, path), 'utf8')
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
}

// The string literals `variant` is compared with in a function, `variant === '…'`.
function comparedVariants(file: ts.SourceFile, fn: string): string[] {
  const found: string[] = []
  const inFunction = (node: ts.Node): void => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
      ts.isIdentifier(node.left) &&
      node.left.text === 'variant' &&
      ts.isStringLiteral(node.right)
    )
      found.push(node.right.text)
    ts.forEachChild(node, inFunction)
  }
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === fn) inFunction(node)
    else ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

// Every string literal of a file.
function literals(file: ts.SourceFile): Set<string> {
  const found = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node)) found.add(node.text)
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

describe('the strip and the card, main and renderer', () => {
  test("every state of a project's line has its text, in English and Spanish", () => {
    expect(QUIT_LINE_KINDS.length).toBe(10)
    expect(Object.keys(QUIT_LINE_KEYS).sort()).toEqual([...QUIT_LINE_KINDS].sort())
    for (const key of Object.values(QUIT_LINE_KEYS)) {
      expect(en).toHaveProperty([key])
      expect(es).toHaveProperty([key])
    }
  })

  test("every card variant main sends is one the renderer draws, today's card the rest", () => {
    const drawn = comparedVariants(source('src/renderer/app.ts'), 'confirmClose')
    expect(drawn.length).toBeGreaterThan(0)
    expect([...drawn, 'ordinary'].sort()).toEqual([...CLOSE_CARD_VARIANTS].sort())
    const sent = literals(source('src/main/workspace.ts'))
    for (const variant of CLOSE_CARD_VARIANTS) expect(sent.has(variant)).toBe(true)
  })
})
