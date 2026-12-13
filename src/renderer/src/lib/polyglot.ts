import type { Position } from 'chessops/chess'
import { makeSquare, squareFile, squareRank } from 'chessops/util'
import { POLYGLOT_RANDOM as R } from './polyglotRandom'

const KIND: Record<string, number> = { pawn: 0, knight: 1, bishop: 2, rook: 3, queen: 4, king: 5 }

/** Polyglot hash of a position, as a 16-digit hex string. */
export function polyglotKey(pos: Position): string {
  let key = 0n
  for (const sq of pos.board.occupied) {
    const p = pos.board.get(sq)!
    const kind = KIND[p.role] * 2 + (p.color === 'white' ? 1 : 0)
    key ^= R[64 * kind + 8 * squareRank(sq) + squareFile(sq)]
  }
  const c = pos.castles.castlingRights
  if (c.has(7)) key ^= R[768]
  if (c.has(0)) key ^= R[769]
  if (c.has(63)) key ^= R[770]
  if (c.has(56)) key ^= R[771]
  if (pos.epSquare !== undefined) {
    // Only counted when a pawn of the side to move can actually capture there.
    const file = squareFile(pos.epSquare)
    const rank = pos.turn === 'white' ? 4 : 3
    const pawns = pos.board.pieces(pos.turn, 'pawn')
    let can = false
    for (const df of [-1, 1]) {
      const f = file + df
      if (f >= 0 && f < 8 && pawns.has(rank * 8 + f)) can = true
    }
    if (can) key ^= R[772 + file]
  }
  if (pos.turn === 'white') key ^= R[780]
  return key.toString(16).padStart(16, '0')
}

/** Polyglot move to UCI (castling is stored as king-takes-rook, which chessops also understands). */
export function polyglotMoveToUci(move: number): string {
  const toFile = move & 7, toRow = (move >> 3) & 7, fromFile = (move >> 6) & 7, fromRow = (move >> 9) & 7, promo = (move >> 12) & 7
  const from = makeSquare(fromRow * 8 + fromFile), to = makeSquare(toRow * 8 + toFile)
  return from + to + (promo ? ' nbrq'[promo] : '')
}

