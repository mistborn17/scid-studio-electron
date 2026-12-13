import { parsePgn } from 'chessops/pgn'

/**
 * Player stats: rating over time, results by colour, opening, opponent strength and year,
 * and form over the latest games. Only the PGN headers and the move count are read, so a
 * thousand games take well under a second.
 */

export type Color = 'white' | 'black'

export interface StatGame {
  color: Color
  opponent: string
  /** 1 for a win, 0.5 for a draw, 0 for a loss. Games with no result are left out. */
  score: number
  elo: number | null
  oppElo: number | null
  /** yyyy.mm.dd, as complete as the game has it, or '' when unknown. */
  date: string
  opening: string
  moves: number
  speed: string
  pgn: string
}

export interface Tally { games: number; wins: number; draws: number; losses: number; score: number }
export interface Row extends Tally { name: string }
export interface RatingPoint { date: string; elo: number; index: number }

export interface StatsReport {
  player: string
  games: StatGame[]
  skipped: number
  total: Tally
  byColor: (Tally & { color: Color })[]
  openings: (Row & { color: Color })[]
  bands: Row[]
  years: Row[]
  opponents: Row[]
  rating: RatingPoint[]
  /** The speed the rating chart follows, such as blitz, or '' when the games don't say. */
  ratingSpeed: string
  peak: RatingPoint | null
  performance: number | null
  avgOppElo: number | null
  /** Newest first: 'W', 'D' or 'L'. */
  form: string[]
  streak: { kind: 'W' | 'D' | 'L'; length: number } | null
  longestWins: number
  avgMoves: { wins: number; losses: number }
  bestWins: StatGame[]
  notes: string[]
}

const norm = (s: string) => s.trim().toLowerCase()
const header = (h: Map<string, string>, k: string) => { const v = (h.get(k) ?? '').trim(); return /^\?*$/.test(v) || v === '-' ? '' : v }
const num = (s: string) => { const n = parseInt(s, 10); return n > 0 ? n : null }

function speedOf(h: Map<string, string>): string {
  const ev = header(h, 'Event').toLowerCase()
  for (const s of ['ultrabullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']) if (ev.includes(s)) return s
  const tc = /^(\d+)(?:\+(\d+))?$/.exec(header(h, 'TimeControl'))
  if (!tc) return ''
  const t = +tc[1] + 40 * +(tc[2] ?? 0)
  return t < 30 ? 'ultrabullet' : t < 180 ? 'bullet' : t < 480 ? 'blitz' : t < 1500 ? 'rapid' : 'classical'
}

/** Which side the player had: an exact name, then "Surname, First" matching "Surname". */
export function sideOf(white: string, black: string, player: string): Color | null {
  const p = norm(player)
  if (!p) return null
  if (norm(white) === p) return 'white'
  if (norm(black) === p) return 'black'
  const loose = (n: string) => { const x = norm(n); return x.startsWith(p + ',') || x.startsWith(p + ' ') || x.split(',')[0] === p }
  if (loose(white)) return 'white'
  if (loose(black)) return 'black'
  return null
}

export function parseStatGame(pgn: string, player: string): StatGame | null {
  const g = parsePgn(pgn)[0]
  if (!g) return null
  const h = g.headers
  const variant = header(h, 'Variant')
  if (variant && !/^(standard|chess)$/i.test(variant)) return null
  const color = sideOf(header(h, 'White'), header(h, 'Black'), player)
  if (!color) return null
  const result = header(h, 'Result')
  const score = result === '1-0' ? (color === 'white' ? 1 : 0) : result === '0-1' ? (color === 'black' ? 1 : 0) : result === '1/2-1/2' ? 0.5 : null
  if (score == null) return null
  const sans: string[] = []
  let plies = 0
  for (const node of g.moves.mainline()) { if (sans.length < 4) sans.push(node.san); plies++ }
  const opening = header(h, 'Opening').split(':')[0].trim() || header(h, 'ECO') || firstMoves(sans)
  const me = color === 'white' ? 'White' : 'Black', them = color === 'white' ? 'Black' : 'White'
  return {
    color,
    opponent: header(h, them),
    score,
    elo: num(header(h, `${me}Elo`)),
    oppElo: num(header(h, `${them}Elo`)),
    date: (header(h, 'UTCDate') || header(h, 'Date')).replace(/\.\?+/g, '').replace(/\.+$/, ''),
    opening,
    moves: Math.ceil(plies / 2),
    speed: speedOf(h),
    pgn
  }
}

