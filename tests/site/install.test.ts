import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { installBlocks } from '../../scripts/release-check/repo.mjs'

const read = (path: string) => readFileSync(join(__dirname, '../..', path), 'utf8')

// The release check runs docs/packaging.md's commands; users read these copies of them.
const PAGES = [
  ['README.md', /^## Install$/m],
  ['site/src/content/docs/start/install.md', /^## Install on Debian or Ubuntu$/m],
  ['site/src/content/docs/es/start/install.md', /^## Instalá en Debian o Ubuntu$/m],
] as const

const { deb, rpm, keyCheck, debFile, rpmFile, fingerprint } = installBlocks(
  read('docs/packaging.md'),
)

describe("the install pages repeat docs/packaging.md's commands", () => {
  test.each(PAGES)('%s has the same commands, in the same order', (path, heading) => {
    const page = read(path)
    const start = page.search(heading)
    expect(start).toBeGreaterThanOrEqual(0)
    const blocks = [...page.slice(start).matchAll(/^```sh\n([\s\S]*?)^```$/gm)].map(
      (match) => match[1],
    )
    expect(blocks.slice(0, 5)).toEqual([deb, rpm, keyCheck, debFile, rpmFile])
  })

  test.each(PAGES)('%s names the same fingerprint', (path) => {
    expect(read(path)).toContain(`\`${fingerprint}\``)
  })
})
