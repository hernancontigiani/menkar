import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { load } from 'js-yaml'
import { describe, expect, test } from 'vitest'

type Step = { uses?: string; run?: string; with?: Record<string, unknown> }
type Job = {
  needs?: string[]
  uses?: string
  with?: Record<string, unknown>
  env?: Record<string, unknown>
  steps?: Step[]
}
type Release = {
  on: { workflow_dispatch: { inputs: Record<string, { required?: boolean; type?: string }> } }
  env: Record<string, unknown>
  jobs: Record<string, Job>
}

const TEXT = readFileSync(join(__dirname, '../../.github/workflows/release.yml'), 'utf8')
const release = load(TEXT) as Release
// Run by hand the tag is the input; pushed, it is the ref. Read the same way everywhere, turning
// the push trigger on changes nothing else.
// biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, not a template
const THE_TAG = '${{ inputs.tag || github.ref_name }}'

describe('release.yml', () => {
  test('its one input is the tag, required', () => {
    const inputs = release.on.workflow_dispatch.inputs
    expect(Object.keys(inputs)).toEqual(['tag'])
    expect(inputs.tag).toMatchObject({ required: true, type: 'string' })
  })

  test('every job reads the tag through inputs.tag || github.ref_name, and only that way', () => {
    expect(release.env.TAG).toBe(THE_TAG)
    expect(release.jobs.checks?.with).toEqual({ ref: THE_TAG, base: THE_TAG })
    for (const name of ['verify', 'package']) {
      const checkout = release.jobs[name]?.steps?.find((s) =>
        s.uses?.startsWith('actions/checkout'),
      )
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, not a template
      expect(checkout?.with?.ref, name).toBe('${{ env.TAG }}')
    }
    const expressions = TEXT.match(/\$\{\{[^}]*\}\}/g) ?? []
    expect(expressions.length).toBeGreaterThan(5)
    for (const expression of expressions) {
      if (/inputs\.tag|github\.ref_name/.test(expression)) expect(expression).toBe(THE_TAG)
    }
  })

  test('it releases only after the tag is verified and the tagged tree is gated', () => {
    expect(release.jobs.checks?.uses).toBe('./.github/workflows/checks.yml')
    expect(release.jobs.package?.needs).toEqual(['verify', 'checks'])
    const verify = (release.jobs.verify?.steps ?? []).map((s) => s.run ?? '').join('\n')
    expect(verify).toContain('node scripts/release-version.mjs "$TAG"')
    expect(verify).toContain('git merge-base --is-ancestor "$TAG^{commit}" origin/main')
    expect(verify).toContain('node scripts/release-notes.mjs "$VERSION"')
  })

  test('the package job builds, checks and smoke-tests the .deb and the .rpm; the draft job drafts them', () => {
    const built = (release.jobs.package?.steps ?? []).map((s) => s.run ?? '')
    expect(built.some((r) => r.includes('gh release create'))).toBe(false)
    // The package job's steps, then the draft job's: the draft comes after the smoke.
    const runs = [...built, ...(release.jobs.draft?.steps ?? []).map((s) => s.run ?? '')]
    const at = (command: string) => runs.findIndex((r) => r.includes(command))
    expect(runs).toContain('npm run package -- --targets deb,rpm')
    expect(runs).toContain('npm run package:check -- --targets deb,rpm')
    expect(at('npm run package:check')).toBeGreaterThan(at('npm run package -- '))
    expect(at('npm run package:smoke')).toBeGreaterThan(at('npm run package:check'))
    expect(at('gh release create')).toBeGreaterThan(at('npm run package:smoke'))
    expect(runs.find((r) => r.includes('apt-get install'))).toMatch(/\brpm\b/)
    const draft = runs[at('gh release create')] ?? ''
    expect(draft).toContain('--draft --verify-tag')
    expect(draft).toContain('sha256sum --check --strict SHA256SUMS')
    // The shell's variables in the step, not template placeholders.
    const VERSION = '$' + '{VERSION}'
    for (const asset of [
      `menkar_${VERSION}_amd64.deb`,
      `menkar-${VERSION}.x86_64.rpm`,
      'SHA256SUMS',
    ])
      expect(draft).toContain(asset)
  })

  test('every step that names the packages also names their fixed-name copies', () => {
    const sums = (release.jobs.package?.steps ?? []).find((s) => s.run?.includes('> SHA256SUMS'))
    const upload = (release.jobs.package?.steps ?? []).find((s) =>
      s.uses?.startsWith('actions/upload-artifact'),
    )
    const draft = (release.jobs.draft?.steps ?? []).find((s) =>
      s.run?.includes('gh release create'),
    )
    const publish = readFileSync(join(__dirname, '../../.github/workflows/publish.yml'), 'utf8')
    for (const copy of ['menkar_amd64.deb', 'menkar.x86_64.rpm']) {
      expect(sums?.run).toMatch(new RegExp(`cp "[^"]+" ${copy.replace('.', '\\.')}`))
      expect(sums?.run?.split('> SHA256SUMS')[0]).toContain(copy)
      expect(String(upload?.with?.path)).toContain(`release/${copy}`)
      expect(draft?.run).toContain(copy)
      // publish.yml checks SHA256SUMS strictly: every file it lists must be downloaded.
      expect(publish).toContain(`--pattern ${copy}`)
    }
  })
})

describe('the release workflows', () => {
  // A step may run gh outside the checkout (the draft job works in the packages' folder), where gh
  // cannot read the repository from git: v1.0.0's draft failed on "not a git repository".
  test('every gh call names the repository', () => {
    const calls = ['release.yml', 'publish.yml'].flatMap((file) =>
      readFileSync(join(__dirname, `../../.github/workflows/${file}`), 'utf8')
        .split('\n')
        .filter((line) => /^\s*(?:run: )?gh (?:release|workflow|run|api)\b/.test(line)),
    )
    expect(calls.length).toBeGreaterThanOrEqual(3)
    for (const call of calls) expect(call).toContain('--repo "$GITHUB_REPOSITORY"')
  })
})
