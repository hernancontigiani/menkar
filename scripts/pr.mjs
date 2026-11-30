// Opens a pull request from the shared working tree, and brings local `main` up to date after one
// merged, without ever checking out, stashing or writing a working-tree file: several sessions edit
// this tree at once, and a checkout would move their edits.
//
// Usage:
//   node scripts/pr.mjs open <branch> --title <title> --body-file <file> -- <path>...
//   node scripts/pr.mjs synced <pr-number>
//
// `open` builds one commit on origin/main whose tree is origin/main's with each named file taken
// from the working tree as it is now (a deleted file removed), through a temporary index, pushes it
// to <branch> and opens the PR (or updates the open one). Run again on the same branch, it replaces
// the branch's commit with a new one on the current origin/main.
// `synced` moves local `main` to origin/main once GitHub squash-merged the PR, and resets in the
// index only the entries that move changed: every other session's edit, staged or not, stays.
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdtempSync, readFileSync, readlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// The trailer that marks a commit this script made: a branch whose commits all carry it may be
// overwritten by the next `open`; any other commit on it was someone's work.
export const MARK = 'Opened-by: scripts/pr.mjs'
const BASE = 'main'
const REMOTE = 'origin'

class Refusal extends Error {}

/**
 * @param {string[]} args
 * @param {{ env?: NodeJS.ProcessEnv, input?: string, cwd?: string }} [options]
 */
function git(args, options = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'inherit'],
    ...options,
  }).trimEnd()
}

/** @param {string[]} args @param {{ cwd?: string }} [options] */
function gh(args, options = {}) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    ...options,
  }).trimEnd()
}

/** The object id at `<rev>:<path>`, or null when the path is not there. @param {string} rev @param {string} path @param {string} cwd */
function blobAt(rev, path, cwd) {
  const line = git(['ls-tree', rev, '--', path], { cwd })
  if (!line) return null
  const [meta = ''] = line.split('\t')
  const [mode = '', type = '', id = ''] = meta.split(' ')
  return type === 'blob' ? { mode, id } : null
}

/**
 * The commit message: the title, the body, then the sign-off the DCO check reads and the mark.
 * @param {string} title @param {string} body @param {string} name @param {string} email
 */
export function commitMessage(title, body, name, email) {
  const text = body.trim()
  return `${title.trim()}\n\n${text ? `${text}\n\n` : ''}Signed-off-by: ${name} <${email}>\n${MARK}\n`
}

/** @param {string[]} argv */
export function parseOpen(argv) {
  const dash = argv.indexOf('--')
  const head = dash === -1 ? argv : argv.slice(0, dash)
  const paths = dash === -1 ? [] : argv.slice(dash + 1)
  /** @type {string | undefined} */ let branch
  /** @type {string | undefined} */ let title
  /** @type {string | undefined} */ let bodyFile
  for (let i = 0; i < head.length; i++) {
    const arg = head[i]
    if (arg === '--title') title = head[++i]
    else if (arg === '--body-file') bodyFile = head[++i]
    else if (branch === undefined && arg !== undefined && !arg.startsWith('--')) branch = arg
    else throw new Refusal(`unexpected argument: ${arg}`)
  }
  if (!branch || !title || !bodyFile || paths.length === 0) {
    throw new Refusal(
      'usage: node scripts/pr.mjs open <branch> --title <title> --body-file <file> -- <path>...',
    )
  }
  if (branch === BASE || branch.startsWith('refs/')) {
    throw new Refusal(`a PR's branch is not ${branch}: name a feature/… or fix/… branch`)
  }
  return { branch, title, bodyFile, paths }
}

/** The working tree's version of a file as an index entry, or null when it is gone. @param {string} root @param {string} path */
function workingEntry(root, path) {
  const full = join(root, path)
  /** @type {import('node:fs').Stats} */ let stat
  try {
    stat = lstatSync(full)
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null
    throw error
  }
  if (stat.isSymbolicLink()) {
    const id = git(['hash-object', '-w', '--stdin'], { cwd: root, input: readlinkSync(full) })
    return { mode: '120000', id }
  }
  if (!stat.isFile()) throw new Refusal(`${path} is not a file: name each file on its own`)
  const id = git(['hash-object', '-w', '--path', path, '--', path], { cwd: root })
  return { mode: stat.mode & 0o111 ? '100755' : '100644', id }
}

