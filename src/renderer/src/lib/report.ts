import type { TreeRow } from '../api'
import type { StatsReport, Row as StatRow } from './stats'
import type { EcoLine } from './eco'

/**
 * Opening reports, in the spirit of Scid's: everything a database says about one position,
 * and printable pages for it and for a player's stats.
 */

export interface ReportGame {
  n: number
  white: string
  black: string
  welo: number
  belo: number
  result: '1-0' | '0-1' | '1/2-1/2' | '*'
  date: string
  event: string
  moves: number
  eco: string
}

const RESULT: Record<string, ReportGame['result']> = { '1-0': '1-0', '0-1': '0-1', '=-=': '1/2-1/2', '1/2-1/2': '1/2-1/2' }

/** The rows of a game list page, as the Scid core writes them. Deleted games are left out. */
export function parseListRows(text: string): ReportGame[] {
  const out: ReportGame[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const f = line.split('\t').map((x) => x.trim())
    if ((f[13] ?? '').includes('D')) continue
    out.push({ n: Number(f[0]), white: f[1] ?? '', black: f[2] ?? '', result: RESULT[f[3]] ?? '*', date: f[4] ?? '', event: f[5] ?? '', moves: Number(f[6]) || 0, welo: Number(f[7]) || 0, belo: Number(f[8]) || 0, eco: f[9] ?? '' })
  }
  return out
}

export interface PlayerRow { name: string; games: number; score: number; elo: number | null }
export interface YearRow { name: string; games: number; white: number; draws: number; black: number; score: number }

