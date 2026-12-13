import { parsePgn, startingPosition, Node, ChildNode, PgnNodeData } from 'chessops/pgn'
import { parseSan } from 'chessops/san'
import { makeFen, INITIAL_FEN } from 'chessops/fen'
import type { Position } from 'chessops/chess'

/**
 * Games as a web page or a LaTeX document, with diagrams, in the spirit of Scid's
 * HTML and LaTeX export: the moves with their comments and variations, and a board
 * at every move marked with the diagram sign (or the final position when none is).
 */

/** Diagram signs: Scid writes 201, ChessBase 220 and 221. */
export const DIAGRAM_NAGS = [201, 220, 221]

export type Tok =
  | { t: 'move'; no: number; white: boolean; san: string; nags: number[]; showNo: boolean; depth: number }
  | { t: 'comment'; text: string; depth: number }
  | { t: 'open'; depth: number }
  | { t: 'close'; depth: number }
  | { t: 'diagram'; fen: string; caption: string }

export interface ExportGame { headers: Map<string, string>; toks: Tok[]; result: string }

const cleanComment = (c: string) => c.replace(/\[%[^\]]*\]/g, '').replace(/\s+/g, ' ').trim()
const known = (v?: string) => (v && !/^[?.\s]*$/.test(v) ? v : '')
const turn = (fen: string) => (fen.split(' ')[1] === 'b' ? 'Black to move' : 'White to move')

/** Reads PGN games and works out every position a diagram needs. Games that can't be read are left out. */
export function readGames(pgn: string): ExportGame[] {
  return parsePgn(pgn).map((g) => {
    const toks: Tok[] = []
    for (const c of g.comments ?? []) { const text = cleanComment(c); if (text) toks.push({ t: 'comment', text, depth: 0 }) }
    const start = startingPosition(g.headers)
    const result = g.headers.get('Result') ?? '*'
    if (start.isErr) return { headers: g.headers, toks, result }
    const pos = start.value
    const startFen = makeFen(pos.toSetup())
    if (startFen !== INITIAL_FEN) toks.push({ t: 'diagram', fen: startFen, caption: turn(startFen) })
    const marks = { any: false }
    const end = walk(pos, g.moves, 0, toks, marks)
    if (!marks.any && end.moved) { const fen = makeFen(end.pos.toSetup()); toks.push({ t: 'diagram', fen, caption: `Final position${result !== '*' ? `, ${result}` : ''}` }) }
    return { headers: g.headers, toks, result }
  })
}

/** Writes one line of moves, with its variations, from `pos`. Stops at a move that isn't legal. */
function walk(pos: Position, node: Node<PgnNodeData>, depth: number, toks: Tok[], marks: { any: boolean }): { pos: Position; moved: boolean } {
  let showNo = true
  let cur = node
  let moved = false
  while (cur.children.length) {
    const [main, ...alts] = cur.children
    const before = pos.clone()
    const after = play(pos, main, depth, showNo, toks)
    if (!after) break
    moved = true
    showNo = !!main.data.comments?.some((c) => cleanComment(c))
    if (depth === 0 && main.data.nags?.some((n) => DIAGRAM_NAGS.includes(n))) {
      marks.any = true
      const fen = makeFen(after.toSetup())
      toks.push({ t: 'diagram', fen, caption: `After ${moveText(before, main.data.san)}` })
      showNo = true
    }
    for (const alt of alts) {
      toks.push({ t: 'open', depth: depth + 1 })
      const holder = new Node<PgnNodeData>()
      holder.children.push(alt)
      walk(before.clone(), holder, depth + 1, toks, marks)
      toks.push({ t: 'close', depth: depth + 1 })
      showNo = true
    }
    pos = after
    cur = main
  }
  return { pos, moved }
}

function play(pos: Position, node: ChildNode<PgnNodeData>, depth: number, showNo: boolean, toks: Tok[]): Position | null {
  const d = node.data
  const move = parseSan(pos, d.san)
  if (!move) return null
  let force = showNo
  for (const c of d.startingComments ?? []) { const text = cleanComment(c); if (text) { toks.push({ t: 'comment', text, depth }); force = true } }
  const white = pos.turn === 'white'
  toks.push({ t: 'move', no: pos.fullmoves, white, san: d.san, nags: (d.nags ?? []).filter((n) => !DIAGRAM_NAGS.includes(n)), showNo: white || force, depth })
  for (const c of d.comments ?? []) { const text = cleanComment(c); if (text) toks.push({ t: 'comment', text, depth }) }
  const after = pos.clone()
  after.play(move)
  return after
}