/** @param {string} root @param {string[]} argv */
function open(root, argv) {
  const { branch, title, bodyFile, paths } = parseOpen(argv)
  const body = readFileSync(resolve(bodyFile), 'utf8')
  const name = git(['config', 'user.name'], { cwd: root })
  const email = git(['config', 'user.email'], { cwd: root })

  git(['fetch', '--quiet', REMOTE, BASE], { cwd: root })
  const base = git(['rev-parse', `refs/remotes/${REMOTE}/${BASE}`], { cwd: root })

  /** @type {Array<{ path: string, entry: { mode: string, id: string } | null }>} */
  const changes = []
  for (const raw of paths) {
    const path = relative(root, resolve(raw)).split(sep).join('/')
    if (!path || path.startsWith('..') || isAbsolute(path)) {
      throw new Refusal(`${raw} is not a file inside the repository`)
    }
    const entry = workingEntry(root, path)
    const before = blobAt(base, path, root)
    if (entry === null && before === null) {
      throw new Refusal(`${path} is neither in the working tree nor on ${REMOTE}/${BASE}`)
    }
    if (entry && before && entry.id === before.id && entry.mode === before.mode) {
      throw new Refusal(`${path} is not changed against ${REMOTE}/${BASE}`)
    }
    changes.push({ path, entry })
  }

  const remoteLine = git(['ls-remote', REMOTE, `refs/heads/${branch}`], { cwd: root })
  const remoteSha = remoteLine.split('\t')[0] ?? ''
  if (remoteSha) {
    git(['fetch', '--quiet', REMOTE, `refs/heads/${branch}`], { cwd: root })
    const foreign = git(['rev-list', '--format=%h %s%n%B%x1e', `${base}..${remoteSha}`], {
      cwd: root,
    })
      .split('\x1e')
      .map((record) => record.trim())
      .filter((record) => record && !record.split('\n').includes(MARK))
      .map((record) => record.split('\n')[1] ?? record)
    if (foreign.length > 0) {
      throw new Refusal(
        `${REMOTE}/${branch} has commits this script did not make; ask before overwriting it:\n  ${foreign.join('\n  ')}`,
      )
    }
  }

  const temp = mkdtempSync(join(tmpdir(), 'menkar-pr-'))
  let commit
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(temp, 'index') }
    git(['read-tree', base], { cwd: root, env })
    for (const { path, entry } of changes) {
      if (entry) {
        git(['update-index', '--add', '--cacheinfo', `${entry.mode},${entry.id},${path}`], {
          cwd: root,
          env,
        })
      } else {
        git(['update-index', '--force-remove', '--', path], { cwd: root, env })
      }
    }
    const tree = git(['write-tree'], { cwd: root, env })
    commit = git(['commit-tree', tree, '-p', base, '-F', '-'], {
      cwd: root,
      env,
      input: commitMessage(title, body, name, email),
    })
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }

  git(
    [
      'push',
      '--quiet',
      `--force-with-lease=refs/heads/${branch}:${remoteSha}`,
      REMOTE,
      `${commit}:refs/heads/${branch}`,
    ],
    { cwd: root },
  )

  // A draft PR would skip the checks: the PR workflow runs only on one that is ready for review.
  const existing = gh(
    [
      'pr',
      'list',
      '--head',
      branch,
      '--state',
      'open',
      '--json',
      'number',
      '--jq',
      '.[0].number // ""',
    ],
    { cwd: root },
  )
  if (existing) {
    // Through the REST API: `gh pr edit` fails on this repository with a GraphQL error about
    // Projects (classic), after the push already went out.
    gh(
      [
        'api',
        '--silent',
        '-X',
        'PATCH',
        `repos/{owner}/{repo}/pulls/${existing}`,
        '-f',
        `title=${title}`,
        '-F',
        `body=@${resolve(bodyFile)}`,
      ],
      { cwd: root },
    )
    console.log(`updated PR #${existing}`)
  } else {
    const url = gh(
      [
        'pr',
        'create',
        '--base',
        BASE,
        '--head',
        branch,
        '--title',
        title,
        '--body-file',
        resolve(bodyFile),
      ],
      { cwd: root },
    )
    console.log(url.split('\n').at(-1))
  }
}

