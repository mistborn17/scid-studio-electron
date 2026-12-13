/**
 * Games as a printable page, which Electron turns into a PDF: each game's players, event
 * and result, then its moves with comments, two columns to a page.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface PdfGame { headers: Map<string, string>; moves: string }

export function splitGame(pgn: string): PdfGame {
  const headers = new Map<string, string>()
  const re = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm
  let m: RegExpExecArray | null
  let last = 0
  while ((m = re.exec(pgn))) { headers.set(m[1], m[2].replace(/\\(.)/g, '$1')); last = re.lastIndex }
  const moves = pgn.slice(last)
    .replace(/\[%[^\]]*\]/g, '')     // arrows, clocks and scores mean nothing on paper
    .replace(/\{\s*\}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return { headers, moves }
}

const known = (v?: string) => (v && !/^\?*$/.test(v) && !/^[?.]+$/.test(v) ? v : '')

export function gamesHtml(pgns: string[], title: string): string {
  const games = pgns.map((p) => {
    const { headers: h, moves } = splitGame(p)
    const elo = (k: string) => (known(h.get(k)) && h.get(k) !== '0' ? ` (${esc(h.get(k)!)})` : '')
    const meta = [h.get('Event'), h.get('Site'), h.get('Date'), h.get('Round') && known(h.get('Round')) ? `Round ${h.get('Round')}` : '', h.get('ECO')]
      .map(known).filter(Boolean).map(esc).join(' · ')
    const body = esc(moves).replace(/\{([^}]*)\}/g, '<i>$1</i>')
    return `<section><h2>${esc(known(h.get('White')) || '?')}${elo('WhiteElo')} – ${esc(known(h.get('Black')) || '?')}${elo('BlackElo')} <b>${esc(h.get('Result') ?? '*')}</b></h2>` +
      (meta ? `<div class="meta">${meta}</div>` : '') + `<p>${body}</p></section>`
  })
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { margin: 16mm 14mm; }
    body { font: 10pt/1.45 Georgia, 'Times New Roman', serif; color: #111; columns: 2; column-gap: 9mm; }
    h1 { column-span: all; font: 600 15pt system-ui, sans-serif; margin: 0 0 4mm; }
    section { break-inside: avoid-column; margin: 0 0 5mm; }
    h2 { font: 600 10.5pt system-ui, sans-serif; margin: 0; }
    h2 b { float: right; }
    .meta { font: 8.5pt system-ui, sans-serif; color: #555; margin: 1mm 0 1.5mm; }
    p { margin: 0; text-align: justify; }
    i { color: #355; }
  </style></head><body><h1>${esc(title)}</h1>${games.join('\n')}</body></html>`
}
