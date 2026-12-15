// Rules about the shape of the code, checked by parsing the sources with the TypeScript compiler
// API: a grep would miss `globalThis.Date.now` spelled over two lines and flag the words inside a
// comment or a string.
import { readdirSync, readFileSync } from 'node:fs'
import { join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const CLOCK = 'src/core/clock.ts'
const LOG = 'src/core/log.ts'
const ANY_REASON = /biome-ignore lint\/suspicious\/noExplicitAny: \S/
// Where the operating system is asked. `src/main/platform/` chooses each system's implementation;
// the rest run before it or outside main.
const ASKS_SYSTEM = /^src\/(main\/(index\.ts|platform\/.*)|core\/(paths|launch)\.ts|preload\/.*)$/
const AGENTS_CORE = 'src/core/agents'
const AGENTS_MAIN = 'src/main/agents'
const IDS = `${AGENTS_CORE}/ids.ts`
const DESCRIPTORS = `${AGENTS_CORE}/descriptors.ts`
const REGISTRIES = [`${AGENTS_CORE}/registry.ts`, `${AGENTS_MAIN}/registry.ts`]
const DEFAULTS = new Set(['DEFAULT_AGENT', 'CLASSIFIER_AGENT'])
const AGENT_RULES = new Set([
  'agent-literal',
  'agent-property',
  'agent-identifier',
  'agent-import',
  'agent-default',
  'descriptors-node-free',
])

/**
 * Sites of the agent rules that are known, counted per file and rule. A file fails when it has more
 * hits than its entry, so a count only goes down: each block that moves an agent's code behind its
 * kit lowers the entries of the files it owns.
 * @type {Readonly<Record<string, Readonly<Record<string, { count: number, reason: string }>>>>}
 */
export const ALLOWED = {
  'src/core/agentstate/mirror.ts': {
    'agent-identifier': { count: 1, reason: "permanent: the terminal's cursor row, not the agent" },
  },
  'src/core/chat/processes.ts': {
    'agent-identifier': {
      count: 1,
      reason:
        "tests import it by this name (§2.11, P0 rewrites no test); moves into its agent's folder with its test after P0.8",
    },
  },
  'src/core/chat/protocol.ts': {
    'agent-identifier': {
      count: 4,
      reason:
        "tests import it by this name (§2.11, P0 rewrites no test); moves into its agent's folder with its test after P0.8",
    },
  },
  'src/core/classifier/input.ts': {
    'agent-identifier': {
      count: 1,
      reason: "permanent: Claude Code's own variable; only `claude -p` classifies until P4 (1.161)",
    },
  },
  'src/core/classifier/run.ts': {
    'agent-identifier': {
      count: 2,
      reason:
        "tests import it by this name (§2.11, P0 rewrites no test); moves into its agent's folder with its test after P0.8",
    },
  },
  'src/core/context/files.ts': {
    'agent-identifier': {
      count: 1,
      reason:
        "tests import it by this name (§2.11, P0 rewrites no test); moves into its agent's folder with its test after P0.8",
    },
  },
  'src/core/context/integrations.ts': {
    'agent-identifier': {
      count: 1,
      reason:
        "tests import it by this name (§2.11, P0 rewrites no test); moves into its agent's folder with its test after P0.8",
    },
  },
  'src/core/files/check.ts': {
    'agent-identifier': {
      count: 1,
      reason:
        "tests import it by this name (§2.11, P0 rewrites no test); moves into its agent's folder with its test after P0.8",
    },
  },
  'src/core/paths.ts': {
    'agent-identifier': {
      count: 12,
      reason:
        "after P0.8: tests/core/paths.test.ts asserts claudeProjects; the other members belong to other blocks' files",
    },
  },
  'src/core/sessions/info.ts': {
    'agent-identifier': {
      count: 1,
      reason:
        "tests import it by this name (§2.11, P0 rewrites no test); moves into its agent's folder with its test after P0.8",
    },
  },
  'src/core/sessions/service.ts': {
    'agent-identifier': {
      count: 1,
      reason:
        "tests import it by this name (§2.11, P0 rewrites no test); moves into its agent's folder with its test after P0.8",
    },
  },
  'src/core/sessions/starting.ts': {
    'agent-identifier': {
      count: 1,
      reason:
        'a stand-in SessionInfo sets the field SessionInfo names claudeNamed; goes when that field is renamed',
    },
  },
  'src/core/team/version.ts': {
    'agent-identifier': {
      count: 1,
      reason:
        'permanent: tests/core/team/version.test.ts imports claudeVersion/TEAM_FLOOR/teamFlagsAllowed from it, and tests/core/team/** stays unchanged',
    },
  },
  'src/core/usage/cache.ts': {
    'agent-literal': {
      count: 2,
      reason: "permanent: the history's SQL column `claude`, kept for its bytes",
    },
  },
  'src/core/usage/history.ts': {
    'agent-literal': {
      count: 1,
      reason: "permanent: the history's SQL column `claude`, kept for its bytes",
    },
  },
  'src/renderer/terminals.ts': {
    'agent-property': {
      count: 2,
      reason: "permanent: xterm's theme key `cursor` is the caret's colour, not the agent",
    },
  },
}

/**
 * @typedef {{ file: string, line: number, rule: string, message: string }} Violation
 * @typedef {{ ids: readonly string[], commands: Readonly<Record<string, string>> }} Roster
 */

/** @param {string} file @returns {ts.SourceFile} */
const parse = (file) =>
  ts.createSourceFile(
    file,
    readFileSync(join(ROOT, file), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  )

/**
 * The agents as the tree declares them: `AGENT_IDS` in the ids module, and each one's command in its
 * descriptor.
 * @returns {Roster}
 */
export function readRoster() {
  /** @type {string[]} */
  const ids = []
  const visit = (/** @type {ts.Node} */ node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'AGENT_IDS' &&
      node.initializer
    ) {
      let list = node.initializer
      while (ts.isAsExpression(list) || ts.isSatisfiesExpression(list)) list = list.expression
      if (ts.isArrayLiteralExpression(list))
        for (const element of list.elements)
          if (ts.isStringLiteralLike(element)) ids.push(element.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(parse(IDS))
  /** @type {Record<string, string>} */
  const commands = {}
  for (const id of ids) {
    const find = (/** @type {ts.Node} */ node) => {
      if (
        ts.isPropertyAssignment(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text === 'command' &&
        ts.isStringLiteralLike(node.initializer)
      )
        commands[id] = node.initializer.text
      ts.forEachChild(node, find)
    }
    find(parse(`${AGENTS_CORE}/${id}/descriptor.ts`))
  }
  return { ids, commands }
}

/** @param {string} name */
const wordsOf = (name) =>
  (name.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+/g) ?? []).map((word) => word.toLowerCase())

/**
 * Which agent folder a path is in, and on which side, or null.
 * @param {string} path relative to the root, with or without its extension
 * @param {Roster} roster
 */
function agentFolderOf(path, roster) {
  const parts = path.split('/')
  if (parts.length < 4 || parts[0] !== 'src' || parts[2] !== 'agents') return null
  if (parts[1] !== 'core' && parts[1] !== 'main') return null
  const folder = parts[3] ?? ''
  const isFolder = roster.ids.includes(folder) || folder === 'shared' || parts.length >= 5
  return isFolder ? { side: parts[1], folder } : null
}

/**
 * @param {string} file path relative to the repository root, with forward slashes
 * @param {string} source
 * @param {Roster} [roster]
 * @returns {Violation[]}
 */
export function findViolations(file, source, roster = readRoster()) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const lines = source.split('\n')
  const inCore = file.startsWith('src/core/')
  const readsTime = file !== CLOCK && (file.startsWith('src/') || file.startsWith('tests/'))
  /** @type {Violation[]} */
  const found = []

  /** @param {ts.Node} node @param {string} rule @param {string} message */
  const report = (node, rule, message) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    found.push({ file, line: line + 1, rule, message })
  }

  const asksSystem = !file.startsWith('src/') || ASKS_SYSTEM.test(file)

  /** @param {ts.Node | undefined} node */
  const isProcess = (node) =>
    node !== undefined &&
    ((ts.isIdentifier(node) && node.text === 'process') ||
      (ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'globalThis' &&
        node.name.text === 'process'))

  // `process.platform`, `process['platform']`, `const { platform } = process`, and node:os's own.
  /** @param {ts.Node} node */
  const readsSystem = (node) => {
    if (ts.isPropertyAccessExpression(node))
      return isProcess(node.expression) && node.name.text === 'platform'
    if (ts.isElementAccessExpression(node))
      return (
        isProcess(node.expression) &&
        ts.isStringLiteralLike(node.argumentExpression) &&
        node.argumentExpression.text === 'platform'
      )
    if (ts.isBindingElement(node)) {
      const name = node.propertyName ?? node.name
      const from = node.parent.parent
      return (
        ts.isIdentifier(name) &&
        name.text === 'platform' &&
        ts.isVariableDeclaration(from) &&
        isProcess(from.initializer)
      )
    }
    if (ts.isImportSpecifier(node)) {
      const from = node.parent.parent.parent.moduleSpecifier
      return (
        ['platform', 'type'].includes((node.propertyName ?? node.name).text) &&
        ts.isStringLiteral(from) &&
        /^(node:)?os$/.test(from.text)
      )
    }
    return false
  }

  /** @param {ts.Node} node */
  const isDate = (node) => {
    const inner =
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'globalThis'
        ? node.name
        : node
    return ts.isIdentifier(inner) && inner.text === 'Date'
  }

  const own = agentFolderOf(file, roster)
  const inTests = file.startsWith('tests/') || file.startsWith('e2e/')
  const namesAllowed = new Set(
    inTests || file === IDS || file === DESCRIPTORS || REGISTRIES.includes(file)
      ? [...roster.ids, ...Object.values(roster.commands)]
      : own && roster.ids.includes(own.folder)
        ? [own.folder, roster.commands[own.folder] ?? own.folder]
        : [],
  )
  const ids = new Set(roster.ids.filter((id) => !namesAllowed.has(id)))
  const names = new Set(
    [...roster.ids, ...Object.values(roster.commands)].filter((name) => !namesAllowed.has(name)),
  )
  const isDescriptor =
    file === DESCRIPTORS || /^src\/core\/agents\/[^/]+\/descriptor\.ts$/.test(file)
  const readsNoKit = file.startsWith('src/renderer/') || file === 'src/core/control/server.ts'
  const defaultsAllowed = file === IDS || REGISTRIES.includes(file)

  /** @param {ts.Node} node @param {string} target */
  const checkAgentImport = (node, target) => {
    const typeOnly = ts.isImportDeclaration(node) && node.importClause?.isTypeOnly === true
    const into = agentFolderOf(target, roster)
    const bare = target.replace(/\.(ts|mts|cts|js|mjs)$/, '').replace(/\/index$/, '')
    if (into && into.folder !== 'shared' && !inTests) {
      const fromRegistry = file === `src/${into.side}/agents/registry.ts`
      const fromDescriptors =
        file === DESCRIPTORS && bare === `${AGENTS_CORE}/${into.folder}/descriptor`
      const fromOwn = own !== null && own.folder === into.folder
      if (!fromRegistry && !fromDescriptors && !fromOwn)
        report(node, 'agent-import', `${into.folder}'s folder imported outside its registry`)
    }
    if (isDescriptor && !typeOnly) {
      const descriptorFile = /^src\/core\/agents\/[^/]+\/descriptor$/.test(bare)
      if (!descriptorFile && bare !== `${AGENTS_CORE}/ids`)
        report(node, 'descriptors-node-free', `a descriptor imports '${target}'`)
    }
    if (readsNoKit && !typeOnly) {
      const isRegistry = REGISTRIES.some((registry) => bare === registry.replace(/\.ts$/, ''))
      const isKit = into !== null && !/\/descriptor$/.test(bare)
      if (isRegistry || isKit)
        report(
          node,
          'descriptors-node-free',
          `'${target}' brings a kit where only descriptors may go`,
        )
    }
  }

  /** @param {ts.Node} node @param {string} specifier */
  const checkImport = (node, specifier) => {
    const target = specifier.startsWith('.') ? posix.join(posix.dirname(file), specifier) : null
    if (target !== null) checkAgentImport(node, target)
    else if (isDescriptor)
      report(node, 'descriptors-node-free', `a descriptor imports '${specifier}'`)
    if (!inCore) return
    if (specifier === 'electron' || specifier.startsWith('electron/')) {
      report(node, 'core-imports-electron', `src/core imports '${specifier}'`)
    } else if (target !== null) {
      if (!target.startsWith('src/core/') && target !== 'src/core') {
        report(node, 'core-imports-outside', `src/core imports '${specifier}', outside src/core`)
      }
    }
  }

  /** @param {ts.Node | undefined} node */
  const isDefaultAgent = (node) => {
    if (!node) return false
    if (ts.isIdentifier(node)) return DEFAULTS.has(node.text)
    return ts.isPropertyAccessExpression(node) && DEFAULTS.has(node.name.text)
  }

  /** @param {ts.Node} node */
  const isNameSlot = (node) =>
    ts.isPropertyAssignment(node) ||
    ts.isPropertySignature(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isMethodSignature(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ts.isEnumMember(node)

  const COMPARISONS = new Set([
    ts.SyntaxKind.EqualsEqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsToken,
  ])

  /** @param {ts.Node} node */
  const visitAgents = (node) => {
    const parent = node.parent
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const asName =
        parent &&
        ((isNameSlot(parent) && /** @type {{ name?: ts.Node }} */ (parent).name === node) ||
          (ts.isElementAccessExpression(parent) && parent.argumentExpression === node))
      const isModule =
        parent &&
        (ts.isImportDeclaration(parent) ||
          ts.isExportDeclaration(parent) ||
          ts.isExternalModuleReference(parent) ||
          (ts.isCallExpression(parent) &&
            (parent.expression.kind === ts.SyntaxKind.ImportKeyword ||
              (ts.isIdentifier(parent.expression) && parent.expression.text === 'require'))) ||
          (ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent)))
      if (asName) {
        if (ids.has(node.text)) report(node, 'agent-property', `'${node.text}' used as a key`)
      } else if (!isModule && names.has(node.text)) {
        report(node, 'agent-literal', `the agent '${node.text}' named`)
      }
    }
    if (ts.isIdentifier(node) && parent) {
      if (ts.isPropertyAccessExpression(parent) && parent.name === node) {
        if (ids.has(node.text)) report(node, 'agent-property', `.${node.text} read by name`)
      } else if (isNameSlot(parent) && /** @type {{ name?: ts.Node }} */ (parent).name === node) {
        if (ids.has(node.text)) report(node, 'agent-property', `'${node.text}' used as a key`)
        else if (wordsOf(node.text).some((word) => ids.has(word)))
          report(node, 'agent-identifier', `'${node.text}' is named after an agent`)
      } else if (
        (ts.isVariableDeclaration(parent) ||
          ts.isParameter(parent) ||
          ts.isFunctionDeclaration(parent) ||
          ts.isFunctionExpression(parent) ||
          ts.isClassDeclaration(parent) ||
          ts.isClassExpression(parent) ||
          ts.isInterfaceDeclaration(parent) ||
          ts.isTypeAliasDeclaration(parent) ||
          ts.isEnumDeclaration(parent) ||
          ts.isTypeParameterDeclaration(parent) ||
          ts.isBindingElement(parent)) &&
        /** @type {{ name?: ts.Node }} */ (parent).name === node &&
        wordsOf(node.text).some((word) => ids.has(word))
      ) {
        report(node, 'agent-identifier', `'${node.text}' is named after an agent`)
      }
    }
    if (!defaultsAllowed) {
      if (
        ts.isBinaryExpression(node) &&
        COMPARISONS.has(node.operatorToken.kind) &&
        (isDefaultAgent(node.left) || isDefaultAgent(node.right))
      )
        report(node, 'agent-default', 'compared to the default agent')
      if (ts.isSwitchStatement(node) && isDefaultAgent(node.expression))
        report(node, 'agent-default', 'switched on the default agent')
      if (ts.isCaseClause(node) && isDefaultAgent(node.expression))
        report(node, 'agent-default', 'the default agent as a case')
    }
  }

  /** @param {ts.Node} node */
  const visit = (node) => {
    if (readsTime) {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'now' &&
        isDate(node.expression.expression)
      ) {
        report(node, 'time-outside-clock', `Date.now() outside ${CLOCK}`)
      }
      if (
        ts.isNewExpression(node) &&
        isDate(node.expression) &&
        (node.arguments ?? []).length === 0
      ) {
        report(node, 'time-outside-clock', `new Date() outside ${CLOCK}`)
      }
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      checkImport(node, node.moduleSpecifier.text)
    }
    if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const [arg] = node.arguments
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require'
      if ((isDynamicImport || isRequire) && arg && ts.isStringLiteralLike(arg))
        checkImport(node, arg.text)
    }
    if (
      file !== LOG &&
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'console'
    ) {
      report(node, 'console-outside-log', `console.${node.name.text} outside ${LOG}`)
    }
    if (!asksSystem && readsSystem(node))
      report(
        node,
        'system-outside-platform',
        'the operating system asked outside src/main/platform/',
      )
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
      const justified = ANY_REASON.test(lines[line] ?? '') || ANY_REASON.test(lines[line - 1] ?? '')
      if (!justified) report(node, 'no-any', '`any` without a line-scoped reason')
    }
    visitAgents(node)
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return found
}

