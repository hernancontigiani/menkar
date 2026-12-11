// What macOS's ps and lsof print, read into values. Both run with LC_ALL=C and TZ=UTC.

export interface Row {
  readonly pid: number
  readonly parent: number
  readonly group: number
  // The terminal's foreground process group; 0 without a terminal.
  readonly foreground: number
  // The controlling terminal; null for a process that has none, as one that called setsid.
  readonly tty: string | null
  readonly state: string
  // To the second, with the day padded by a space: the text Claude Code's registry holds.
  readonly start: string
  // The program as it was started: a path, or a bare name.
  readonly command: string
}

// `comm` is last: it is a path and may hold spaces.
export const TABLE = ['-axww', '-o', 'pid=,ppid=,pgid=,tpgid=,tty=,stat=,lstart=,comm=']

const ROW =
  /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(-?\d+)\s+(\S+)\s+(\S+)\s+(\S{3} \S{3} [ \d]\d \d\d:\d\d:\d\d \d{4})\s+(.*?)\s*$/

export function parseTable(text: string): Row[] {
  const rows: Row[] = []
  for (const line of text.split('\n')) {
    const found = ROW.exec(line)
    if (!found) continue
    const [, pid, parent, group, foreground, tty = '', stat = '', start = '', command = ''] = found
    rows.push({
      pid: Number(pid),
      parent: Number(parent),
      group: Number(group),
      foreground: Number(foreground),
      tty: /^[?-]+$/.test(tty) ? null : tty,
      state: stat.slice(0, 1),
      start,
      command,
    })
  }
  return rows
}

// `ps -o pid=,args=`: each process's whole command line, which holds no mark between arguments.
export function parseArgs(text: string): Map<number, string> {
  const lines = new Map<number, string>()
  for (const line of text.split('\n')) {
    const found = /^\s*(\d+)\s+(.*)$/.exec(line)
    if (found) lines.set(Number(found[1]), found[2] ?? '')
  }
  return lines
}

// The command, exact, and the words after it.
export function argvOf(command: string, args: string | undefined): string[] {
  if (!args?.startsWith(`${command} `)) return [command]
  return [
    command,
    ...args
      .slice(command.length + 1)
      .split(' ')
      .filter(Boolean),
  ]
}

// `lsof -Fn`: one `n<path>` line per open file. A byte it does not print in this locale is `\xNN`.
export function parseOpenFiles(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => line.startsWith('n/'))
    .map((line) => {
      const bytes = line
        .slice(1)
        .replace(/\\x([0-9a-f]{2})/g, (_, hex: string) =>
          String.fromCharCode(Number.parseInt(hex, 16)),
        )
      return bytes === line.slice(1) ? bytes : Buffer.from(bytes, 'latin1').toString('utf8')
    })
}

// The processes under `root`, nearest first, at most `levels` down.
export function under(rows: readonly Row[], root: number, levels: number): Row[] {
  const found: Row[] = []
  let parents = new Set([root])
  for (let depth = 0; depth < levels && parents.size > 0; depth += 1) {
    const next = rows.filter((row) => parents.has(row.parent))
    found.push(...next)
    parents = new Set(next.map((row) => row.pid))
  }
  return found
}
