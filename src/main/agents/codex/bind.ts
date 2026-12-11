import { realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { heldThread } from '../../../core/agents/codex/binding'
import { codexHome } from '../../../core/agents/codex/config'
import { platform } from '../../platform'
import type { Platform } from '../../platform/types'
import type { EarlyBind } from '../types'

// Codex creates a new thread's rollout at its first user message and keeps it open, so the file its
// process holds names the thread before any turn ends, and ties it to this pane's own process: two
// sessions in one folder cannot be confused.

// Codex's launcher runs the binary that holds the rollout, a few levels under the pane's shell.
const LEVELS = 4

export async function heldBy(
  system: Pick<Platform, 'descendants' | 'openFiles'>,
  shellPid: number,
): Promise<string | null> {
  const processes = await system.descendants(shellPid, LEVELS)
  const files = await system.openFiles(processes.map((p) => p.pid))
  // An open file is told by its resolved path, and the sessions folder may be behind a link.
  const sessions = join(codexHome(), 'sessions')
  return heldThread(files, await realpath(sessions).catch(() => sessions))
}

export const bind: EarlyBind = { find: (shellPid) => heldBy(platform(), shellPid) }
