import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { bind, fixedCopyProblems, parseSums } from '../../scripts/release-check/bind.mjs'
import { EXPECTED_CHECKS, type Summary, settle } from '../../scripts/release-check/checks.mjs'
import { writeEvidence } from '../../scripts/release-check/evidence.mjs'
import type { Call, Exec } from '../../scripts/release-check/exec.mjs'
import {
  containerScript,
  installBlocks,
  latestPublished,
  PRELUDE,
  PUBLISHED_RETRY_MS,
  REPO_RETRY_MS,
  readAttempt,
  repositoryRun,
} from '../../scripts/release-check/repo.mjs'
import { type Proc, readProcs, sandboxProblems } from '../../scripts/release-check/sandbox.mjs'
import { run } from '../../scripts/release-check.mjs'

const DEB = 'menkar_0.1.0-12.gabcdef12_amd64.deb'
const RPM = 'menkar-0.1.0-12.gabcdef12.x86_64.rpm'
const DEB_SHA = 'a'.repeat(64)
const RPM_SHA = 'b'.repeat(64)

const temp = () => mkdtempSync(join(tmpdir(), 'release-check-'))

function packages(): string {
  const dir = temp()
  writeFileSync(join(dir, DEB), 'deb')
  writeFileSync(join(dir, RPM), 'rpm')
  writeFileSync(join(dir, 'SHA256SUMS'), `${DEB_SHA}  ${DEB}\n${RPM_SHA}  ${RPM}\n`)
  return dir
}

/** A command runner that runs nothing: it records each call and answers from `answer`. */
function recorder(answer: (call: Call) => { status?: number; stdout?: string } = () => ({})) {
  const calls: Call[] = []
  const exec: Exec = (call) => {
    calls.push(call)
    const { status = 0, stdout = '' } = answer(call)
    return { status, stdout, stderr: '' }
  }
  return { calls, exec }
}

const SHELL_ONLY = /\b(apt|apt-get|dnf|sysctl)\b|\bdpkg\s+-i\b/

const quiet = { log: () => {}, now: () => new Date('2026-11-28T12:00:00Z') }

