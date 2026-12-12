export function debianRevision(tree: {
  count: number
  hash: string
  dirty: boolean
  now: Date
}): string
export function packageVersion(version: string, revision: string): string
export function packageFlavour(argv: string[], built: string | null): 'menkar' | 'sandbox'
export function packageTargets(
  argv: string[],
  flavour: 'menkar' | 'sandbox',
  system?: string,
): Array<'deb' | 'rpm' | 'dmg'>
export const BUILDER_CONFIG: { menkar: string; sandbox: string }