/** @param {string} root @param {string[]} argv */
function synced(root, argv) {
  const number = argv[0]
  if (!number || !/^\d+$/.test(number) || argv.length > 1) {
    throw new Refusal('usage: node scripts/pr.mjs synced <pr-number>')
  }
  git(['fetch', '--quiet', REMOTE, BASE], { cwd: root })
  const target = git(['rev-parse', `refs/remotes/${REMOTE}/${BASE}`], { cwd: root })

  const pr =
    /** @type {{ state: string, mergeCommit: { oid: string } | null, files: Array<{ path: string }> }} */ (
      JSON.parse(gh(['pr', 'view', number, '--json', 'state,mergeCommit,files'], { cwd: root }))
    )
  if (pr.state !== 'MERGED' || !pr.mergeCommit) {
    throw new Refusal(`PR ${number} is ${pr.state.toLowerCase()}, not merged`)
  }
  try {
    git(['merge-base', '--is-ancestor', pr.mergeCommit.oid, target], { cwd: root })
  } catch {
    // --is-ancestor answers "no" with exit 1.
    throw new Refusal(`${REMOTE}/${BASE} does not contain PR ${number}'s merge commit yet`)
  }

  const local = git(['rev-parse', `refs/heads/${BASE}`], { cwd: root })
  // A local commit is covered when every path it touches went into the PR and reads the same on
  // origin/main as on local main: the squash carried it. Anything else would be lost by the move.
  const prFiles = new Set(pr.files.map((file) => file.path))
  const ahead = git(['rev-list', '--reverse', `${target}..${local}`], { cwd: root })
    .split('\n')
    .filter(Boolean)
  // An empty commit, or a merge (diff-tree lists no paths for one), is never taken as covered.
  const uncovered = ahead.filter((sha) => {
    const touched = git(['diff-tree', '--no-commit-id', '--name-only', '-r', '--root', sha], {
      cwd: root,
    })
      .split('\n')
      .filter(Boolean)
    return (
      touched.length === 0 ||
      touched.some((path) => {
        if (!prFiles.has(path)) return true
        const mine = blobAt(local, path, root)
        const theirs = blobAt(target, path, root)
        return mine?.id !== theirs?.id || mine?.mode !== theirs?.mode
      })
    )
  })
  if (uncovered.length > 0) {
    const list = uncovered.map((sha) => git(['log', '-1', '--format=%h %s', sha], { cwd: root }))
    throw new Refusal(
      `local ${BASE} has commits ${REMOTE}/${BASE} does not carry; nothing was moved:\n  ${list.join('\n  ')}`,
    )
  }
  if (local === target) {
    console.log(`${BASE} is already at ${REMOTE}/${BASE} (${target.slice(0, 7)})`)
    return
  }

  let headRef = ''
  try {
    headRef = git(['symbolic-ref', '-q', 'HEAD'], { cwd: root })
  } catch {
    // A detached HEAD: no index entry follows main.
    headRef = ''
  }
  git(['update-ref', '-m', `pr.mjs synced ${number}`, `refs/heads/${BASE}`, target, local], {
    cwd: root,
  })
  if (headRef === `refs/heads/${BASE}`) {
    // Only the entries the move changed are set to the new HEAD: an edit another session staged on
    // any other path stays staged, and the working tree is never read back into the index.
    const moved = git(['diff-tree', '-r', '--no-renames', '-z', local, target], { cwd: root })
      .split('\0')
      .filter(Boolean)
    for (let i = 0; i + 1 < moved.length; i += 2) {
      const [, newMode = '', , newId = ''] = (moved[i] ?? '').replace(/^:/, '').split(' ')
      const path = moved[i + 1] ?? ''
      if (/^0+$/.test(newId)) {
        git(['update-index', '--force-remove', '--', path], { cwd: root })
      } else {
        git(['update-index', '--add', '--cacheinfo', `${newMode},${newId},${path}`], { cwd: root })
      }
    }
    try {
      git(['update-index', '-q', '--refresh'], { cwd: root })
    } catch {
      // --refresh exits 1 when files differ from the index: those are the other sessions' edits.
    }
  }
  console.log(`${BASE} moved ${local.slice(0, 7)} → ${target.slice(0, 7)} (PR ${number})`)
}

function main() {
  const [command, ...rest] = process.argv.slice(2)
  const root = git(['rev-parse', '--show-toplevel'])
  try {
    if (command === 'open') open(root, rest)
    else if (command === 'synced') synced(root, rest)
    else throw new Refusal('usage: node scripts/pr.mjs open … | synced <pr-number>')
  } catch (error) {
    if (error instanceof Refusal) {
      console.error(`✗ pr: ${error.message}`)
      process.exit(1)
    }
    throw error
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
