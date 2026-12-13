import { useStore } from '../store'
import { Wdl, Card } from './PrepEditor'
import { StatsReport, Row, RatingPoint, smooth } from '../lib/stats'
import * as T from '../statsActions'
import * as Rp from '../reportActions'

const SPEEDS = [['', 'All speeds'], ['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Rapid'], ['classical', 'Classical'], ['correspondence', 'Correspondence']]
const COUNTS = [100, 300, 1000, 3000]

/** A player's results: rating over time, by colour, opening, opponent strength and year, and recent form. */
export function StatsEditor() {
  const p = useStore((s) => s.stats)
  const bases = useStore((s) => s.bases)
  const source = p.source === 'lichess' ? 'lichess' : String(p.slot ?? 0)
  return (
    <div className="review stats">
      <div className="review-form">
        <h2>Player stats</h2>
        <div className="form-grid">
          <label>Games from
            <select value={source} onChange={(e) => e.target.value === 'lichess' ? T.setStats({ source: 'lichess', slot: undefined }) : T.setStats({ source: 'base', slot: Number(e.target.value) })}>
              <option value="lichess">Lichess</option>
              {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
            </select>
          </label>
          <label>Player<input value={p.player} placeholder={p.source === 'lichess' ? 'Lichess username' : 'Name in the games'} onChange={(e) => T.setStats({ player: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') T.loadStats() }} /></label>
          <label>Last
            <select value={p.count} onChange={(e) => T.setStats({ count: Number(e.target.value) })}>
              {COUNTS.map((c) => <option key={c} value={c}>{c} games</option>)}
            </select>
          </label>
          {p.source === 'lichess' && (
            <label>Speed
              <select value={p.speed} onChange={(e) => T.setStats({ speed: e.target.value })}>
                {SPEEDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="form-actions">
          {p.loading
            ? <><button onClick={() => T.cancelStats()}>Stop</button><span className="spinner" /><span className="dim">Getting {p.player}'s games…</span></>
            : <button className="primary" disabled={!p.player.trim()} onClick={() => T.loadStats()}>Show stats</button>}
        </div>
        {p.error && <div className="error">{p.error}</div>}
      </div>
      {p.report && (
        <div className="form-actions report-save">
          <button onClick={() => void Rp.savePlayerReport('pdf')}>Save report as PDF</button>
          <button onClick={() => void Rp.savePlayerReport('html')}>Save as web page</button>
        </div>
      )}
      {p.report && <Report r={p.report} />}
    </div>
  )
}

function Report({ r }: { r: StatsReport }) {
  const [w, b] = r.byColor
  const last = r.rating[r.rating.length - 1]
  return (
    <div className="report">
      <div className="cards">
        <Card label="Games" value={String(r.total.games)} hint={r.skipped ? `${r.skipped} skipped (other variants, no result, or not their games)` : undefined} />
        <Card label="Score" value={`${r.total.score}%`} hint={`${r.total.wins} won, ${r.total.draws} drawn, ${r.total.losses} lost`} />
        <Card label={`As White (${w.games})`} value={w.games ? `${w.score}%` : '–'} hint={`${w.wins} won, ${w.draws} drawn, ${w.losses} lost`} />
        <Card label={`As Black (${b.games})`} value={b.games ? `${b.score}%` : '–'} hint={`${b.wins} won, ${b.draws} drawn, ${b.losses} lost`} />
        <Card label="Rating now" value={last ? String(last.elo) : '–'} hint={r.peak ? `Peak ${r.peak.elo}${r.peak.date ? ` on ${r.peak.date}` : ''}` : undefined} />
        <Card label="Performance" value={r.performance != null ? String(r.performance) : '–'} hint={r.avgOppElo != null ? `Against opponents averaging ${r.avgOppElo}` : undefined} />
      </div>
      {r.notes.length > 0 && <><h3>What stands out</h3><ul className="feedback">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></>}

      <h3>Recent form</h3>
      <div className="form-strip" aria-label="Last games, newest first">
        {r.form.map((f, i) => <span key={i} className={`form-${f}`} title={`${r.games[i].opponent || 'Unknown'}${r.games[i].date ? `, ${r.games[i].date}` : ''}`} onClick={() => T.openStatGame(r.games[i])}>{f}</span>)}
        <span className="dim small">
          {r.streak && r.streak.length > 1 ? `${r.streak.length} ${({ W: 'wins', D: 'draws', L: 'losses' } as const)[r.streak.kind]} in a row. ` : ''}
          Longest winning run: {r.longestWins}. Wins take {r.avgMoves.wins || '–'} moves on average, losses {r.avgMoves.losses || '–'}.
        </span>
      </div>

      {r.rating.length >= 2 && <><h3>{r.ratingSpeed ? `${r.ratingSpeed[0].toUpperCase()}${r.ratingSpeed.slice(1)} rating` : 'Rating'}</h3><RatingChart points={r.rating} /></>}

      <h3>By opening</h3>
      <RowTable rows={r.openings.slice(0, 16)} first="Opening" extra={(o) => ((o as Row & { color?: string }).color === 'white' ? 'White' : 'Black')} extraHead="Had" />

      {r.bands.some((x) => x.games) && <><h3>By opponent rating</h3><RowTable rows={r.bands.filter((x) => x.games)} first="Opponent" /></>}
      {r.years.length > 1 && <><h3>By year</h3><RowTable rows={r.years} first="Year" /></>}
      {r.opponents.length > 0 && <><h3>Most played opponents</h3><RowTable rows={r.opponents} first="Opponent" /></>}

      {r.bestWins.length > 0 && (
        <>
          <h3>Best wins</h3>
          <table className="stat-table clickable">
            <tbody>
              {r.bestWins.map((g, i) => (
                <tr key={i} onClick={() => T.openStatGame(g)} title="Open the game">
                  <td className="strong">{g.opponent}</td><td className="r">{g.oppElo}</td><td>{g.color === 'white' ? 'White' : 'Black'}</td>
                  <td>{g.opening}</td><td className="r">{g.moves} moves</td><td className="dim">{g.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

function RowTable({ rows, first, extra, extraHead }: { rows: Row[]; first: string; extra?: (r: Row) => string; extraHead?: string }) {
  return (
    <table className="stat-table">
      <thead><tr><th>{first}</th>{extra && <th>{extraHead}</th>}<th className="r">Games</th><th className="bar-col">Won / Drawn / Lost</th><th className="r">Score</th></tr></thead>
      <tbody>
        {rows.map((o, i) => (
          <tr key={i}>
            <td>{o.name}</td>{extra && <td>{extra(o)}</td>}<td className="r">{o.games}</td>
            <td className="bar-col"><Wdl w={o.wins} d={o.draws} l={o.losses} /></td>
            <td className="r">{o.score}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const CW = 800, CH = 160, PAD = 6

export function RatingChart({ points }: { points: RatingPoint[] }) {
  const peak = points.reduce((a, p) => (p.elo > a.elo ? p : a))
  const lo = Math.min(...points.map((p) => p.elo)), hi = Math.max(...points.map((p) => p.elo))
  const span = Math.max(20, hi - lo)
  const x = (i: number) => PAD + (i / (points.length - 1)) * (CW - 2 * PAD)
  const y = (e: number) => PAD + (1 - (e - lo) / span) * (CH - 2 * PAD)
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.elo).toFixed(1)}`).join(' ')
  const window = Math.round(points.length / 40)
  const trend = window > 1 ? smooth(points, window).map((e, i) => `${x(i).toFixed(1)},${y(e).toFixed(1)}`).join(' ') : ''
  const first = points[0], last = points[points.length - 1]
  return (
    <div className="rating-chart">
      <svg viewBox={`0 0 ${CW} ${CH}`} preserveAspectRatio="none" role="img" aria-label={`Rating from ${first.elo} to ${last.elo}`}>
        <line className="rc-grid" x1="0" x2={CW} y1={y(hi)} y2={y(hi)} />
        <line className="rc-grid" x1="0" x2={CW} y1={y(lo)} y2={y(lo)} />
        <polyline className={trend ? 'rc-raw' : 'rc-line'} points={line} />
        {trend && <polyline className="rc-line" points={trend} />}
        <circle className="rc-peak" cx={x(peak.index)} cy={y(peak.elo)} r="4" />
      </svg>
      <div className="rc-axis dim small">
        <span>{first.date || 'First game'}: {first.elo}</span>
        <span>Range {lo} to {hi}, peak {peak.elo}{peak.date ? ` on ${peak.date}` : ''}</span>
        <span>{last.date || 'Latest game'}: {last.elo}</span>
      </div>
    </div>
  )
}