const moveText = (pos: Position, san: string) => `${pos.fullmoves}${pos.turn === 'white' ? '.' : '...'}${san}`

const NAG_HTML: Record<number, string> = {
  1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!', 7: '□', 10: '=', 13: '∞', 14: '⩲', 15: '⩱', 16: '±', 17: '∓', 18: '+−', 19: '−+', 22: '⨀', 32: '⟳', 36: '→', 40: '↑', 132: '⇆', 138: '⊕', 146: 'N'
}
const NAG_TEX: Record<number, string> = {
  1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!', 7: '$\\Box$', 10: '=', 13: '$\\infty$', 14: '+/=', 15: '=/+', 16: '+/--', 17: '--/+', 18: '+--', 19: '--+', 146: 'N'
}

// ---------------------------------------------------------------- web page

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const GLYPH: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }

/** A board as an SVG picture, which prints sharply at any size. */
export function diagramSvg(fen: string): string {
  const rows = fen.split(' ')[0].split('/')
  const sq: string[] = []
  const pcs: string[] = []
  rows.forEach((row, r) => {
    let f = 0
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue }
      const white = ch === ch.toUpperCase()
      pcs.push(`<text x="${f * 40 + 20}" y="${r * 40 + 21}" class="${white ? 'w' : 'b'}">${GLYPH[ch.toLowerCase()] ?? '?'}&#xFE0E;</text>`)
      f++
    }
  })
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if ((r + f) % 2) sq.push(`<rect x="${f * 40}" y="${r * 40}" width="40" height="40"/>`)
  return `<svg class="board" viewBox="0 0 320 320" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(fen)}"><rect width="320" height="320" class="lt"/><g class="dk">${sq.join('')}</g><g class="pc">${pcs.join('')}</g><rect width="320" height="320" class="frame"/></svg>`
}

function headline(h: Map<string, string>) {
  const elo = (k: string) => (known(h.get(k)) && h.get(k) !== '0' ? ` (${h.get(k)})` : '')
  const meta = [h.get('Event'), h.get('Site'), h.get('Date'), known(h.get('Round')) ? `Round ${h.get('Round')}` : '', h.get('ECO'), h.get('Opening')].map((x) => known(x)).filter(Boolean)
  return { white: (known(h.get('White')) || '?') + elo('WhiteElo'), black: (known(h.get('Black')) || '?') + elo('BlackElo'), meta }
}

function movesHtml(toks: Tok[]): string {
  let out = '<p class="moves">'
  for (const k of toks) {
    if (k.t === 'diagram') out += `</p><figure>${diagramSvg(k.fen)}<figcaption>${esc(k.caption)}</figcaption></figure><p class="moves">`
    else if (k.t === 'open') out += `<span class="var d${Math.min(k.depth, 3)}">(`
    else if (k.t === 'close') out = out.replace(/ $/, '') + ')</span> '
    else if (k.t === 'comment') out += `<span class="cm">${esc(k.text)}</span> `
    else out += `<span class="mv${k.depth ? '' : ' main'}">${k.showNo ? `${k.no}${k.white ? '.' : '...'}` : ''}${esc(k.san)}${k.nags.map((n) => NAG_HTML[n] ?? '').join('')}</span> `
  }
  return (out + '</p>').replace(/<p class="moves">\s*<\/p>/g, '')
}

