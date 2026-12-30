import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from 'js-yaml'
import { describe, expect, test } from 'vitest'

const DIR = join(__dirname, '../../.github/workflows')

type Step = {
  id?: string
  if?: string
  uses?: string
  run?: string
  with?: Record<string, unknown>
  env?: Env
}
type Env = Record<string, unknown>
type Job = {
  uses?: string
  needs?: string | string[]
  if?: string
  'runs-on'?: string
  with?: Record<string, unknown>
  env?: Env
  environment?: string | { name?: string }
  permissions?: Record<string, string> | string
  steps?: Step[]
}
type Workflow = {
  on?: Record<string, unknown> | string | string[]
  permissions?: Record<string, string> | string
  concurrency?: { group?: string; 'cancel-in-progress'?: boolean }
  jobs?: Record<string, Job>
}

const PINNED = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/

function triggers(workflow: Workflow): string[] {
  const on = workflow.on
  if (on === undefined) return []
  if (typeof on === 'string') return [on]
  return Array.isArray(on) ? on : Object.keys(on)
}

function writes(permissions: Job['permissions']): boolean {
  if (permissions === 'write-all') return true
  return typeof permissions === 'object' && permissions.contents === 'write'
}

const PR_TYPES = ['opened', 'synchronize', 'reopened', 'ready_for_review']

type Triggers = Record<string, { types?: unknown; tags?: unknown; branches?: unknown } | null>

