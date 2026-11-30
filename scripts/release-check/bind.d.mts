import type { PackageFile } from './checks.mjs'
export interface Finding {
  blocking: boolean
  text: string
}
export const FIXED_NAMES: {
  readonly 'menkar_amd64.deb': RegExp
  readonly 'menkar.x86_64.rpm': RegExp
}
export function parseSums(text: string): Map<string, string>
export function fixedCopyProblems(sums: Map<string, string>, required: boolean): string[]
export function bind(
  summary: { mode: string; tag?: string; packages: PackageFile[] },
  probes: { tag: string; deb: PackageFile },
  sumsText: string,
): Finding[]
