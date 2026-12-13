import { INITIAL_FEN } from 'chessops/fen'
import { GameModel, MoveNode } from './game'

/**
 * Your opening repertoire as cards: one for each position where you have a move.
 * Training repeats each card on a growing schedule (a simple form of SM-2), and
 * your games are checked against it so you see where you or your opponent left it.
 */

export type Color = 'white' | 'black'
export interface RepCard {
  /** The position: the first four fields of its FEN. */
  key: string
  fen: string
  /** Your move here, as UCI. */
  move: string
  san: string
  color: Color
  /** The moves that lead here, in SAN, for showing the line. */
  line: string[]
  due: number
  /** Days until the next repeat. */
  interval: number
  ease: number
  reps: number
  lapses: number
  added: number
}

export const DAY = 24 * 60 * 60 * 1000
export const RETRY = 10 * 60 * 1000
export const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
export const sideToMove = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

const sansTo = (n: MoveNode) => { const out: string[] = []; for (let x: MoveNode | null = n; x?.parent; x = x.parent) out.unshift(x.san); return out }

/**
 * The cards a game gives for one side. With `upTo`, only the line leading to that move;
 * otherwise every variation, where your first move in each position is your choice.
 */
export function cardsFromGame(model: GameModel, color: Color, now: number, upTo?: MoveNode): RepCard[] {
  const out: RepCard[] = []
  const card = (at: MoveNode, child: MoveNode): RepCard => ({
    key: posKey(at.fen), fen: at.fen, move: child.uci, san: child.san, color, line: sansTo(at),
    due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0, added: now
  })
  if (upTo) {
    const path: MoveNode[] = []
    for (let x: MoveNode | null = upTo; x; x = x.parent) path.unshift(x)
    for (let i = 0; i + 1 < path.length; i++) if (sideToMove(path[i].fen) === color) out.push(card(path[i], path[i + 1]))
    return out
  }
  const seen = new Set<string>()
  const walk = (n: MoveNode) => {
    if (!n.children.length) return
    if (sideToMove(n.fen) === color) {
      if (!seen.has(posKey(n.fen))) { seen.add(posKey(n.fen)); out.push(card(n, n.children[0])) }
      walk(n.children[0])
    } else for (const c of n.children) walk(c)
  }
  walk(model.root)
  return out
}

/** Adds cards. A position you already have keeps its schedule; a new move for it replaces the old one. */
export function mergeCards(cur: RepCard[], add: RepCard[]): { cards: RepCard[]; added: number; changed: number } {
  const by = new Map(cur.map((c) => [c.color + '|' + c.key, c]))
  let added = 0, changed = 0
  for (const c of add) {
    const k = c.color + '|' + c.key
    const old = by.get(k)
    if (!old) { by.set(k, c); added++ }
    else if (old.move !== c.move) { by.set(k, { ...c }); changed++ }
  }
  return { cards: [...by.values()], added, changed }
}

/** The next schedule after you answered a card. */
export function grade(c: RepCard, ok: boolean, now: number): RepCard {
  if (!ok) return { ...c, reps: 0, lapses: c.lapses + 1, interval: 0, ease: Math.max(1.3, c.ease - 0.2), due: now + RETRY }
  const reps = c.reps + 1
  const interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(c.interval * c.ease)
  return { ...c, reps, interval, ease: Math.min(3, c.ease + 0.05), due: now + interval * DAY }
}

export function dueCards(cards: RepCard[], now: number, color?: Color): RepCard[] {
  return cards.filter((c) => c.due <= now && (!color || c.color === color)).sort((a, b) => a.due - b.due || a.line.length - b.line.length)
}

/** How far you are: cards you know (repeated at least once), cards due, cards never seen. */
export function repStats(cards: RepCard[], now: number) {
  return {
    total: cards.length,
    white: cards.filter((c) => c.color === 'white').length,
    black: cards.filter((c) => c.color === 'black').length,
    due: cards.filter((c) => c.due <= now && c.reps > 0).length,
    fresh: cards.filter((c) => c.reps === 0 && c.lapses === 0).length,
    learned: cards.filter((c) => c.reps > 0).length
  }
}

export function lineText(sans: string[]): string {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(' ')
}

export interface Deviation {
  /** you: you played something else; them: your opponent played a move the repertoire doesn't cover. */
  kind: 'you' | 'them'
  ply: number
  moveNo: string
  played: string
  expected?: string
  line: string[]
}

/** Where a game left your repertoire, if it did while still in it. */
export function checkGame(cards: RepCard[], model: GameModel, color: Color): Deviation | null {
  if (model.startFen !== INITIAL_FEN) return null
  const mine = new Map(cards.filter((c) => c.color === color).map((c) => [c.key, c]))
  if (!mine.size) return null
  let n = model.root
  // As Black your repertoire answers White's first move, so any first move counts as in book.
  let inBook = color === 'black'
  while (n.children[0]) {
    const next = n.children[0]
    const myTurn = sideToMove(n.fen) === color
    const moveNo = `${Math.ceil(next.ply / 2)}${sideToMove(n.fen) === 'white' ? '.' : '...'}`
    if (myTurn) {
      const c = mine.get(posKey(n.fen))
      if (!c) return inBook ? { kind: 'them', ply: n.ply, moveNo: prevMoveNo(n), played: n.san, line: sansTo(n) } : null
      if (c.move !== next.uci) return { kind: 'you', ply: next.ply, moveNo, played: next.san, expected: c.san, line: sansTo(n) }
      inBook = true
    }
    n = next
  }
  return null
}

const prevMoveNo = (n: MoveNode) => `${Math.ceil(n.ply / 2)}${n.ply % 2 === 1 ? '.' : '...'}`

/** The last move of a line, as UCI, by replaying it from the start. */
export function lastUci(line: string[]): string | undefined {
  if (!line.length) return undefined
  const m = new GameModel()
  let n = m.root
  for (const s of line) { const x = m.playSan(n, s); if (!x) return undefined; n = x }
  return n.uci
}

/** When a date in the future is, in words: "in 3 days", "tomorrow", "in 10 minutes". */
export function whenText(t: number, now: number): string {
  const d = t - now
  if (d <= 0) return 'now'
  if (d < 60 * 60 * 1000) return `in ${Math.max(1, Math.round(d / 60000))} minutes`
  if (d < 20 * 60 * 60 * 1000) return `in ${Math.round(d / 3600000)} hours`
  const days = Math.max(1, Math.round(d / DAY))
  return days === 1 ? 'tomorrow' : `in ${days} days`
}
