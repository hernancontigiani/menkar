// The stages that drive the installed app with Playwright from this checkout: the sandboxed subset,
// the full e2e suite, and the screens photographed for the reviewer. On the runner they run on
// /opt/Menkar/menkar; in local mode on a `dpkg-deb -x` extraction of the same .deb, unsandboxed.
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { LOCALES, SHOTS, THEMES } from './shots.mjs'

const INSTALLED = '/opt/Menkar/menkar'
// The count measured on the hosted runner for the e2e suite.
export const SMOKE_WORKERS = '4'

/**
 * The binary the stage drives, and how to clean up after it.
 * @param {import('./stages.mjs').Context} ctx
 */
function binary(ctx) {
  if (ctx.mode !== 'local') return { executable: INSTALLED, done: () => {} }
  if (ctx.deb === undefined) throw new Error('no .deb in the packages')
  const root = mkdtempSync(join(tmpdir(), 'menkar-release-check-deb-'))
  const extracted = ctx.exec({
    command: 'dpkg-deb',
    args: ['-x', join(ctx.packages, ctx.deb), root],
  })
  if (extracted.status !== 0) throw new Error(`dpkg-deb -x failed: ${extracted.stderr.trim()}`)
  return {
    executable: join(root, 'opt', 'Menkar', 'menkar'),
    done: () => rmSync(root, { recursive: true, force: true }),
  }
}

/**
 * @param {import('./stages.mjs').Context} ctx
 * @param {string[]} playwright the arguments after `playwright test`
 * @param {Record<string, string>} env
 */
function playwright(ctx, playwright, env) {
  return ctx.exec({
    command: 'xvfb-run',
    args: [
      '-a',
      'env',
      'MENKAR_E2E_XVFB=1',
      ...Object.entries(env).map(([key, value]) => `${key}=${value}`),
      'npx',
      'playwright',
      'test',
      ...playwright,
    ],
    env: { ...ctx.env, CI: '1' },
  })
}

/**
 * Playwright's own failure files (the error context and screenshots) into the evidence.
 * @param {import('./stages.mjs').Context} ctx
 * @param {string} dir
 * @param {string} to
 */
function keepResults(ctx, dir, to) {
  if (!existsSync(dir)) return
  for (const name of readdirSync(dir, { recursive: true })) {
    const path = join(dir, String(name))
    if (statSync(path).isFile() && /\.(md|png)$/.test(path))
      ctx.evidence.copy(path, `logs/${to}/${relative(dir, path)}`)
  }
}

/** @param {import('./stages.mjs').Context} ctx */
export function sandboxedStage(ctx) {
  if (ctx.mode === 'local') {
    ctx.record(
      'sandboxed.spec',
      'skipped',
      'needs the runner: the sandbox needs the installed package',
    )
    return
  }
  const ran = playwright(ctx, ['-c', 'playwright.release.config.ts'], {
    MENKAR_E2E_EXECUTABLE: INSTALLED,
  })
  ctx.evidence.write('logs/sandboxed.log', `${ran.stdout}\n--- stderr\n${ran.stderr}`)
  keepResults(ctx, 'test-results/release', 'sandboxed-results')
  ctx.record(
    'sandboxed.spec',
    ran.status === 0 ? 'pass' : 'fail',
    ran.status === 0
      ? 'started sandboxed, a terminal ran, a second window opened'
      : 'logs/sandboxed.log',
  )
}

/** @param {import('./stages.mjs').Context} ctx */
export function smokeStage(ctx) {
  const { executable, done } = binary(ctx)
  try {
    const ran = playwright(ctx, [], {
      MENKAR_E2E_EXECUTABLE: executable,
      MENKAR_E2E_WORKERS: SMOKE_WORKERS,
    })
    ctx.evidence.write('logs/smoke.log', `${ran.stdout}\n--- stderr\n${ran.stderr}`)
    keepResults(ctx, 'test-results', 'smoke-results')
    const counts = /(\d+) passed/.exec(ran.stdout)?.[1]
    ctx.record(
      'smoke.suite',
      ran.status === 0 ? 'pass' : 'fail',
      ran.status === 0 ? `${counts ?? '?'} passed on ${executable}` : 'logs/smoke.log',
    )
  } finally {
    done()
  }
}

/** @param {import('./stages.mjs').Context} ctx */
export function shotsStage(ctx) {
  const { executable, done } = binary(ctx)
  const out = mkdtempSync(join(tmpdir(), 'menkar-release-check-shots-'))
  try {
    const ran = playwright(ctx, ['-c', 'playwright.captures.config.ts'], {
      MENKAR_E2E_EXECUTABLE: executable,
      MENKAR_CAPTURE_OUT: out,
      CAPTURE_ONLY: SHOTS.map((shot) => shot.slug).join(','),
    })
    ctx.evidence.write('logs/shots.log', `${ran.stdout}\n--- stderr\n${ran.stderr}`)
    const missing = []
    for (const locale of LOCALES)
      for (const theme of THEMES)
        for (const { slug } of SHOTS) {
          const image = join(out, locale, theme, `${slug}.png`)
          if (existsSync(image)) ctx.evidence.copy(image, `shots/${locale}/${theme}/${slug}.png`)
          else missing.push(`${locale}/${theme}/${slug}`)
        }
    const expected = LOCALES.length * THEMES.length * SHOTS.length
    ctx.record(
      'shots.captured',
      ran.status === 0 && missing.length === 0 ? 'pass' : 'fail',
      missing.length === 0
        ? `${expected} images${ran.status === 0 ? '' : '; the walk failed: logs/shots.log'}`
        : `missing ${missing.join(', ')}: logs/shots.log`,
    )
  } finally {
    rmSync(out, { recursive: true, force: true })
    done()
  }
}