export interface OpeningReport {
  title: string
  eco: string
  /** The moves to the position, like "1.e4 c5 2.Nf3", or '' for the start. */
  line: string
  fen: string
  base: string
  baseGames: number
  games: number
  /** True when the database had more games than were read. */
  capped: boolean
  results: { white: number; draws: number; black: number; unfinished: number }
  /** White's score in percent over finished games, or null with none. */
  score: number | null
  avgElo: number | null
  /** How long decisive games and draws last, in moves. */
  length: { white: number | null; black: number | null; draws: number | null }
  years: YearRow[]
  /** The 12 moves played most often here. */
  moves: TreeRow[]
  whitePlayers: PlayerRow[]
  blackPlayers: PlayerRow[]
  /** The games between the strongest players. */
  best: ReportGame[]
  fastWhite: ReportGame[]
  fastBlack: ReportGame[]
  recent: ReportGame[]
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
const pct = (x: number, of: number) => (of ? Math.round((x / of) * 100) : 0)
const year = (d: string) => (/^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null)
const known = (s: string) => !!s && !/^[?\s-]*$/.test(s)
const decisive = (g: ReportGame) => g.result === '1-0' || g.result === '0-1'

/** The opening's name: the longest line of the ECO book that the moves start with. */
export function openingName(book: EcoLine[], sans: string[]): EcoLine | null {
  const ours = sans.join(' ')
  let best: EcoLine | null = null
  let bestLen = -1
  for (const l of book) {
    const theirs = l.moves.replace(/\d+\.(\.\.)?\s*/g, '').trim().split(/\s+/).filter(Boolean)
    if (theirs.length > sans.length || theirs.length <= bestLen) continue
    if (theirs.join(' ') === ours.split(' ').slice(0, theirs.length).join(' ')) { best = l; bestLen = theirs.length }
  }
  return best
}

/** "1.e4 c5 2.Nf3 d6" from the moves played, counting from `startPly`. */
export function moveLine(sans: string[], startPly = 0): string {
  return sans.map((s, i) => {
    const ply = startPly + i
    const no = Math.floor(ply / 2) + 1
    return ply % 2 === 0 ? `${no}.${s}` : i === 0 ? `${no}...${s}` : s
  }).join(' ')
}

function players(games: ReportGame[], side: 'white' | 'black'): PlayerRow[] {
  const by = new Map<string, { games: number; pts: number; elos: number[] }>()
  for (const g of games) {
    const name = side === 'white' ? g.white : g.black
    if (!known(name) || g.result === '*') continue
    const r = by.get(name) ?? { games: 0, pts: 0, elos: [] }
    r.games++
    r.pts += g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (side === 'white') ? 1 : 0
    const e = side === 'white' ? g.welo : g.belo
    if (e) r.elos.push(e)
    by.set(name, r)
  }
  return [...by].map(([name, r]) => ({ name, games: r.games, score: pct(r.pts, r.games), elo: r.elos.length ? Math.max(...r.elos) : null }))
    .sort((a, b) => b.games - a.games || b.score - a.score || a.name.localeCompare(b.name)).slice(0, 8)
}

function years(games: ReportGame[]): YearRow[] {
  const ys = games.map((g) => year(g.date)).filter((y): y is number => y != null)
  if (!ys.length) return []
  const lo = Math.min(...ys), hi = Math.max(...ys)
  // Up to 15 years one by one; a longer span goes by decades.
  const step = hi - lo >= 15 ? 10 : 1
  const key = (y: number) => (step === 1 ? y : Math.floor(y / 10) * 10)
  const rows = new Map<number, YearRow>()
  for (const g of games) {
    const y = year(g.date)
    if (y == null || g.result === '*') continue
    const k = key(y)
    const r = rows.get(k) ?? { name: step === 1 ? String(k) : `${k}s`, games: 0, white: 0, draws: 0, black: 0, score: 0 }
    r.games++
    if (g.result === '1-0') r.white++
    else if (g.result === '0-1') r.black++
    else r.draws++
    rows.set(k, r)
  }
  return [...rows].sort((a, b) => a[0] - b[0]).map(([, r]) => ({ ...r, score: pct(r.white + r.draws / 2, r.games) }))
}

export function buildOpeningReport(o: { title: string; eco: string; line: string; fen: string; base: string; baseGames: number; games: ReportGame[]; tree: TreeRow[]; capped?: boolean }): OpeningReport {
  const g = o.games
  const results = { white: 0, draws: 0, black: 0, unfinished: 0 }
  for (const x of g) {
    if (x.result === '1-0') results.white++
    else if (x.result === '0-1') results.black++
    else if (x.result === '1/2-1/2') results.draws++
    else results.unfinished++
  }
  const done = results.white + results.draws + results.black
  // The code most of the games carry, when the ECO book gave none.
  const codes = new Map<string, number>()
  for (const x of g) if (known(x.eco)) codes.set(x.eco, (codes.get(x.eco) ?? 0) + 1)
  const eco = o.eco || [...codes].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const rated = g.filter((x) => x.welo && x.belo)
  const fast = (r: ReportGame['result']) => g.filter((x) => x.result === r && x.moves > 0).sort((a, b) => a.moves - b.moves || b.welo + b.belo - a.welo - a.belo).slice(0, 3)
  return {
    title: o.title, eco, line: o.line, fen: o.fen, base: o.base, baseGames: o.baseGames, games: g.length, capped: !!o.capped,
    results,
    score: done ? pct(results.white + results.draws / 2, done) : null,
    avgElo: avg(g.flatMap((x) => [x.welo, x.belo]).filter((e) => e > 0)),
    length: {
      white: avg(g.filter((x) => x.result === '1-0' && x.moves).map((x) => x.moves)),
      black: avg(g.filter((x) => x.result === '0-1' && x.moves).map((x) => x.moves)),
      draws: avg(g.filter((x) => x.result === '1/2-1/2' && x.moves).map((x) => x.moves))
    },
    years: years(g),
    moves: o.tree.filter((m) => m.san && m.san !== '[end]').slice(0, 12),
    whitePlayers: players(g, 'white'),
    blackPlayers: players(g, 'black'),
    best: [...rated].filter((x) => x.result !== '*').sort((a, b) => b.welo + b.belo - a.welo - a.belo || b.date.localeCompare(a.date)).slice(0, 5),
    fastWhite: fast('1-0'),
    fastBlack: fast('0-1'),
    recent: g.filter((x) => year(x.date) != null && x.result !== '*').sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n).slice(0, 5)
  }
}

/** A share in percent: whole numbers, with one decimal under 10. */
export const sharePct = (x: number) => `${x >= 10 || x === 0 ? Math.round(x) : x.toFixed(1)}%`
export const count = (n: number) => n.toLocaleString('en-US')

export const resultText = (r: ReportGame['result']) => (r === '1/2-1/2' ? '½–½' : r === '*' ? '*' : r.replace('-', '–'))
export const gameLine = (g: ReportGame) => `${g.white}${g.welo ? ` (${g.welo})` : ''} – ${g.black}${g.belo ? ` (${g.belo})` : ''}`
export const decisiveShare = (r: OpeningReport) => { const d = r.results.white + r.results.black; const all = d + r.results.draws; return all ? pct(d, all) : null }
export { decisive }

// ---------- printable pages ----------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const GLYPH: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙', k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }

