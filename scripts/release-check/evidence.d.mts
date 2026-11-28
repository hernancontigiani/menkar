export const EVIDENCE: readonly string[]
export function writeEvidence(
  root: string,
  name: string,
  data: string | Buffer,
  allow?: readonly string[],
): void
export function evidenceWriter(
  root: string,
  allow?: readonly string[],
): {
  root: string
  write: (name: string, data: string | Buffer) => void
  copy: (source: string, name: string) => void
}
