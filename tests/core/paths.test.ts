import { homedir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  agentPaths,
  appDirs,
  electronUserData,
  filesRoot,
  pluginFolder,
  projectFilesFolder,
  projectPrivateFolder,
} from '../../src/core/paths'

describe('paths', () => {
  test("tests never resolve the app's directories under the developer's home", () => {
    const root = process.env.MENKAR_TEST_ROOT
    expect(root).toBeTruthy()
    const dirs = appDirs()
    for (const dir of [dirs.config, dirs.cache, dirs.data]) {
      expect(dir.startsWith(`${root}/`)).toBe(true)
    }
    expect(homedir().startsWith(`${root}/`)).toBe(true)
  })

  test('each directory is the XDG base plus the app name', () => {
    const root = process.env.MENKAR_TEST_ROOT ?? ''
    expect(appDirs()).toEqual({
      config: join(root, 'config', 'menkar'),
      cache: join(root, 'cache', 'menkar'),
      data: join(root, 'data', 'menkar'),
    })
  })

  // macOS reads no XDG name: its own rule is below.
  const onLinux = test.skipIf(process.platform === 'darwin')

  onLinux('the directories are resolved when called, not at import', () => {
    const before = process.env.XDG_CONFIG_HOME
    process.env.XDG_CONFIG_HOME = '/elsewhere'
    try {
      expect(appDirs().config).toBe('/elsewhere/menkar')
    } finally {
      process.env.XDG_CONFIG_HOME = before
    }
  })

  onLinux('a relative XDG value is ignored and the home fallback is used', () => {
    const before = process.env.XDG_DATA_HOME
    process.env.XDG_DATA_HOME = 'relative/dir'
    try {
      expect(appDirs().data).toBe(join(homedir(), '.local/share', 'menkar'))
    } finally {
      process.env.XDG_DATA_HOME = before
    }
  })

  test("Chromium's data goes under the cache, never into the config directory", () => {
    const { cache, config } = appDirs()
    expect(electronUserData()).toBe(join(cache, 'electron'))
    expect(electronUserData().startsWith(`${config}/`)).toBe(false)
  })

  test("the agents' paths resolve under the test's HOME", () => {
    const root = process.env.MENKAR_TEST_ROOT ?? ''
    const paths = agentPaths()
    expect(Object.keys(paths).length).toBeGreaterThanOrEqual(5)
    for (const path of Object.values(paths)) expect(path.startsWith(`${root}/`)).toBe(true)
    expect(paths.claudeProjects).toBe(join(root, 'home', '.claude', 'projects'))
  })
})

describe('the directories on macOS', () => {
  afterEach(() => vi.unstubAllEnvs())

  test('are under ~/Library, whatever the XDG names say', () => {
    vi.stubEnv('HOME', '/Users/ana')
    vi.stubEnv('MENKAR_DIRS_ROOT', undefined)
    vi.stubEnv('XDG_CACHE_HOME', '/elsewhere')
    vi.stubEnv('XDG_CONFIG_HOME', '/elsewhere')
    vi.stubEnv('XDG_DATA_HOME', '/elsewhere')
    expect(appDirs('darwin')).toEqual({
      config: '/Users/ana/Library/Application Support/menkar',
      cache: '/Users/ana/Library/Caches/menkar',
      data: '/Users/ana/Library/Application Support/menkar/data',
    })
  })

  test('MENKAR_DIRS_ROOT holds the three of them there, and is not read on Linux', () => {
    vi.stubEnv('MENKAR_DIRS_ROOT', '/r')
    expect(appDirs('darwin')).toEqual({
      config: '/r/config/menkar',
      cache: '/r/cache/menkar',
      data: '/r/data/menkar',
    })
    vi.stubEnv('XDG_CONFIG_HOME', '/x')
    expect(appDirs('linux').config).toBe('/x/menkar')
  })
})

test("decision 1.58: the Menkar folder is ~/Menkar under the test's HOME unless set; a project's files are <root>/<name>/files", () => {
  expect(filesRoot('')).toBe(join(homedir(), 'Menkar'))
  expect(filesRoot('/srv/shared')).toBe('/srv/shared')
  expect(projectFilesFolder('/h/Menkar', 'Guardian AI')).toBe('/h/Menkar/Guardian AI/files')
})

test("decision 1.175: a project's private folder is <root>/<name>/private, the files folder's sibling", () => {
  expect(projectPrivateFolder('/h/Menkar', 'Guardian AI')).toBe('/h/Menkar/Guardian AI/private')
})

test("plan 33, decision 7: the skills plugin is the resources folder's when packaged, the repository's in development", () => {
  expect(
    pluginFolder({
      packaged: true,
      resourcesPath: '/opt/Menkar/resources',
      appPath: '/x/app.asar',
    }),
  ).toBe('/opt/Menkar/resources/plugin')
  expect(
    pluginFolder({ packaged: false, resourcesPath: '/e/resources', appPath: '/home/ana/menkar' }),
  ).toBe('/home/ana/menkar/plugin')
})