/** The position as a small table of squares, White at the bottom. */
export function boardHtml(fen: string): string {
  const rows = fen.split(' ')[0].split('/')
  const cells = rows.map((row, r) => {
    const sq = row.replace(/\d/g, (d) => '.'.repeat(Number(d))).split('')
    return '<tr>' + sq.map((p, f) => `<td class="${(r + f) % 2 ? 'dk' : 'lt'}">${GLYPH[p] ?? ''}</td>`).join('') + '</tr>'
  })
  return `<table class="board" aria-label="Position">${cells.join('')}</table>`
}

const CSS = `
body { font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1d1d1f; margin: 32px auto; max-width: 820px; padding: 0 24px; }
h1 { font-size: 22px; font-weight: 600; margin: 0 0 4px; }
h2 { font-size: 15px; font-weight: 600; margin: 22px 0 6px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
.sub { color: #666; margin: 0 0 14px; }
.top { display: flex; gap: 24px; align-items: flex-start; }
.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; flex: 1; }
.card { border: 1px solid #ddd; border-radius: 6px; padding: 6px 10px; }
.card b { display: block; font-size: 18px; font-weight: 600; }
.card span { color: #666; font-size: 12px; }
table.t { border-collapse: collapse; width: 100%; }
table.t th { text-align: left; font-weight: 600; color: #555; border-bottom: 1px solid #ccc; padding: 3px 6px; }
table.t td { padding: 3px 6px; border-bottom: 1px solid #eee; }
table.t .r { text-align: right; }
.bar { display: flex; height: 9px; width: 140px; border-radius: 2px; overflow: hidden; background: #eee; }
.bar i { display: block; height: 100%; }
.bar .w { background: #f2f2f2; border: 1px solid #bbb; box-sizing: border-box; } .bar .d { background: #9a9a9a; } .bar .l { background: #333; }
table.board { border-collapse: collapse; border: 1px solid #555; }
table.board td { width: 26px; height: 26px; text-align: center; font-size: 21px; line-height: 26px; padding: 0; }
table.board .lt { background: #f0d9b5; } table.board .dk { background: #b58863; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
.dim { color: #777; } .small { font-size: 12px; }
footer { margin-top: 28px; color: #999; font-size: 11px; }
@media print { body { margin: 0 auto; } h2 { break-after: avoid; } tr { break-inside: avoid; } }
`

