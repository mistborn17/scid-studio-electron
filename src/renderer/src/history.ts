import { GameModel, MoveNode } from './lib/game'

/**
 * Undo and redo for game tabs. Edits change the game in place, so each tab keeps a copy of
 * the game (as PGN, with the path to the cursor) after its last change. A new change pushes
 * that copy onto the undo stack; undo puts the copy back.
 */
export interface Snap { pgn: string; path: number[] }
interface History { now: Snap; saved: string; undo: Snap[]; redo: Snap[] }

/** Undo steps kept for each game. */
export const UNDO_LIMIT = 200
const tabs = new Map<string, History>()

function pathOf(n: MoveNode): number[] {
  const path: number[] = []
  for (let c = n; c.parent; c = c.parent) path.unshift(c.parent.children.indexOf(c))
  return path
}

export function snap(model: GameModel, cursor: MoveNode): Snap {
  return { pgn: model.toPgn(), path: pathOf(cursor) }
}

/** Builds the game a copy holds, with the cursor as close to where it was as the moves allow. */
export function restore(s: Snap): { model: GameModel; cursor: MoveNode } {
  const model = GameModel.fromPgn(s.pgn)
  let cursor = model.root
  for (const i of s.path) {
    const next = cursor.children[i]
    if (!next) break
    cursor = next
  }
  return { model, cursor }
}

/** Starts the history of a game that has just opened. `dirty` games count as unsaved from the start. */
export function track(tabId: string, model: GameModel, cursor: MoveNode, dirty = false) {
  const now = snap(model, cursor)
  tabs.set(tabId, { now, saved: dirty ? '' : now.pgn, undo: [], redo: [] })
}

/**
 * Records a change that has already been made to the game. With `merge`, the change joins
 * the previous step instead of making a new one (used while the engine fills in scores).
 */
export function record(tabId: string, model: GameModel, cursor: MoveNode, merge = false) {
  const h = tabs.get(tabId)
  const now = snap(model, cursor)
  if (!h) { tabs.set(tabId, { now, saved: '', undo: [], redo: [] }); return }
  if (now.pgn === h.now.pgn) { h.now = now; return }
  if (!merge || !h.undo.length) {
    h.undo.push(h.now)
    if (h.undo.length > UNDO_LIMIT) h.undo.shift()
  }
  h.now = now
  h.redo = []
}

/** Marks the game as saved in its current state. */
export function markSaved(tabId: string) {
  const h = tabs.get(tabId)
  if (h) h.saved = h.now.pgn
}

export function canUndo(tabId: string) { return (tabs.get(tabId)?.undo.length ?? 0) > 0 }
export function canRedo(tabId: string) { return (tabs.get(tabId)?.redo.length ?? 0) > 0 }

/** Steps back (or forward) and returns the game to show, and whether it differs from the saved one. */
export function step(tabId: string, back: boolean): { model: GameModel; cursor: MoveNode; dirty: boolean } | null {
  const h = tabs.get(tabId)
  const from = back ? h?.undo : h?.redo
  const to = back ? h?.redo : h?.undo
  if (!h || !from?.length || !to) return null
  to.push(h.now)
  h.now = from.pop()!
  return { ...restore(h.now), dirty: h.now.pgn !== h.saved }
}

export function forget(tabId: string) { tabs.delete(tabId) }
