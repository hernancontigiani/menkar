import { dirname, join } from 'node:path'

// Where the site's raw images go; site/scripts/import-captures.mjs reads them from here.
export const RAW = '/tmp/menkar-captures/raw'

// A packaged build photographed for the release check is seeded at the run's own instant.
export const RELEASE_INSTANT: 'fixed' | 'live' = 'live'

export interface CaptureMode {
  readonly out: string
  // What app.getAppPath() must answer, so the build photographed is the one meant.
  readonly appPath: string
  readonly instant: 'fixed' | 'live'
}

// The site's captures photograph this tree's out/ and nothing else. A packaged build is
// photographed only for the release check, into a folder of its own, never into RAW.
export function captureMode(
  env: Readonly<Record<string, string | undefined>>,
  tree: string,
): CaptureMode {
  const executable = env.MENKAR_E2E_EXECUTABLE
  const out = env.MENKAR_CAPTURE_OUT
  if (executable && !out)
    throw new Error(
      'captures photograph this tree’s out/; a packaged build needs MENKAR_CAPTURE_OUT, a folder of its own',
    )
  if (out && !executable)
    throw new Error('MENKAR_CAPTURE_OUT photographs a packaged build: set MENKAR_E2E_EXECUTABLE')
  if (executable && out)
    return {
      out,
      appPath: join(dirname(executable), 'resources', 'app.asar'),
      instant: RELEASE_INSTANT,
    }
  return { out: RAW, appPath: tree, instant: 'fixed' }
}
