// The team of a preparation, launched: an orchestrator and its worker running, for Prepare and quit
// and for one project prepared alone.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import type { MenkarApi } from '../src/shared/ipc'
import { launchApp } from './app'
import { QUIT_TEAM, quitTeam } from './fixtures'
import { MAC } from './system'

type PageGlobals = { menkar: MenkarApi }

const ORCH = QUIT_TEAM.orchestrator
const PROJECT = QUIT_TEAM.app

export const act = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => (globalThis as unknown as PageGlobals).menkar.window.act(a as never), action)

export async function openQuitTeam(promptTurn: string) {
  let home = ''
  let root = ''
  const launched = await launchApp({
    prepare: (dirs) => {
      home = dirs.home
      root = dirs.root
      return quitTeam(dirs, promptTurn)
    },
  })
  const page = launched.window
  let exited = false
  const exit = new Promise<void>((resolve) =>
    launched.app.process().once('exit', () => {
      exited = true
      resolve()
    }),
  )
  const lines = <T>(name: string): T[] =>
    existsSync(join(home, name))
      ? readFileSync(join(home, name), 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as T)
      : []
  const posts = (id: string) =>
    lines<{ id: string; content: string }>('claude-posts.jsonl')
      .filter((p) => p.id === id)
      .map((p) => p.content)
  // The stand-in appends each launch's argv joined by spaces, and a first prompt keeps its newlines:
  // a launch ends at its team file, the last word of every start in the orchestration mode.
  const argLines = (): string[] =>
    existsSync(join(home, 'claude-args.txt'))
      ? (readFileSync(join(home, 'claude-args.txt'), 'utf8').match(
          /[\s\S]*?--append-system-prompt-file \S+\n/g,
        ) ?? [])
      : []
  const snapshot = () => {
    const file = join(root, 'cache', 'menkar', 'control', 'snapshot', `${PROJECT}.json`)
    return existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as {
          sessions: { id: string; cacheUntil?: number | null; pane: string | null }[]
        })
      : { sessions: [] }
  }
  await expect(page.locator('.tab')).toHaveCount(2)
  // The orchestrator running with its cache read, and the worker running, before any close.
  await expect
    .poll(
      () =>
        snapshot().sessions.filter((s) => s.pane !== null && (s.id !== ORCH || s.cacheUntil))
          .length,
      { timeout: 30_000 },
    )
    .toBe(2)
  return { launched, page, posts, argLines, exit, hasExited: () => exited, home, snapshot }
}

// What quits the app: on Linux the last window's close; on a Mac only a quit (Cmd+Q, the app's
// own `quit`), since closing its last window leaves the app running.
export const askToQuit = (launched: Awaited<ReturnType<typeof openQuitTeam>>['launched']) =>
  MAC
    ? launched.app.evaluate(({ app }) => app.quit())
    : launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())

export const dialog = (page: Page) => page.locator('[role="alertdialog"]')
export const strip = (page: Page) => page.locator('#quit-strip')
