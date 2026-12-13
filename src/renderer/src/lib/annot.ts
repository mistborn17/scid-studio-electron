import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import type { MoveNode } from './game'

/**
 * Annotations kept inside PGN comments, in the form Lichess and ChessBase read and write:
 * [%cal Ge2e4,Rd7d5] for arrows, [%csl Gd4] for coloured squares and [%eval 0.35] or
 * [%eval #-3] for an engine score from White's side. Other tags such as [%clk] are kept
 * as they are, so editing a comment never loses them.
 */

const COLOR_TO_BRUSH: Record<string, string> = { G: 'green', R: 'red', Y: 'yellow', B: 'blue' }
const BRUSH_TO_COLOR: Record<string, string> = { green: 'G', red: 'R', yellow: 'Y', blue: 'B' }
const TAG = /\[%(\w+)\s*([^\]]*)\]/g

/** A score from White's side: centipawns, or mate in N (negative when Black mates). */
export interface WhiteEval { cp?: number; mate?: number }

export interface Annot {
  /** The comment's words, without any [%…] tags. */
  text: string
  shapes: DrawShape[]
  eval?: WhiteEval
  /** Tags this app doesn't edit, such as [%clk 0:03:00], kept word for word. */
  others: string[]
}

export function parseAnnot(comment: string): Annot {
  const out: Annot = { text: '', shapes: [], others: [] }
  const text = comment.replace(TAG, (raw, name: string, body: string) => {
    const kind = name.toLowerCase()
    if (kind === 'cal' || kind === 'csl') {
      for (const part of body.split(/[,\s]+/)) {
        const m = /^([GRYB])([a-h][1-8])([a-h][1-8])?$/.exec(part)
        if (!m) continue
        if (kind === 'cal' && m[3]) out.shapes.push({ orig: m[2] as Key, dest: m[3] as Key, brush: COLOR_TO_BRUSH[m[1]] })
        if (kind === 'csl' && !m[3]) out.shapes.push({ orig: m[2] as Key, brush: COLOR_TO_BRUSH[m[1]] })
      }
    } else if (kind === 'eval') {
      const ev = parseEval(body)
      if (ev) out.eval = ev
      else out.others.push(raw)
    } else out.others.push(raw)
    return ' '
  })
  out.text = text.replace(/\s+/g, ' ').trim()
  return out
}

function parseEval(body: string): WhiteEval | null {
  const s = body.trim().split(/[\s,]/)[0]
  const mate = /^#(-?\d+)$/.exec(s)
  if (mate) return { mate: +mate[1] }
  if (/^[-+]?\d+(\.\d+)?$/.test(s)) return { cp: Math.round(parseFloat(s) * 100) }
  return null
}

export function evalTag(ev: WhiteEval): string {
  return ev.mate != null ? `[%eval #${ev.mate}]` : `[%eval ${((ev.cp ?? 0) / 100).toFixed(2)}]`
}

export function makeComment(a: Annot): string {
  const parts: string[] = []
  if (a.text) parts.push(a.text)
  parts.push(...a.others)
  if (a.eval) parts.push(evalTag(a.eval))
  const squares = a.shapes.filter((s) => !s.dest && BRUSH_TO_COLOR[s.brush ?? ''])
  const arrows = a.shapes.filter((s) => s.dest && BRUSH_TO_COLOR[s.brush ?? ''])
  if (squares.length) parts.push(`[%csl ${squares.map((s) => BRUSH_TO_COLOR[s.brush!] + s.orig).join(',')}]`)
  if (arrows.length) parts.push(`[%cal ${arrows.map((s) => BRUSH_TO_COLOR[s.brush!] + s.orig + s.dest).join(',')}]`)
  return parts.join(' ')
}

/** The words a reader sees, with the tags hidden. */
export function visibleText(comment: string): string {
  return comment ? parseAnnot(comment).text : ''
}

export function withText(comment: string, text: string): string {
  return makeComment({ ...parseAnnot(comment), text: text.replace(/\s+/g, ' ').trim() })
}

export function withShapes(comment: string, shapes: DrawShape[]): string {
  return makeComment({ ...parseAnnot(comment), shapes: shapes.map((s) => ({ orig: s.orig, dest: s.dest, brush: s.brush })) })
}

export function withEval(comment: string, ev: WhiteEval): string {
  return makeComment({ ...parseAnnot(comment), eval: ev })
}

/** Lichess's winning chances, from -1 (Black wins) to 1 (White wins). */
export function winChance(ev: WhiteEval): number {
  if (ev.mate != null) return ev.mate > 0 ? 1 : ev.mate < 0 ? -1 : 0
  const cp = Math.max(-1000, Math.min(1000, ev.cp ?? 0))
  return 2 / (1 + Math.exp(-0.00368208 * cp)) - 1
}

export function evalText(ev: WhiteEval): string {
  if (ev.mate != null) return `#${ev.mate}`
  const p = (ev.cp ?? 0) / 100
  return (p > 0 ? '+' : '') + p.toFixed(1)
}

/** The score after a move: its [%eval], or the result when the move ends the game. */
export function nodeEval(n: MoveNode): WhiteEval | undefined {
  if (n.comment) { const ev = parseAnnot(n.comment).eval; if (ev) return ev }
  return undefined
}
