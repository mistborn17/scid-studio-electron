import { makeFen } from 'chessops/fen'
import { normalizeMove } from 'chessops/chess'
import { parseUci, makeUci } from 'chessops/util'
import type { OnlinePuzzle, Puzzle, PuzzleStats } from '../api'
import { GameModel, positionFromFen } from './game'

/**
 * A puzzle ready to solve: the position the solver sees, the opponent's move that led to it
 * (shown as the last move), and the moves that solve it, alternating solver and opponent.
 */
export interface PuzzleRun {
  id: string
  startFen: string
  lastMove?: string
  solution: string[]
  rating: number
  themes: string[]
  color: 'white' | 'black'
  source: 'lichess' | 'online' | 'mine'
  opening?: string
  gameUrl?: string
  title?: string
  played?: string
}

/** Plays a UCI move on a FEN and returns the new FEN, or null if the move is illegal. */
export function playOn(fen: string, uci: string): string | null {
  const pos = positionFromFen(fen)
  const m = parseUci(uci)
  if (!m || !pos.isLegal(m)) return null
  pos.play(m)
  return makeFen(pos.toSetup())
}

const turn = (fen: string): 'white' | 'black' => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

/** A puzzle from the Lichess set or from my puzzles. */
export function fromStored(p: Puzzle): PuzzleRun | null {
  if (p.source === 'mine') {
    return { id: p.id, startFen: p.fen, solution: p.moves, rating: p.rating, themes: p.themes, color: turn(p.fen), source: 'mine', title: p.title, played: p.played }
  }
  const start = playOn(p.fen, p.moves[0])
  if (!start || p.moves.length < 2) return null
  return { id: p.id, startFen: start, lastMove: p.moves[0], solution: p.moves.slice(1), rating: p.rating, themes: p.themes, color: turn(start), source: 'lichess', opening: p.opening, gameUrl: p.gameUrl }
}

/** A puzzle from the Lichess API: the game's moves lead to the position, the last one is the opponent's. */
export function fromOnline(o: OnlinePuzzle): PuzzleRun | null {
  const model = GameModel.fromPgn(o.pgn)
  let end = model.root
  while (end.children[0]) end = end.children[0]
  if (end === model.root || !o.solution.length) return null
  return {
    id: o.id, startFen: end.fen, lastMove: end.uci, solution: o.solution, rating: o.rating, themes: o.themes,
    color: turn(end.fen), source: 'online', gameUrl: o.gameId ? `https://lichess.org/${o.gameId}` : undefined
  }
}

/**
 * Whether a move solves this step. Like Lichess, any move that gives checkmate counts,
 * and castling written as "king takes rook" (e1h1) counts as the usual e1g1.
 */
export function isCorrect(fen: string, expected: string, played: string): boolean {
  if (played === expected) return true
  const pos = positionFromFen(fen)
  const m = parseUci(played)
  if (!m || !pos.isLegal(m)) return false
  const e = parseUci(expected)
  if (e && pos.isLegal(e) && makeUci(normalizeMove(pos, e)) === makeUci(normalizeMove(pos, m))) return true
  pos.play(m)
  return pos.isCheckmate()
}

export const NEW_STATS: PuzzleStats = { rating: 1500, solved: 0, failed: 0, streak: 0, bestStreak: 0, recent: [] }

/** Updates the solver's puzzle rating, Elo style, faster while they have played few puzzles. */
export function rate(stats: PuzzleStats, puzzleRating: number, solved: boolean, id: string): PuzzleStats {
  const played = stats.solved + stats.failed
  const k = played < 20 ? 40 : played < 100 ? 24 : 16
  const expected = 1 / (1 + 10 ** ((puzzleRating - stats.rating) / 400))
  const rating = Math.round(Math.max(400, Math.min(3200, stats.rating + k * ((solved ? 1 : 0) - expected))))
  const streak = solved ? stats.streak + 1 : 0
  return {
    rating,
    solved: stats.solved + (solved ? 1 : 0),
    failed: stats.failed + (solved ? 0 : 1),
    streak,
    bestStreak: Math.max(stats.bestStreak, streak),
    recent: [...stats.recent.filter((x) => x !== id), id].slice(-500)
  }
}

/** The rating window for "easier", "normal" and "harder" puzzles around the solver's rating. */
export function ratingWindow(rating: number, level: string): { min: number; max: number } {
  const shift = ({ easiest: -600, easier: -300, normal: 0, harder: 300, hardest: 600 } as Record<string, number>)[level] ?? 0
  return { min: rating + shift - 150, max: rating + shift + 150 }
}

/** Puzzle themes from the Lichess set, with plain names. */
export const THEMES: { id: string; name: string }[] = [
  { id: '', name: 'Any theme' },
  { id: 'mateIn1', name: 'Mate in 1' },
  { id: 'mateIn2', name: 'Mate in 2' },
  { id: 'mateIn3', name: 'Mate in 3' },
  { id: 'backRankMate', name: 'Back-rank mate' },
  { id: 'fork', name: 'Fork' },
  { id: 'pin', name: 'Pin' },
  { id: 'skewer', name: 'Skewer' },
  { id: 'discoveredAttack', name: 'Discovered attack' },
  { id: 'doubleCheck', name: 'Double check' },
  { id: 'hangingPiece', name: 'Hanging piece' },
  { id: 'trappedPiece', name: 'Trapped piece' },
  { id: 'sacrifice', name: 'Sacrifice' },
  { id: 'deflection', name: 'Deflection' },
  { id: 'attraction', name: 'Attraction' },
  { id: 'intermezzo', name: 'In-between move' },
  { id: 'quietMove', name: 'Quiet move' },
  { id: 'defensiveMove', name: 'Defence' },
  { id: 'promotion', name: 'Promotion' },
  { id: 'opening', name: 'Opening' },
  { id: 'middlegame', name: 'Middlegame' },
  { id: 'endgame', name: 'Endgame' },
  { id: 'rookEndgame', name: 'Rook endgame' },
  { id: 'pawnEndgame', name: 'Pawn endgame' },
  { id: 'short', name: 'Short (2 moves)' },
  { id: 'long', name: 'Long (3 moves or more)' }
]

const NAMES = new Map(THEMES.map((t) => [t.id, t.name]))
/** A theme's plain name; unknown ids are split from camelCase. */
export function themeName(id: string): string {
  return NAMES.get(id) ?? id.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
}
