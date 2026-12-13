import { GameModel, MoveNode, positionFromFen } from './game'
import { mainline, winPct, judge, uciToSan, Judgement } from './review'
import { parseAnnot, makeComment, withEval, withText, WhiteEval } from './annot'

/**
 * Engine annotation of a game, written the way Lichess and ChessBase write it:
 *
 * - every main-line move gets its score as an [%eval] tag, from White's side;
 * - a move that throws away winning chances gets ?! (inaccuracy), ? (mistake) or ?? (blunder),
 *   judged by the drop in winning chance with Lichess's thresholds (5, 10 and 15 points);
 * - mate swings are judged as Lichess does: "Checkmate is now unavoidable" and
 *   "Lost forced checkmate sequence";
 * - the comment names the better move ("Mistake. Nf3 was best.") and the engine's line is
 *   added as a variation, ending with its score and depth;
 * - the header gets each side's average centipawn loss (WhiteACPL, BlackACPL), the
 *   opening (ECO, Opening) and the engine (Annotator).
 */

export type AnnotateSide = 'both' | 'white' | 'black'

/** The engine's view of one position, from the side to move, as UCI gives it. */
export interface PositionEval {
  scoreCp?: number
  mate?: number
  best?: string
  pv?: string[]
  depth?: number
  /** The game is over here (checkmate, stalemate or no mating material), so there is no search. */
  terminal?: boolean
}

export interface AnnotateOptions {
  side: AnnotateSide
  /** Engine name for the Annotator tag. */
  engine: string
  /** Moves up to and including this ply are still in the opening book: they get scores but no judgement. */
  bookPly?: number
  /** The opening found in the ECO book, for the ECO and Opening tags. */
  opening?: { eco: string; name: string } | null
  /** Longest engine line to add, in plies, unless the line ends the game. */
  pvPlies?: number
}

export interface MoveNote {
  ply: number
  moveNo: string
  san: string
  white: boolean
  judgement: Judgement
  comment: string
}

export interface SideSummary { moves: number; acpl: number; inaccuracy: number; mistake: number; blunder: number }
export interface AnnotateSummary { white: SideSummary | null; black: SideSummary | null; notes: MoveNote[] }

export const NAG_FOR: Record<Judgement, number> = { inaccuracy: 6, mistake: 2, blunder: 4 }
const WORD: Record<Judgement, string> = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }
const MATE = 10000
const CAP = 1000

const whiteToMove = (fen: string) => fen.split(' ')[1] === 'w'

/** A score as one number from the side to move: mate in n is worth a little less than 10,000. */
export function numeric(e: PositionEval): number {
  if (e.mate != null) return e.mate > 0 ? MATE - e.mate : -MATE - e.mate
  return e.scoreCp ?? 0
}

/** The score from White's side, for an [%eval] tag. */
export function toWhite(e: PositionEval, fen: string): WhiteEval {
  const sign = whiteToMove(fen) ? 1 : -1
  return e.mate != null ? { mate: e.mate * sign } : { cp: (e.scoreCp ?? 0) * sign }
}

/** "+0.35/18", "#-3/22": how ChessBase ends an engine line. */
export function lineScore(e: PositionEval, fen: string): string {
  const w = toWhite(e, fen)
  const score = w.mate != null ? `#${w.mate}` : `${(w.cp ?? 0) >= 0 ? '+' : ''}${((w.cp ?? 0) / 100).toFixed(2)}`
  return e.depth ? `${score}/${e.depth}` : score
}

/**
 * Judges one move from the mover's side. `before` is the engine's view of the position the
 * move was played in, `after` its view of the position after it (from the opponent's side).
 */
export function judgeMove(before: PositionEval, after: PositionEval): { judgement: Judgement | null; mateText: string } {
  const b = numeric(before)
  const a = -numeric(after)
  const mateBefore = before.mate != null && before.mate > 0
  const matedAfter = after.mate != null && after.mate > 0 // the opponent now mates
  if (matedAfter && !(before.mate != null && before.mate < 0)) {
    const j: Judgement = b < -999 ? 'inaccuracy' : b < -700 ? 'mistake' : 'blunder'
    return { judgement: j, mateText: 'Checkmate is now unavoidable.' }
  }
  if (mateBefore && after.mate == null) {
    const j: Judgement = a > 999 ? 'inaccuracy' : a > 700 ? 'mistake' : 'blunder'
    return { judgement: j, mateText: 'Lost forced checkmate sequence.' }
  }
  if (mateBefore && after.mate != null && after.mate <= 0) return { judgement: null, mateText: '' } // still mating, just slower
  const clamp = (x: number) => Math.max(-CAP, Math.min(CAP, x))
  return { judgement: judge(Math.max(0, winPct(clamp(b)) - winPct(clamp(a)))), mateText: '' }
}

/** Centipawns the mover gave away, each score capped at ±1000 as Lichess does. */
export function cpLoss(before: PositionEval, after: PositionEval): number {
  const clamp = (x: number) => Math.max(-CAP, Math.min(CAP, x))
  return Math.max(0, clamp(numeric(before)) - clamp(-numeric(after)))
}

/**
 * Takes out comments, symbols and side lines, as annotation starts from the bare game.
 * Clock times ([%clk]) and other tags this app doesn't edit are kept.
 */
