/**
 * Guess the move: you play through a master game from one side and try to find each move.
 * The master's own move scores 3. Another move scores by how close the engine thinks it is:
 * 2 when it is as good (within 0.3 pawns), 1 when it is a little worse (within 1 pawn), else 0.
 */
import { normalizeMove } from 'chessops/chess'
import { makeSan } from 'chessops/san'
import { parseUci } from 'chessops/util'
import { makeFen } from 'chessops/fen'
import { positionFromFen } from './game'
import type { Evaluation } from '../api'

export const FULL = 3
export type Side = 'white' | 'black'

export interface GuessResult {
  ply: number
  /** Move number and dots, like "12." or "12...". */
  label: string
  master: string
  guess: string
  match: boolean
  points: number
  /** How much worse your move was than the master's, in centipawns; null without an engine. */
  loss: number | null
}

/** The move's SAN in this position, or null if it isn't legal. */
export function sanOf(fen: string, uci: string): string | null {
  const m = parseUci(uci)
  if (!m) return null
  const pos = positionFromFen(fen)
  const n = normalizeMove(pos, m)
  return pos.isLegal(n) ? makeSan(pos, n) : null
}

const strip = (san: string) => san.replace(/[+#!?]+$/, '')
export const sameMove = (a: string, b: string) => strip(a) === strip(b)

/** An engine score as centipawns for the side to move; mates count as ±10000 less the distance. */
export function cpOf(e: Pick<Evaluation, 'scoreCp' | 'mate'>): number {
  if (e.mate != null) return e.mate > 0 ? 10000 - e.mate * 10 : e.mate < 0 ? -10000 - e.mate * 10 : -10000
  return e.scoreCp ?? 0
}

/** Points for a guess that wasn't the master's move, from how much worse it is. */
export function pointsFor(loss: number | null): number {
  if (loss == null) return 0
  if (loss <= 30) return 2
  if (loss <= 100) return 1
  return 0
}

export const moveLabel = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'}`

export interface GuessSummary { moves: number; matches: number; points: number; max: number; percent: number; verdict: string }

export function summarize(results: GuessResult[]): GuessSummary {
  const points = results.reduce((a, r) => a + r.points, 0)
  const max = results.length * FULL
  const percent = max ? Math.round((points / max) * 100) : 0
  const matches = results.filter((r) => r.match).length
  const verdict = !results.length ? '' : percent >= 80 ? 'You think like the master.' : percent >= 60 ? 'Strong play: most of your moves held up.' : percent >= 40 ? 'Decent. The misses are worth a second look.' : 'A hard game to read. Go through the misses with the engine.'
  return { moves: results.length, matches, points, max, percent, verdict }
}

/** Which side to guess when you pick "the winner": the side that won, White in a draw. */
export function winnerSide(result: string | undefined): Side {
  return result === '0-1' ? 'black' : 'white'
}

/** The position after a legal move, as FEN. */
export function fenAfter(fen: string, uci: string): string {
  const pos = positionFromFen(fen)
  pos.play(normalizeMove(pos, parseUci(uci)!))
  return makeFen(pos.toSetup())
}
