export function childEnv(env: Readonly<Record<string, string | undefined>>): Record<string, string>
export function report(
  questions: readonly (readonly [string, () => string | Promise<string>])[],
  print: (line: string) => void,
): Promise<void>
export function timesLine(times: readonly number[]): string
