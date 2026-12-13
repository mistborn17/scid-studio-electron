import { makeSan } from 'chessops/san'
import { parseUci } from 'chessops/util'
import { GameModel, MoveNode, positionFromFen } from './game'

/**
 * Game review: turns engine scores for every position of a game into move judgements,
 * accuracy and written feedback. Win chances and accuracy follow the formulas Lichess
 * publishes, so the numbers read the same as a Lichess analysis.
 */

export interface Score { scoreCp?: number; mate?: number }
export type Phase = 'opening' | 'middlegame' | 'endgame'
export type Judgement = 'inaccuracy' | 'mistake' | 'blunder'

export interface MoveReview {
  ply: number
  moveNo: string
  san: string
  best: string
  bestSan: string
  drop: number
  cpLoss: number
  judgement: Judgement | null
  phase: Phase
  missedMate: boolean
  /** The position before the move. */
  fen: string
}

export interface GameReview {
  title: string
  opponent: string
  color: 'white' | 'black'
  result: string
  score: number | null
  opening: string
  date: string
  accuracy: number
  acpl: number
  counts: Record<Judgement, number>
  moves: MoveReview[]
  bestWin: number
  pgn: string
}

export interface PhaseStat { phase: Phase; moves: number; accuracy: number; blunders: number; mistakes: number }
export interface OpeningStat { name: string; games: number; points: number; accuracy: number }
export interface ReviewReport {
  player: string
  games: GameReview[]
  skipped: number
  accuracy: number
  acpl: number
  record: { wins: number; draws: number; losses: number }
  counts: Record<Judgement, number>
  phases: PhaseStat[]
  openings: OpeningStat[]
  byColor: { color: 'white' | 'black'; games: number; points: number; accuracy: number }[]
  feedback: string[]
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Centipawns from White's side. Mate scores count as ±10,000, a little less the further away the mate is. */
export function whiteCp(s: Score, whiteToMove: boolean): number {
  let cp: number
  if (s.mate != null) cp = s.mate > 0 ? 10000 - s.mate : -10000 - s.mate
  else cp = s.scoreCp ?? 0
  return whiteToMove ? cp : -cp
}

/** Chance of winning, 0 to 100, for a score in centipawns. */
export function winPct(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamp(cp, -1000, 1000))) - 1)
}

/** How accurate a move was, 0 to 100, from how much win chance it gave away. */
export function moveAccuracy(drop: number): number {
  return clamp(103.1668100711649 * Math.exp(-0.04354415386753951 * Math.max(0, drop)) - 3.166924740191411 + 1, 0, 100)
}

/** Lichess judges a move by the win chance it loses: 15 points is a blunder, 10 a mistake, 5 an inaccuracy. */
export function judge(drop: number): Judgement | null {
  if (drop >= 15) return 'blunder'
  if (drop >= 10) return 'mistake'
  if (drop >= 5) return 'inaccuracy'
  return null
}

/** Mean of the move accuracies, pulled toward the worst moves with a harmonic mean. */
export function gameAccuracy(accs: number[]): number {
  if (!accs.length) return 100
  const mean = accs.reduce((a, b) => a + b, 0) / accs.length
  const harmonic = accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 1), 0)
  return (mean + harmonic) / 2
}

const VALUE: Record<string, number> = { n: 3, b: 3, r: 5, q: 9 }
/** Endgame once little material is left, opening for the first 12 moves, middlegame between. */
export function phaseOf(fen: string, ply: number): Phase {
  let material = 0
  for (const ch of fen.split(' ')[0]) material += VALUE[ch.toLowerCase()] ?? 0
  if (material <= 26) return 'endgame'
  return ply <= 24 ? 'opening' : 'middlegame'
}

export function uciToSan(fen: string, uci: string): string {
  const m = parseUci(uci)
  if (!m) return uci
  try { return makeSan(positionFromFen(fen), m) } catch { return uci }
}

/** A position that needs no engine: checkmate or a dead draw. */
export function terminalScore(fen: string): Score | null {
  const pos = positionFromFen(fen)
  if (pos.isCheckmate()) return { mate: 0 }
  if (pos.isStalemate() || pos.isInsufficientMaterial()) return { scoreCp: 0 }
  return null
}

export function mainline(model: GameModel): MoveNode[] {
  const out: MoveNode[] = [model.root]
  let n = model.root
  while (n.children[0]) { n = n.children[0]; out.push(n) }
  return out
}

const norm = (s: string) => s.trim().toLowerCase()

/** Which side the player had in a game, by the names in its White and Black tags. */
export function playerColor(model: GameModel, player: string): 'white' | 'black' | null {
  const p = norm(player)
  if (!p) return null
  if (norm(model.headers.get('White') ?? '') === p) return 'white'
  if (norm(model.headers.get('Black') ?? '') === p) return 'black'
  return null
}

const NAG: Record<Judgement, number> = { inaccuracy: 6, mistake: 2, blunder: 4 }
const fmtCp = (cp: number) => (Math.abs(cp) >= 9000 ? (cp > 0 ? '#' : '-#') + (10000 - Math.abs(cp)) : (cp > 0 ? '+' : '') + (cp / 100).toFixed(2))

