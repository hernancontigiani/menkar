export interface Proc {
  pid: string
  cmdline: string[]
  status: string
}
export function readProcs(dir: string): Proc[]
export function sandboxProblems(procs: Proc[]): { noSandbox: string[]; seccomp: string[] }
