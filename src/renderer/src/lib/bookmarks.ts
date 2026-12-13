import type { GameModel, MoveNode } from './game'
import { findPosition } from './search'

/** The moves from the start of the game to a position, through any variations. */
export function pathOf(model: GameModel, node: MoveNode): string[] {
  return model.path(node).filter((n) => n.parent).map((n) => n.uci)
}

/** The position a saved path leads to. Falls back to the main line's position with the same board, or the start. */
export function nodeAt(model: GameModel, path: string[], fen: string): { node: MoveNode; exact: boolean } {
  let n: MoveNode = model.root
  for (const uci of path) {
    const next = n.children.find((c) => c.uci === uci)
    if (!next) { n = model.root; break }
    n = next
  }
  if (n.fen === fen || (n === model.root && !path.length && n.fen.split(' ')[0] === fen.split(' ')[0])) return { node: n, exact: true }
  const found = findPosition(model, fen)
  return { node: found ?? model.root, exact: false }
}

/** "12…Nf6" for a move, "Start" for the first position. */
export function moveName(node: MoveNode): string {
  if (!node.parent) return 'Start'
  const no = Math.floor((node.ply - 1) / 2) + 1
  return `${no}${node.ply % 2 ? '.' : '…'}${node.san}`
}

/** "Carlsen – Nepomniachtchi, 2021" from a game's headers. */
export function gameTitle(model: GameModel): string {
  const h = (k: string) => { const v = model.headers.get(k) ?? ''; return /^\?*$/.test(v) ? '' : v }
  const players = [h('White'), h('Black')].filter(Boolean).join(' – ')
  const year = h('Date').slice(0, 4).replace(/\?/g, '')
  return [players || h('Event') || 'New game', year].filter(Boolean).join(', ')
}