export function cleanGame(model: GameModel) {
  const keep = (c: string) => (c ? makeComment({ text: '', shapes: [], others: parseAnnot(c).others }) : '')
  model.gameComment = keep(model.gameComment)
  for (const n of mainline(model)) {
    n.comment = keep(n.comment)
    n.startComment = ''
    n.nags = []
    for (const side of n.children.slice(1)) model.deleteFrom(side)
  }
}

/** The ply of the last main-line position that the ECO book knows, and its opening. */
export function bookExit(nodes: MoveNode[], found: ({ eco: string; name: string } | null)[]): { ply: number; opening: { eco: string; name: string } | null } {
  for (let i = Math.min(nodes.length, found.length) - 1; i >= 0; i--) {
    const f = found[i]
    if (f) return { ply: nodes[i].ply, opening: f }
  }
  return { ply: nodes[0]?.ply ?? 0, opening: null }
}

/** What ends an engine line: the game result, or the line's score and depth. */
export function endText(node: MoveNode, e: PositionEval, fromFen: string): string {
  const pos = positionFromFen(node.fen)
  if (pos.isCheckmate()) return ''
  if (pos.isStalemate()) return 'Stalemate'
  if (pos.isInsufficientMaterial()) return 'Insufficient material'
  return lineScore(e, fromFen)
}

/**
 * Adds the engine's line after `from` as a variation, ending with its score and depth.
 * The line is cut to `maxPlies` unless it ends the game. Gives the first move added, or null.
 */
function addLine(model: GameModel, from: MoveNode, e: PositionEval, played: string, maxPlies: number): MoveNode | null {
  const pv = e.pv?.length ? e.pv : e.best ? [e.best] : []
  if (!pv.length || pv[0] === played) return null
  const line: MoveNode[] = []
  let node = from
  for (const uci of pv) {
    const next = model.playUci(node, uci)
    if (!next) break
    line.push(next)
    node = next
  }
  if (!line.length) return null
  let last = node
  if (!positionFromFen(node.fen).isEnd() && line.length > maxPlies) {
    model.deleteFrom(line[maxPlies])
    last = line[maxPlies - 1]
  }
  const text = endText(last, e, from.fen)
  if (text) last.comment = withText(last.comment, text)
  return line[0]
}

/**
 * Writes the annotation into the game. `evals[i]` is the engine's view of main-line position
 * i (0 is the starting position). Returns each side's average centipawn loss and the moves
 * that got a ?!, ? or ??.
 */
export function annotateModel(model: GameModel, evals: PositionEval[], o: AnnotateOptions): AnnotateSummary {
  const nodes = mainline(model)
  const maxPlies = o.pvPlies ?? 10
  const sides: Record<'white' | 'black', { loss: number[]; counts: Record<Judgement, number> }> = {
    white: { loss: [], counts: { inaccuracy: 0, mistake: 0, blunder: 0 } },
    black: { loss: [], counts: { inaccuracy: 0, mistake: 0, blunder: 0 } }
  }
  const notes: MoveNote[] = []
  for (let i = 1; i < nodes.length; i++) {
    const node = nodes[i], before = nodes[i - 1]
    const e = evals[i], eb = evals[i - 1]
    if (e && !e.terminal) node.comment = withEval(node.comment, toWhite(e, node.fen))
    if (!e || !eb) continue
    const mover: 'white' | 'black' = whiteToMove(before.fen) ? 'white' : 'black'
    if (o.side !== 'both' && o.side !== mover) continue
    if (o.bookPly != null && node.ply <= o.bookPly) continue
    const playedBest = !!eb.best && eb.best === node.uci
    sides[mover].loss.push(playedBest ? 0 : cpLoss(eb, e))
    if (playedBest || eb.terminal) continue
    const { judgement, mateText } = judgeMove(eb, e)
    if (!judgement) continue
    sides[mover].counts[judgement]++
    const bestUci = eb.pv?.[0] ?? eb.best ?? ''
    const bestSan = bestUci ? uciToSan(before.fen, bestUci) : ''
    const words = `${mateText || WORD[judgement] + '.'}${bestSan ? ` ${bestSan} was best.` : ''}`
    const own = parseAnnot(node.comment).text
    node.comment = withText(node.comment, own ? `${words} ${own}` : words)
    node.nags = [NAG_FOR[judgement], ...node.nags.filter((n) => n > 6)]
    addLine(model, before, eb, node.uci, maxPlies)
    notes.push({ ply: node.ply, moveNo: `${Math.ceil(node.ply / 2)}${node.ply % 2 ? '.' : '...'}`, san: node.san, white: mover === 'white', judgement, comment: words })
  }
  const summary = (s: (typeof sides)['white']): SideSummary => ({
    moves: s.loss.length,
    acpl: s.loss.length ? s.loss.reduce((x, y) => x + y, 0) / s.loss.length : 0,
    ...s.counts
  })
  const white = o.side === 'black' ? null : summary(sides.white)
  const black = o.side === 'white' ? null : summary(sides.black)
  if (white) model.headers.set('WhiteACPL', String(Math.round(white.acpl)))
  if (black) model.headers.set('BlackACPL', String(Math.round(black.acpl)))
  if (o.opening) {
    model.headers.set('ECO', o.opening.eco.slice(0, 3))
    if (o.opening.name) model.headers.set('Opening', o.opening.name)
  }
  if (o.engine) model.headers.set('Annotator', o.engine)
  return { white, black, notes }
}
