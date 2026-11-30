export function countTests(source: string): number
export function removedExpects(diff: string): string[]
export function baseline(env: Readonly<Record<string, string | undefined>>, cwd: string): string
export const OVERRIDE_PREFIX: string
export function override(
  env: Readonly<Record<string, string | undefined>>,
): null | { accepted: true; why: string } | { accepted: false; reason: string }
