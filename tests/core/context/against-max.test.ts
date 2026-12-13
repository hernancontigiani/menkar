// Every percentage Menkar shows counts against the maximum context wanted: a reading's own
// percentage is read only where the maximum is applied (levels.ts), where readings are made and
// compared (reading.ts), and in the agents' readers. Read from the source with the TypeScript
// compiler, by the type of what is read, not by the property's name.
import { readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import ts from 'typescript'
import { expect, test } from 'vitest'

const SRC = resolve('src')
const TYPES = join(SRC, 'core', 'context', 'types.ts')

const ALLOWED = (file: string): boolean =>
  file === 'core/context/levels.ts' ||
  file === 'core/context/reading.ts' ||
  file.startsWith('core/agents/')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.ts$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [path] : []
  })
}

// The Reading interface, or a type made of it (a union with null, an intersection).
function isReading(type: ts.Type): boolean {
  if (type.isUnionOrIntersection()) return type.types.some(isReading)
  const declaration = type.getSymbol()?.declarations?.[0]
  return (
    declaration !== undefined &&
    ts.isInterfaceDeclaration(declaration) &&
    declaration.name.text === 'Reading' &&
    resolve(declaration.getSourceFile().fileName) === TYPES
  )
}

function rawReads(): { files: number; reads: string[] } {
  const files = sources(SRC)
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    noEmit: true,
    strict: true,
    skipLibCheck: true,
    types: [],
  })
  const checker = program.getTypeChecker()
  const reads: string[] = []
  for (const file of files) {
    const name = relative(SRC, file)
    const sf = program.getSourceFile(file)
    if (!sf) continue
    const visit = (node: ts.Node) => {
      const read =
        (ts.isPropertyAccessExpression(node) &&
          node.name.text === 'percentage' &&
          isReading(checker.getTypeAtLocation(node.expression))) ||
        (ts.isBindingElement(node) &&
          ts.isObjectBindingPattern(node.parent) &&
          (node.propertyName ?? node.name).getText(sf) === 'percentage' &&
          isReading(checker.getTypeAtLocation(node.parent)))
      if (read && !ALLOWED(name)) {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
        reads.push(`${name}:${line + 1}`)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return { files: files.length, reads }
}

test("no module outside the allowed ones reads a reading's own percentage", () => {
  const { files, reads } = rawReads()
  expect(files).toBeGreaterThan(200)
  expect(reads).toEqual([])
}, 60_000)
