import type { Exec } from './release-check/exec.mjs'
export interface Deps {
  exec: Exec
  env: Record<string, string | undefined>
  now: () => Date
  log: (line: string) => void
}
export function run(argv: string[], deps: Deps): Promise<number>