/**
 * The hits a file has beyond what `allowed` counts for it. Only the agent rules can be counted.
 * @param {Violation[]} violations
 * @param {Readonly<Record<string, Readonly<Record<string, { count: number }>>>>} allowed
 */
export function overAllowed(violations, allowed) {
  /** @type {Map<string, { file: string, rule: string, count: number }>} */
  const tally = new Map()
  for (const v of violations) {
    const key = `${v.file}\0${v.rule}`
    const entry = tally.get(key) ?? { file: v.file, rule: v.rule, count: 0 }
    entry.count += 1
    tally.set(key, entry)
  }
  return [...tally.values()]
    .map((entry) => ({
      ...entry,
      allowed: AGENT_RULES.has(entry.rule) ? (allowed[entry.file]?.[entry.rule]?.count ?? 0) : 0,
    }))
    .filter((entry) => entry.count > entry.allowed)
}

// Where an import cycle is a failure. The renderer's modules call back into `app.ts`, its hub, on
// purpose; its tsc sees no Node and it loads as one bundle.
const ACYCLIC = /^src\/(core|main)\//

/**
 * The relative imports of a file that run when it loads, resolved to tree paths: `import type`, an
 * import whose names are all `type`, and `import()` are left out, since none runs at load.
 * @param {string} file @param {string} source @param {ReadonlySet<string>} known
 * @returns {string[]}
 */