function triggerMap(workflow: Workflow): Triggers {
  const on = workflow.on
  if (on === undefined || typeof on === 'string' || Array.isArray(on))
    return Object.fromEntries(triggers(workflow).map((name) => [name, null]))
  return on as Triggers
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * What a workflow's triggers break. A pull request runs pr.yml, a pushed v* tag release.yml and a
 * published release publish.yml; nothing runs on a push to a branch, and every other workflow is
 * started by hand or called by another.
 */
function triggerProblems(file: string, workflow: Workflow): string[] {
  const found: string[] = []
  const on = triggerMap(workflow)
  for (const [trigger, config] of Object.entries(on)) {
    if (trigger === 'workflow_dispatch' || trigger === 'workflow_call') continue
    if (trigger === 'pull_request_target') {
      found.push(`${file}: pull_request_target runs fork code with the base's secrets`)
      continue
    }
    if (file === 'pr.yml' && trigger === 'pull_request') {
      if (!same(config?.types, PR_TYPES))
        found.push(`${file}: pull_request types are not ${PR_TYPES.join(', ')}`)
      continue
    }
    if (file === 'release.yml' && trigger === 'push') {
      if (!same(config?.tags, ['v*']) || config?.branches !== undefined)
        found.push(`${file}: push is not v* tags alone`)
      continue
    }
    if (file === 'publish.yml' && trigger === 'release') {
      if (!same(config?.types, ['published']))
        found.push(`${file}: release types are not published`)
      continue
    }
    found.push(`${file}: triggered by ${trigger}`)
  }
  return found
}

// The jobs that may reach the upload credential: the upload itself, and its rehearsal at the tag,
// which may only ever try the push.
const UPLOADS = (file: string, id: string) => file === 'publish.yml' && id === 'upload'
const TRIES_UPLOAD = (file: string, id: string) => file === 'release.yml' && id === 'upload-rights'
const DRY_PUSH = /^cloudsmith push (?:deb|rpm) [^\n;&|#]* --dry-run$/

/** What a job that may only try the upload breaks: a real push, or our own code beside the credential. */
function dryRunProblems(where: string, steps: Step[]): string[] {
  const found: string[] = []
  for (const { run = '', uses = '' } of steps) {
    if (/\bcloudsmith\b/.test(run) && !DRY_PUSH.test(run))
      found.push(`${where}: cloudsmith run other than as one push with --dry-run`)
    if (uses.startsWith('actions/checkout@') || uses.startsWith('./'))
      found.push(`${where}: our own code beside the upload credential (${uses})`)
    if (/\b(?:npm|npx|node|git)\b/.test(run))
      found.push(`${where}: our own code beside the upload credential (${run})`)
  }
  return found
}

/** What a workflow breaks of the rules every one of them holds. */
function problems(file: string, workflow: Workflow): string[] {
  const found = triggerProblems(file, workflow)
  if (writes(workflow.permissions)) found.push(`${file}: contents: write for every job`)
  for (const [id, job] of Object.entries(workflow.jobs ?? {})) {
    const where = `${file} job ${id}`
    const steps = job.steps ?? []
    for (const uses of [job.uses, ...steps.map((step) => step.uses)]) {
      if (uses !== undefined && !uses.startsWith('./') && !PINNED.test(uses))
        found.push(`${where}: ${uses} is not pinned to a full commit SHA`)
    }
    if (writes(job.permissions) && !(file === 'release.yml' && id === 'draft'))
      found.push(`${where}: contents: write`)
    if (
      typeof job.permissions === 'object' &&
      job.permissions['id-token'] !== undefined &&
      !UPLOADS(file, id) &&
      !TRIES_UPLOAD(file, id) &&
      // Pages' deploy proves itself to GitHub by OIDC; it reaches no package credential.
      !(file === 'docs.yml' && id === 'deploy')
    )
      found.push(`${where}: id-token`)
    const environment =
      typeof job.environment === 'string' ? job.environment : job.environment?.name
    if (environment === 'packages' && !UPLOADS(file, id) && !TRIES_UPLOAD(file, id))
      found.push(`${where}: names the packages environment`)
    if (TRIES_UPLOAD(file, id)) found.push(...dryRunProblems(where, steps))
    const packageStep = steps.find((step) => /\bnpm run package\b/.test(step.run ?? ''))
    if (packageStep !== undefined) {
      const flavour = packageStep.env?.MENKAR_FLAVOR_BUILD ?? job.env?.MENKAR_FLAVOR_BUILD
      if (flavour !== 'menkar')
        found.push(`${where}: npm run package without MENKAR_FLAVOR_BUILD: menkar`)
      const checkout = steps.find((step) => step.uses?.startsWith('actions/checkout@'))
      if (checkout?.with?.['fetch-depth'] !== 0)
        found.push(`${where}: npm run package without a checkout of fetch-depth: 0`)
    }
  }
  return found
}

const files = readdirSync(DIR).filter((name) => /\.ya?ml$/.test(name))
const parsed = (name: string) => load(readFileSync(join(DIR, name), 'utf8')) as Workflow
const NODE = readFileSync(join(__dirname, '../../.nvmrc'), 'utf8').trim()

describe('the workflows', () => {
  test('there are workflows to check', () => {
    expect(files).toEqual(expect.arrayContaining(['checks.yml', 'pr.yml']))
    expect(files).toContain('publish.yml')
  })

  test.each(files)('%s holds every rule', (name) => {
    expect(problems(name, parsed(name))).toEqual([])
  })

  test('pr.yml skips a draft PR and cancels the previous run of the same PR or ref', () => {
    const pr = parsed('pr.yml')
    expect(pr.concurrency?.['cancel-in-progress']).toBe(true)
    expect(pr.concurrency?.group).toContain('github.event.pull_request.number')
    expect(pr.jobs?.checks?.if).toBe(
      "github.event_name != 'pull_request' || !github.event.pull_request.draft",
    )
    expect(pr.jobs?.checks?.uses).toBe('./.github/workflows/checks.yml')
  })

  test('every setup-node step installs the Node of .nvmrc', () => {
    const steps = files.flatMap((name) =>
      Object.entries(parsed(name).jobs ?? {}).flatMap(([job, { steps = [] }]) =>
        steps
          .filter((step) => step.uses?.startsWith('actions/setup-node@'))
          .map((step) => ({ where: `${name} ${job}`, node: String(step.with?.['node-version']) })),
      ),
    )
    expect(NODE).toMatch(/^\d+$/)
    expect(steps.length).toBeGreaterThanOrEqual(15)
    expect(steps.filter((step) => step.node !== NODE)).toEqual([])
  })

  test('pr.yml checks the site on the Node of .nvmrc, only when site/ changed, outside the checks job', () => {
    const pr = parsed('pr.yml')
    const site = pr.jobs?.site
    expect(site?.['runs-on']).toBe('ubuntu-24.04')
    expect(site?.if).toBe(pr.jobs?.checks?.if)
    const steps = site?.steps ?? []
    const node = steps.find((step) => step.uses?.startsWith('actions/setup-node@'))
    expect(String(node?.with?.['node-version'])).toBe(NODE)
    expect(node?.with?.['cache-dependency-path']).toBe('site/package-lock.json')
    const checkout = steps.find((step) => step.uses?.startsWith('actions/checkout@'))
    expect(checkout?.with?.['fetch-depth']).toBe(0)
    const filter = steps.find((step) => /git diff --quiet .*-- site\/$/m.test(step.run ?? ''))
    expect(filter?.id).toBeDefined()
    for (const command of ['npm --prefix site ci', 'npm --prefix site run check']) {
      const step = steps.find((each) => each.run === command)
      expect({ command, if: step?.if }).toEqual({
        command,
        if: `steps.${filter?.id}.outputs.changed == 'true'`,
      })
    }
  })

  // macOS is experimental: a red Mac is seen on the pull request, and stops no check the ruleset
  // requires and no Linux release.
  test('checks-macos.yml is called by pr.yml alone, beside the required checks', () => {
    const calls = files.flatMap((name) =>
      Object.entries(parsed(name).jobs ?? {})
        .filter(([, job]) => job.uses?.endsWith('/checks-macos.yml'))
        .map(([id]) => `${name} ${id}`),
    )
    expect(calls).toEqual(['pr.yml macos'])
    const pr = parsed('pr.yml').jobs ?? {}
    expect(pr.macos).toEqual({
      if: pr.checks?.if,
      uses: './.github/workflows/checks-macos.yml',
    })
    for (const [id, job] of Object.entries(pr))
      expect({ id, needs: job.needs }).toEqual({ id, needs: undefined })
    // The names the ruleset requires: `checks / ci`, `checks / e2e` and `checks / dco`.
    expect(Object.keys(parsed('checks.yml').jobs ?? {})).toEqual(['ci', 'e2e', 'dco'])
  })

  test('checks-macos.yml only reads the repository, with no secret and no group of its own', () => {
    const workflow = parsed('checks-macos.yml')
    expect(Object.keys(triggerMap(workflow))).toEqual(['workflow_call'])
    expect(workflow.permissions).toEqual({ contents: 'read' })
    // Group names are the repository's: one equal to pr.yml's would cancel the run that calls it.
    expect(workflow.concurrency).toBeUndefined()
    expect(JSON.stringify(workflow)).not.toMatch(/secrets\b|GH_TOKEN|GITHUB_TOKEN|github\.token/)
    for (const [id, job] of Object.entries(workflow.jobs ?? {})) {
      expect({ id, permissions: job.permissions }).toEqual({ id, permissions: undefined })
      if (id === 'package') expect(job.uses).toBe('./.github/workflows/package-macos.yml')
      else expect({ id, on: job['runs-on'] }).toEqual({ id, on: 'macos-26' })
    }
  })

  test('package-macos.yml is called, reads the repository, and holds no secret, token or group', () => {
    const workflow = parsed('package-macos.yml')
    expect(Object.keys(triggerMap(workflow))).toEqual(['workflow_call'])
    expect(workflow.permissions).toEqual({ contents: 'read' })
    expect(workflow.concurrency).toBeUndefined()
    expect(JSON.stringify(workflow)).not.toMatch(/secrets\b|GH_TOKEN|GITHUB_TOKEN|github\.token/)
    for (const [id, job] of Object.entries(workflow.jobs ?? {})) {
      expect({ id, permissions: job.permissions }).toEqual({ id, permissions: undefined })
      expect({ id, on: job['runs-on'] }).toEqual({ id, on: 'macos-26' })
    }
  })

  test('the macOS unit job runs tsc, Vitest, the build and the facts whichever of them fails, and hides no failure', () => {
    const unit = parsed('checks-macos.yml').jobs?.unit
    const steps = unit?.steps ?? []
    const install = steps.find((step) => step.run === 'npm ci')
    expect(install?.id).toBeDefined()
    for (const command of [
      'npm run typecheck',
      'npm test',
      'npm run build',
      'node scripts/macos-facts.mjs',
    ]) {
      const step = steps.find((each) => each.run === command)
      expect({ command, if: step?.if }).toEqual({
        command,
        if: `\${{ !cancelled() && steps.${install?.id}.outcome == 'success' }}`,
      })
    }
    expect(JSON.stringify(unit)).not.toContain('continue-on-error')
  })

  test('the macOS e2e job runs the whole suite in at most three parts, one test at a time, and hides no failure', () => {
    const e2e = parsed('checks-macos.yml').jobs?.e2e as
      | { strategy?: { 'fail-fast'?: boolean; matrix?: { shard?: number[] } }; steps?: Step[] }
      | undefined
    const shards = e2e?.strategy?.matrix?.shard ?? []
    expect(shards).toEqual([1, 2, 3])
    expect(e2e?.strategy?.['fail-fast']).toBe(false)
    const suite = e2e?.steps?.find((step) => step.run?.includes('playwright test'))
    expect(suite?.run).toMatch(
      new RegExp(
        `^npx playwright test --shard=\\$\\{\\{ matrix\\.shard \\}\\}/${shards.length}( |$)`,
      ),
    )
    expect(suite?.env).toEqual({ MENKAR_E2E_ISOLATED: '1', MENKAR_E2E_WORKERS: '1' })
    expect(JSON.stringify(e2e)).not.toContain('continue-on-error')
  })

  test('the macOS package job builds the .dmg, checks it, runs four specs on the app taken out of it, and keeps the .dmg', () => {
    const job = parsed('package-macos.yml').jobs?.package
    const steps = job?.steps ?? []
    const runs = steps.map((step) => step.run ?? '')
    const at = (pattern: RegExp) => runs.findIndex((run) => pattern.test(run))
    const build = at(/^node scripts\/package\.mjs --targets dmg$/)
    const check = at(/^node scripts\/check-package-mac\.mjs --record /)
    const specs = at(
      /playwright test e2e\/version\.spec\.ts e2e\/terminal\.spec\.ts e2e\/hangup\.spec\.ts e2e\/integrations\.spec\.ts/,
    )
    expect([build, check, specs].every((index) => index >= 0)).toBe(true)
    expect(build < check && check < specs).toBe(true)
    const suite = steps[specs]
    expect(suite?.env?.MENKAR_E2E_EXECUTABLE).toMatch(/Menkar\.app\/Contents\/MacOS\/menkar$/)
    expect(JSON.stringify(steps)).toMatch(/release\/Menkar_arm64\.dmg/)
    expect(JSON.stringify(job)).not.toContain('continue-on-error')
  })

  // electron-builder skips signing in a pull request's build unless told; the identity is ad hoc
  // and the workflow reaches no secret, so the .dmg is signed there too, by that one step alone.
  // A tag's or a rehearsal's build is not a pull request's, and is not told.
  test('CSC_FOR_PULL_REQUEST is set on the .dmg build step and nowhere else', () => {
    const setting = files.flatMap((name) =>
      Object.entries(parsed(name).jobs ?? {}).flatMap(([id, job]) =>
        (job.steps ?? [])
          .filter((step) => JSON.stringify(step.env ?? {}).includes('CSC_FOR_PULL_REQUEST'))
          .map((step) => `${name} ${id} ${step.run}`),
      ),
    )
    expect(setting).toEqual(['package-macos.yml package node scripts/package.mjs --targets dmg'])
    const build = parsed('package-macos.yml').jobs?.package?.steps?.find(
      (step) => step.run === 'node scripts/package.mjs --targets dmg',
    )
    expect(build?.env).toEqual({
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, not a template
      CSC_FOR_PULL_REQUEST: "${{ github.event_name == 'pull_request' && 'true' || '' }}",
    })
  })

  // The variable says a screen is nobody's: set anywhere else, it would open windows on a person's.
  test('MENKAR_E2E_ISOLATED is set by the macOS e2e and package jobs and by nothing else', () => {
    const setting = files.filter((name) =>
      JSON.stringify(parsed(name)).includes('MENKAR_E2E_ISOLATED'),
    )
    expect(setting).toEqual(['checks-macos.yml', 'package-macos.yml'])
    expect(readFileSync(join(__dirname, '../../package.json'), 'utf8')).not.toContain(
      'MENKAR_E2E_ISOLATED',
    )
  })

  test('each workflow starts on what it is for, and on nothing else', () => {
    expect(Object.keys(triggerMap(parsed('pr.yml'))).sort()).toEqual([
      'pull_request',
      'workflow_dispatch',
    ])
    expect(triggerMap(parsed('pr.yml')).pull_request?.types).toEqual(PR_TYPES)
    expect(triggerMap(parsed('release.yml'))).toEqual({
      push: { tags: ['v*'] },
      workflow_dispatch: expect.anything(),
    })
    const publish = parsed('publish.yml')
    expect(Object.keys(triggerMap(publish)).sort()).toEqual(['release', 'workflow_dispatch'])
    expect(triggerMap(publish).release?.types).toEqual(['published'])
    expect(publish.jobs?.upload?.if).toBe(
      "github.event_name != 'release' || !github.event.release.prerelease",
    )
    expect(Object.keys(triggerMap(parsed('checks.yml')))).toEqual(['workflow_call'])
  })

  test("the ci job hands the test-integrity override the PR's body and its author's access from the event", () => {
    const steps = parsed('checks.yml').jobs?.ci?.steps ?? []
    const ci = steps.find((step) => step.run?.includes('npm run ci'))
    const event = (field: string) => `\${{ github.event.pull_request.${field} }}`
    expect(ci?.env).toMatchObject({
      MENKAR_PR_BODY: event('body'),
      MENKAR_PR_AUTHOR_ASSOCIATION: event('author_association'),
    })
    expect(ci?.run).not.toContain('${{')
  })

  test('the e2e job runs the worker count measured on the runner', () => {
    const steps = parsed('checks.yml').jobs?.e2e?.steps ?? []
    const uiCheck = steps.find((step) => step.run === 'npm run ui-check')
    expect(uiCheck?.env?.MENKAR_E2E_WORKERS).toBe('4')
    const install = steps.findIndex((step) => step.run === 'node node_modules/electron/install.js')
    expect(install).toBeGreaterThanOrEqual(0)
    expect(install).toBeLessThan(steps.indexOf(uiCheck as Step))
  })

  test('publish.yml uploads only from the packages environment, and its other jobs hold no secret', () => {
    const all = Object.entries(parsed('publish.yml').jobs ?? {})
    const jobs = all.filter(([id]) => id === 'upload')
    expect(jobs.length).toBeGreaterThan(0)
    for (const [id, job] of jobs) {
      const environment =
        typeof job.environment === 'string' ? job.environment : job.environment?.name
      expect({ id, environment }).toEqual({ id, environment: 'packages' })
      expect({ id, permissions: job.permissions }).toEqual({
        id,
        permissions: { contents: 'read', 'id-token': 'write' },
      })
    }
    for (const [id, job] of all.filter(([id]) => id !== 'upload'))
      expect({ id, environment: job.environment }).toEqual({ id, environment: undefined })
  })

  // The job that installs and runs the app holds no write token: a red check leaves no draft.
  test('release.yml: only draft writes, after the check; the packages reach the check as an artifact', () => {
    const jobs = parsed('release.yml').jobs ?? {}
    expect(jobs.package?.permissions).toEqual({ contents: 'read' })
    expect(jobs.draft?.permissions).toEqual({ contents: 'write' })
    expect(jobs.draft?.needs).toEqual(['package', 'check', 'upload-rights', 'package-mac'])
    expect(jobs.check?.uses).toBe('./.github/workflows/release-check.yml')
    expect(jobs.check?.needs).toBe('package')
    const upload = (jobs.package?.steps ?? []).find((step) =>
      step.uses?.startsWith('actions/upload-artifact@'),
    )
    expect(upload?.with?.name).toBe(jobs.check?.with?.artifact)
  })

  test('release.yml tries the upload on the packages it built, in the environment the upload uses', () => {
    const jobs = parsed('release.yml').jobs ?? {}
    const job = jobs['upload-rights']
    expect(job?.needs).toBe('package')
    expect(job?.environment).toBe('packages')
    expect(job?.permissions).toEqual({ contents: 'read', 'id-token': 'write' })
    const named = (id: string, action: string) =>
      (jobs[id]?.steps ?? []).find((step) => step.uses?.startsWith(action))?.with?.name
    expect(named('upload-rights', 'actions/download-artifact@')).toBe(
      named('draft', 'actions/download-artifact@'),
    )
  })

  // A dry run that signs in or pushes another way would prove nothing about the upload.
  test("upload-rights signs in as publish.yml's upload does, and pushes the same with --dry-run", () => {
    const upload = parsed('publish.yml').jobs?.upload?.steps ?? []
    const tried = parsed('release.yml').jobs?.['upload-rights']?.steps ?? []
    const signIn = (steps: Step[]) =>
      steps.filter((step) => step.uses?.startsWith('cloudsmith-io/cloudsmith-cli-action@'))
    expect(signIn(upload)).toHaveLength(2)
    expect(signIn(tried)).toEqual(signIn(upload))
    const pushes = (steps: Step[]) =>
      steps.flatMap(({ run }) => (run?.includes('cloudsmith push') ? [run] : []))
    expect(pushes(upload)).toHaveLength(2)
    expect(pushes(tried)).toEqual(pushes(upload).map((push) => `${push} --dry-run`))
  })

  // --dry-run was checked to upload nothing on this very CLI. Without the input, an update of the
  // action would bring its own CLI, and a dry run that uploads would reach every user.
  test('every Cloudsmith sign-in names the same exact version of the CLI', () => {
    const versions = files.flatMap((name) =>
      Object.values(parsed(name).jobs ?? {}).flatMap((job) =>
        (job.steps ?? [])
          .filter((step) => step.uses?.startsWith('cloudsmith-io/cloudsmith-cli-action@'))
          .map((step) => step.with?.['cli-version']),
      ),
    )
    expect(versions).toHaveLength(4)
    expect(versions[0]).toMatch(/^\d+\.\d+\.\d+$/)
    expect(new Set(versions).size).toBe(1)
  })

  test('upload-rights warns when only the API key signs in, and a refusal says what failed and what to do', () => {
    const steps = parsed('release.yml').jobs?.['upload-rights']?.steps ?? []
    const oidc = steps.find((step) => step.env?.OIDC !== undefined)
    expect(oidc?.env?.OIDC).toBe(`\${{ steps.oidc.outcome }}`)
    expect(oidc?.run).toContain('::warning::OIDC was refused')
    expect(oidc?.run).not.toContain('exit 1')
    const last = steps.at(-1)
    // The packages' own step failing is not a refusal.
    expect(last?.if).toBe("failure() && steps.packages.outcome == 'success'")
    expect(steps.find((step) => step.id === 'packages')?.run).toContain(
      'sha256sum --check --strict SHA256SUMS',
    )
    expect(last?.run).toMatch(/::error::.*right to upload.*not the packages.*Re-run failed jobs/)
  })

  test('release-check.yml reads the repository and holds no token', () => {
    const workflow = parsed('release-check.yml')
    expect(workflow.permissions).toEqual({ contents: 'read' })
    const jobs = Object.entries(workflow.jobs ?? {})
    expect(jobs.map(([id]) => id).sort()).toEqual([
      'build',
      'build-mac',
      'check',
      'documented-install',
    ])
    for (const [id, job] of jobs) {
      expect({ id, permissions: job.permissions }).toEqual({
        id,
        permissions: { contents: 'read' },
      })
      for (const step of job.steps ?? [])
        expect({ id, env: Object.keys(step.env ?? {}) }).not.toEqual(
          expect.objectContaining({ env: expect.arrayContaining(['GH_TOKEN']) }),
        )
      expect(JSON.stringify(job)).not.toMatch(/GH_TOKEN|GITHUB_TOKEN|github\.token|secrets\./)
    }
  })

  test('release-check.yml installs the published version by the docs of the ref it checks, on its own', () => {
    const job = parsed('release-check.yml').jobs?.['documented-install']
    const steps = job?.steps ?? []
    // Called with a tag or run by hand on a ref, it runs either way, and waits for no build.
    expect({ needs: job?.needs, if: job?.if }).toEqual({ needs: undefined, if: undefined })
    const checkout = steps.find((step) => step.uses?.startsWith('actions/checkout@'))
    expect(checkout?.with?.ref).toBe(`\${{ inputs.tag || inputs.ref }}`)
    const check = steps.find((step) => step.run?.includes('npm run release:check'))
    expect(check?.run).toBe(
      'npm run release:check -- --repository --published --out release-check/documented-install',
    )
    const upload = steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'))
    expect(upload?.if).toBe('always()')
    expect(upload?.with).toMatchObject({
      name: 'documented-install',
      path: 'release-check/documented-install/',
      overwrite: true,
    })
  })

  test('publish.yml: the repository install and the site follow the upload, with no write', () => {
    const jobs = parsed('publish.yml').jobs ?? {}
    expect(jobs.repository?.needs).toBe('upload')
    expect(jobs.repository?.permissions).toEqual({ contents: 'read' })
    expect(jobs.site?.needs).toBe('repository')
    expect(jobs.site?.permissions).toEqual({ actions: 'write' })
  })

  // Users read README.md on main, and the site is deployed from main.
  test("publish.yml's repository install reads main's commands and expects the tag's version", () => {
    const steps = parsed('publish.yml').jobs?.repository?.steps ?? []
    const checkout = steps.find((step) => step.uses?.startsWith('actions/checkout@'))
    expect(checkout?.with?.ref).toBe('main')
    const check = steps.find((step) => step.run?.includes('npm run release:check'))
    expect(check?.run).toContain('--repository --tag "$TAG"')
    const upload = steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'))
    expect(upload?.with?.overwrite).toBe(true)
  })

  test('an upload with the API key turns the run red in a job of its own, which the site does not wait for', () => {
    const jobs = parsed('publish.yml').jobs ?? {}
    const naming = Object.entries(jobs).filter(([, job]) =>
      JSON.stringify(job).includes('needs.upload.outputs.oidc'),
    )
    expect(naming.map(([id]) => id)).toEqual(['credential'])
    const credential = jobs.credential
    expect(credential?.needs).toBe('upload')
    expect(credential?.permissions).toEqual({})
    expect(credential?.steps?.[0]?.run).toContain('exit 1')
    for (const [id, job] of Object.entries(jobs))
      expect({ id, waits: [job.needs].flat().includes('credential') }).toEqual({ id, waits: false })
  })
})

describe('release-probes.yml', () => {
  const steps = () => parsed('release-probes.yml').jobs?.probes?.steps ?? []
  const step = (id: string) => steps().find((each) => each.id === id)

  test('it is started by hand on a tag and its release run, reads only, and reaches no secret', () => {
    const workflow = parsed('release-probes.yml')
    const on = workflow.on as { workflow_dispatch: { inputs: Record<string, unknown> } }
    expect(Object.keys(on)).toEqual(['workflow_dispatch'])
    expect(Object.keys(on.workflow_dispatch.inputs)).toEqual(['tag', 'run'])
    expect(workflow.permissions).toEqual({ contents: 'read', actions: 'read' })
    expect(Object.keys(workflow.jobs ?? {})).toEqual(['probes'])
    const job = workflow.jobs?.probes
    expect({ permissions: job?.permissions, environment: job?.environment }).toEqual({
      permissions: undefined,
      environment: undefined,
    })
    expect(JSON.stringify(workflow)).not.toMatch(/\bsecrets\b/)
    // The run's own token fetches another run's artifact, and no other step holds it.
    const holders = steps().filter((each) =>
      /github\.token|GITHUB_TOKEN/.test(JSON.stringify(each)),
    )
    expect(holders.map((each) => each.uses?.split('@')[0])).toEqual(['actions/download-artifact'])
    const checkout = steps().find((each) => each.uses?.startsWith('actions/checkout@'))
    expect(checkout?.with?.['persist-credentials']).toBe(false)
  })

  test('its probes are the free ones, run once on the packages of the release run and the code of the tag', () => {
    const text = JSON.stringify(parsed('release-probes.yml'))
    expect(text).not.toMatch(/--cursor|--real-model|--approved-by-human|cursor-agent/)
    expect(text).not.toContain('continue-on-error')
    const runs = steps().filter((each) => each.run?.includes('release:probes'))
    expect(runs.map((each) => each.run)).toEqual([
      'npm run release:probes -- "$TAG" --packages "$RUNNER_TEMP/packages" --ref "$TAG" --out probes',
    ])
    const packages = steps().find((each) => each.uses?.startsWith('actions/download-artifact@'))
    expect(packages?.with).toMatchObject({
      name: `packages-\${{ inputs.tag }}`,
      'run-id': `\${{ inputs.run }}`,
    })
    const upload = steps().at(-1)
    expect(upload?.uses).toMatch(/^actions\/upload-artifact@/)
    expect(upload?.if).toBe('always()')
    expect(upload?.with).toMatchObject({
      name: `release-probes-\${{ inputs.tag }}`,
      path: 'probes/',
    })
  })

  test('an input reaches the shell only through env', () => {
    const scripts = steps().flatMap(({ run }) => (run === undefined ? [] : [run]))
    expect(scripts.length).toBeGreaterThan(3)
    for (const script of scripts) expect(script).not.toContain('${{')
  })

  // The steps run on the workflow's Ubuntu runner, in bash 4's syntax; macOS's own bash is 3.2.
  describe.skipIf(process.platform === 'darwin')("the agents' versions", () => {
    const AGENTS = ['claude', 'codex', 'opencode']

    /** Runs the step that reads them in a folder holding `descriptors`, as a checkout of a tag. */
    function read(descriptors: (agent: string) => string) {
      const root = mkdtempSync(join(tmpdir(), 'menkar-probe-versions-'))
      try {
        for (const agent of AGENTS) {
          const dir = join(root, 'src/core/agents', agent)
          mkdirSync(dir, { recursive: true })
          writeFileSync(join(dir, 'descriptor.ts'), descriptors(agent))
        }
        const env = join(root, 'env')
        const ran = spawnSync(
          'bash',
          ['-eo', 'pipefail', '-c', step('versions')?.run ?? 'exit 9'],
          {
            cwd: root,
            encoding: 'utf8',
            env: { PATH: '/usr/bin:/bin', GITHUB_ENV: env },
          },
        )
        const lines = existsSync(env) ? readFileSync(env, 'utf8').trim().split('\n') : []
        return { status: ran.status, output: ran.stdout, lines }
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }
    const real = (agent: string) =>
      readFileSync(join(__dirname, `../../src/core/agents/${agent}/descriptor.ts`), 'utf8')
    const validated = (text: string) => /validated: '([^']+)'/.exec(text)?.[1]

    test("are the validated ones of the tag's descriptors", () => {
      expect(read(real)).toMatchObject({
        status: 0,
        lines: AGENTS.map((agent) => `${agent.toUpperCase()}_VERSION=${validated(real(agent))}`),
      })
      const other = (agent: string) =>
        real(agent).replace(/validated: '[^']+'/, "validated: '9.8.7'")
      expect(read(other).lines).toEqual(
        AGENTS.map((agent) => `${agent.toUpperCase()}_VERSION=9.8.7`),
      )
    })

    test('stop the job when a descriptor has none it can read', () => {
      const without = (agent: string) =>
        agent === 'codex'
          ? real(agent).replace(/validated: '[^']+'/, 'validated: null')
          : real(agent)
      const { status, output } = read(without)
      expect(status).toBe(1)
      expect(output).toContain('::error::')
      expect(output).toContain('codex')
    })

    test('are written nowhere in the workflow, and what --version prints is compared with them', () => {
      expect(JSON.stringify(parsed('release-probes.yml'))).not.toMatch(/\d+\.\d+\.\d+/)
      const root = mkdtempSync(join(tmpdir(), 'menkar-probe-installed-'))
      try {
        const printed = {
          claude: '1.2.3 (Claude Code)',
          codex: 'codex-cli 1.2.4',
          opencode: 'opencode v1.2.5',
        }
        for (const [name, line] of Object.entries(printed))
          writeFileSync(join(root, name), `#!/bin/sh\necho '${line}'\n`, { mode: 0o755 })
        const check = (opencode: string) =>
          spawnSync('bash', ['-eo', 'pipefail', '-c', step('installed')?.run ?? 'exit 9'], {
            encoding: 'utf8',
            env: {
              PATH: `${root}:/usr/bin:/bin`,
              CLAUDE_VERSION: '1.2.3',
              CODEX_VERSION: '1.2.4',
              OPENCODE_VERSION: opencode,
            },
          })
        expect(check('1.2.5').status).toBe(0)
        const wrong = check('1.2.50')
        expect(wrong.status).toBe(1)
        expect(wrong.stdout).toMatch(/::error::.*opencode/)
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    })
  })
})

describe('the rules catch what they are for', () => {
  const sample = (yaml: string, file = 'sample.yml') => problems(file, load(yaml) as Workflow)

  test('a trigger outside its own workflow, or of the wrong shape, is refused', () => {
    expect(sample('on:\n  pull_request:\n  workflow_dispatch:\n')).toEqual([
      'sample.yml: triggered by pull_request',
    ])
    expect(sample('on: push\n')).toEqual(['sample.yml: triggered by push'])
    expect(sample('on: [pull_request_target]\n')).toEqual([
      "sample.yml: pull_request_target runs fork code with the base's secrets",
    ])
    expect(sample('on:\n  pull_request:\n    types: [opened]\n', 'pr.yml')).toEqual([
      'pr.yml: pull_request types are not opened, synchronize, reopened, ready_for_review',
    ])
    expect(sample('on:\n  push:\n    tags: [v*]\n    branches: [main]\n', 'release.yml')).toEqual([
      'release.yml: push is not v* tags alone',
    ])
    expect(sample('on:\n  push:\n    branches: [main]\n', 'pr.yml')).toEqual([
      'pr.yml: triggered by push',
    ])
    expect(sample('on:\n  release:\n    types: [created]\n', 'publish.yml')).toEqual([
      'publish.yml: release types are not published',
    ])
    expect(sample('on:\n  pull_request:\n', 'publish.yml')).toEqual([
      'publish.yml: triggered by pull_request',
    ])
  })

  test('an action by tag is refused; a SHA or a local workflow passes', () => {
    const yaml = `
on: workflow_dispatch
jobs:
  a:
    uses: ./.github/workflows/checks.yml
  b:
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1
`
    expect(sample(yaml)).toEqual([
      'sample.yml job b: actions/checkout@v7 is not pinned to a full commit SHA',
    ])
  })

  test('contents: write, id-token and the packages environment only where they belong', () => {
    const yaml = `
on: workflow_dispatch
jobs:
  draft:
    permissions: { contents: write }
  upload:
    environment: packages
    permissions: { id-token: write }
`
    expect(sample(yaml, 'release.yml')).toEqual([
      'release.yml job upload: id-token',
      'release.yml job upload: names the packages environment',
    ])
    expect(sample(yaml, 'publish.yml')).toEqual(['publish.yml job draft: contents: write'])
    expect(sample(yaml, 'other.yml')).toEqual([
      'other.yml job draft: contents: write',
      'other.yml job upload: id-token',
      'other.yml job upload: names the packages environment',
    ])
    expect(sample('on: workflow_dispatch\npermissions: write-all\n')).toEqual([
      'sample.yml: contents: write for every job',
    ])
  })

  test('the job that tries the upload may only push with --dry-run, with none of our code beside it', () => {
    const job = (steps: string) => `
on: workflow_dispatch
jobs:
  upload-rights:
    environment: packages
    permissions: { contents: read, id-token: write }
    steps:
${steps}`
    const dry = '      - run: cloudsmith push deb o/r/d/v "$DEB" --republish --dry-run\n'
    const where = 'release.yml job upload-rights'
    const notDry = `${where}: cloudsmith run other than as one push with --dry-run`
    expect(sample(job(dry), 'release.yml')).toEqual([])
    expect(sample(job(dry), 'publish.yml')).toEqual([
      'publish.yml job upload-rights: id-token',
      'publish.yml job upload-rights: names the packages environment',
    ])
    for (const run of [
      'cloudsmith push deb o/r/d/v "$DEB" --republish',
      'cloudsmith push deb o/r/d/v "$DEB" --republish # --dry-run',
      'cloudsmith push deb o/r/d/v "$DEB"; cloudsmith push rpm o/r/d/v "$RPM" --dry-run',
      'cloudsmith delete o/r/p --dry-run',
    ])
      expect(sample(job(`${dry}      - run: '${run}'\n`), 'release.yml'), run).toEqual([notDry])
    const ours = `${where}: our own code beside the upload credential`
    const checkout = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1'
    expect(
      sample(job(`      - uses: ${checkout}\n      - run: npm ci\n${dry}`), 'release.yml'),
    ).toEqual([`${ours} (${checkout})`, `${ours} (npm ci)`])
  })

  test('npm run package needs the menkar flavour and the full history', () => {
    const yaml = `
on: workflow_dispatch
jobs:
  package:
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
      - run: npm run package -- --targets deb,rpm
`
    expect(sample(yaml)).toEqual([
      'sample.yml job package: npm run package without MENKAR_FLAVOR_BUILD: menkar',
      'sample.yml job package: npm run package without a checkout of fetch-depth: 0',
    ])
    const right = `
on: workflow_dispatch
jobs:
  package:
    env: { MENKAR_FLAVOR_BUILD: menkar }
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with: { fetch-depth: 0 }
      - run: npm run package -- --targets deb,rpm
`
    expect(sample(right)).toEqual([])
  })
})
