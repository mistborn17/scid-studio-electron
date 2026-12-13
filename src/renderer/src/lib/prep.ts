import { INITIAL_FEN } from 'chessops/fen'
import { GameModel } from './game'
import { judge, phaseOf, playerColor, winPct, Judgement, Phase } from './review'

/**
 * Opponent prep: what a player plays as White and as Black, how they score in each opening,
 * and where they go wrong. Mistakes come from the engine scores Lichess keeps for analysed games.
 */

export type Color = 'white' | 'black'
export interface PrepMistake {
  ply: number
  moveNo: string
  san: string
  /** The position before the move. */
  fen: string
  judgement: Judgement
  phase: Phase
  drop: number
}
export interface PrepGame {
  color: Color
  opponent: string
  /** 1 for a win, 0.5 for a draw, 0 for a loss, null when the game has no result. */
  score: number | null
  opening: string
  eco: string
  date: string
  speed: string
  url: string
  ucis: string[]
  sans: string[]
  /** True when the game has engine scores, so its mistakes are known. */
  analysed: boolean
  mistakes: PrepMistake[]
  pgn: string
}

export interface MoveStat { uci: string; san: string; games: number; wins: number; draws: number; losses: number; score: number }
export interface TreeNode { games: number; score: number; moves: MoveStat[]; sans: string[] }
export interface OpeningLine { name: string; color: Color; games: number; wins: number; draws: number; losses: number; score: number; eco: string }
export interface ColorStat { color: Color; games: number; wins: number; draws: number; losses: number; score: number }
export interface PrepReport {
  player: string
  games: PrepGame[]
  skipped: number
  byColor: ColorStat[]
  openings: OpeningLine[]
  analysed: number
  mistakes: { judgement: Judgement; count: number }[]
  phases: { phase: Phase; count: number }[]
  notes: string[]
}

/** Moves kept for the opening tree. */
export const TREE_PLIES = 24

const tag = (m: GameModel, k: string) => { const v = m.headers.get(k) ?? ''; return v === '?' ? '' : v }

