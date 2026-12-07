import { test } from '@playwright/test'

// A time zone where it is between 12:00 and 13:00 now: turns seeded minutes ago are today's there,
// whatever the hour the run starts. Just after midnight they would be yesterday's.
export function middayZone(): string {
  const offset = 12 - new Date().getUTCHours()
  // The sign of an Etc zone is the reverse of its offset.
  return offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`
}

// Every test of the file that calls it runs there: the app, which copies this process's
// environment, and the days the test itself counts.
export function atMidday(): void {
  let before: string | undefined
  test.beforeAll(() => {
    before = process.env.TZ
    process.env.TZ = middayZone()
  })
  test.afterAll(() => {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  })
}
