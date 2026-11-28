// The one way anything reaches the release check's evidence. The evidence of a public repository's
// run can be downloaded by any GitHub user, and a probe's folder sits next to copies of the human's
// logins: so only allowed paths are written, a login's file name never is, and a text that holds a
// token is refused rather than written.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, normalize, sep } from 'node:path'

/** What the release check's own evidence holds. A path ending in `/` allows a folder. */
export const EVIDENCE = ['summary.json', 'summary.md', 'index.md', 'logs/', 'shots/']

const LOGIN = /^(auth\.json|\.credentials\.json|credentials.*)$/

// Token-shaped strings only: `sk-` alone would match "task-review".
const TOKENS = [
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bghp_[A-Za-z0-9]{20,}/,
  /\bgho_[A-Za-z0-9]{20,}/,
  /"access_token"/,
  /"refresh_token"/,
]

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47])

/**
 * Writes `data` at `name` under `root`, or throws without writing.
 * @param {string} root
 * @param {string} name relative, with `/`
 * @param {string | Buffer} data
 * @param {readonly string[]} [allow]
 */
export function writeEvidence(root, name, data, allow = EVIDENCE) {
  const clean = normalize(name)
  if (isAbsolute(clean) || clean.startsWith('..') || clean.split(sep).includes('..'))
    throw new Error(`evidence: ${name} is outside the allow-list`)
  const parts = clean.split(sep)
  if (parts.some((part) => LOGIN.test(part)))
    throw new Error(`evidence: ${name} is named like a login file`)
  const allowed = allow.some((entry) =>
    entry.endsWith('/') ? clean.startsWith(entry) && clean.length > entry.length : clean === entry,
  )
  if (!allowed) throw new Error(`evidence: ${name} is outside the allow-list`)
  const bytes = typeof data === 'string' ? Buffer.from(data) : data
  const binary = bytes.subarray(0, 4).equals(PNG)
  if (!binary) {
    const text = bytes.toString('utf8')
    const token = TOKENS.find((pattern) => pattern.test(text))
    if (token !== undefined) throw new Error(`evidence: ${name} holds a token (${token.source})`)
  }
  const target = join(root, clean)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, bytes)
}

/**
 * @param {string} root
 * @param {readonly string[]} [allow]
 */
export function evidenceWriter(root, allow = EVIDENCE) {
  return {
    root,
    /** @param {string} name @param {string | Buffer} data */
    write: (name, data) => writeEvidence(root, name, data, allow),
    /** @param {string} source @param {string} name */
    copy: (source, name) => writeEvidence(root, name, readFileSync(source), allow),
  }
}
