import { studio, EngineConfig } from './api'
import { getState, setState, toast, TournamentState, TourGame } from './store'
import { errText, singleTab, loadPgnText, openGame, refreshBases, bumpLists } from './actions'
import { GameModel, MoveNode } from './lib/game'
import { chess960Fen, randomChess960 } from './lib/chess960'
import { pairings, standings, ruleEnd, adjudicate, whiteCp, repKey, Result } from './lib/tournament'

const tour = () => getState().tournament
const patch = (p: Partial<TournamentState>) => setState((s) => ({ tournament: { ...s.tournament, ...p } }))
const engineList = (): EngineConfig[] => getState().settings?.engines ?? []

export const entrantName = (cfg: EngineConfig | undefined, elo?: number) => `${cfg?.name.replace(/\s*\(built-in\)$/i, '') ?? 'Missing engine'}${elo ? ` (Elo ${elo})` : ''}`

/** Opens the tournament page, with two players to start from when there are none yet. */
export function openTournament() {
  singleTab('tournament')
  const t = tour()
  const list = engineList()
  if (t.entrants.length || !list.length) return
  // With one engine, it plays a weaker copy of itself.
  const [a, b] = list.length > 1 ? [list[0], list[1]] : [list[0], list[0]]
  const [ea, eb] = list.length > 1 ? [undefined, undefined] : [2200, 1600]
  patch({
    entrants: [{ engineId: a.id, name: entrantName(a, ea), ...(ea ? { elo: ea } : {}) }, { engineId: b.id, name: entrantName(b, eb), ...(eb ? { elo: eb } : {}) }],
    slot: getState().bases.find((x) => x.clipbase)?.slot ?? null
  })
}

export function addEntrant() {
  const list = engineList()
  if (!list.length) { toast('Add a UCI engine first, in the Engines view.', 'error'); return }
  const cfg = list[tour().entrants.length % list.length]
  patch({ entrants: [...tour().entrants, { engineId: cfg.id, name: entrantName(cfg) }] })
}

export function removeEntrant(i: number) { patch({ entrants: tour().entrants.filter((_, j) => j !== i) }) }

export function setEntrant(i: number, p: { engineId?: string; elo?: number | null }) {
  patch({
    entrants: tour().entrants.map((e, j) => {
      if (j !== i) return e
      const engineId = p.engineId ?? e.engineId
      const elo = p.elo === null ? undefined : p.elo ?? e.elo
      return { engineId, ...(elo ? { elo } : {}), name: entrantName(engineList().find((x) => x.id === engineId), elo) }
    })
  })
}

export function setTournamentOptions(p: Partial<Pick<TournamentState, 'cycles' | 'ms' | 'maxMoves' | 'slot' | 'chess960'>>) { patch(p) }

let run = 0

/** Plays every game of the round robin, one after another, saving each as it ends. */
export async function startTournament() {
  const t = tour()
  if (t.status === 'running') return
  if (t.entrants.length < 2) { patch({ error: 'Add at least two players.' }); return }
  const cfgs = t.entrants.map((e) => engineList().find((x) => x.id === e.engineId))
  if (cfgs.some((c) => !c)) { patch({ error: 'One of the players uses an engine that has been removed. Pick another.' }); return }
  const pairs = pairings(t.entrants.length, t.cycles)
  // In Chess960, each round of a cycle gets its own start, replayed with colours swapped in the next cycle.
  const perCycle = Math.max(1, Math.max(...pairs.map((p) => p.round)) / t.cycles)
  const starts = Array.from({ length: perCycle }, () => randomChess960())
  const games: TourGame[] = pairs.map((p) => ({ round: p.round, white: p.white, black: p.black, ...(t.chess960 ? { start: starts[(p.round - 1) % perCycle] } : {}) }))
  const id = ++run
  const event = `Engine tournament ${new Date().toISOString().slice(0, 10)}`
  patch({ status: 'running', games, current: 0, error: '', fen: '', plies: 0 })
  for (let gi = 0; gi < games.length; gi++) {
    if (id !== run) return
    patch({ current: gi })
    let done: TourGame
    try {
      done = await playGame(id, gi, cfgs as EngineConfig[], event)
    } catch (e) {
      if (id !== run) return
      patch({ status: 'stopped', error: `Game ${gi + 1} stopped: ${errText(e)}` })
      void studio.match.stop()
      return
    }
    if (id !== run) return
    patch({ games: tour().games.map((g, j) => (j === gi ? done : g)) })
  }
  if (id !== run) return
  void studio.match.stop()
  patch({ status: 'done', current: -1 })
  const slot = tour().slot
  if (slot != null) { await refreshBases(); bumpLists(slot) }
  const top = standings(t.entrants.length, tour().games.filter((g) => g.result) as { white: number; black: number; result: Result }[])[0]
  toast(`Tournament over: ${t.entrants[top.player].name} wins with ${top.points} of ${top.games}`)
}

