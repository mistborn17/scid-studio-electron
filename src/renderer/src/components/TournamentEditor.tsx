import { useMemo } from 'react'
import { positionFromFen } from '../lib/game'
import { useStore } from '../store'
import { Board } from './Board'
import { standings, Result } from '../lib/tournament'
import * as Tn from '../tournamentActions'

const TIMES: [number, string][] = [[100, '0.1 s'], [250, '0.25 s'], [500, '0.5 s'], [1000, '1 s'], [2000, '2 s'], [5000, '5 s']]
const mark = (r: Result | undefined, white: boolean) => (!r ? '' : r === '1/2-1/2' ? '½' : (r === '1-0') === white ? '1' : '0')

/** A round robin between engines: set it up, watch the games, see the table. */
export function TournamentEditor() {
  const t = useStore((s) => s.tournament)
  const engines = useStore((s) => s.settings?.engines ?? [])
  const bases = useStore((s) => s.bases.filter((b) => !b.readOnly))
  const busy = t.status === 'running'
  const played = t.games.filter((g) => g.result) as { white: number; black: number; result: Result }[]
  const table = standings(t.entrants.length, played)
  const cur = t.games[t.current]
  const check = useMemo(() => (t.fen ? positionFromFen(t.fen).isCheck() : false), [t.fen])
  const games = t.cycles * (t.entrants.length * (t.entrants.length - 1)) / 2
  return (
    <div className="tournament">
      <div className="tn-head">
        <h2>Engine tournament</h2>
        <span className="dim">Every player meets every other {t.cycles === 1 ? 'once' : `${t.cycles} times, with colours swapped`}.</span>
      </div>
      <div className="tn-body">
        <section className="tn-setup" aria-label="Players and settings">
          <h3>Players</h3>
          {!engines.length && <div className="empty-hint">Add a UCI engine in the Engines view first.</div>}
          <ul className="tn-players">
            {t.entrants.map((e, i) => (
              <li key={i}>
                <select aria-label={`Player ${i + 1} engine`} disabled={busy} value={e.engineId} onChange={(ev) => Tn.setEntrant(i, { engineId: ev.target.value })}>
                  {!engines.some((x) => x.id === e.engineId) && <option value={e.engineId}>Missing engine</option>}
                  {engines.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <input aria-label={`Player ${i + 1} Elo limit`} disabled={busy} className="num" placeholder="Full" inputMode="numeric" value={e.elo ?? ''}
                  onChange={(ev) => { const v = Number(ev.target.value); Tn.setEntrant(i, { elo: ev.target.value.trim() && v > 0 ? Math.round(v) : null }) }} title="Play at this rating, where the engine supports it" />
                <button aria-label={`Remove player ${i + 1}`} disabled={busy} onClick={() => Tn.removeEntrant(i)}>×</button>
              </li>
            ))}
          </ul>
          <button disabled={busy || !engines.length} onClick={Tn.addEntrant}>＋ Add player</button>
          <div className="tn-opts">
            <label>Games per pair <select aria-label="Games per pair" disabled={busy} value={t.cycles} onChange={(e) => Tn.setTournamentOptions({ cycles: Number(e.target.value) })}>{[1, 2, 4, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
            <label>Time per move <select aria-label="Time per move" disabled={busy} value={t.ms} onChange={(e) => Tn.setTournamentOptions({ ms: Number(e.target.value) })}>{TIMES.map(([ms, l]) => <option key={ms} value={ms}>{l}</option>)}</select></label>
            <label>Draw after <span><input aria-label="Draw after moves" className="num" disabled={busy} value={t.maxMoves} onChange={(e) => Tn.setTournamentOptions({ maxMoves: Math.max(20, Number(e.target.value) || 20) })} /> moves</span></label>
            <label className="check"><span>Chess960</span><input type="checkbox" aria-label="Chess960" disabled={busy} checked={t.chess960} onChange={(e) => Tn.setTournamentOptions({ chess960: e.target.checked })} /></label>
            <label>Save games to <select aria-label="Save games to" disabled={busy} value={t.slot ?? ''} onChange={(e) => Tn.setTournamentOptions({ slot: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">Don't save</option>
              {bases.map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
            </select></label>
          </div>
          <div className="tn-go">
            {busy
              ? <button className="primary on" onClick={Tn.stopTournament}>Stop</button>
              : <button className="primary" disabled={t.entrants.length < 2} onClick={() => void Tn.startTournament()}>{t.games.length ? 'Play again' : 'Start'} ({games} game{games === 1 ? '' : 's'})</button>}
            {!busy && t.games.length > 0 && <button onClick={Tn.resetTournament}>Clear results</button>}
          </div>
          {t.error && <div className="error">{t.error}</div>}
        </section>
        {t.games.length > 0 && (
          <section className="tn-live" aria-label="Games">
            {cur && busy && (
              <div className="tn-now">
                <div className="tn-board"><Board fen={t.fen} lastMove={t.lastMove} check={check} orientation="white" movableColor="none" onMove={() => {}} /></div>
                <div className="dim">Game {t.current + 1} of {t.games.length} · {t.entrants[cur.white]?.name} – {t.entrants[cur.black]?.name} · move {Math.ceil(t.plies / 2)}</div>
              </div>
            )}
            <h3>Standings</h3>
            <table className="tn-table">
              <thead><tr><th>#</th><th className="name">Player</th><th>Games</th><th>Points</th><th title="Wins / draws / losses">W / D / L</th><th title="Sonneborn-Berger">SB</th></tr></thead>
              <tbody>
                {table.map((r, i) => (
                  <tr key={r.player}><td>{i + 1}</td><td className="name">{t.entrants[r.player]?.name}</td><td>{r.games}</td><td><b>{r.points}</b></td><td>{r.wins} / {r.draws} / {r.losses}</td><td>{r.sb}</td></tr>
                ))}
              </tbody>
            </table>
            <h3>Games</h3>
            <table className="tn-table tn-games">
              <tbody>
                {t.games.map((g, i) => (
                  <tr key={i} className={i === t.current && busy ? 'now' : ''}>
                    <td className="dim" title={g.start != null ? `Chess960 position ${g.start}` : undefined}>R{g.round}{g.start != null ? ` · ${g.start}` : ''}</td>
                    <td className="name">{t.entrants[g.white]?.name}</td>
                    <td className="res">{g.result ? `${mark(g.result, true)}–${mark(g.result, false)}` : i === t.current && busy ? '…' : ''}</td>
                    <td className="name">{t.entrants[g.black]?.name}</td>
                    <td className="dim reason">{g.reason ?? ''}</td>
                    <td>{g.pgn && <button className="link" onClick={() => Tn.openTourGame(i)}>Open</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  )
}
