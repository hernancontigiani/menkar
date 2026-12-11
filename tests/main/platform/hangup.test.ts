// A real terminal closed, on the system the tests run on: what ignores the hang-up is gone after
// the two graces, and what left the terminal's session lives on. Only processes started here, found
// by the pids they print, are ever signalled.
import { spawn } from 'node-pty'
import { afterEach, expect, test, vi } from 'vitest'
import { platform } from '../../../src/main/platform'
import { allReaped, reaping } from '../../../src/main/reap'
import { processAlive } from '../../factories/processes'

const STUBBORN =
  "process.on('SIGHUP',()=>{});process.on('SIGTERM',()=>{});setInterval(()=>{},1000);"
// Says both pids: its own, and a child's that leaves the terminal's session, as a daemon does.
const AGENT = `${STUBBORN}const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},60000)'],{detached:true,stdio:'ignore'});console.log('agent='+process.pid+' daemon='+c.pid+' .')`

const started: number[] = []
afterEach(() => {
  for (const pid of started.splice(0)) if (processAlive(pid)) process.kill(pid, 'SIGKILL')
})

test('a process that ignores SIGHUP and SIGTERM is gone after the two graces, and a daemon it started is not', async () => {
  const pty = spawn('/bin/bash', ['--norc', '--noprofile', '-i'], { env: process.env })
  started.push(pty.pid)
  let output = ''
  pty.onData((data) => {
    output += data
  })
  pty.write(`'${process.execPath}' -e "${AGENT}"\r`)
  const pids = await vi.waitFor(
    () => {
      const found = /agent=(\d+) daemon=(\d+) \./.exec(output)
      if (!found) throw new Error(`no pids yet: ${output}`)
      return { agent: Number(found[1]), daemon: Number(found[2]) }
    },
    { timeout: 10_000 },
  )
  started.push(pids.agent, pids.daemon)
  platform().hangUp(pty.pid)
  expect(reaping()).toBe(true)
  await vi.waitFor(() => expect(processAlive(pty.pid)).toBe(false), { timeout: 2000 })
  expect(processAlive(pids.agent)).toBe(true)
  await allReaped()
  await vi.waitFor(() => expect(processAlive(pids.agent)).toBe(false), { timeout: 2000 })
  expect(processAlive(pids.daemon)).toBe(true)
}, 25_000)

test('the processes under a shell are found with their arguments and start, and the files they hold', async () => {
  const pty = spawn('/bin/bash', ['--norc', '--noprofile', '-i'], { env: process.env })
  started.push(pty.pid)
  pty.write(
    `'${process.execPath}' -e "const f=require('fs').openSync(process.argv[1]);setInterval(()=>{},1000)" '${import.meta.filename}'\r`,
  )
  const found = await vi.waitFor(
    async () => {
      const [child] = await platform().descendants(pty.pid, 3)
      const files = child ? await platform().openFiles([child.pid]) : []
      if (!child || !files.includes(import.meta.filename)) throw new Error('not there yet')
      return child
    },
    { timeout: 10_000 },
  )
  expect(found.parent).toBe(pty.pid)
  expect(found.argv[0]).toBe(process.execPath)
  expect(found.argv[1]).toBe('-e')
  expect(found.start).toBeTruthy()
  // The same process read again has the same start.
  expect((await platform().descendants(pty.pid, 3))[0]?.start).toBe(found.start)
  expect([...(await platform().starts([found.pid]))]).toEqual([[found.pid, found.start]])
  platform().hangUp(pty.pid)
  await allReaped()
  expect(processAlive(found.pid)).toBe(false)
  expect((await platform().starts([found.pid])).size).toBe(0)
}, 25_000)
