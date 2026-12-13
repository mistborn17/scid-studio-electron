import { positionFromFen } from './game'

export interface Entrant { engineId: string; name: string; elo?: number }
export interface Pairing { round: number; white: number; black: number }
export type Result = '1-0' | '0-1' | '1/2-1/2'
export interface Played { white: number; black: number; result: Result }

/**
 * Round-robin pairings by the circle method: every player meets every other once per cycle,
 * and each later cycle swaps the colours, so with an even number of cycles each pair plays
 * both colours equally.
 */
export function pairings(players: number, cycles: number): Pairing[] {
  if (players < 2) return []
  const ids = Array.from({ length: players % 2 ? players + 1 : players }, (_, i) => i)
  const n = ids.length
  const out: Pairing[] = []
  let round = 0
  for (let c = 0; c < cycles; c++) {
    const rot = [...ids]
    for (let r = 0; r < n - 1; r++) {
      round++
      for (let i = 0; i < n / 2; i++) {
        const a = rot[i], b = rot[n - 1 - i]
        if (a >= players || b >= players) continue
        // Alternate who has White from round to round, and swap everything in odd cycles.
        const flip = (i === 0 ? r % 2 === 1 : i % 2 === 1) !== (c % 2 === 1)
        out.push({ round, white: flip ? b : a, black: flip ? a : b })
      }
      rot.splice(1, 0, rot.pop()!)
    }
  }
  return out
}

export interface Standing { player: number; games: number; points: number; wins: number; draws: number; losses: number; sb: number }

const scoreOf = (r: Result, white: boolean) => (r === '1/2-1/2' ? 0.5 : (r === '1-0') === white ? 1 : 0)

/** The table, best first: points, then Sonneborn-Berger, then wins. */
export function standings(players: number, games: Played[]): Standing[] {
  const s: Standing[] = Array.from({ length: players }, (_, player) => ({ player, games: 0, points: 0, wins: 0, draws: 0, losses: 0, sb: 0 }))
  for (const g of games) {
    for (const [p, white] of [[g.white, true], [g.black, false]] as const) {
      const x = scoreOf(g.result, white)
      s[p].games++
      s[p].points += x
      if (x === 1) s[p].wins++
      else if (x === 0.5) s[p].draws++
      else s[p].losses++
    }
  }
  for (const g of games) {
    s[g.white].sb += scoreOf(g.result, true) * s[g.black].points
    s[g.black].sb += scoreOf(g.result, false) * s[g.white].points
  }
  return [...s].sort((a, b) => b.points - a.points || b.sb - a.sb || b.wins - a.wins || a.player - b.player)
}

/** Board, side to move, castling and en passant, for counting repetitions. */
export const repKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

/** How the game ends after the latest move, by the rules alone, or null while it goes on. */
export function ruleEnd(fen: string, seen: Map<string, number>): { result: Result; reason: string } | null {
  const pos = positionFromFen(fen)
  const mover = pos.turn === 'white' ? 'Black' : 'White'
  if (pos.isCheckmate()) return { result: pos.turn === 'white' ? '0-1' : '1-0', reason: `${mover} mates` }
  if (pos.isStalemate()) return { result: '1/2-1/2', reason: 'Stalemate' }
  if (pos.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'Not enough material to mate' }
  if ((seen.get(repKey(fen)) ?? 0) >= 3) return { result: '1/2-1/2', reason: 'Threefold repetition' }
  if (pos.halfmoves >= 100) return { result: '1/2-1/2', reason: 'Fifty-move rule' }
  return null
}

/**
 * Ends games that are decided, to save time, the way engine tournaments usually do: a side
 * resigns after its own engine sees itself 10 pawns down (or getting mated) on three of its moves in a row,
 * and after move 40 a game is drawn once both engines see 0.1 pawns or less for ten plies.
 * `evals` are White's view of each ply, in centipawns, newest last.
 */
export function adjudicate(evals: number[], plies: number, maxPlies: number, whiteMovedLast: boolean): { result: Result; reason: string } | null {
  const last = (k: number) => evals.slice(-k)
  // The last mover's own engine's views: every other ply, ending with the latest.
  const mine = evals.filter((_, i) => (evals.length - 1 - i) % 2 === 0).slice(-3)
  if (mine.length === 3) {
    if (whiteMovedLast && mine.every((e) => e <= -1000)) return { result: '0-1', reason: 'White resigns' }
    if (!whiteMovedLast && mine.every((e) => e >= 1000)) return { result: '1-0', reason: 'Black resigns' }
  }
  if (plies >= 80 && evals.length >= 10 && last(10).every((e) => Math.abs(e) <= 10)) return { result: '1/2-1/2', reason: 'Drawn: both engines see a level game' }
  if (plies >= maxPlies) return { result: '1/2-1/2', reason: `Drawn after ${Math.ceil(maxPlies / 2)} moves` }
  return null
}

/** An engine's score for the side to move, turned to White's view in centipawns, mates as ±100000. */
export function whiteCp(e: { scoreCp?: number; mate?: number }, whiteToMove: boolean): number {
  const cp = e.mate != null ? (e.mate > 0 ? 100000 : -100000) : e.scoreCp ?? 0
  return whiteToMove ? cp : -cp
}
