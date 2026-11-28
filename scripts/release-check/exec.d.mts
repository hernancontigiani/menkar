export interface Call {
  command: string
  args: string[]
  input?: string
  env?: Record<string, string | undefined>
  cwd?: string
  timeoutMs?: number
}
export interface Result {
  status: number
  stdout: string
  stderr: string
}
export type Exec = (call: Call) => Result
export const exec: Exec
