import { getState, setState, PrepState } from './store'
import { buildPrep, PrepGame } from './lib/prep'
import * as A from './actions'

let seq = 0

/** Opens the opponent prep tab, optionally for a player. */
export function openPrep(player?: string) {
  if (player) setPrep({ player })
  A.singleTab('prep')
}

export function setPrep(patch: Partial<PrepState>) {
  setState((s) => ({ prep: { ...s.prep, ...patch } }))
}

/** Fetches the player's games and builds the report. */
export async function loadPrep() {
  const p = getState().prep
  const player = p.player.trim()
  if (!player) { setPrep({ error: 'Type the player you want to prepare for.' }); return }
  const run = ++seq
  setPrep({ loading: true, error: '', report: null, path: [] })
  try {
    const pgns = await A.playerGames({ source: p.source, player, count: p.count, slot: p.slot, perfType: p.speed, evals: p.source === 'lichess' })
    if (run !== seq) return
    if (!pgns.length) throw new Error(p.source === 'lichess' ? `Lichess has no ${p.speed ? p.speed + ' ' : ''}games for ${player}.` : `This database has no games by ${player}.`)
    const report = buildPrep(player, pgns)
    if (!report.games.length) throw new Error(`None of these games had ${player} as White or Black in normal chess.`)
    const white = report.byColor[0].games, black = report.byColor[1].games
    setPrep({ report, color: black > white ? 'black' : 'white' })
  } catch (e) {
    if (run === seq) setPrep({ error: A.errText(e) })
  } finally {
    if (run === seq) setPrep({ loading: false })
  }
}

export function cancelPrep() { seq++; setPrep({ loading: false }) }

export function setPrepColor(color: 'white' | 'black') { setPrep({ color, path: [] }) }
export function prepMove(uci: string) { setPrep({ path: [...getState().prep.path, uci] }) }
/** Goes back to the position after the first `n` moves of the tree. */
export function prepBack(n: number) { setPrep({ path: getState().prep.path.slice(0, Math.max(0, n)) }) }

/** Opens the tree's current line on a new board. */
export function openPrepLine() {
  const path = getState().prep.path
  A.newGame()
  if (path.length) A.playUciLine(path)
}

export function openPrepGame(g: PrepGame, ply?: number) { A.openPgnAt(g.pgn, ply) }
