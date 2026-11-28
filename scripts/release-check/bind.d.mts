import type { PackageFile } from './checks.mjs'
export interface Finding {
  blocking: boolean
  text: string
}
export function parseSums(text: string): Map<string, string>
export function bind(
  summary: { mode: string; tag?: string; packages: PackageFile[] },
  probes: { tag: string; deb: PackageFile },
  sumsText: string,
): Finding[]
