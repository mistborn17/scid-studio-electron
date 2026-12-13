import { useState } from 'react'
import { useStore } from '../store'
import type { GameReview, ReviewReport } from '../lib/review'
import * as A from '../actions'
import * as P from '../puzzleActions'

const TIMES = [{ s: 0.1, label: 'Quick (0.1 s a move)' }, { s: 0.3, label: 'Normal (0.3 s a move)' }, { s: 1, label: 'Deep (1 s a move)' }]

/** Review your last games: set up, progress and the report with feedback. */
export function ReviewEditor() {
  const review = useStore((s) => s.review)
  const sync = useStore((s) => s.settings?.lichessSync)
  const savedTime = useStore((s) => s.settings?.reviewTime ?? 0.3)
  const bases = useStore((s) => s.bases)
  const [source, setSource] = useState<'lichess' | number>('lichess')
  const [player, setPlayer] = useState(sync?.username ?? '')
  const [count, setCount] = useState(10)
  const [seconds, setSeconds] = useState(savedTime)

  const start = () => A.runReview({ source: source === 'lichess' ? 'lichess' : 'base', slot: source === 'lichess' ? undefined : source, player, count, seconds })
  const p = review.progress
  return (
    <div className="review">
      <div className="review-form">
        <h2>Review my games</h2>
        <div className="form-grid">
          <label>Games from
            <select value={String(source)} onChange={(e) => setSource(e.target.value === 'lichess' ? 'lichess' : Number(e.target.value))}>
              <option value="lichess">Lichess</option>
              {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
            </select>
          </label>
          <label>Player<input value={player} placeholder="Your name in the games" onChange={(e) => setPlayer(e.target.value)} /></label>
          <label>Last<input type="number" min={1} max={200} value={count} onChange={(e) => setCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))} /> games</label>
          <label>Depth
            <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
              {TIMES.map((t) => <option key={t.s} value={t.s}>{t.label}</option>)}
            </select>
          </label>
        </div>
        <div className="form-actions">
          {review.running
            ? <button onClick={() => A.cancelReview()}>Stop</button>
            : <button className="primary" disabled={!player.trim()} onClick={start}>Review {count} game{count === 1 ? '' : 's'}</button>}
          {p && <span className="dim">Game {p.game} of {p.games}, move {Math.ceil(p.ply / 2)} of {Math.ceil(p.plies / 2)}</span>}
        </div>
        {p && <div className="progress"><i style={{ width: `${((p.game - 1 + p.ply / Math.max(1, p.plies)) / p.games) * 100}%` }} /></div>}
        {review.error && <div className="error">{review.error}</div>}
      </div>
      {(review.saved ?? 0) > 0 && !review.running && (
        <div className="form-actions">
          <span>I saved {review.saved} position{review.saved === 1 ? '' : 's'} where you went wrong as puzzles.</span>
          <button onClick={() => P.openPuzzles('mine')}>Practise my mistakes</button>
        </div>
      )}
      {review.report && <Report r={review.report} />}
    </div>
  )
}

const pct = (x: number) => `${Math.round(x)}%`
const res = (g: GameReview) => (g.score === 1 ? 'Won' : g.score === 0 ? 'Lost' : g.score === 0.5 ? 'Drew' : g.result)

function Report({ r }: { r: ReviewReport }) {
  const moments = r.games.flatMap((g) => g.moves.filter((m) => m.judgement === 'blunder' || m.judgement === 'mistake').map((m) => ({ g, m })))
    .sort((a, b) => b.m.drop - a.m.drop).slice(0, 10)
  return (
    <div className="report">
      <div className="cards">
        <Card label="Accuracy" value={pct(r.accuracy)} />
        <Card label="Average centipawn loss" value={String(Math.round(r.acpl))} />
        <Card label="Score" value={`${r.record.wins}–${r.record.draws}–${r.record.losses}`} hint="wins, draws, losses" />
        <Card label="Blunders" value={String(r.counts.blunder)} tone="bad" />
        <Card label="Mistakes" value={String(r.counts.mistake)} tone="warn" />
        <Card label="Inaccuracies" value={String(r.counts.inaccuracy)} />
      </div>
      <h3>Feedback</h3>
      <ul className="feedback">{r.feedback.map((f, i) => <li key={i}>{f}</li>)}</ul>
      <div className="report-cols">
        <div>
          <h3>By phase</h3>
          <table className="stat-table">
            <thead><tr><th>Phase</th><th className="r">Accuracy</th><th className="r">Blunders</th><th className="r">Mistakes</th></tr></thead>
            <tbody>{r.phases.map((p) => <tr key={p.phase}><td>{p.phase[0].toUpperCase() + p.phase.slice(1)}</td><td className="r">{p.moves ? pct(p.accuracy) : '–'}</td><td className="r">{p.blunders}</td><td className="r">{p.mistakes}</td></tr>)}</tbody>
          </table>
        </div>
        <div>
          <h3>By opening</h3>
          <table className="stat-table">
            <thead><tr><th>Opening</th><th className="r">Games</th><th className="r">Score</th><th className="r">Accuracy</th></tr></thead>
            <tbody>{r.openings.slice(0, 8).map((o) => <tr key={o.name}><td>{o.name}</td><td className="r">{o.games}</td><td className="r">{o.points}/{o.games}</td><td className="r">{pct(o.accuracy)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      {moments.length > 0 && (
        <>
          <h3>Biggest mistakes</h3>
          <table className="stat-table clickable">
            <tbody>
              {moments.map(({ g, m }, i) => (
                <tr key={i} onClick={() => A.openReviewedGame(g, m.ply)} title="Open the game at this move">
                  <td className={m.judgement === 'blunder' ? 'bad' : 'warn'}>{m.judgement}</td>
                  <td className="mono">{m.moveNo} {m.san}</td>
                  <td className="dim">{m.bestSan ? `best was ${m.bestSan}` : ''}</td>
                  <td className="dim">vs {g.opponent}, {g.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h3>Games</h3>
      <table className="stat-table clickable">
        <thead><tr><th>Opponent</th><th>Colour</th><th>Result</th><th>Opening</th><th className="r">Accuracy</th><th className="r">?? / ? / ?!</th></tr></thead>
        <tbody>
          {r.games.map((g, i) => (
            <tr key={i} onClick={() => A.openReviewedGame(g)} title="Open the annotated game">
              <td className="strong">{g.opponent}</td><td>{g.color === 'white' ? 'White' : 'Black'}</td><td>{res(g)}</td>
              <td>{g.opening}</td><td className="r">{pct(g.accuracy)}</td>
              <td className="r">{g.counts.blunder} / {g.counts.mistake} / {g.counts.inaccuracy}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Card({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return <div className="card" title={hint}><div className={'card-value ' + (tone ?? '')}>{value}</div><div className="dim small">{label}</div></div>
}
