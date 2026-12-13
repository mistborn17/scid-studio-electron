import { readFileSync } from 'fs'

/** One line of Scid's ECO file: an extended code such as B20a, the opening's name and its moves. */
export interface EcoLine { code: string; name: string; moves: string }

/** Reads Scid's scid.eco: `CODE "Name" 1.e4 c5 *`, where an entry may run over several lines and # starts a comment. */
export function parseEcoBook(text: string): EcoLine[] {
  const body = text.split('\n').map((l) => (l.trimStart().startsWith('#') ? '' : l)).join('\n')
  const out: EcoLine[] = []
  for (const m of body.matchAll(/([A-E]\d\d[a-z]?\d*)\s+"([^"]*)"\s*([^*]*)\*/g)) {
    out.push({ code: m[1], name: m[2].trim(), moves: m[3].replace(/\s+/g, ' ').trim() })
  }
  return out
}

let cache: { path: string; lines: EcoLine[] } | null = null

/** The ECO file's lines, read once. */
export function ecoBook(path: string): EcoLine[] {
  if (cache?.path !== path) cache = { path, lines: parseEcoBook(readFileSync(path, 'utf8')) }
  return cache.lines
}
