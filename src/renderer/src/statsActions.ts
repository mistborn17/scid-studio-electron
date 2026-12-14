import { getState, setState, StatsState } from './store'
import { buildStats, StatGame } from './lib/stats'
import * as A from './actions'

let seq = 0

/** Opens the player stats tab, for your Lichess account when one is connected. */
export function openStats(player?: string) {
  const s = getState()
  const name = player ?? (s.stats.player || s.settings?.lichessSync?.username || s.settings?.myNames?.[0] || '')
  if (name !== s.stats.player) setStats({ player: name })
  A.singleTab('stats')
}

export function setStats(patch: Partial<StatsState>) {
  setState((s) => ({ stats: { ...s.stats, ...patch } }))
}

/** Fetches the player's games and works out the stats. */
export async function loadStats() {
  const p = getState().stats
  const player = p.player.trim()
  if (!player) { setStats({ error: 'Type the player whose stats you want to see.' }); return }
  const run = ++seq
  setStats({ loading: true, error: '', report: null })
  try {
    const pgns = await A.playerGames({ source: p.source, player, count: p.count, slot: p.slot, perfType: p.speed || undefined })
    if (run !== seq) return
    if (!pgns.length) throw new Error(p.source === 'lichess' ? `Lichess has no ${p.speed ? p.speed + ' ' : ''}games for ${player}.` : `This database has no games by ${player}.`)
    const report = buildStats(player, pgns)
    if (!report.games.length) throw new Error(`None of these games had ${player} as White or Black with a result.`)
    setStats({ report })
  } catch (e) {
    if (run === seq) setStats({ error: A.errText(e) })
  } finally {
    if (run === seq) setStats({ loading: false })
  }
}

export function cancelStats() { seq++; setStats({ loading: false }) }

export function openStatGame(g: StatGame) { A.openPgnAt(g.pgn) }
