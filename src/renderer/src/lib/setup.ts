import { Chess } from 'chessops/chess'
import { parseFen, parseBoardFen, makeBoardFen, parsePiece, INITIAL_BOARD_FEN, EMPTY_BOARD_FEN } from 'chessops/fen'
import { parseSquare, makeSquare } from 'chessops/util'
import type { Board } from 'chessops/board'
import { needs960 } from './chess960'

export { INITIAL_BOARD_FEN, EMPTY_BOARD_FEN }

/** A position being set up; it may not be legal yet. */
export interface SetupPos {
  board: string
  turn: 'w' | 'b'
  /** Castling rights wanted, as in a FEN: some of KQkq. Rights the pieces don't allow are dropped. */
  castling: string
  /** The en passant square, or '-'. */
  ep: string
  halfmove: number
  fullmove: number
  /** Castling the Chess960 way: the king may start on any file, with a rook on each side. */
  chess960?: boolean
}

export const startSetup = (): SetupPos => ({ board: INITIAL_BOARD_FEN, turn: 'w', castling: 'KQkq', ep: '-', halfmove: 0, fullmove: 1 })

const boardOf = (fen: string): Board => parseBoardFen(fen).unwrap()

/** Reads a FEN, legal or not; null when it can't be read at all. */
export function fromFen(fen: string): SetupPos | null {
  const t = fen.trim()
  if (!t) return null
  const parts = t.split(/\s+/)
  // A board alone is fine: White to move, no castling.
  if (parts.length === 1) return parseBoardFen(parts[0]).isOk ? { board: makeBoardFen(boardOf(parts[0])), turn: 'w', castling: '-', ep: '-', halfmove: 0, fullmove: 1 } : null
  const r = parseFen(t)
  if (r.isErr) return null
  const s = r.value
  return {
    board: makeBoardFen(s.board),
    turn: s.turn === 'white' ? 'w' : 'b',
    castling: castlingLetters(s.board, [...s.castlingRights].map(makeSquare)),
    ...(needs960(t) ? { chess960: true } : {}),
    ep: s.epSquare == null ? '-' : makeSquare(s.epSquare),
    halfmove: s.halfmoves,
    fullmove: s.fullmoves
  }
}

/** KQkq for the rooks that may castle, by which side of their king they stand. */
function castlingLetters(b: Board, rooks: string[]): string {
  const king = (rank: string) => 'abcdefgh'.split('').find((f) => { const p = b.get(parseSquare(f + rank)!); return p?.role === 'king' })
  const out = new Set<string>()
  for (const sq of rooks) {
    const k = king(sq[1])
    if (!k) continue
    const right = sq[0] > k ? 'K' : 'Q'
    out.add(sq[1] === '1' ? right : right.toLowerCase())
  }
  return 'KQkq'.split('').filter((c) => out.has(c)).join('') || '-'
}

const at = (b: Board, sq: string) => b.get(parseSquare(sq)!)
const is = (b: Board, sq: string, color: 'white' | 'black', role: string) => { const p = at(b, sq); return !!p && p.color === color && p.role === role }

/** The castling rights the pieces allow, out of the ones wanted. */
export function validCastling(p: SetupPos): string {
  const b = boardOf(p.board)
  if (p.chess960) {
    // The king anywhere on its first rank, with a rook of its own on the side it castles to.
    const side = (color: 'white' | 'black', rank: string, kingside: boolean) => {
      const k = 'abcdefgh'.split('').find((f) => is(b, f + rank, color, 'king'))
      return !!k && 'abcdefgh'.split('').some((f) => (kingside ? f > k : f < k) && is(b, f + rank, color, 'rook'))
    }
    const ok960: Record<string, boolean> = { K: side('white', '1', true), Q: side('white', '1', false), k: side('black', '8', true), q: side('black', '8', false) }
    return 'KQkq'.split('').filter((c) => p.castling.includes(c) && ok960[c]).join('') || '-'
  }
  const ok: Record<string, boolean> = {
    K: is(b, 'e1', 'white', 'king') && is(b, 'h1', 'white', 'rook'),
    Q: is(b, 'e1', 'white', 'king') && is(b, 'a1', 'white', 'rook'),
    k: is(b, 'e8', 'black', 'king') && is(b, 'h8', 'black', 'rook'),
    q: is(b, 'e8', 'black', 'king') && is(b, 'a8', 'black', 'rook')
  }
  return 'KQkq'.split('').filter((c) => p.castling.includes(c) && ok[c]).join('') || '-'
}

/** Whether a castling right is possible at all with the pieces where they are. */
export function canCastle(p: SetupPos, right: 'K' | 'Q' | 'k' | 'q'): boolean {
  return validCastling({ ...p, castling: right }) === right
}

/** Squares where an en passant capture could be possible: the opponent's pawn just moved two squares. */
export function epOptions(p: SetupPos): string[] {
  const b = boardOf(p.board)
  const out: string[] = []
  for (const f of 'abcdefgh') {
    if (p.turn === 'w' && is(b, f + '5', 'black', 'pawn') && !at(b, f + '6') && !at(b, f + '7')) out.push(f + '6')
    if (p.turn === 'b' && is(b, f + '4', 'white', 'pawn') && !at(b, f + '3') && !at(b, f + '2')) out.push(f + '3')
  }
  return out
}

export function toFen(p: SetupPos): string {
  const ep = epOptions(p).includes(p.ep) ? p.ep : '-'
  return `${p.board} ${p.turn} ${validCastling(p)} ${ep} ${Math.max(0, p.halfmove | 0)} ${Math.max(1, p.fullmove | 0)}`
}

const PROBLEMS: Record<string, string> = {
  ERR_EMPTY: 'The board is empty.',
  ERR_KINGS: 'Each side needs exactly one king.',
  ERR_PAWNS_ON_BACKRANK: 'Pawns can’t stand on the first or last rank.',
  ERR_OPPOSITE_CHECK: 'The side that just moved is in check, which can’t happen. Change the side to move or the pieces.'
}

/** Why the position can't be played from, or null when it can. */
export function problem(p: SetupPos): string | null {
  const r = Chess.fromSetup(parseFen(toFen(p)).unwrap())
  return r.isErr ? PROBLEMS[r.error.message] ?? 'This position can’t be played from.' : null
}

/** The board with `piece` (like "wN" or "bP") put on a square, or the square emptied with null. */
export function place(board: string, square: string, piece: string | null): string {
  const b = boardOf(board)
  const sq = parseSquare(square)!
  if (piece) {
    const pc = parsePiece(piece[0] === 'w' ? piece[1].toUpperCase() : piece[1].toLowerCase())!
    b.set(sq, pc)
  } else b.take(sq)
  return makeBoardFen(b)
}

/** The board seen from the other side: the pieces swap colour and mirror top to bottom. */
export function swapColors(board: string): string {
  const rows = board.split('/').reverse()
  return rows.map((r) => r.replace(/[a-zA-Z]/g, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()))).join('/')
}

export const PALETTE = ['K', 'Q', 'R', 'B', 'N', 'P'] as const