/** The engine score in a Lichess comment, from White's side in centipawns: [%eval 0.17] or [%eval #-3]. */
export function commentEval(comment: string): number | null {
  const m = /\[%eval\s+(#?)(-?\d+(?:\.\d+)?)\]/.exec(comment)
  if (!m) return null
  const v = Number(m[2])
  if (m[1]) return v >= 0 ? 10000 - v : -10000 - v
  return Math.round(v * 100)
}

/** The family name of an opening: "Sicilian Defense: Najdorf Variation" becomes "Sicilian Defense". */
export const openingFamily = (name: string) => name.split(':')[0].trim()

function speedOf(m: GameModel): string {
  const ev = tag(m, 'Event').toLowerCase()
  for (const s of ['ultrabullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']) if (ev.includes(s)) return s
  return ''
}

/** Reads one game for the player. Returns null when the player didn't play it or it isn't standard chess. */
export function parsePrepGame(pgn: string, player: string): PrepGame | null {
  let m: GameModel
  try { m = GameModel.fromPgn(pgn) } catch { return null }
  const variant = tag(m, 'Variant')
  if ((variant && variant !== 'Standard') || m.startFen !== INITIAL_FEN) return null
  const color = playerColor(m, player)
  if (!color) return null
  const result = tag(m, 'Result')
  const score = result === '1-0' ? (color === 'white' ? 1 : 0) : result === '0-1' ? (color === 'black' ? 1 : 0) : result === '1/2-1/2' ? 0.5 : null
  const ucis: string[] = [], sans: string[] = []
  const mistakes: PrepMistake[] = []
  let prevEval: number | null = 20
  let analysed = false
  let n = m.root
  while (n.children[0]) {
    const before = n
    n = n.children[0]
    if (ucis.length < TREE_PLIES) { ucis.push(n.uci); sans.push(n.san) }
    const ev = commentEval(n.comment)
    if (ev != null) analysed = true
    const mover: Color = before.ply % 2 === 0 ? 'white' : 'black'
    if (mover === color && prevEval != null && ev != null) {
      const sign = color === 'white' ? 1 : -1
      const drop = winPct(sign * prevEval) - winPct(sign * ev)
      const j = judge(drop)
      if (j) mistakes.push({ ply: n.ply, moveNo: `${Math.ceil(n.ply / 2)}${mover === 'white' ? '.' : '...'}`, san: n.san, fen: before.fen, judgement: j, phase: phaseOf(before.fen, before.ply), drop })
    }
    prevEval = ev
  }
  if (!analysed) mistakes.length = 0
  const site = tag(m, 'Site')
  return {
    color,
    opponent: tag(m, color === 'white' ? 'Black' : 'White'),
    score,
    opening: tag(m, 'Opening'),
    eco: tag(m, 'ECO'),
    date: (tag(m, 'UTCDate') || tag(m, 'Date')).replace(/\?+/g, '').replace(/\.+$/, ''),
    speed: speedOf(m),
    url: /^https:\/\/lichess\.org\/\w+$/.test(site) ? site : '',
    ucis, sans, analysed, mistakes, pgn
  }
}

const pct = (x: number, n: number) => (n ? Math.round((x / n) * 100) : 0)

function tally<T extends { games: number; wins: number; draws: number; losses: number; score: number }>(t: T, s: number | null) {
  t.games++
  if (s === 1) t.wins++
  else if (s === 0.5) t.draws++
  else if (s === 0) t.losses++
  t.score = pct(t.wins + t.draws / 2, t.wins + t.draws + t.losses)
}

/** The player's moves and their opponents' replies after the moves in `path`, in games where they had `color`. */
export function treeAt(games: PrepGame[], color: Color, path: string[]): TreeNode {
  const here = games.filter((g) => g.color === color && path.every((u, i) => g.ucis[i] === u))
  const by = new Map<string, MoveStat>()
  let sans: string[] = []
  let points = 0, decided = 0
  for (const g of here) {
    if (!sans.length && path.length) sans = g.sans.slice(0, path.length)
    if (g.score != null) { points += g.score; decided++ }
    const u = g.ucis[path.length]
    if (!u) continue
    let s = by.get(u)
    if (!s) { s = { uci: u, san: g.sans[path.length], games: 0, wins: 0, draws: 0, losses: 0, score: 0 }; by.set(u, s) }
    tally(s, g.score)
  }
  return { games: here.length, score: pct(points, decided), moves: [...by.values()].sort((a, b) => b.games - a.games), sans }
}

/** Score in each opening family, for each colour, most played first. */
export function openingLines(games: PrepGame[]): OpeningLine[] {
  const by = new Map<string, OpeningLine>()
  for (const g of games) {
    const name = openingFamily(g.opening) || 'Unknown opening'
    const k = g.color + '|' + name
    let o = by.get(k)
    if (!o) { o = { name, color: g.color, games: 0, wins: 0, draws: 0, losses: 0, score: 0, eco: g.eco }; by.set(k, o) }
    tally(o, g.score)
  }
  return [...by.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
}

const COLOR_NAME: Record<Color, string> = { white: 'White', black: 'Black' }
const PHASE_NAME: Record<Phase, string> = { opening: 'the opening', middlegame: 'the middlegame', endgame: 'the endgame' }

/** Plain-language notes a player would want before the game. */
export function prepNotes(r: Omit<PrepReport, 'notes'>): string[] {
  const notes: string[] = []
  for (const c of ['white', 'black'] as Color[]) {
    const root = treeAt(r.games, c, [])
    const top = root.moves[0]
    if (!top) continue
    if (c === 'white') notes.push(`As White they open ${top.san} in ${pct(top.games, root.games)}% of games and score ${top.score}% with it.`)
    else {
      // Their usual answer to the two most common first moves.
      for (const first of root.moves.slice(0, 2)) {
        const reply = treeAt(r.games, 'black', [first.uci]).moves[0]
        if (reply) notes.push(`As Black against 1.${first.san} they answer 1...${reply.san} in ${pct(reply.games, first.games)}% of games.`)
      }
    }
  }
  const tested = r.openings.filter((o) => o.games >= 3)
  const worst = [...tested].sort((a, b) => a.score - b.score)[0]
  const best = [...tested].sort((a, b) => b.score - a.score)[0]
  if (worst && worst.score < 50) notes.push(`Their weakest opening is the ${worst.name} as ${COLOR_NAME[worst.color]}: ${worst.score}% in ${worst.games} games.`)
  if (best && best !== worst && best.score >= 60) notes.push(`Avoid the ${best.name} when they have ${COLOR_NAME[best.color]}: they score ${best.score}% in ${best.games} games.`)
  const total = r.phases.reduce((a, p) => a + p.count, 0)
  const top = [...r.phases].sort((a, b) => b.count - a.count)[0]
  if (r.analysed && top && top.count) notes.push(`In their ${r.analysed} analysed games, ${pct(top.count, total)}% of their mistakes came in ${PHASE_NAME[top.phase]}.`)
  else if (!r.analysed) notes.push('None of these games has an engine analysis on Lichess, so their mistakes are not known.')
  return notes
}

/** Builds the whole report from a player's games as PGN. */
export function buildPrep(player: string, pgns: string[]): PrepReport {
  const games: PrepGame[] = []
  let skipped = 0
  for (const p of pgns) {
    const g = parsePrepGame(p, player)
    if (g) games.push(g); else skipped++
  }
  const byColor = (['white', 'black'] as Color[]).map((c) => {
    const s: ColorStat = { color: c, games: 0, wins: 0, draws: 0, losses: 0, score: 0 }
    for (const g of games) if (g.color === c) tally(s, g.score)
    return s
  })
  const all = games.flatMap((g) => g.mistakes)
  const count = <K extends string>(keys: K[], f: (m: PrepMistake) => K) => keys.map((k) => ({ k, count: all.filter((m) => f(m) === k).length }))
  const base = {
    player,
    games,
    skipped,
    byColor,
    openings: openingLines(games),
    analysed: games.filter((g) => g.analysed).length,
    mistakes: count<Judgement>(['blunder', 'mistake', 'inaccuracy'], (m) => m.judgement).map(({ k, count }) => ({ judgement: k, count })),
    phases: count<Phase>(['opening', 'middlegame', 'endgame'], (m) => m.phase).map(({ k, count }) => ({ phase: k, count }))
  }
  return { ...base, notes: prepNotes(base) }
}

/** Their worst moves across all games: blunders first, then mistakes, the biggest swings first. */
export function worstMoves(games: PrepGame[], limit = 30): { game: PrepGame; m: PrepMistake }[] {
  const rank: Record<Judgement, number> = { blunder: 0, mistake: 1, inaccuracy: 2 }
  return games.flatMap((game) => game.mistakes.filter((m) => m.judgement !== 'inaccuracy').map((m) => ({ game, m })))
    .sort((a, b) => rank[a.m.judgement] - rank[b.m.judgement] || b.m.drop - a.m.drop)
    .slice(0, limit)
}
