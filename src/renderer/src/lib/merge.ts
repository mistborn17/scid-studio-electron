import type { GameModel, MoveNode } from './game'

/** Board, side to move, castling and en passant: the same position, whatever the move number. */
const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

export interface MergeResult {
  /** The position in this game where the other game's moves start, or null if they never meet. */
  at: MoveNode | null
  /** The first move added, or null when nothing was new. */
  first: MoveNode | null
  added: number
}

function allNodes(model: GameModel): MoveNode[] {
  const out: MoveNode[] = []
  // Main line first, so a position on it wins over the same position in a variation.
  const walk = (n: MoveNode) => {
    out.push(n)
    for (const c of n.children) walk(c)
  }
  walk(model.root)
  return out
}

/**
 * Adds another game's moves to this one as a variation, as Scid's Merge Game does. The moves
 * start from the last position of the other game's main line that this game also reaches, by any
 * move order, so a transposition still merges. `limit` caps how many moves are added.
 */
export function mergeGame(model: GameModel, other: GameModel, label = '', limit = Infinity): MergeResult {
  const seen = new Map<string, MoveNode>()
  for (const n of allNodes(model)) if (!seen.has(posKey(n.fen))) seen.set(posKey(n.fen), n)
  const line: MoveNode[] = []
  for (let n: MoveNode | undefined = other.root; n; n = n.children[0]) line.push(n)
  let k = -1
  for (let i = line.length - 1; i >= 0; i--) if (seen.has(posKey(line[i].fen))) { k = i; break }
  if (k < 0) return { at: null, first: null, added: 0 }
  const at = seen.get(posKey(line[k].fen))!
  let n = at
  let first: MoveNode | null = null
  let added = 0
  for (let i = k + 1; i < line.length && added < limit; i++) {
    const before = n.children.length
    const next = model.playUci(n, line[i].uci)
    if (!next) break
    if (n.children.length > before || first) {
      first ??= next
      next.comment = line[i].comment
      next.nags = [...line[i].nags]
      added++
    }
    n = next
  }
  if (first && label && !first.startComment) first.startComment = label
  return { at, first, added }
}
