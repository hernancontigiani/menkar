// The Codex probes run only by hand or from the release check (README.md), never by
// `npm run ui-check`, whose testDir is e2e/.
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: /\.spec\.ts$/,
  timeout: 300_000,
  workers: 1,
  reporter: 'list',
  // Outside the tree: a failure's traces stay readable without dirtying the work tree.
  outputDir: join(process.env.MENKAR_PROBE_ROOT ?? tmpdir(), 'menkar-probe-codex-results'),
})
