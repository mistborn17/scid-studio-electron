import { app, net } from 'electron'
import { Readable } from 'stream'
import { createZstdDecompress } from 'zlib'
import { createInterface } from 'readline'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, rmSync, createWriteStream } from 'fs'
import { join } from 'path'

/**
 * Puzzles. Three sources:
 * - the Lichess puzzle set (database.lichess.org, CC0), of which we keep a sample on disk;
 * - one puzzle at a time from the Lichess API, when the set isn't downloaded;
 * - "my puzzles": positions where the user went wrong, saved by game review.
 *
 * A Lichess puzzle's FEN is the position before the opponent's move, and its first move is
 * that opponent move; the solution follows. "My puzzles" start with the player to move.
 */
export interface Puzzle {
  id: string
  fen: string
  moves: string[]
  rating: number
  themes: string[]
  opening?: string
  gameUrl?: string
  source: 'lichess' | 'mine'
  /** For my puzzles: the game it came from and the move that was played. */
  title?: string
  played?: string
}

export const PUZZLE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'
const dir = () => join(app.getPath('userData'), 'puzzles')
const packFile = () => join(dir(), 'lichess.tsv')
const mineFile = () => join(dir(), 'mine.json')

// ---------- the Lichess puzzle set ----------

/** Reads one line of the Lichess CSV: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags */
export function parseCsvLine(line: string): (Puzzle & { popularity: number; plays: number }) | null {
  const f = line.split(',')
  if (f.length < 9 || f[0] === 'PuzzleId') return null
  const rating = Number(f[3])
  const moves = f[2].trim().split(/\s+/).filter(Boolean)
  if (!f[1].includes('/') || moves.length < 2 || !Number.isFinite(rating)) return null
  return {
    id: f[0], fen: f[1], moves, rating, themes: f[7].split(' ').filter(Boolean),
    gameUrl: f[8] || undefined, opening: (f[9] ?? '').trim().replace(/_/g, ' ') || undefined,
    popularity: Number(f[5]) || 0, plays: Number(f[6]) || 0, source: 'lichess'
  }
}

const toTsv = (p: Puzzle) => [p.id, p.fen, p.moves.join(' '), p.rating, ` ${p.themes.join(' ')} `, p.opening ?? '', p.gameUrl ?? ''].join('\t')
function fromTsv(line: string): Puzzle {
  const f = line.split('\t')
  return { id: f[0], fen: f[1], moves: f[2].split(' '), rating: Number(f[3]), themes: f[4].trim().split(' ').filter(Boolean), opening: f[5] || undefined, gameUrl: f[6] || undefined, source: 'lichess' }
}

let pack: { lines: string[]; ratings: Int16Array } | null = null
function loadPack() {
  if (pack) return pack
  const lines = existsSync(packFile()) ? readFileSync(packFile(), 'utf8').split('\n').filter(Boolean) : []
  const ratings = new Int16Array(lines.length)
  lines.forEach((l, i) => { ratings[i] = Number(l.split('\t', 4)[3]) || 0 })
  pack = { lines, ratings }
  return pack
}

export function puzzleStatus() {
  return { pack: loadPack().lines.length, mine: loadMine().length }
}

let download: AbortController | null = null
export function cancelPuzzleDownload() { download?.abort() }

/**
 * Downloads the Lichess puzzle set and keeps the first `keep` well-liked puzzles. The file is
 * sorted by puzzle id, which is random, so the start of it is a fair sample of every theme
 * and rating. We stop reading once we have enough, so most of the 280 MB never downloads.
 */