async function playGame(id: number, gi: number, cfgs: EngineConfig[], event: string): Promise<TourGame> {
  const t = tour()
  const g = t.games[gi]
  const model = g.start == null ? new GameModel() : new GameModel(chess960Fen(g.start))
  const h = model.headers
  if (g.start != null) h.set('Variant', 'Chess960')
  h.set('Event', event); h.set('Site', 'Scid Studio'); h.set('Round', String(g.round))
  h.set('White', t.entrants[g.white].name); h.set('Black', t.entrants[g.black].name)
  h.set('TimeControl', `${t.ms / 1000}s per move`)
  const seen = new Map<string, number>([[repKey(model.root.fen), 1]])
  const evals: number[] = []
  const fresh = new Set([g.white, g.black])
  let node: MoveNode = model.root
  let end: { result: Result; reason: string } | null = null
  patch({ fen: node.fen, lastMove: undefined, plies: 0 })
  while (!end) {
    const white = node.fen.split(' ')[1] === 'w'
    const p = white ? g.white : g.black
    const e = t.entrants[p]
    const r = await studio.match.move(p, cfgs[p], node.fen, t.ms, e.elo ? { elo: e.elo } : {}, fresh.has(p), t.entrants.length)
    if (id !== run) throw new Error('stopped')
    fresh.delete(p)
    const next = r.best ? model.playUci(node, r.best) : null
    if (!next) { end = { result: white ? '0-1' : '1-0', reason: `${e.name} gave no legal move` }; break }
    node = next
    evals.push(whiteCp(r, white))
    seen.set(repKey(node.fen), (seen.get(repKey(node.fen)) ?? 0) + 1)
    patch({ fen: node.fen, lastMove: node.uci, plies: node.ply })
    end = ruleEnd(node.fen, seen) ?? adjudicate(evals, node.ply, t.maxMoves * 2, white)
  }
  h.set('Result', end.result)
  h.set('Termination', end.reason)
  node.comment = end.reason
  const pgn = model.toPgn()
  const out: TourGame = { ...g, result: end.result, reason: end.reason, pgn }
  if (t.slot != null && model.has960Castling()) patch({ error: `Game ${gi + 1} wasn't saved: Scid databases can’t store Chess960 castling yet. Open it and save it as a PGN file.` })
  else if (t.slot != null) {
    try { out.saved = (await studio.scid.save(t.slot, 0, pgn)).number } catch (err) { patch({ error: `Couldn't save game ${gi + 1}: ${errText(err)}` }) }
  }
  return out
}

export function stopTournament() {
  if (tour().status !== 'running') return
  run++
  patch({ status: 'stopped' })
  void studio.match.stop()
}

/** Starts over with the same players. */
export function resetTournament() {
  if (tour().status === 'running') return
  patch({ status: 'setup', games: [], current: -1, fen: '', plies: 0, error: '' })
}

export function openTourGame(i: number) {
  const t = tour()
  const g = t.games[i]
  if (!g?.pgn) return
  if (g.saved != null && t.slot != null && getState().bases.some((b) => b.slot === t.slot)) void openGame(t.slot, g.saved)
  else loadPgnText(g.pgn)
}
