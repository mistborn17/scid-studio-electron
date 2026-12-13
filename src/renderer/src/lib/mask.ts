import type { TreeMask, MaskMove, MaskPos, TreeRow } from '../api'
import type { GameModel, MoveNode } from './game'
import { NAG_SYMBOLS } from './game'

export const MASK_COLORS = ['green', 'red', 'blue', 'yellow'] as const
export const MASK_NAGS = ['!', '?', '!!', '??', '!?', '?!'] as const

/** Board, side to move, castling and en passant: the same position whatever the move number. */
export const maskKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

export const maskPos = (mask: TreeMask | null | undefined, fen: string): MaskPos | undefined => mask?.positions[maskKey(fen)]
export const maskMove = (mask: TreeMask | null | undefined, fen: string, san: string): MaskMove | undefined => maskPos(mask, fen)?.moves[san]

const clean = (m: MaskMove): MaskMove | null => {
  const out: MaskMove = {}
  if (m.mine) out.mine = true
  if (m.color) out.color = m.color
  if (m.nag) out.nag = m.nag
  if (m.comment?.trim()) out.comment = m.comment.trim()
  return Object.keys(out).length ? out : null
}

function withPos(mask: TreeMask, key: string, pos: MaskPos | null): TreeMask {
  const positions = { ...mask.positions }
  if (!pos || (!pos.comment && !Object.keys(pos.moves).length)) delete positions[key]
  else positions[key] = pos
  return { positions }
}

/** Changes the marks on one move; null, or marks that are all empty, take the move out. */
export function setMaskMove(mask: TreeMask, fen: string, san: string, patch: Partial<MaskMove> | null): TreeMask {
  const key = maskKey(fen)
  const pos = mask.positions[key] ?? { moves: {} }
  const moves = { ...pos.moves }
  const next = patch ? clean({ ...moves[san], ...patch }) : null
  if (next) moves[san] = next
  else delete moves[san]
  return withPos(mask, key, { ...(pos.comment ? { comment: pos.comment } : {}), moves })
}

export function setMaskNote(mask: TreeMask, fen: string, comment: string): TreeMask {
  const key = maskKey(fen)
  const pos = mask.positions[key] ?? { moves: {} }
  const c = comment.trim()
  return withPos(mask, key, { ...(c ? { comment: c } : {}), moves: pos.moves })
}

/** Marks every move of a game, variations too, as yours, keeping its first symbol and its comment where the mask has none. */
export function addGameToMask(mask: TreeMask, model: GameModel): { mask: TreeMask; added: number } {
  let out = mask
  let added = 0
  const walk = (n: MoveNode) => {
    for (const c of n.children) {
      const had = maskMove(out, n.fen, c.san)
      const sym = c.nags.map((x) => NAG_SYMBOLS[x]).find((x) => (MASK_NAGS as readonly string[]).includes(x))
      if (!had?.mine) added++
      out = setMaskMove(out, n.fen, c.san, { mine: true, nag: had?.nag ?? sym, comment: had?.comment || c.comment })
      walk(c)
    }
  }
  walk(model.root)
  return { mask: out, added }
}

export interface MaskedRow { row: TreeRow | null; san: string; mark?: MaskMove }

/** The tree's moves with your marks, then moves only your mask has. With `only`, just the marked moves. */
export function maskRows(rows: TreeRow[], mask: TreeMask | null | undefined, fen: string, only = false): MaskedRow[] {
  const pos = maskPos(mask, fen)
  const out: MaskedRow[] = rows.map((r) => ({ row: r, san: r.san, mark: pos?.moves[r.san] }))
  for (const [san, mark] of Object.entries(pos?.moves ?? {})) if (!rows.some((r) => r.san === san)) out.push({ row: null, san, mark })
  return only ? out.filter((r) => r.mark) : out
}

export function maskSize(mask: TreeMask | null | undefined): { positions: number; moves: number } {
  const ps = Object.values(mask?.positions ?? {})
  return { positions: ps.length, moves: ps.reduce((a, p) => a + Object.keys(p.moves).length, 0) }
}
