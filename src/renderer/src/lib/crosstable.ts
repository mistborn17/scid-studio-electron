/**
 * Tournament crosstables, as Scid's Crosstable window draws them: an all-play-all table when
 * every player meets every other, otherwise a Swiss table with one column per round.
 */
export interface TGame { n: number; white: string; black: string; welo: number; belo: number; result: string; round: string; date: string }

export interface Cell { n: number; score: number; color: 'w' | 'b'; opp: number }
export interface Row {
  rank: number
  name: string
  elo: number
  score: number
  games: number
  /** Sonneborn-Berger: the scores of the players beaten, plus half the scores of those drawn. */
  sb: number
  /** Performance rating, or 0 when no opponent had a rating. */
  perf: number
  /** All-play-all: the games against each player, by row index. Swiss: the game of each round. */
  cells: Cell[][]
}
export interface Crosstable { kind: 'allplay' | 'swiss' | 'standings'; rows: Row[]; rounds: number; games: number }

/** More round columns than this and the table lists standings only. */
export const MAX_ROUNDS = 40

/** White's score from a result in Scid's list form ("1-0", "0-1", "=-=") or PGN form ("1/2-1/2"). */
export function whiteScore(result: string): number | null {
  if (result === '1-0') return 1
  if (result === '0-1') return 0
  if (result === '=-=' || result === '1/2-1/2' || result === '½-½') return 0.5
  return null
}

/** FIDE's table of rating difference by score, from 50% to 100% in steps of 1% (FIDE Handbook B.02, 8.1). */
const FIDE_DP = [0, 7, 14, 21, 29, 36, 43, 50, 57, 65, 72, 80, 87, 95, 102, 110, 117, 125, 133, 141, 149, 158, 166, 175, 184,
  193, 202, 211, 220, 230, 240, 251, 262, 273, 284, 296, 309, 322, 336, 351, 366, 383, 401, 422, 444, 470, 501, 538, 589, 677, 800]

/** The rating difference FIDE gives for a score fraction, rounded to the nearest 1%. */
export function ratingDiff(p: number): number {
  const pc = Math.round(Math.max(0, Math.min(1, p)) * 100)
  return pc >= 50 ? FIDE_DP[pc - 50] : -FIDE_DP[50 - pc]
}

/** The round number from a PGN Round tag such as "5" or "5.2", or 0 when there is none. */
export function roundOf(round: string): number {
  const m = /^(\d+)/.exec(round.trim())
  return m ? Number(m[1]) : 0
}

export const scoreText = (s: number) => (s === 0.5 ? '½' : Number.isInteger(s) ? String(s) : `${Math.floor(s)}½`)

export function buildCrosstable(all: TGame[]): Crosstable {
  const games = all.filter((g) => whiteScore(g.result) != null && g.white && g.black)
  const names = [...new Set(games.flatMap((g) => [g.white, g.black]))]
  const idx = new Map(names.map((n, i) => [n, i]))
  const elo = names.map(() => 0)
  const score = names.map(() => 0)
  const played = names.map(() => 0)
  const meets = names.map(() => new Set<number>())
  for (const g of games) {
    const w = idx.get(g.white)!, b = idx.get(g.black)!
    const s = whiteScore(g.result)!
    if (g.welo) elo[w] = Math.max(elo[w], g.welo)
    if (g.belo) elo[b] = Math.max(elo[b], g.belo)
    score[w] += s; score[b] += 1 - s
    played[w]++; played[b]++
    meets[w].add(b); meets[b].add(w)
  }
  const sb = names.map(() => 0)
  const oppElo = names.map(() => [] as number[])
  for (const g of games) {
    const w = idx.get(g.white)!, b = idx.get(g.black)!
    const s = whiteScore(g.result)!
    sb[w] += s * score[b]; sb[b] += (1 - s) * score[w]
    if (elo[b]) oppElo[w].push(elo[b])
    if (elo[w]) oppElo[b].push(elo[w])
  }
  const perf = names.map((_, i) => {
    const r = oppElo[i]
    if (!r.length) return 0
    const avg = r.reduce((a, x) => a + x, 0) / r.length
    return Math.round(avg + ratingDiff(score[i] / played[i]))
  })
  // Everyone meets everyone (and at most twice each): an all-play-all table. Otherwise Swiss.
  const allplay = names.length <= 24 && meets.every((m) => m.size === names.length - 1)
  const order = names.map((_, i) => i).sort((a, b) => score[b] - score[a] || sb[b] - sb[a] || elo[b] - elo[a] || names[a].localeCompare(names[b]))
  const pos = new Map(order.map((p, i) => [p, i]))
  const rounds = allplay ? 0 : Math.max(0, ...games.map((g) => roundOf(g.round)))
  const rows: Row[] = order.map((p, i) => ({
    rank: i + 1, name: names[p], elo: elo[p], score: score[p], games: played[p], sb: sb[p], perf: perf[p],
    cells: allplay ? names.map(() => []) : Array.from({ length: rounds }, () => [])
  }))
  // Games without a round number go after the numbered ones in a Swiss table.
  let extra = rounds
  for (const g of [...games].sort((a, b) => roundOf(a.round) - roundOf(b.round) || a.n - b.n)) {
    const w = pos.get(idx.get(g.white)!)!, b = pos.get(idx.get(g.black)!)!
    const s = whiteScore(g.result)!
    if (allplay) {
      rows[w].cells[b].push({ n: g.n, score: s, color: 'w', opp: b })
      rows[b].cells[w].push({ n: g.n, score: 1 - s, color: 'b', opp: w })
    } else {
      let r = roundOf(g.round) - 1
      if (r < 0 || rows[w].cells[r].length || rows[b].cells[r].length) {
        r = extra++
        for (const row of rows) while (row.cells.length <= r) row.cells.push([])
      }
      rows[w].cells[r].push({ n: g.n, score: s, color: 'w', opp: b })
      rows[b].cells[r].push({ n: g.n, score: 1 - s, color: 'b', opp: w })
    }
  }
  if (!allplay && extra > MAX_ROUNDS) {
    // Not a real Swiss (players meeting many times, or no round numbers): standings only.
    for (const r of rows) r.cells = []
    return { kind: 'standings', rows, rounds: 0, games: games.length }
  }
  return { kind: allplay ? 'allplay' : 'swiss', rows, rounds: allplay ? 0 : extra, games: games.length }
}
