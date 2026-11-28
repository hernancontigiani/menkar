import { defineConfig } from '@playwright/test'

// The release check's own specs, run on an installed build by `npm run release:check`; never part
// of `npm run ui-check`.
export default defineConfig({
  testDir: './e2e/release',
  testMatch: '*.run.ts',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: 'test-results/release',
})