export function loadImports(file, source, known) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  /** @type {string[]} */
  const out = []
  for (const node of sf.statements) {
    if (!(ts.isImportDeclaration(node) || ts.isExportDeclaration(node))) continue
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue
    const spec = node.moduleSpecifier.text
    if (!spec.startsWith('.')) continue
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause
      if (clause?.isTypeOnly) continue
      const named = clause?.namedBindings
      if (
        clause &&
        !clause.name &&
        named &&
        ts.isNamedImports(named) &&
        named.elements.length > 0 &&
        named.elements.every((e) => e.isTypeOnly)
      )
        continue
    } else if (node.isTypeOnly) continue
    const base = posix.normalize(posix.join(posix.dirname(file), spec))
    const target = [base, `${base}.ts`, `${base}/index.ts`].find((path) => known.has(path))
    if (target) out.push(target)
  }
  return out
}

/**
 * The import cycles among the files `ACYCLIC` covers, each as its files in import order, the first
 * repeated at the end; one per strongly connected group, so a tangle is reported once.
 * @param {ReadonlyMap<string, readonly string[]>} graph
 * @returns {string[][]}
 */
export function findCycles(graph) {
  const inScope = (file) => ACYCLIC.test(file)
  const edges = (file) => (graph.get(file) ?? []).filter(inScope)
  // Tarjan's strongly connected components, iterative so a deep chain cannot overflow the stack.
  let next = 0
  /** @type {Map<string, number>} */
  const index = new Map()
  /** @type {Map<string, number>} */
  const low = new Map()
  /** @type {string[]} */
  const stack = []
  const onStack = new Set()
  /** @type {string[][]} */
  const groups = []
  for (const start of [...graph.keys()].filter(inScope).sort()) {
    if (index.has(start)) continue
    /** @type {{ file: string, i: number }[]} */
    const frames = [{ file: start, i: 0 }]
    index.set(start, next)
    low.set(start, next++)
    stack.push(start)
    onStack.add(start)
    while (frames.length > 0) {
      const frame = frames[frames.length - 1]
      const out = edges(frame.file)
      if (frame.i < out.length) {
        const to = out[frame.i++]
        if (!index.has(to)) {
          index.set(to, next)
          low.set(to, next++)
          stack.push(to)
          onStack.add(to)
          frames.push({ file: to, i: 0 })
        } else if (onStack.has(to))
          low.set(frame.file, Math.min(low.get(frame.file) ?? 0, index.get(to) ?? 0))
        continue
      }
      frames.pop()
      const parent = frames[frames.length - 1]
      if (parent)
        low.set(parent.file, Math.min(low.get(parent.file) ?? 0, low.get(frame.file) ?? 0))
      if (low.get(frame.file) !== index.get(frame.file)) continue
      /** @type {string[]} */
      const group = []
      let file
      do {
        file = /** @type {string} */ (stack.pop())
        onStack.delete(file)
        group.push(file)
      } while (file !== frame.file)
      const self = group.length === 1 && edges(group[0]).includes(group[0])
      if (group.length > 1 || self) groups.push(group)
    }
  }
  return groups.map((group) => {
    const members = new Set(group)
    const first = [...group].sort()[0]
    // The shortest way back to the first file, so the message names one real loop.
    /** @type {Map<string, string>} */
    const from = new Map()
    const queue = [first]
    while (queue.length > 0) {
      const file = /** @type {string} */ (queue.shift())
      for (const to of edges(file)) {
        if (!members.has(to) || from.has(to)) continue
        from.set(to, file)
        if (to === first) {
          queue.length = 0
          break
        }
        queue.push(to)
      }
    }
    const loop = [first]
    for (let file = from.get(first); file && file !== first; file = from.get(file))
      loop.unshift(file)
    loop.unshift(first)
    return loop
  })
}