/** One page with every game, each with its headline, moves and diagrams. */
export function gamesPage(games: ExportGame[], title: string): string {
  const body = games.map((g) => {
    const { white, black, meta } = headline(g.headers)
    return `<article><h2><span>${esc(white)} – ${esc(black)}</span><b>${esc(g.result)}</b></h2>${meta.length ? `<div class="meta">${meta.map(esc).join(' · ')}</div>` : ''}${movesHtml(g.toks)}<p class="result">${esc(g.result)}</p></article>`
  }).join('\n')
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>
  body { font: 16px/1.6 Georgia, 'Times New Roman', serif; color: #1b1b1b; background: #fff; max-width: 760px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font: 600 26px system-ui, -apple-system, sans-serif; margin: 0 0 24px; }
  article { border-top: 1px solid #ddd; padding: 20px 0 8px; }
  h2 { font: 600 18px system-ui, -apple-system, sans-serif; margin: 0; display: flex; justify-content: space-between; gap: 16px; }
  .meta { font: 13px system-ui, -apple-system, sans-serif; color: #666; margin: 4px 0 12px; }
  .moves { margin: 0 0 8px; }
  .mv.main { font-weight: 600; }
  .var { color: #444; font-size: 0.93em; }
  .var.d2, .var.d3 { color: #666; }
  .cm { color: #2f5d62; font-style: italic; }
  .result { font-weight: 600; margin: 0; }
  figure { margin: 12px 0 16px; }
  figcaption { font: 13px system-ui, -apple-system, sans-serif; color: #666; margin-top: 4px; }
  .board { width: 280px; height: 280px; display: block; }
  .board .lt { fill: #f0d9b5; } .board .dk { fill: #b58863; } .board .frame { fill: none; stroke: #333; stroke-width: 2; }
  .board text { font: 34px 'DejaVu Sans', 'Segoe UI Symbol', 'Apple Symbols', 'Noto Sans Symbols 2', serif; text-anchor: middle; dominant-baseline: central; }
  .board .w { fill: #fff; stroke: #111; stroke-width: 1.3; paint-order: stroke; } .board .b { fill: #111; }
  footer { margin-top: 32px; font: 12px system-ui, -apple-system, sans-serif; color: #888; }
  @media print { body { max-width: none; padding: 0; font-size: 11pt; } article { break-inside: auto; } figure { break-inside: avoid; } }
</style></head><body><h1>${esc(title)}</h1>
${body}
<footer>Made with Scid Studio</footer></body></html>`
}

// ---------------------------------------------------------------- LaTeX

const TEX: Record<string, string> = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '#': '\\#', '^': '\\textasciicircum{}', '_': '\\_', '%': '\\%', '~': '\\textasciitilde{}', '½': '\\textonehalf{}' }
/** Text safe for pdfLaTeX: specials escaped, and letters it has no glyph for left out. */
export function texEsc(s: string): string {
  return s.replace(/[\\{}$&#^_%~½]/g, (c) => TEX[c]).replace(/[–—]/g, (c) => (c === '–' ? '--' : '---')).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...')
    .replace(/[^\x20-\x7e\u00a0-\u017f\n]/g, '')
}
const texResult = (r: string) => (r === '1/2-1/2' ? '\\textonehalf--\\textonehalf' : texEsc(r).replace('-', '--'))

function movesTex(toks: Tok[]): string {
  let out = ''
  for (const k of toks) {
    if (k.t === 'diagram') out += `\n\n\\begin{center}\n\\chessboard[setfen={${k.fen}}]\\\\[2pt]\n{\\small ${texEsc(k.caption)}}\n\\end{center}\n\n`
    else if (k.t === 'open') out += '{\\small ('
    else if (k.t === 'close') out = out.replace(/ $/, '') + ')} '
    else if (k.t === 'comment') out += `\\textit{${texEsc(k.text)}} `
    else {
      const m = `${k.showNo ? `${k.no}${k.white ? '.' : '...'}` : ''}${texEsc(k.san)}${k.nags.map((n) => NAG_TEX[n] ?? '').join('')}`
      out += k.depth ? `${m} ` : `\\textbf{${m}} `
    }
  }
  return out.trim()
}

/** A LaTeX document for pdfLaTeX, with diagrams drawn by the chessboard package (in TeX Live and MiKTeX). */
export function gamesTex(games: ExportGame[], title: string): string {
  const body = games.map((g) => {
    const { white, black, meta } = headline(g.headers)
    return `\\section*{${texEsc(white)} -- ${texEsc(black)} \\hfill ${texResult(g.result)}}\n` +
      (meta.length ? `{\\small ${meta.map(texEsc).join(' $\\cdot$ ')}}\\par\\medskip\n` : '') +
      `${movesTex(g.toks)} \\textbf{${texResult(g.result)}}\n`
  }).join('\n')
  return `% ${texEsc(title)}, exported by Scid Studio.
% Compile with pdflatex. Diagrams need the chessboard package, which TeX Live and MiKTeX include.
\\documentclass[a4paper,11pt]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{textcomp}
\\usepackage[margin=2cm]{geometry}
\\usepackage{chessboard}
\\setchessboard{boardfontsize=20pt,labelfontsize=7pt,showmover=false}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{4pt}
\\title{${texEsc(title)}}
\\date{}
\\begin{document}
\\maketitle

${body}
\\end{document}
`
}