export async function downloadPuzzles(onProgress: (kept: number) => void, keep = 200000, url = PUZZLE_URL): Promise<number> {
  if (download) throw new Error('The puzzle download is already running.')
  const ctl = (download = new AbortController())
  mkdirSync(dir(), { recursive: true })
  const tmp = packFile() + '.part'
  const out = createWriteStream(tmp)
  let kept = 0
  try {
    let res: Response
    try { res = await net.fetch(url, { signal: ctl.signal }) } catch (e) {
      if (ctl.signal.aborted) throw new Error('CANCELLED')
      throw new Error('Could not reach the Lichess puzzle database. Check your internet connection.')
    }
    if (!res.ok || !res.body) throw new Error(`The Lichess puzzle database answered ${res.status}.`)
    const raw = Readable.fromWeb(res.body as any)
    const unz = url.endsWith('.zst') ? raw.pipe(createZstdDecompress()) : raw
    const lines = createInterface({ input: unz, crlfDelay: Infinity })
    let lastReport = 0
    try {
      for await (const line of lines) {
        const p = parseCsvLine(line)
        if (!p || p.popularity < 60 || p.plays < 200) continue
        out.write(toTsv(p) + '\n')
        if (++kept - lastReport >= 2000) { lastReport = kept; onProgress(kept) }
        if (kept >= keep) break
      }
    } catch (e) {
      if (ctl.signal.aborted) throw new Error('CANCELLED')
      throw new Error('The puzzle download broke off. Try again.')
    } finally {
      raw.destroy()
      lines.close()
    }
    if (ctl.signal.aborted) throw new Error('CANCELLED')
    await new Promise<void>((ok) => out.end(ok))
    if (!kept) throw new Error('The download had no puzzles in it.')
    renameSync(tmp, packFile())
    pack = null
    onProgress(kept)
    return kept
  } catch (e) {
    out.destroy()
    rmSync(tmp, { force: true })
    throw e
  } finally {
    download = null
  }
}

export interface PickOptions { theme?: string; min: number; max: number; exclude?: string[]; source: 'lichess' | 'mine' }

/** A random puzzle that fits, skipping the ones in `exclude`. Widens the rating range if nothing fits. */
export function pickPuzzle(o: PickOptions): Puzzle | null {
  const skip = new Set(o.exclude ?? [])
  if (o.source === 'mine') {
    const all = loadMine()
    const fresh = all.filter((p) => !skip.has(p.id))
    const list = fresh.length ? fresh : all
    return list.length ? list[Math.floor(Math.random() * list.length)] : null
  }
  const { lines, ratings } = loadPack()
  if (!lines.length) return null
  const tag = o.theme ? ` ${o.theme} ` : ''
  for (const widen of [0, 200, 500, 3000]) {
    const lo = o.min - widen, hi = o.max + widen
    const start = Math.floor(Math.random() * lines.length)
    for (let k = 0; k < lines.length; k++) {
      const i = (start + k) % lines.length
      if (ratings[i] < lo || ratings[i] > hi) continue
      const line = lines[i]
      if (tag && !line.includes(tag)) continue
      const p = fromTsv(line)
      if (!skip.has(p.id)) return p
    }
  }
  return null
}

// ---------- my puzzles ----------

let mine: Puzzle[] | null = null
function loadMine(): Puzzle[] {
  if (mine) return mine
  try { mine = JSON.parse(readFileSync(mineFile(), 'utf8')) as Puzzle[] } catch { mine = [] }
  if (!Array.isArray(mine)) mine = []
  return mine
}
function saveMine(list: Puzzle[]) {
  mine = list.slice(-2000)
  mkdirSync(dir(), { recursive: true })
  writeFileSync(mineFile(), JSON.stringify(mine))
}

/** Adds positions from game review; a position already saved is kept once. Returns how many were new. */
export function addMyPuzzles(list: Puzzle[]): number {
  const cur = loadMine()
  const have = new Set(cur.map((p) => p.fen.split(' ').slice(0, 4).join(' ')))
  const fresh = list.filter((p) => {
    const key = p.fen.split(' ').slice(0, 4).join(' ')
    if (have.has(key) || !p.moves.length) return false
    have.add(key)
    return true
  }).map((p) => ({ ...p, source: 'mine' as const }))
  if (fresh.length) saveMine([...cur, ...fresh])
  return fresh.length
}

export function removeMyPuzzle(id: string): number {
  saveMine(loadMine().filter((p) => p.id !== id))
  return loadMine().length
}
