import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from 'js-yaml'
import { describe, expect, test } from 'vitest'

type Step = {
  uses?: string
  run?: string
  if?: string
  with?: Record<string, unknown>
  env?: Record<string, unknown>
}
type Job = {
  needs?: string[]
  if?: string
  environment?: unknown
  permissions?: unknown
  secrets?: unknown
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

const workflow = (file: string) =>
  readFileSync(join(__dirname, `../../.github/workflows/${file}`), 'utf8')
const TEXT = workflow('release.yml')
const release = load(TEXT) as Release
const draftStep = () =>
  (release.jobs.draft?.steps ?? []).find((s) => s.run?.includes('gh release create'))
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
    const publish = workflow('publish.yml')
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

describe('the .dmg in the release (macOS, experimental)', () => {
  const VERSION = '$' + '{VERSION}'

  test('one workflow builds it for a pull request, a tag and a rehearsal', () => {
    const callers: [string, string][] = [
      ['checks-macos.yml', 'package'],
      ['release.yml', 'package-mac'],
      ['release-check.yml', 'build-mac'],
    ]
    for (const [file, job] of callers) {
      const jobs = (load(workflow(file)) as { jobs: Record<string, Job> }).jobs
      expect(jobs[job]?.uses, file).toBe('./.github/workflows/package-macos.yml')
      expect(jobs[job]?.secrets, file).toBeUndefined()
    }
    expect(release.jobs['package-mac']?.needs).toEqual(['verify', 'checks'])
    expect(release.jobs['package-mac']?.with).toEqual({ ref: THE_TAG, label: THE_TAG })
  })

  test('it reads the repository and nothing else: no secret, no environment, no wider permission', () => {
    const text = workflow('package-macos.yml')
    const mac = load(text) as {
      on: { workflow_call: Record<string, unknown> }
      permissions: unknown
      jobs: Record<string, Job>
    }
    expect(mac.permissions).toEqual({ contents: 'read' })
    expect(Object.keys(mac.on.workflow_call)).toEqual(['inputs'])
    expect(Object.keys(mac.jobs).length).toBeGreaterThan(0)
    for (const job of Object.values(mac.jobs)) {
      expect(job.permissions).toBeUndefined()
      expect(job.environment).toBeUndefined()
    }
    expect(text).not.toMatch(/\bsecrets\b|^\s*environment:/m)
  })

  test('its release artifact holds the .dmg, its fixed-name copy and SHA256SUMS-macos, and no blockmap', () => {
    const steps = (load(workflow('package-macos.yml')) as { jobs: Record<string, Job> }).jobs
      .package?.steps
    const sums = steps?.find((s) => s.run?.includes('> SHA256SUMS-macos'))?.run ?? ''
    expect(sums).toContain(`shasum -a 256 "Menkar_${VERSION}_arm64.dmg" Menkar_arm64.dmg >`)
    expect(sums).toContain('--check --strict SHA256SUMS-macos')
    const upload = steps?.find(
      (s) =>
        s.uses?.startsWith('actions/upload-artifact') &&
        String(s.with?.path).includes('SHA256SUMS-macos'),
    )
    const paths = String(upload?.with?.path).trim().split('\n')
    expect(paths).toEqual([
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, not a template
      'release/Menkar_${{ steps.names.outputs.version }}_arm64.dmg',
      'release/Menkar_arm64.dmg',
      'release/SHA256SUMS-macos',
    ])
    expect(upload?.if).toBeUndefined()
  })

  test("the draft is the only Linux job that waits for the Mac, and Linux's jobs are as before", () => {
    expect(Object.keys(release.jobs)).toEqual([
      'verify',
      'checks',
      'package',
      'package-mac',
      'check',
      'upload-rights',
      'draft',
    ])
    for (const [name, job] of Object.entries(release.jobs))
      if (name !== 'draft') expect(job.needs ?? [], name).not.toContain('package-mac')
    expect(release.jobs.draft?.needs).toEqual(['package', 'check', 'upload-rights', 'package-mac'])
    const oneLine = (text: string | undefined) => text?.replace(/\s+/g, ' ')
    expect(oneLine(release.jobs.draft?.if)).toBe(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, not a template
      "${{ !cancelled() && needs.package.result == 'success' && needs.check.result == 'success' && needs.upload-rights.result == 'success' }}",
    )
  })

  test('publish.yml names no .dmg, and SHA256SUMS lists only the Linux packages', () => {
    const publish = workflow('publish.yml')
    const version = '$' + '{version}'
    expect(publish).not.toMatch(/\.dmg|macos/i)
    expect([...publish.matchAll(/--pattern (\S+)/g)].map((m) => m[1]?.replaceAll('"', ''))).toEqual(
      [
        `menkar_${version}_amd64.deb`,
        `menkar-${version}.x86_64.rpm`,
        'menkar_amd64.deb',
        'menkar.x86_64.rpm',
        'SHA256SUMS',
      ],
    )
    const sums = (release.jobs.package?.steps ?? []).find((s) => s.run?.includes('> SHA256SUMS'))
    const listed = (sums?.run ?? '')
      .split('sha256sum')[1]
      ?.split('>')[0]
      ?.match(/[^\s\\"]+/g)
    expect(listed).toEqual([
      `menkar_${VERSION}_amd64.deb`,
      `menkar-${VERSION}.x86_64.rpm`,
      'menkar_amd64.deb',
      'menkar.x86_64.rpm',
    ])
  })

  // The draft step's own script, run with a gh that records what it was asked to upload.
  const hasSha256sum = spawnSync('sha256sum', ['--version']).status === 0
  describe.skipIf(!hasSha256sum)("the draft step, with the Mac's result", () => {
    const run = (mac: 'success' | 'failure', tamper = false) => {
      const temp = mkdtempSync(join(tmpdir(), 'menkar-draft-'))
      try {
        const write = (dir: string, files: string[], sums: string) => {
          mkdirSync(join(temp, dir))
          for (const file of files) writeFileSync(join(temp, dir, file), `${file} bytes`)
          const listed = spawnSync('sha256sum', files, { cwd: join(temp, dir), encoding: 'utf8' })
          writeFileSync(join(temp, dir, sums), listed.stdout)
        }
        write(
          'packages',
          [
            'menkar_1.1.0_amd64.deb',
            'menkar-1.1.0.x86_64.rpm',
            'menkar_amd64.deb',
            'menkar.x86_64.rpm',
          ],
          'SHA256SUMS',
        )
        write('packages-macos', ['Menkar_1.1.0_arm64.dmg', 'Menkar_arm64.dmg'], 'SHA256SUMS-macos')
        if (tamper) writeFileSync(join(temp, 'packages-macos', 'Menkar_arm64.dmg'), 'other bytes')
        mkdirSync(join(temp, 'bin'))
        writeFileSync(
          join(temp, 'bin', 'gh'),
          `#!/bin/sh\nprintf '%s\\n' "$@" > "${join(temp, 'gh-args')}"\n`,
        )
        chmodSync(join(temp, 'bin', 'gh'), 0o755)
        writeFileSync(join(temp, 'summary.md'), '')
        const result = spawnSync(
          'bash',
          ['--noprofile', '--norc', '-eo', 'pipefail', '-c', draftStep()?.run ?? 'exit 9'],
          {
            encoding: 'utf8',
            env: {
              PATH: `${join(temp, 'bin')}:${process.env.PATH}`,
              RUNNER_TEMP: temp,
              GITHUB_STEP_SUMMARY: join(temp, 'summary.md'),
              GITHUB_REPOSITORY: 'owner/menkar',
              TAG: 'v1.1.0',
              VERSION: '1.1.0',
              MAC: mac,
            },
          },
        )
        const read = (file: string) =>
          existsSync(join(temp, file)) ? readFileSync(join(temp, file), 'utf8') : ''
        const uploaded = read('gh-args')
          .split('\n')
          .filter((a) => /\.(deb|rpm|dmg)$|SHA256SUMS/.test(a))
          .map((a) => a.split('/').pop())
        return {
          status: result.status,
          stdout: result.stdout,
          summary: read('summary.md'),
          uploaded,
        }
      } finally {
        rmSync(temp, { recursive: true, force: true })
      }
    }
    const LINUX = [
      'menkar_1.1.0_amd64.deb',
      'menkar-1.1.0.x86_64.rpm',
      'menkar_amd64.deb',
      'menkar.x86_64.rpm',
      'SHA256SUMS',
    ]

    test('a green Mac: the draft carries the .dmg, its copy and their sums', () => {
      const draft = run('success')
      expect(draft.status).toBe(0)
      expect(draft.uploaded).toEqual([
        ...LINUX,
        'Menkar_1.1.0_arm64.dmg',
        'Menkar_arm64.dmg',
        'SHA256SUMS-macos',
      ])
      expect(draft.stdout).not.toContain('::warning::')
      expect(draft.summary).toBe('')
    })

    test('a red Mac: the draft is made with Linux alone, and the run says so', () => {
      const draft = run('failure')
      expect(draft.status).toBe(0)
      expect(draft.uploaded).toEqual(LINUX)
      expect(draft.stdout).toContain('::warning::The draft has no .dmg: the Mac build failed')
      expect(draft.summary).toContain('The draft has no .dmg: the Mac build failed')
    })

    test('Mac files that do not match their sums: left out of the draft, and the run says so', () => {
      const draft = run('success', true)
      expect(draft.status).toBe(0)
      expect(draft.uploaded).toEqual(LINUX)
      expect(draft.stdout).toContain('do not match SHA256SUMS-macos')
    })
  })
})

describe('the release workflows', () => {
  // A step may run gh outside the checkout (the draft job works in the packages' folder), where gh
  // cannot read the repository from git: v1.0.0's draft failed on "not a git repository".
  test('every gh call names the repository', () => {
    const calls = ['release.yml', 'publish.yml'].flatMap((file) =>
      workflow(file)
        .split('\n')
        .filter((line) => /^\s*(?:run: )?gh (?:release|workflow|run|api)\b/.test(line)),
    )
    expect(calls.length).toBeGreaterThanOrEqual(3)
    for (const call of calls) expect(call).toContain('--repo "$GITHUB_REPOSITORY"')
  })
})
