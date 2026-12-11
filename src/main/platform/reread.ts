import type { FolderWatch, WatchFolder } from './types'

// macOS's watches can miss a change: one made right after `watch()` returns, since the system's
// stream starts later on another thread, and one made while another watch of this process starts or
// ends, since all of them share one stream that is made again. So a watched folder is read again
// shortly after that, and every so often.

export const SETTLE_MS = 500
export const REREAD_MS = 5000

export function rereading(watch: WatchFolder): WatchFolder {
  const rereads = new Set<() => void>()
  let settling: NodeJS.Timeout | undefined
  const settle = () => {
    clearTimeout(settling)
    settling = setTimeout(() => {
      for (const reread of [...rereads]) reread()
    }, SETTLE_MS)
    settling.unref()
  }
  return (folder, options, changed): FolderWatch => {
    const watcher = watch(folder, options, changed)
    const reread = () => changed(null)
    let timer: NodeJS.Timeout | undefined
    if (!options.polled) {
      rereads.add(reread)
      timer = setInterval(reread, options.rereadMs ?? REREAD_MS)
      timer.unref()
    }
    settle()
    return {
      close: () => {
        clearInterval(timer)
        rereads.delete(reread)
        watcher.close()
        settle()
      },
      on: (event, listener) => watcher.on(event, listener),
      unref: () => watcher.unref(),
    }
  }
}
