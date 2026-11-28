import type { Exec } from '../release-check/exec.mjs'
export function paidRefusal(argv: string[]): string | null
export function run(
  argv: string[],
  deps: { exec: Exec; env: Record<string, string | undefined>; log: (line: string) => void },
): Promise<number>
