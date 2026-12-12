export const MINIMUM_MACOS: string
export const REQUIRED: readonly string[]
export interface MacPackage {
  files: { mode: string; path: string }[]
  // app.asar's files, `/out/main/index.js`
  asar: string[]
  info: Record<string, unknown>
  binaries: { path: string; archs: string[]; signature: string | null }[]
  verify: string
  verified: boolean
  launcher: string
  version: string
  count: number
}
export function parseFiles(text: string): { mode: string; path: string }[]
export function parseBinaries(
  text: string,
): { path: string; archs: string[]; signature: string | null }[]
export function checkMac(pkg: MacPackage): string[]
