// What differs between the systems the suite runs on.
import { createRequire } from 'node:module'
import { join } from 'node:path'

export const MAC = process.platform === 'darwin'

// Electron's own binary, as npm installed it.
export const ELECTRON = createRequire(import.meta.url)('electron') as string

// The app's folders under the run's root. The XDG names are the agents' too, on both systems; on
// macOS Menkar reads its own variable instead of them.
export const dirsEnv = (root: string) => ({
  XDG_CONFIG_HOME: join(root, 'config'),
  XDG_CACHE_HOME: join(root, 'cache'),
  XDG_DATA_HOME: join(root, 'data'),
  ...(MAC ? { MENKAR_DIRS_ROOT: root, BASH_SILENCE_DEPRECATION_WARNING: '1' } : {}),
})

// Set by `npm run ui-check` and `npm run package:smoke`, inside xvfb-run, and on macOS, which has no
// Xvfb, by the workflow alone, whose screen is nobody's. Neither stands for the other: a run started
// any other way would open its windows on a person's screen.
const ISOLATED = MAC ? 'MENKAR_E2E_ISOLATED' : 'MENKAR_E2E_XVFB'

export function refuseOnAPersonsScreen(): void {
  if (process.env[ISOLATED] === '1') return
  throw new Error(
    MAC
      ? 'e2e runs on macOS only in the workflow, on a hosted runner; refusing to open a window here'
      : 'e2e runs only through `npm run ui-check` (xvfb-run); refusing to open a window here',
  )
}
