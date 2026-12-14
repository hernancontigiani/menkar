import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  lookAt,
  outcomeBefore,
  trashAnswer,
  trashCheck,
  trashPath,
} from '../../../src/core/control/trash'

const FOLDER = join('/home', 'someone', 'Menkar', 'Client work', 'files')

describe('trash_files', () => {
  it('is refused with the mode off and to a session that is not the orchestrator', () => {
    expect(trashCheck(null, 'orch', ['a.png'])).toEqual({
      ok: false,
      text: 'The orchestration mode is off in this project.',
    })
    expect(trashCheck('orch', 'worker', ['a.png'])).toMatchObject({ ok: false })
  })

  it('takes a non-empty list of names, each once', () => {
    expect(trashCheck('orch', 'orch', [])).toMatchObject({ ok: false })
    expect(trashCheck('orch', 'orch', 'a.png')).toMatchObject({ ok: false })
    expect(trashCheck('orch', 'orch', ['a.png', 3])).toMatchObject({ ok: false })
    expect(trashCheck('orch', 'orch', ['a.png', 'b.md', 'a.png'])).toEqual({
      ok: true,
      names: ['a.png', 'b.md'],
    })
  })

  it('accepts only a plain file name of the folder itself', () => {
    expect(trashPath(FOLDER, 'menkar-t9-shot.png')).toBe(join(FOLDER, 'menkar-t9-shot.png'))
    for (const name of [
      '../x',
      '..',
      '.',
      '',
      'sub/a.png',
      '/etc/passwd',
      'a\\b',
      '.hidden',
      '.captures',
      'C:x',
    ])
      expect(trashPath(FOLDER, name)).toBe(null)
  })

  it('a name outside, missing, or a link is not trashed; a file or a real folder is', () => {
    expect(outcomeBefore(null, 'file')).toBe('outside')
    expect(outcomeBefore('/f/a', 'missing')).toBe('missing')
    expect(outcomeBefore('/f/a', 'other')).toBe('not-trashable')
    expect(outcomeBefore('/f/a', 'file')).toBe(null)
    expect(outcomeBefore('/f/a', 'folder')).toBe(null)
  })

  describe('what is found at a name, without following a link', () => {
    let folder = ''
    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), 'menkar-trash-'))
    })
    afterEach(() => rmSync(folder, { recursive: true, force: true }))

    it('a file and a real folder can go, whole', async () => {
      writeFileSync(join(folder, 'menkar-t9-shot.png'), 'shot')
      mkdirSync(join(folder, 'menkar-t9-captures'))
      writeFileSync(join(folder, 'menkar-t9-captures', 'a.png'), 'a')
      expect(await lookAt(join(folder, 'menkar-t9-shot.png'))).toBe('file')
      expect(await lookAt(join(folder, 'menkar-t9-captures'))).toBe('folder')
      expect(outcomeBefore(join(folder, 'menkar-t9-captures'), 'folder')).toBe(null)
    })

    it('a link to a folder or to a file is refused, wherever it points', async () => {
      const outside = mkdtempSync(join(tmpdir(), 'menkar-outside-'))
      try {
        writeFileSync(join(outside, 'keep.txt'), 'kept')
        symlinkSync(outside, join(folder, 'dir-link'))
        symlinkSync(join(outside, 'keep.txt'), join(folder, 'file-link.png'))
        for (const name of ['dir-link', 'file-link.png']) {
          const found = await lookAt(join(folder, name))
          expect(found).toBe('other')
          expect(outcomeBefore(join(folder, name), found)).toBe('not-trashable')
        }
      } finally {
        rmSync(outside, { recursive: true, force: true })
      }
    })

    it('a dotfolder is refused before anything is looked at', () => {
      mkdirSync(join(folder, '.cache'))
      expect(trashPath(folder, '.cache')).toBe(null)
      expect(outcomeBefore(trashPath(folder, '.cache'), 'folder')).toBe('outside')
    })

    it('a name that is not there is missing', async () => {
      expect(await lookAt(join(folder, 'gone.png'))).toBe('missing')
    })
  })

  it('answers which were trashed and which were not, and why', () => {
    expect(
      trashAnswer([
        { name: 'a.png', outcome: 'trashed' },
        { name: 'b.md', outcome: 'trashed' },
      ]),
    ).toEqual({ ok: true, text: 'Trashed: a.png, b.md.' })
    expect(
      trashAnswer([
        { name: 'a.png', outcome: 'trashed' },
        { name: '../x', outcome: 'outside' },
        { name: 'gone.txt', outcome: 'missing' },
        { name: 'link', outcome: 'not-trashable' },
        { name: 'busy.txt', outcome: 'failed' },
      ]),
    ).toEqual({
      ok: false,
      text: "Trashed: a.png. Not trashed: ../x (not a file of this project's files folder), gone.txt (no such file), link (a link or a special file, not a file or a folder), busy.txt (the system refused to trash it).",
    })
    expect(trashAnswer([{ name: '../x', outcome: 'outside' }]).text).toBe(
      "Nothing was trashed. Not trashed: ../x (not a file of this project's files folder).",
    )
  })
})