const page = (title: string, body: string) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head>
<body>${body}<footer>Made with Scid Studio</footer></body></html>
`

const bar = (w: number, d: number, l: number) => {
  const all = w + d + l || 1
  return `<div class="bar"><i class="w" style="width:${(w / all) * 100}%"></i><i class="d" style="width:${(d / all) * 100}%"></i><i class="l" style="width:${(l / all) * 100}%"></i></div>`
}
const card = (label: string, value: string, hint = '') => `<div class="card"><span>${esc(label)}</span><b>${esc(value)}</b>${hint ? `<span>${esc(hint)}</span>` : ''}</div>`
const table = (head: string[], rows: string[][], right: number[] = []) =>
  `<table class="t"><thead><tr>${head.map((h, i) => `<th${right.includes(i) ? ' class="r"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${right.includes(i) ? ' class="r"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
const gamesTable = (gs: ReportGame[]) => table(['Game', 'Result', 'Moves', 'Event', 'Date'], gs.map((g) => [esc(gameLine(g)), resultText(g.result), String(g.moves || ''), esc(known(g.event) ? g.event : ''), esc(g.date.replace(/\.\?\?/g, ''))]), [2])

export function openingReportHtml(r: OpeningReport): string {
  const head = `<h1>${esc(r.title)}</h1><p class="sub">${esc([r.eco, r.line || 'Start position'].filter(Boolean).join(' · '))}<br>${count(r.games)} game${r.games === 1 ? '' : 's'} in ${esc(r.base)}${r.capped ? ' (the first ones read)' : ''}, out of ${count(r.baseGames)}</p>`
  const d = decisiveShare(r)
  const cards = [
    card('White scores', r.score == null ? '–' : `${r.score}%`, `${r.results.white} won, ${r.results.draws} drawn, ${r.results.black} lost`),
    card('Decisive', d == null ? '–' : `${d}%`, r.results.unfinished ? `${r.results.unfinished} unfinished` : ''),
    card('Average rating', r.avgElo == null ? '–' : String(r.avgElo)),
    card('White wins in', r.length.white == null ? '–' : `${r.length.white} moves`),
    card('Black wins in', r.length.black == null ? '–' : `${r.length.black} moves`),
    card('Draws last', r.length.draws == null ? '–' : `${r.length.draws} moves`)
  ].join('')
  const parts = [head, `<div class="top">${boardHtml(r.fen)}<div class="cards">${cards}</div></div>`]
  if (r.moves.length) {
    parts.push('<h2>Moves played here</h2>', table(['Move', 'Games', 'Share', 'White / Draw / Black', 'Score', 'Avg rating', 'Perf.', 'Year'],
      r.moves.map((m) => {
        const w = Math.max(0, m.score - m.draws / 2)
        return [`<b>${esc(m.san)}</b>`, count(m.total), sharePct(m.pct), bar(w, m.draws, Math.max(0, 100 - w - m.draws)), `${Math.round(m.score)}%`, m.elo ? String(m.elo) : '', m.perf ? String(m.perf) : '', m.year ? String(m.year) : '']
      }), [1, 2, 4, 5, 6, 7]))
  }
  if (r.years.length > 1) parts.push('<h2>Over the years</h2>', table(['Period', 'Games', 'White / Draw / Black', 'White scores'], r.years.map((y) => [y.name, String(y.games), bar(y.white, y.draws, y.black), `${y.score}%`]), [1, 3]))
  const pl = (rows: PlayerRow[]) => table(['Player', 'Games', 'Score', 'Rating'], rows.map((p) => [esc(p.name), String(p.games), `${p.score}%`, p.elo ? String(p.elo) : '']), [1, 2, 3])
  if (r.whitePlayers.length || r.blackPlayers.length) parts.push(`<div class="two"><div><h2>Who plays it as White</h2>${pl(r.whitePlayers)}</div><div><h2>Who plays it as Black</h2>${pl(r.blackPlayers)}</div></div>`)
  if (r.best.length) parts.push('<h2>Games between the strongest players</h2>', gamesTable(r.best))
  if (r.fastWhite.length || r.fastBlack.length) parts.push('<h2>Quickest wins</h2>', gamesTable([...r.fastWhite, ...r.fastBlack]))
  if (r.recent.length) parts.push('<h2>Most recent games</h2>', gamesTable(r.recent))
  return page(`${r.title}: opening report`, parts.join('\n'))
}

export function playerReportHtml(r: StatsReport, source: string): string {
  const [w, b] = r.byColor
  const last = r.rating[r.rating.length - 1]
  const cards = [
    card('Games', String(r.total.games)),
    card('Score', `${r.total.score}%`, `${r.total.wins} won, ${r.total.draws} drawn, ${r.total.losses} lost`),
    card('Performance', r.performance != null ? String(r.performance) : '–', r.avgOppElo != null ? `Opponents average ${r.avgOppElo}` : ''),
    card('As White', w.games ? `${w.score}%` : '–', `${w.games} games`),
    card('As Black', b.games ? `${b.score}%` : '–', `${b.games} games`),
    card('Rating now', last ? String(last.elo) : '–', r.peak ? `Peak ${r.peak.elo}` : '')
  ].join('')
  const rows = (xs: StatRow[], first: string, extra?: (x: StatRow) => string) => table([first, ...(extra ? ['Side'] : []), 'Games', 'Won / Drawn / Lost', 'Score'],
    xs.map((x) => [esc(x.name), ...(extra ? [extra(x)] : []), String(x.games), bar(x.wins, x.draws, x.losses), `${x.score}%`]), extra ? [2, 4] : [1, 3])
  const parts = [`<h1>${esc(r.player)}</h1><p class="sub">Player report · ${r.total.games} games from ${esc(source)}</p>`, `<div class="cards">${cards}</div>`]
  if (r.notes.length) parts.push('<h2>What stands out</h2>', `<ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`)
  if (r.form.length) parts.push('<h2>Recent form</h2>', `<p>${r.form.join(' ')} <span class="dim small">(newest first)</span></p>`)
  if (r.openings.length) parts.push('<h2>By opening</h2>', rows(r.openings.slice(0, 16), 'Opening', (x) => ((x as StatRow & { color?: string }).color === 'white' ? 'White' : 'Black')))
  if (r.bands.some((x) => x.games)) parts.push('<h2>By opponent rating</h2>', rows(r.bands.filter((x) => x.games), 'Opponent'))
  if (r.years.length > 1) parts.push('<h2>By year</h2>', rows(r.years, 'Year'))
  if (r.opponents.length) parts.push('<h2>Most played opponents</h2>', rows(r.opponents, 'Opponent'))
  if (r.bestWins.length) parts.push('<h2>Best wins</h2>', table(['Opponent', 'Rating', 'Side', 'Opening', 'Moves', 'Date'], r.bestWins.map((g) => [esc(g.opponent), String(g.oppElo ?? ''), g.color === 'white' ? 'White' : 'Black', esc(g.opening), String(g.moves), esc(g.date)]), [1, 4]))
  return page(`${r.player}: player report`, parts.join('\n'))
}
