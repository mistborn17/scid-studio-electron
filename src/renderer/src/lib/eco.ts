/** Scid's opening classification, browsed from A to E99, with game counts from a database. */
export interface EcoLine { code: string; name: string; moves: string }
/** [total, White wins, draws, Black wins, unfinished] */
export type EcoCount = [number, number, number, number, number]
export type EcoStats = Record<string, EcoCount>

export const VOLUMES: Record<string, string> = {
  A: 'Flank openings',
  B: 'Semi-open games',
  C: 'Open games and the French',
  D: 'Closed and semi-closed games',
  E: 'Indian defences'
}

/** The codes one level down: A to E, then A0 to A9, then A00 to A09. */
export function children(prefix: string): string[] {
  if (!prefix) return Object.keys(VOLUMES)
  if (prefix.length >= 3) return []
  return Array.from({ length: 10 }, (_, i) => prefix + i)
}

/** The games under a code or group, all codes that start with it added up. */
export function countOf(stats: EcoStats, prefix: string): EcoCount {
  const out: EcoCount = [0, 0, 0, 0, 0]
  for (const [code, c] of Object.entries(stats)) if (code.startsWith(prefix)) for (let i = 0; i < 5; i++) out[i] += c[i]
  return out
}

/** White's score in percent over finished games, or null with none. */
export function whiteScore(c: EcoCount): number | null {
  const done = c[1] + c[2] + c[3]
  return done ? Math.round(((c[1] + c[2] / 2) / done) * 100) : null
}

/** The range a group covers: "B20–B29" for B2, "B00–B99" for B. */
export function rangeOf(prefix: string): string {
  if (prefix.length === 1) return `${prefix}00–${prefix}99`
  if (prefix.length === 2) return `${prefix}0–${prefix}9`
  return prefix
}

/** A name for a code or group: the volume's name, or the first opening the ECO file lists under it. */
export function nameOf(book: EcoLine[], prefix: string): string {
  if (prefix.length === 1) return VOLUMES[prefix] ?? prefix
  const first = book.find((l) => l.code.startsWith(prefix))
  return first?.name ?? ''
}

/** The ECO file's lines under one three-letter code, as it lists them. */
export const linesOf = (book: EcoLine[], code: string) => book.filter((l) => l.code.startsWith(code))

/** The path from the top to a code: '', 'B', 'B2', 'B20'. */
export const pathTo = (code: string) => ['', ...Array.from({ length: code.length }, (_, i) => code.slice(0, i + 1))]