/** @param {string} dir @returns {string[]} */
function sources(dir) {
  /** @type {string[]} */
  const out = []
  let entries
  try {
    entries = readdirSync(join(ROOT, dir), { withFileTypes: true })
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return out
    throw error
  }
  for (const entry of entries) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) out.push(...sources(path))
    else if (/\.(ts|mts|cts)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(path)
  }
  return out
}

function main() {
  const files = ['src', 'tests', 'e2e'].flatMap(sources)
  if (!files.includes(CLOCK)) {
    console.error(`check-code-rules: ${CLOCK} not found; the scan is looking in the wrong place`)
    process.exit(1)
  }
  const roster = readRoster()
  if (roster.ids.length === 0 || roster.ids.some((id) => !roster.commands[id])) {
    console.error(
      `check-code-rules: the agents could not be read from ${IDS} and their descriptors`,
    )
    process.exit(1)
  }
  const violations = files.flatMap((file) =>
    findViolations(file, readFileSync(join(ROOT, file), 'utf8'), roster),
  )
  const known = new Set(files)
  const graph = new Map(
    files.map((file) => [file, loadImports(file, readFileSync(join(ROOT, file), 'utf8'), known)]),
  )
  const cycles = findCycles(graph)
  for (const cycle of cycles) console.error(`${cycle[0]}: [import-cycle] ${cycle.join(' -> ')}`)
  const over = overAllowed(violations, ALLOWED)
  for (const { file, rule, count, allowed } of over) {
    for (const v of violations.filter((v) => v.file === file && v.rule === rule))
      console.error(`${v.file}:${v.line}: [${v.rule}] ${v.message}`)
    if (allowed > 0) console.error(`  ${file}: ${count} [${rule}] where ALLOWED counts ${allowed}`)
  }
  if (over.length > 0 || cycles.length > 0) {
    console.error(
      `check-code-rules: ${over.length} rule(s) broken and ${cycles.length} import cycle(s) in ${files.length} file(s)`,
    )
    process.exit(1)
  }
  console.log(`check-code-rules: ${files.length} file(s) clean`)
}

if (process.argv[1] && relative(process.argv[1], fileURLToPath(import.meta.url)) === '') main()
