import type { Exec } from './exec.mjs'
export const REPO_RETRY_MS: number
export const PUBLISHED_RETRY_MS: number
export function latestPublished(exec: Exec): string
export const IMAGES: { deb: string; rpm: string }
export const PRELUDE: { deb: string; rpm: string }
export function installBlocks(doc: string): {
  deb: string
  rpm: string
  keyCheck: string
  debFile: string
  rpmFile: string
  fingerprint: string
}
export function containerScript(kind: 'deb' | 'rpm', block: string): string
export function readAttempt(
  kind: 'deb' | 'rpm',
  output: string,
  fingerprint: string,
  tag: string,
): { installed: boolean; version: string; checks: { id: string; ok: boolean; detail: string }[] }
export function repositoryRun(deps: {
  exec: Exec
  env: Record<string, string | undefined>
  now: () => Date
  log: (line: string) => void
  tag: string
  out: string
  sleep?: (ms: number) => void
  doc?: string
  published?: boolean
}): number
