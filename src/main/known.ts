import { log } from '../core/log'

// Whether the sessions list holds `id`, reading the agents' folders again once when it does not: a
// folder's watch can miss a new transcript (macOS's do), and the list's own reread is a minute away.
// `still` says the caller's pane is the one it was, once the rescan is over.
export async function knownAfterRescan(
  id: string,
  known: (id: string) => boolean,
  rescan: () => Promise<void>,
  still: () => boolean,
): Promise<boolean> {
  if (known(id)) return true
  log.info('a session not in the list yet is looked for once more', { session: id })
  await rescan()
  return still() && known(id)
}
