import { normalizeMove } from 'chessops/chess'
import { makeSanAndPlay } from 'chessops/san'
import { parseUci } from 'chessops/util'
import { positionFromFen } from './game'

export interface PvMove { san: string; label: string; ucis: string[] }

/** Converts a UCI line to numbered SAN moves; each move carries the UCI moves needed to reach it. */
export function pvToSan(fen: string, pv: string[], max = 16): PvMove[] {
  const pos = positionFromFen(fen)
  const out: PvMove[] = []
  const parts = fen.split(' ')
  let moveNo = Number(parts[5] || 1)
  let white = parts[1] === 'w'
  for (let i = 0; i < Math.min(pv.length, max); i++) {
    const m = parseUci(pv[i])
    if (!m) break
    const nm = normalizeMove(pos, m)
    if (!pos.isLegal(nm)) break
    const san = makeSanAndPlay(pos, nm)
    out.push({ san, label: white ? `${moveNo}.` : i === 0 ? `${moveNo}…` : '', ucis: pv.slice(0, i + 1) })
    if (!white) moveNo++
    white = !white
  }
  return out
}