/**
 * Reviews one game for the player. `scores[i]` is the engine's score of mainline position i
 * (0 = the starting position), from the side to move's point of view, with its best move.
 */
export function reviewGame(model: GameModel, color: 'white' | 'black', scores: (Score & { best?: string })[]): GameReview {
  const nodes = mainline(model)
  const white = nodes.map((n, i) => whiteCp(scores[i] ?? {}, n.fen.split(' ')[1] === 'w'))
  const sign = color === 'white' ? 1 : -1
  const moves: MoveReview[] = []
  const accs: number[] = []
  let cpLossSum = 0
  let bestWin = 0
  for (let i = 1; i < nodes.length; i++) {
    const before = nodes[i - 1]
    const moverWhite = before.fen.split(' ')[1] === 'w'
    if (moverWhite !== (color === 'white')) continue
    const b = sign * white[i - 1], a = sign * white[i]
    const wpB = winPct(b), wpA = winPct(a)
    bestWin = Math.max(bestWin, wpB)
    const drop = Math.max(0, wpB - wpA)
    const cpLoss = Math.max(0, clamp(b, -1000, 1000) - clamp(a, -1000, 1000))
    const best = scores[i - 1]?.best ?? ''
    const node = nodes[i]
    const playedBest = best !== '' && best === node.uci
    const missedMate = (scores[i - 1]?.mate ?? 0) > 0 && !playedBest && !(white[i] * sign >= 9000)
    let judgement = judge(drop)
    if (missedMate && !judgement) judgement = 'inaccuracy'
    accs.push(moveAccuracy(drop))
    cpLossSum += cpLoss
    const bestSan = best && !playedBest ? uciToSan(before.fen, best) : ''
    moves.push({ ply: node.ply, moveNo: `${Math.ceil(node.ply / 2)}${node.ply % 2 ? '.' : '...'}`, san: node.san, best, bestSan, drop, cpLoss, judgement, phase: phaseOf(before.fen, before.ply), missedMate, fen: before.fen })
    if (judgement) {
      node.nags = [NAG[judgement]]
      const what = judgement[0].toUpperCase() + judgement.slice(1)
      node.comment = `${what} (${fmtCp(white[i - 1])} → ${fmtCp(white[i])}).${bestSan ? ` Best was ${bestSan}.` : ''}${missedMate ? ' There was a forced mate.' : ''}`
    }
  }
  const counts = { inaccuracy: 0, mistake: 0, blunder: 0 }
  for (const m of moves) if (m.judgement) counts[m.judgement]++
  const h = (k: string) => model.headers.get(k) ?? ''
  const result = h('Result') || '*'
  const score = result === '1-0' ? (color === 'white' ? 1 : 0) : result === '0-1' ? (color === 'black' ? 1 : 0) : result === '1/2-1/2' ? 0.5 : null
  const opponent = color === 'white' ? h('Black') : h('White')
  const opening = h('Opening') || (h('ECO') && h('ECO') !== '?' ? h('ECO') : 'Unknown opening')
  return {
    title: `${h('White') || '?'} – ${h('Black') || '?'}`,
    opponent: opponent || '?', color, result, score, opening, date: h('Date').replace(/\.\?\?/g, '').replace(/^\?+$/, ''),
    accuracy: gameAccuracy(accs), acpl: moves.length ? cpLossSum / moves.length : 0,
    counts, moves, bestWin, pgn: model.toPgn()
  }
}

