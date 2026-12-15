import { join } from 'node:path'
import { writeSessionSettings } from '../core/context/settings'
import { shellQuote } from '../core/shell'

// The statusline is a script Claude Code runs after each assistant message, outside Menkar's
// window. Electron's own binary runs it as plain Node, so no system Node is needed.
export function statuslineCommand(): string {
  const script = join(import.meta.dirname, 'statusline.js')
  return `ELECTRON_RUN_AS_NODE=1 ${shellQuote(process.execPath)} ${shellQuote(script)}`
}

// The path every `claude` Menkar starts carries as `--settings <path>`, written (when it changed)
// before it is returned; a project's session gets its project's own, granting its files folder.
// Cursor's commands carry no such flag.
export function sessionSettingsFile(project?: {
  readonly id: string
  readonly folder: string
}): Promise<string> {
  return writeSessionSettings(statuslineCommand(), project)
}
