export type Status = 'pass' | 'fail' | 'skipped'
export interface Check {
  id: string
  stage: string
  status: Status
  detail: string
}
export interface PackageFile {
  file: string
  sha256: string
  version: string
}
export interface Summary {
  mode: 'release' | 'rehearsal' | 'local' | 'repository' | 'published'
  tag?: string
  rehearsalOf?: string
  docsCommit?: string
  packages: PackageFile[]
  hosts: { stage: string; image: string; digest: string }[]
  runner: { imageOS: string; imageVersion: string }
  startedAt: string
  checks: Check[]
}
export interface Expected {
  id: string
  stage: string
  vmOnly?: true
}
export const STAGES: readonly string[]
export const HOST_STAGES: Set<string>
export const EXPECTED_CHECKS: readonly Expected[]
export const REPOSITORY_CHECKS: readonly Expected[]
export function expectedFor(mode: Summary['mode']): readonly Expected[]
export function settle(
  summary: Summary,
  expected?: readonly { id: string; stage: string }[],
): { summary: Summary; code: 0 | 1; markdown: string }
