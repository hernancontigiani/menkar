// The .dmg's check, run on Linux over what a real build gave on the Mac (tests/data/package/mac/,
// its README names the run): the recording passes, and each rule refuses one defect put into it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  checkMac,
  type MacPackage,
  parseBinaries,
  parseFiles,
  REQUIRED,
} from '../../scripts/check-package-mac.mjs'

const data = (name: string) =>
  readFileSync(join(__dirname, '..', 'data', 'package', 'mac', name), 'utf8')
const LAUNCHER = readFileSync(join(__dirname, '..', '..', 'build', 'mac', 'launcher.sh'), 'utf8')
const info = JSON.parse(data('info-plist.txt')) as Record<string, unknown>

const good = (): MacPackage => ({
  files: parseFiles(data('files.txt')),
  asar: data('asar.txt').split('\n').filter(Boolean),
  info,
  binaries: parseBinaries(data('binaries.txt')),
  verify: data('codesign-verify.txt'),
  verified: /^exit 0$/m.test(data('codesign-verify.txt')),
  launcher: LAUNCHER,
  version: String(info.CFBundleShortVersionString),
  count: Number(info.CFBundleVersion),
})

describe('the .dmg check', () => {
  test('the recording reads whole: its files, its binaries, and it passes', () => {
    const pkg = good()
    expect(pkg.files.length).toBeGreaterThan(500)
    expect(pkg.binaries.length).toBeGreaterThan(10)
    expect(pkg.asar.length).toBeGreaterThan(100)
    expect(checkMac(pkg)).toEqual([])
  })

  const spawnHelper = REQUIRED.find((path) => path.endsWith('/spawn-helper')) ?? ''
  const cases: [string, (pkg: MacPackage) => MacPackage][] = [
    [
      'a required file gone',
      (p) => ({ ...p, files: p.files.filter((f) => f.path !== spawnHelper) }),
    ],
    [
      'node-pty’s helper not executable',
      (p) => ({
        ...p,
        files: p.files.map((f) => (f.path === spawnHelper ? { ...f, mode: '-rw-r--r--' } : f)),
      }),
    ],
    [
      'an update feed',
      (p) => ({
        ...p,
        files: [...p.files, { mode: '-rw-r--r--', path: 'Contents/Resources/app-update.yml' }],
      }),
    ],
    [
      'a program gone from app.asar',
      (p) => ({ ...p, asar: p.asar.filter((x) => x !== '/out/main/cli.js') }),
    ],
    ['another version', (p) => ({ ...p, version: '9.9.9' })],
    ['another build number', (p) => ({ ...p, count: p.count + 1 })],
    ['another executable', (p) => ({ ...p, info: { ...p.info, CFBundleExecutable: 'Menkar' } })],
    [
      'another category',
      (p) => ({
        ...p,
        info: { ...p.info, LSApplicationCategoryType: 'public.app-category.games' },
      }),
    ],
    [
      'an Intel slice',
      (p) => ({
        ...p,
        binaries: p.binaries.map((b, i) => (i === 0 ? { ...b, archs: ['x86_64', 'arm64'] } : b)),
      }),
    ],
    [
      'an unsigned binary',
      (p) => ({
        ...p,
        binaries: p.binaries.map((b, i) => (i === 0 ? { ...b, signature: null } : b)),
      }),
    ],
    [
      'node-pty’s helper not among the binaries',
      (p) => ({ ...p, binaries: p.binaries.filter((b) => b.path !== spawnHelper) }),
    ],
    ['the strict verify failing', (p) => ({ ...p, verified: false })],
    ['a repository file in app.asar', (p) => ({ ...p, asar: [...p.asar, '/src/core/clock.ts'] })],
    [
      'an older macOS allowed',
      (p) => ({ ...p, info: { ...p.info, LSMinimumSystemVersion: '13.0' } }),
    ],
    [
      'a launcher that starts another binary',
      (p) => ({ ...p, launcher: p.launcher.replace('MacOS/menkar"', 'MacOS/Menkar"') }),
    ],
  ]
  test.each(cases)('one defect, one problem: %s', (_name, mutate) => {
    expect(checkMac(mutate(good()))).toHaveLength(1)
  })
})