describe('release:check never installs on a machine that is not a hosted runner', () => {
  test('in local mode a host stage goes to docker exec, and nothing installs outside docker', async () => {
    const { calls, exec } = recorder((call) =>
      call.command === 'docker' && call.args[0] === 'run' ? { stdout: 'c0ffee\n' } : {},
    )
    await run(['--packages', packages(), '--local', '--only', 'deb', '--out', temp()], {
      ...quiet,
      exec,
      env: {},
    })
    const outside = calls.filter((call) => call.command !== 'docker')
    expect(calls.length).toBeGreaterThan(outside.length)
    for (const call of outside) {
      expect([call.command, ...call.args].join(' ')).not.toMatch(SHELL_ONLY)
      expect(call.input ?? '').not.toMatch(SHELL_ONLY)
    }
    const stage = calls.find(
      (call) =>
        call.command === 'docker' &&
        call.args[0] === 'exec' &&
        /apt-get install/.test(call.input ?? ''),
    )
    expect(stage).toBeDefined()
  })

  test.each(['deb', 'start', 'sandboxed', 'smoke', 'shots', 'remove'])(
    'on a runner where Menkar is installed, stage %s refuses before running anything',
    async (stage) => {
      const { calls, exec } = recorder((call) =>
        call.command === 'dpkg' && call.args.join(' ') === '-s menkar'
          ? { status: 0 }
          : { status: 1 },
      )
      await expect(
        run(
          ['--packages', packages(), '--rehearsal', 'abcdef1234', '--only', stage, '--out', temp()],
          {
            ...quiet,
            exec,
            env: { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' },
          },
        ),
      ).rejects.toThrow('Menkar is already installed here')
      expect(calls.map((call) => [call.command, ...call.args].join(' '))).toEqual([
        'dpkg -s menkar',
      ])
    },
  )

  test('outside a hosted runner, a release or a rehearsal refuses its host stages', async () => {
    const { calls, exec } = recorder()
    await expect(
      run(
        ['--packages', packages(), '--rehearsal', 'abcdef1234', '--only', 'deb', '--out', temp()],
        {
          ...quiet,
          exec,
          env: { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted' },
        },
      ),
    ).rejects.toThrow('not a GitHub-hosted runner')
    expect(calls).toEqual([])
  })
})

const allPass = (mode: Summary['mode']): Summary => ({
  mode,
  packages: [],
  hosts: [],
  runner: { imageOS: '', imageVersion: '' },
  startedAt: '2026-11-28T12:00:00.000Z',
  checks: EXPECTED_CHECKS.map(({ id, stage }) => ({ id, stage, status: 'pass', detail: '' })),
})

describe('a check that did not run is a failure, and a skip fails a release', () => {
  test('there are checks in every stage', () => {
    expect(new Set(EXPECTED_CHECKS.map((check) => check.stage)).size).toBeGreaterThanOrEqual(9)
  })

  test('every check passing passes', () => {
    expect(settle(allPass('release')).code).toBe(0)
  })

  test('a missing check reads fail, "did not run", and the run exits 1', () => {
    const summary = allPass('release')
    summary.checks = summary.checks.filter((check) => check.id !== 'start.no-no-sandbox')
    const settled = settle(summary)
    expect(settled.code).toBe(1)
    expect(settled.summary.checks.find((check) => check.id === 'start.no-no-sandbox')).toEqual({
      id: 'start.no-no-sandbox',
      stage: 'start',
      status: 'fail',
      detail: 'did not run',
    })
  })

  const skipped = (mode: Summary['mode']) => {
    const summary = allPass(mode)
    for (const check of summary.checks)
      if (check.id === 'deb.apparmor-loaded') check.status = 'skipped'
    return settle(summary)
  }

  test('in a release a skipped check fails the run', () => {
    expect(skipped('release').code).toBe(1)
    expect(skipped('release').markdown).not.toContain('not a release result')
  })

  test('in a rehearsal the same skip passes, and says it is not a release result', () => {
    expect(skipped('rehearsal').code).toBe(0)
    expect(skipped('rehearsal').markdown).toContain('not a release result')
    expect(skipped('local').markdown).toContain('not a release result')
  })
})

describe('no login reaches the evidence', () => {
  test.each([
    'probes/cursor/auth.json',
    'logs/start/.credentials.json',
    'logs/credentials.txt',
    'logs/a/b/credentials',
  ])('a login file %s is refused at any depth', (name) => {
    expect(() => writeEvidence(temp(), name, '{}')).toThrow(/login/)
  })

  test.each([
    '{"refresh_token": "x"}',
    '{"access_token":"x"}',
    'Authorization: Bearer sk-ant-api03-abcdefghijklmnop',
    'token ghp_abcdefghijklmnopqrstuvwxyz0123',
    'token gho_abcdefghijklmnopqrstuvwxyz0123',
  ])('a log holding a token is refused: %s', (text) => {
    expect(() => writeEvidence(temp(), 'logs/start.log', text)).toThrow(/token/)
  })

  test.each(['notes.txt', 'probes.json', '../outside.log', 'logs/../../outside.log'])(
    'a path outside the allow-list is refused: %s',
    (name) => {
      expect(() => writeEvidence(temp(), name, 'x')).toThrow(/allow/)
    },
  )

  test('what the allow-list holds is written, and an ordinary task name is no token', () => {
    const root = temp()
    writeEvidence(root, 'logs/start.log', 'task-review ran, disk-space fine\n')
    writeEvidence(root, 'summary.md', '# x\n')
    writeEvidence(root, 'shots/en/light/board.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    expect(readFileSync(join(root, 'logs/start.log'), 'utf8')).toContain('task-review')
  })

  test('another writer may allow other roots, the login names still refused', () => {
    const root = temp()
    mkdirSync(join(root, 'probes'))
    writeEvidence(root, 'probes.json', '{}', ['probes.json', 'probes/'])
    expect(() => writeEvidence(root, 'probes/cursor/auth.json', '{}', ['probes/'])).toThrow(/login/)
  })
})

describe('the evidence is about the draft', () => {
  const sums = `${DEB_SHA}  ${DEB}\n${RPM_SHA}  ${RPM}\n`
  const summary = (mode: Summary['mode'] = 'release'): Summary => ({
    ...allPass(mode),
    ...(mode === 'release' ? { tag: 'v0.1.0' } : { rehearsalOf: 'abcdef12' }),
    packages: [
      { file: DEB, sha256: DEB_SHA, version: '0.1.0-12.gabcdef12' },
      { file: RPM, sha256: RPM_SHA, version: '0.1.0-12.gabcdef12' },
    ],
  })
  const probes = (sha256 = DEB_SHA) => ({
    tag: 'v0.1.0',
    deb: { file: DEB, sha256, version: '0.1.0-12.gabcdef12' },
    probes: [],
  })

  test('matching hashes give no finding', () => {
    expect(bind(summary(), probes(), sums)).toEqual([])
  })

  test('a probes.json about another .deb is one blocking finding naming the file and both hashes', () => {
    const other = 'c'.repeat(64)
    const findings = bind(summary(), probes(other), sums)
    expect(findings).toHaveLength(1)
    expect(findings[0]?.blocking).toBe(true)
    expect(findings[0]?.text).toContain(DEB)
    expect(findings[0]?.text).toContain(other)
    expect(findings[0]?.text).toContain(DEB_SHA)
  })

  test('a summary whose .rpm differs from SHA256SUMS blocks', () => {
    const changed = summary()
    changed.packages[1] = { file: RPM, sha256: 'd'.repeat(64), version: '0.1.0-12.gabcdef12' }
    expect(bind(changed, probes(), sums).map((finding) => finding.blocking)).toEqual([true])
  })

  test("a rehearsal's summary given with a release's SHA256SUMS blocks", () => {
    const findings = bind(summary('rehearsal'), probes(), sums)
    expect(findings.some((finding) => finding.blocking && /rehearsal/.test(finding.text))).toBe(
      true,
    )
  })

  test('a package missing from the summary blocks', () => {
    const missing = summary()
    missing.packages = missing.packages.slice(0, 1)
    expect(bind(missing, probes(), sums).map((finding) => finding.blocking)).toEqual([true])
  })

  const withCopies = `${sums}${DEB_SHA}  menkar_amd64.deb\n${RPM_SHA}  menkar.x86_64.rpm\n`

  test('the fixed-name copies of the two packages give no finding', () => {
    expect(bind(summary(), probes(), withCopies)).toEqual([])
  })

  test('a fixed-name copy that is not its twin blocks, naming both', () => {
    const findings = bind(
      summary(),
      probes(),
      withCopies.replace(`${RPM_SHA}  menkar.x86_64`, `${'e'.repeat(64)}  menkar.x86_64`),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]?.blocking).toBe(true)
    expect(findings[0]?.text).toContain('menkar.x86_64.rpm')
    expect(findings[0]?.text).toContain(RPM)
  })
})

describe('the fixed-name copies', () => {
  test("a release's verify fails without them and passes with them", async () => {
    const verified = async (sumsText?: string) => {
      const dir = packages()
      if (sumsText !== undefined) writeFileSync(join(dir, 'SHA256SUMS'), sumsText)
      const out = temp()
      const { exec } = recorder((call) =>
        call.command === 'dpkg-deb' ? { stdout: '0.1.0-12.gabcdef12\n' } : {},
      )
      await run(['--packages', dir, '--tag', 'v0.1.0', '--only', 'verify', '--out', out], {
        ...quiet,
        exec,
        env: {},
      }).catch(() => undefined)
      const summary = JSON.parse(readFileSync(join(out, 'summary.json'), 'utf8')) as Summary
      return summary.checks.find((check) => check.id === 'verify.sha256sums')
    }
    const missing = await verified()
    expect(missing?.status).toBe('fail')
    expect(missing?.detail).toContain('menkar_amd64.deb')
    const present = await verified(
      `${DEB_SHA}  ${DEB}\n${RPM_SHA}  ${RPM}\n${DEB_SHA}  menkar_amd64.deb\n${RPM_SHA}  menkar.x86_64.rpm\n`,
    )
    expect(present).toMatchObject({ status: 'pass', detail: `${DEB}, ${RPM}` })
  })

  const sums = (text: string) => parseSums(text)
  const both = `${DEB_SHA}  ${DEB}\n${RPM_SHA}  ${RPM}\n`

  test('are optional unless required, and then each one missing is named', () => {
    expect(fixedCopyProblems(sums(both), false)).toEqual([])
    expect(fixedCopyProblems(sums(both), true)).toEqual([
      'SHA256SUMS does not list menkar_amd64.deb',
      'SHA256SUMS does not list menkar.x86_64.rpm',
    ])
  })

  test('are never taken for a second versioned package', () => {
    const dir = packages()
    writeFileSync(
      join(dir, 'SHA256SUMS'),
      `${both}${DEB_SHA}  menkar_amd64.deb\n${RPM_SHA}  menkar.x86_64.rpm\n`,
    )
    expect(fixedCopyProblems(sums(readFileSync(join(dir, 'SHA256SUMS'), 'utf8')), true)).toEqual([])
  })

  test('a copy with no versioned twin is named', () => {
    expect(fixedCopyProblems(sums(`${DEB_SHA}  menkar_amd64.deb\n`), false)).toEqual([
      'menkar_amd64.deb has no one versioned twin in SHA256SUMS',
    ])
  })
})

const DOC = readFileSync(join(__dirname, '../../docs/packaging.md'), 'utf8')

describe('the repository stage runs the doc’s own commands', () => {
  test("it extracts docs/packaging.md's two blocks byte for byte, and the fingerprint", () => {
    const { deb, rpm, keyCheck, fingerprint } = installBlocks(DOC)
    expect(DOC).toContain(`\`\`\`sh\n${deb}\`\`\``)
    expect(DOC).toContain(`\`\`\`sh\n${rpm}\`\`\``)
    expect(deb).toMatch(/^sudo apt update && sudo apt install menkar$/m)
    expect(keyCheck).toMatch(/\| gpg --show-keys$/m)
    expect(rpm).toMatch(/^sudo dnf install menkar$/m)
    expect(fingerprint).toMatch(/^[0-9A-F]{4}( +[0-9A-F]{4}){9}$/)
  })

  test('a changed key URL in the doc changes the command run', () => {
    const { deb } = installBlocks(DOC)
    const changed = DOC.replaceAll('gpg.32B297F2B56D38CD.key', 'gpg.0000000000000000.key')
    expect(installBlocks(changed).deb).not.toBe(deb)
    expect(installBlocks(changed).deb).toContain('gpg.0000000000000000.key')
  })

  test.each(['deb', 'rpm'] as const)(
    "the %s container's script is the prelude, then the doc's block unchanged",
    (kind) => {
      const block = installBlocks(DOC)[kind]
      const script = containerScript(kind, block)
      expect(script).toContain(`echo RC-DOC-START\n${block}echo RC-DOC-END\n`)
      expect(script.startsWith(`exec 2>&1\n${PRELUDE[kind]}`)).toBe(true)
      // The prelude only says yes to prompts and installs what a stock image lacks.
      expect(PRELUDE[kind].split('\n').filter(Boolean)).toHaveLength(2)
      expect(PRELUDE[kind]).toMatch(/assume-?yes/i)
      expect(PRELUDE[kind]).toMatch(/install -y -q sudo curl (gpg|gnupg2)/)
    },
  )

  test('Ubuntu runs the key check, then the install, both as the doc writes them', () => {
    const inputs: string[] = []
    const { exec } = recorder((call) => {
      if (call.args[0] === 'run' && call.args[3] === 'ubuntu:24.04') inputs.push(call.input ?? '')
      return call.args[0] === 'run'
        ? { stdout: 'RC-DOC-START\nRC-DOC-END\nRC-VERSION 1.0.0-700.gabcdef12\n' }
        : {}
    })
    repositoryRun({ exec, env: {}, ...quiet, sleep: () => {}, tag: 'v1.0.0', out: temp() })
    const { deb, keyCheck } = installBlocks(DOC)
    expect(inputs).toEqual([containerScript('deb', `${keyCheck}${deb}`)])
  })

  test('a doc that lost a block fails here', () => {
    const one = DOC.replace(/\*\*Fedora[\s\S]*?```sh\n[\s\S]*?^```$/m, '')
    expect(() => installBlocks(one)).toThrow(/not 5/)
  })
})

describe('the repository install waits for Cloudsmith, then stops', () => {
  test('the wait is fifteen minutes', () => {
    expect(REPO_RETRY_MS).toBe(15 * 60_000)
  })

  test.each([
    [{}, 15],
    [{ MENKAR_REPO_RETRY_MS: '30000' }, 1],
  ] as const)(
    'with a fake clock it tries again until then, and fails with "version not found" (%o)',
    (env, minutes) => {
      let clock = Date.parse('2026-12-01T10:00:00Z')
      const runs: string[] = []
      const { exec } = recorder((call) => {
        if (call.args[0] === 'run') {
          runs.push(call.args[3] ?? '')
          return { stdout: 'RC-DOC-START\nRC-DOC-END\nRC-VERSION \n' }
        }
        return {}
      })
      const out = temp()
      const code = repositoryRun({
        exec,
        env,
        log: () => {},
        now: () => new Date(clock),
        sleep: (ms) => {
          clock += ms
        },
        tag: 'v1.0.0',
        out,
      })
      expect(code).toBe(1)
      const summary = JSON.parse(readFileSync(join(out, 'summary.json'), 'utf8')) as Summary
      const install = summary.checks.find((check) => check.id === 'repo.deb.install-version')
      expect(install?.status).toBe('fail')
      expect(install?.detail).toContain('version not found')
      // One attempt a minute until the wait is over, then it stops.
      expect(runs.filter((image) => image === 'ubuntu:24.04')).toHaveLength(minutes + 1)
    },
  )

  test('a version found ends the wait at once', () => {
    const { exec } = recorder((call) =>
      call.args[0] === 'run'
        ? { stdout: 'RC-DOC-START\nRC-DOC-END\nRC-VERSION 1.0.0-700.gabcdef12\n' }
        : {},
    )
    const out = temp()
    repositoryRun({
      exec,
      env: {},
      log: () => {},
      now: () => new Date('2026-12-01T10:00:00Z'),
      sleep: () => {
        throw new Error('no wait expected')
      },
      tag: 'v1.0.0',
      out,
    })
    const summary = JSON.parse(readFileSync(join(out, 'summary.json'), 'utf8')) as Summary
    expect(summary.checks.find((check) => check.id === 'repo.deb.install-version')?.status).toBe(
      'pass',
    )
  })
})

describe('the evidence names the commit whose commands ran', () => {
  const SHA = '3941bfa'.padEnd(40, '0')

  test.each([
    ['a clean checkout', `${SHA}\n`, SHA],
    ['a tree with changes', `${SHA}-dirty\n`, `${SHA}-dirty`],
    ['no git', '', 'unknown'],
  ])('%s', (_, stdout, commit) => {
    const { exec } = recorder((call) => {
      if (call.command === 'git') return { stdout }
      return call.args[0] === 'run'
        ? { stdout: 'RC-DOC-START\nRC-DOC-END\nRC-VERSION 1.0.0-700.gabcdef12\n' }
        : {}
    })
    const out = temp()
    repositoryRun({ exec, env: {}, ...quiet, sleep: () => {}, tag: 'v1.0.0', out })
    const summary = JSON.parse(readFileSync(join(out, 'summary.json'), 'utf8')) as Summary
    expect(summary.docsCommit).toBe(commit)
    expect(readFileSync(join(out, 'summary.md'), 'utf8')).toContain(
      `docs/packaging.md at \`${commit}\``,
    )
  })
})

describe('the documented install of the version already published', () => {
  const LATEST = 'https://github.com/hernancontigiani/menkar/releases/latest'
  const { fingerprint } = installBlocks(DOC)
  const key = fingerprint.replaceAll(' ', '').toLowerCase()
  const published = (version: string) =>
    recorder((call) => {
      if (call.command === 'curl')
        return { stdout: 'https://github.com/hernancontigiani/menkar/releases/tag/v1.0.0' }
      if (call.args[0] !== 'run') return {}
      return {
        stdout: `RC-DOC-START\n${fingerprint}\nRC-DOC-END\nRC-VERSION ${version}\nRC-KEYS ${key}\n`,
      }
    })
  const go = async (version: string, env: Record<string, string> = {}) => {
    const { calls, exec } = published(version)
    const log: string[] = []
    const out = temp()
    const code = await run(['--repository', '--published', '--out', out], {
      exec,
      env: { MENKAR_REPO_RETRY_MS: '0', ...env },
      now: quiet.now,
      log: (line) => log.push(line),
    })
    const summary = JSON.parse(readFileSync(join(out, 'summary.json'), 'utf8')) as Summary
    return { calls, code, log, summary, markdown: readFileSync(join(out, 'summary.md'), 'utf8') }
  }

  test("it installs the latest release's version, found with no token", async () => {
    const { calls, code, summary } = await go('1.0.0-595.ge2863736')
    expect(code).toBe(0)
    expect(summary).toMatchObject({ mode: 'published', tag: 'v1.0.0' })
    const lookup = calls.filter((call) => call.command === 'curl')
    expect(lookup).toHaveLength(1)
    expect(lookup[0]?.args.at(-1)).toBe(LATEST)
    expect(JSON.stringify(calls)).not.toMatch(/authorization|token/i)
  })

  test('a failure says the published version failed, not the new packages', async () => {
    const { code, log, markdown, summary } = await go('')
    expect(code).toBe(1)
    expect(summary.checks.filter((check) => check.status === 'fail').map(({ id }) => id)).toEqual([
      'repo.deb.install-version',
      'repo.rpm.install-version',
    ])
    expect(log.at(-1)).toMatch(/^Installing v1\.0\.0, the version already published, failed/)
    expect(log.at(-1)).toContain('repo.deb.install-version')
    expect(log.at(-1)).toContain('The new packages were not tested here')
    expect(markdown).toContain('the version already published, not the new packages')
  })

  test("on GitHub that sentence is the run's error; a pass prints none", async () => {
    const failed = await go('', { GITHUB_ACTIONS: 'true' })
    expect(failed.log.at(-1)).toMatch(/^::error title=[^:]+::Installing v1\.0\.0, /)
    const passed = await go('1.0.0-595.ge2863736', { GITHUB_ACTIONS: 'true' })
    expect(passed.log.join('\n')).not.toContain('::error')
  })

  test('it waits two minutes, not the fifteen of a fresh upload', () => {
    expect(PUBLISHED_RETRY_MS).toBe(2 * 60_000)
    let clock = Date.parse('2026-12-07T10:00:00Z')
    const { calls, exec } = published('')
    repositoryRun({
      exec,
      env: {},
      log: () => {},
      now: () => new Date(clock),
      sleep: (ms) => {
        clock += ms
      },
      tag: 'v1.0.0',
      out: temp(),
      published: true,
    })
    const ubuntu = calls.filter((call) => call.args[0] === 'run' && call.args[3] === 'ubuntu:24.04')
    expect(ubuntu).toHaveLength(3)
  })

  test.each([
    ['GitHub does not answer', { status: 22, stdout: '' }],
    ['there is no release', { stdout: 'https://github.com/hernancontigiani/menkar/releases' }],
  ])('when %s it says the install was not tried', (_, answer) => {
    const { exec } = recorder(() => answer)
    expect(() => latestPublished(exec)).toThrow(
      /latest published release could not be read.*new packages were not tested here/,
    )
  })

  test('it takes no tag: the published version is the one to find', async () => {
    const { exec } = published('1.0.0-595.ge2863736')
    await expect(
      run(['--repository', '--published', '--tag', 'v1.0.0'], { ...quiet, exec, env: {} }),
    ).rejects.toThrow(/--published/)
    await expect(
      run(['--packages', temp(), '--local', '--published'], { ...quiet, exec, env: {} }),
    ).rejects.toThrow(/--published/)
  })
})

// A window with no --no-sandbox and the renderer's seccomp filter on is the proof that Chromium's
// sandbox runs: Chromium aborts at start when no sandbox is usable.
describe('a start with --no-sandbox or without seccomp fails', () => {
  const recorded = () => readProcs(join(__dirname, '../data/release-check/start-procs'))
  const renderer = (procs: Proc[]) => procs.find((proc) => proc.cmdline.includes('--type=renderer'))

  test('the recorded sandboxed start passes', () => {
    const procs = recorded()
    expect(procs.length).toBeGreaterThanOrEqual(5)
    expect(renderer(procs)).toBeDefined()
    expect(sandboxProblems(procs)).toEqual({ noSandbox: [], seccomp: [] })
  })

  test('--no-sandbox in one renderer fails, naming that process', () => {
    const procs = recorded()
    const one = renderer(procs)
    if (one === undefined) throw new Error('no renderer recorded')
    one.cmdline = [...one.cmdline, '--no-sandbox']
    expect(sandboxProblems(procs).noSandbox).toEqual([
      `pid ${one.pid} (renderer) runs with --no-sandbox`,
    ])
  })

  test('a renderer whose Seccomp is 0 fails', () => {
    const procs = recorded()
    const one = renderer(procs)
    if (one === undefined) throw new Error('no renderer recorded')
    one.status = one.status.replace(/^Seccomp:\s*2$/m, 'Seccomp:\t0')
    expect(sandboxProblems(procs).seccomp).toEqual([`pid ${one.pid} (renderer) has Seccomp: 0`])
  })
})

describe("the key rpm imported is the doc's", () => {
  const { fingerprint } = installBlocks(DOC)
  const flat = fingerprint.replaceAll(' ', '').toLowerCase()
  const keys = (list: string) => `RC-DOC-START\nRC-DOC-END\nRC-VERSION \nRC-KEYS ${list}\n`

  test.each([
    ['by its fingerprint (rpm 6)', `4f50a6114cd5c6976a7f1179655a4b02f577861e ${flat}`],
    ['by its short id (rpm 4)', flat.slice(-8)],
  ])('named %s, it passes', (_, list) => {
    expect(readAttempt('rpm', keys(list), fingerprint, 'v1.0.0').checks[0]?.ok).toBe(true)
  })

  test("only Fedora's own key: it fails", () => {
    const fedora = keys('4f50a6114cd5c6976a7f1179655a4b02f577861e')
    expect(readAttempt('rpm', fedora, fingerprint, 'v1.0.0').checks[0]?.ok).toBe(false)
  })
})