const PHASES: Phase[] = ['opening', 'middlegame', 'endgame']
const pct = (x: number) => `${Math.round(x)}%`
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Totals for all reviewed games, and plain-language feedback on what to work on. */
export function summarize(player: string, games: GameReview[], skipped = 0): ReviewReport {
  const counts = { inaccuracy: 0, mistake: 0, blunder: 0 }
  const record = { wins: 0, draws: 0, losses: 0 }
  for (const g of games) {
    for (const k of Object.keys(counts) as Judgement[]) counts[k] += g.counts[k]
    if (g.score === 1) record.wins++
    else if (g.score === 0.5) record.draws++
    else if (g.score === 0) record.losses++
  }
  const allMoves = games.flatMap((g) => g.moves)
  const accuracy = games.length ? games.reduce((a, g) => a + g.accuracy, 0) / games.length : 0
  const acpl = allMoves.length ? allMoves.reduce((a, m) => a + m.cpLoss, 0) / allMoves.length : 0
  const phases: PhaseStat[] = PHASES.map((phase) => {
    const ms = allMoves.filter((m) => m.phase === phase)
    return {
      phase, moves: ms.length,
      accuracy: ms.length ? ms.reduce((a, m) => a + moveAccuracy(m.drop), 0) / ms.length : 0,
      blunders: ms.filter((m) => m.judgement === 'blunder').length,
      mistakes: ms.filter((m) => m.judgement === 'mistake').length
    }
  })
  const byOpening = new Map<string, OpeningStat>()
  for (const g of games) {
    const o = byOpening.get(g.opening) ?? { name: g.opening, games: 0, points: 0, accuracy: 0 }
    o.games++; o.points += g.score ?? 0; o.accuracy += g.accuracy
    byOpening.set(g.opening, o)
  }
  const openings = [...byOpening.values()].map((o) => ({ ...o, accuracy: o.accuracy / o.games })).sort((a, b) => b.games - a.games || b.points - a.points)
  const byColor = (['white', 'black'] as const).map((color) => {
    const gs = games.filter((g) => g.color === color)
    return { color, games: gs.length, points: gs.reduce((a, g) => a + (g.score ?? 0), 0), accuracy: gs.length ? gs.reduce((a, g) => a + g.accuracy, 0) / gs.length : 0 }
  })

  const feedback: string[] = []
  if (games.length) {
    feedback.push(`Over ${plural(games.length, 'game')} you scored ${record.wins} wins, ${record.draws} draws and ${record.losses} losses, with an average accuracy of ${pct(accuracy)}.`)
    const perGame = counts.blunder / games.length
    if (counts.blunder === 0) feedback.push('You made no blunders. The points you lost came from smaller slips, so focus on the mistakes listed below.')
    else {
      const worst = [...phases].sort((a, b) => b.blunders - a.blunders)[0]
      feedback.push(`You blundered ${plural(counts.blunder, 'time')}, about ${perGame.toFixed(1)} per game, most often in the ${worst.phase}. Before each move, check what your opponent's last move attacks and which of your pieces are unprotected.`)
    }
    const measured = phases.filter((p) => p.moves >= 5)
    if (measured.length >= 2) {
      const weak = [...measured].sort((a, b) => a.accuracy - b.accuracy)[0]
      const strong = [...measured].sort((a, b) => b.accuracy - a.accuracy)[0]
      if (strong.accuracy - weak.accuracy >= 3) {
        const tip = weak.phase === 'endgame' ? 'The endgame lessons in Learn are a good place to practise.'
          : weak.phase === 'opening' ? 'Compare your openings with the opening tree, the Lichess explorer or the opening lessons in Learn.'
          : 'Solving tactics puzzles is the quickest way to raise middlegame accuracy.'
        feedback.push(`Your weakest phase is the ${weak.phase}, at ${pct(weak.accuracy)} accuracy against ${pct(strong.accuracy)} in the ${strong.phase}. ${tip}`)
      }
    }
    const missed = allMoves.filter((m) => m.missedMate).length
    if (missed) feedback.push(`You missed a forced mate ${plural(missed, 'time')}. When you are attacking, look at every check first.`)
    const slipped = games.filter((g) => g.bestWin >= 80 && g.score !== 1).length
    if (slipped) feedback.push(`You let ${plural(slipped, 'winning position')} slip into a draw or loss. When you are ahead, trade pieces and keep things simple.`)
    const rated = openings.filter((o) => o.games >= 2)
    if (rated.length >= 2) {
      const best = [...rated].sort((a, b) => b.points / b.games - a.points / a.games)[0]
      const worst = [...rated].sort((a, b) => a.points / a.games - b.points / b.games)[0]
      if (best.name !== worst.name && best.points / best.games > worst.points / worst.games) {
        feedback.push(`Your best opening here is ${best.name} (${best.points} of ${best.games}); your worst is ${worst.name} (${worst.points} of ${worst.games}), so that one is worth studying.`)
      }
    }
    const [w, b] = byColor
    if (w.games >= 2 && b.games >= 2 && Math.abs(w.accuracy - b.accuracy) >= 5) {
      const weak = w.accuracy < b.accuracy ? w : b, strong = weak === w ? b : w
      feedback.push(`You play less accurately with ${weak.color === 'white' ? 'White' : 'Black'} (${pct(weak.accuracy)} against ${pct(strong.accuracy)}).`)
    }
  }
  if (skipped) feedback.push(`${plural(skipped, 'game')} didn't have ${player} as White or Black, so I left ${skipped === 1 ? 'it' : 'them'} out.`)
  return { player, games, skipped, accuracy, acpl, record, counts, phases, openings, byColor, feedback }
}

/** Positions where the player made a mistake or blunder and the engine had a better move: puzzles to practise. */
export function mistakePuzzles(g: GameReview): { id: string; fen: string; moves: string[]; rating: number; themes: string[]; source: 'mine'; title: string; played: string }[] {
  return g.moves.filter((m) => (m.judgement === 'mistake' || m.judgement === 'blunder') && m.best).map((m) => ({
    id: `mine-${m.fen.split(' ').slice(0, 4).join('_').replace(/\//g, '')}`,
    fen: m.fen, moves: [m.best], rating: m.judgement === 'blunder' ? 1400 : 1600,
    themes: [m.judgement as string, m.phase, ...(m.missedMate ? ['mate'] : [])],
    source: 'mine' as const, title: `${g.title}${g.date ? ', ' + g.date : ''}, move ${m.moveNo}`, played: m.san
  }))
}
