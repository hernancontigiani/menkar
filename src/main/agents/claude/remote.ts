import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { log } from '../../../core/log'
import { agentPaths } from '../../../core/paths'
import {
  type BridgeState,
  bridgeState,
  findAgentPid,
  type ProcReader,
} from '../../../core/remote/live'
import { platform } from '../../platform'
import type { Platform, Process } from '../../platform/types'
import type { Remote, RemotePane } from '../types'

// Read from Claude Code's per-process registry (read only), for the `claude` process under the
// pane's shell.

// A registry file that did not read as expected is logged once per pid, not on every pass.
const reported = new Set<number>()

// How deep under the pane's shell the agent may be.
const LEVELS = 3

// The finder is pure and synchronous; the tree under a pane's shell is read first and handed to it.
const readerOf = (processes: readonly Process[]): ProcReader => ({
  children: (pid) => processes.filter((p) => p.parent === pid).map((p) => p.pid),
  argv: (pid) => processes.find((p) => p.pid === pid)?.argv ?? [],
})

export async function liveOn(
  system: Pick<Platform, 'descendants'>,
  pane: RemotePane,
): Promise<BridgeState> {
  const shellPid = pane.shellPid()
  const sessionId = pane.sessionId()
  const processes = await system.descendants(shellPid, LEVELS)
  const pid = findAgentPid(shellPid, 'claude', readerOf(processes))
  if (pid === null) return 'unknown'
  const procStart = processes.find((p) => p.pid === pid)?.start ?? null
  let json: unknown
  try {
    json = JSON.parse(await readFile(join(agentPaths().claudeSessions, `${pid}.json`), 'utf8'))
  } catch (error) {
    if (!reported.has(pid)) {
      reported.add(pid)
      log.info('remote control state unreadable; the icon follows the app list', { pid, error })
    }
    return 'unknown'
  }
  const state = bridgeState(json, { pid, sessionId, procStart })
  if (state === 'unknown' && !reported.has(pid)) {
    reported.add(pid)
    log.info('remote control state not as expected; the icon follows the app list', { pid })
  }
  return state
}

export const remote: Remote = {
  folder: () => agentPaths().claudeSessions,
  live: (pane) => liveOn(platform(), pane),
}