function firstMoves(sans: string[]): string {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(' ') || 'No moves'
}

const pct = (x: number, n: number) => (n ? Math.round((x / n) * 100) : 0)
const blank = (): Tally => ({ games: 0, wins: 0, draws: 0, losses: 0, score: 0 })

function add(t: Tally, s: number) {
  t.games++
  if (s === 1) t.wins++
  else if (s === 0) t.losses++
  else t.draws++
  t.score = pct(t.wins + t.draws / 2, t.games)
}

function rows(games: StatGame[], key: (g: StatGame) => string | null): Row[] {
  const m = new Map<string, Row>()
  for (const g of games) {
    const k = key(g)
    if (!k) continue
    let r = m.get(k)
    if (!r) m.set(k, (r = { name: k, ...blank() }))
    add(r, g.score)
  }
  return [...m.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
}

export const BANDS: [string, number, number][] = [
  ['200 or more below you', -Infinity, -200],
  ['50 to 200 below you', -200, -50],
  ['Within 50 of you', -50, 50],
  ['50 to 200 above you', 50, 200],
  ['200 or more above you', 200, Infinity]
]

/** A rating from a score against opponents of a given average, as the FIDE table gives it, to within a few points. */
export function performance(avgOpp: number, score: number): number {
  const p = Math.min(0.99, Math.max(0.01, score))
  return Math.round(avgOpp + 400 * Math.log10(p / (1 - p)))
}

const letter = (s: number) => (s === 1 ? 'W' : s === 0 ? 'L' : 'D')

export function buildStats(player: string, pgns: string[]): StatsReport {
  const games: StatGame[] = []
  let skipped = 0
  for (const p of pgns) {
    const g = parseStatGame(p, player)
    if (g) games.push(g); else skipped++
  }
  // Newest first. Games without a date keep the order they came in, which is newest first too.
  const order = games.map((g, i) => ({ g, i }))
  order.sort((a, b) => (a.g.date && b.g.date && a.g.date !== b.g.date ? b.g.date.localeCompare(a.g.date) : a.i - b.i))
  const sorted = order.map((x) => x.g)

  const total = blank()
  const byColor = (['white', 'black'] as Color[]).map((color) => ({ color, ...blank() }))
  for (const g of sorted) { add(total, g.score); add(byColor[g.color === 'white' ? 0 : 1], g.score) }

  const openings = (['white', 'black'] as Color[]).flatMap((color) =>
    rows(sorted.filter((g) => g.color === color), (g) => g.opening).map((r) => ({ ...r, color })))
    .sort((a, b) => b.games - a.games)

  const bands = BANDS.map(([name]) => ({ name, ...blank() }))
  for (const g of sorted) {
    if (g.elo == null || g.oppElo == null) continue
    const d = g.oppElo - g.elo
    const i = BANDS.findIndex(([, lo, hi]) => d >= lo && d < hi)
    add(bands[i], g.score)
  }

  const years = rows(sorted, (g) => (/^\d{4}/.test(g.date) ? g.date.slice(0, 4) : null)).sort((a, b) => b.name.localeCompare(a.name))
  const opponents = rows(sorted, (g) => g.opponent || null).slice(0, 15)

  // Ratings at different speeds don't mix, so the chart follows the speed played most.
  const rated = sorted.filter((g) => g.elo != null).reverse()
  const bySpeed = new Map<string, number>()
  for (const g of rated) bySpeed.set(g.speed, (bySpeed.get(g.speed) ?? 0) + 1)
  const ratingSpeed = [...bySpeed.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  const rating = rated.filter((g) => g.speed === ratingSpeed).map((g, index) => ({ date: g.date, elo: g.elo!, index }))
  const peak = rating.reduce<RatingPoint | null>((best, p) => (!best || p.elo > best.elo ? p : best), null)

  const withOpp = sorted.filter((g) => g.oppElo != null)
  const avgOppElo = withOpp.length ? Math.round(withOpp.reduce((s, g) => s + g.oppElo!, 0) / withOpp.length) : null
  const performanceRating = avgOppElo != null ? performance(avgOppElo, withOpp.reduce((s, g) => s + g.score, 0) / withOpp.length) : null

  const form = sorted.slice(0, 10).map((g) => letter(g.score))
  let streak: StatsReport['streak'] = null
  if (sorted.length) {
    const kind = letter(sorted[0].score) as 'W' | 'D' | 'L'
    let length = 0
    while (length < sorted.length && letter(sorted[length].score) === kind) length++
    streak = { kind, length }
  }
  let longestWins = 0, run = 0
  for (const g of sorted) { run = g.score === 1 ? run + 1 : 0; longestWins = Math.max(longestWins, run) }

  const avg = (list: StatGame[]) => (list.length ? Math.round(list.reduce((s, g) => s + g.moves, 0) / list.length) : 0)
  const avgMoves = { wins: avg(sorted.filter((g) => g.score === 1)), losses: avg(sorted.filter((g) => g.score === 0)) }
  const bestWins = sorted.filter((g) => g.score === 1 && g.oppElo != null).sort((a, b) => b.oppElo! - a.oppElo!).slice(0, 5)

  const base = {
    player, games: sorted, skipped, total, byColor, openings, bands, years, opponents, rating, ratingSpeed, peak,
    performance: performanceRating, avgOppElo, form, streak, longestWins, avgMoves, bestWins
  }
  return { ...base, notes: statNotes(base) }
}

/** A few plain sentences on what stands out, about the player by name. */
export function statNotes(r: Omit<StatsReport, 'notes'>): string[] {
  const out: string[] = []
  const p = r.player
  const side = (c: Color) => (c === 'white' ? 'White' : 'Black')
  const [w, b] = r.byColor
  if (w.games && b.games) {
    out.push(Math.abs(w.score - b.score) < 5
      ? `${p} scores about the same with both colours: ${w.score}% as White and ${b.score}% as Black.`
      : `${p} scores ${w.score}% as White and ${b.score}% as Black.`)
  }
  if (r.rating.length >= 2) {
    const first = r.rating[0].elo, last = r.rating[r.rating.length - 1].elo
    const d = last - first
    out.push(d ? `The rating went ${d > 0 ? 'up' : 'down'} ${Math.abs(d)} points over these games, from ${first} to ${last}.` : `The rating ended where it started, at ${last}.`)
  }
  if (r.performance != null && r.avgOppElo != null) out.push(`${p} played at about ${r.performance} against opponents averaging ${r.avgOppElo}.`)
  const often = r.openings.filter((o) => o.games >= 5)
  if (often.length >= 2) {
    const best = often.reduce((a, c) => (c.score > a.score ? c : a))
    const worst = often.reduce((a, c) => (c.score < a.score ? c : a))
    if (best.score - worst.score >= 15) {
      out.push(`The best opening is ${best.name} as ${side(best.color)}, at ${best.score}% over ${best.games} games.`)
      out.push(`The weakest is ${worst.name} as ${side(worst.color)}, at ${worst.score}% over ${worst.games} games.`)
    }
  }
  if (r.form.length >= 5) out.push(`${p} won ${r.form.filter((x) => x === 'W').length} of the last ${r.form.length} games.`)
  if (r.streak && r.streak.length >= 3) {
    out.push(`The last ${r.streak.length} games in a row were ${({ W: 'wins', D: 'draws', L: 'losses' } as const)[r.streak.kind]}.`)
  }
  if (r.avgMoves.losses && r.avgMoves.wins && r.avgMoves.losses < r.avgMoves.wins * 0.75) {
    out.push(`Losses are short, ${r.avgMoves.losses} moves on average against ${r.avgMoves.wins} for wins, so the trouble often comes early.`)
  }
  return out
}

/** A moving average over `window` games, so a long, jumpy record reads as a trend. */
export function smooth(points: RatingPoint[], window: number): number[] {
  const w = Math.max(1, window)
  let sum = 0
  return points.map((p, i) => {
    sum += p.elo
    if (i >= w) sum -= points[i - w].elo
    return sum / Math.min(i + 1, w)
  })
}
