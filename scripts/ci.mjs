// The local gate: each step in order, stopping at the first red. `node scripts/ci.mjs '<step>'`
// runs that step alone.
import { spawnSync } from 'node:child_process'

/** @type {[string, string[], Record<string, string>?][]} */
const steps = [
  ['biome', ['npx', 'biome', 'ci', '.']],
  ['tsc', ['npm', 'run', '--silent', 'typecheck']],
  // CI=1: Vitest writes no missing snapshot and fails on it instead.
  ['vitest', ['npx', 'vitest', 'run'], { CI: '1' }],
  ['code rules', ['node', 'scripts/check-code-rules.mjs']],
  ['i18n', ['node', 'scripts/check-i18n.mjs']],
  ['test integrity', ['node', 'scripts/check-test-integrity.mjs']],
  ['flaky quarantine', ['node', 'scripts/check-flaky.mjs']],
  ['history', ['node', 'scripts/nothing-lost.mjs']],
]

function main() {
  const only = process.argv[2]
  if (only !== undefined && !steps.some(([name]) => name === only)) {
    console.error(`✗ ci: no step '${only}'`)
    process.exit(2)
  }
  for (const [name, run, env] of steps) {
    if (only !== undefined && name !== only) continue
    console.log(`\n▶ ${name}`)
    const { status } = spawnSync(run[0] ?? '', run.slice(1), {
      stdio: 'inherit',
      env: { ...process.env, ...env },
    })
    if (status !== 0) {
      console.error(`\n✗ ci: '${name}' failed`)
      process.exit(status ?? 1)
    }
  }
  console.log(only === undefined ? '\n✓ ci: every step passed' : `\n✓ ci: '${only}' passed`)
}

main()
