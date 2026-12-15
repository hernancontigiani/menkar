// POSIX quoting: bare when only these characters, else single-quoted with ' written as '"'"'.
export function shellQuote(word: string): string {
  if (word !== '' && /^[A-Za-z0-9@%+=:,./_-]+$/.test(word)) return word
  return `'${word.replaceAll("'", `'"'"'`)}'`
}
