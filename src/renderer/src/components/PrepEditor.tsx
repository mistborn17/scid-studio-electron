import { useMemo } from 'react'
import { INITIAL_FEN, makeFen } from 'chessops/fen'
import { parseUci } from 'chessops/util'
import { useStore } from '../store'
import { Board } from './Board'
import { positionFromFen } from '../lib/game'
import { treeAt, worstMoves, PrepGame, PrepReport, MoveStat } from '../lib/prep'
import * as R from '../prepActions'

const SPEEDS = [['', 'All speeds'], ['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Rapid'], ['classical', 'Classical'], ['correspondence', 'Correspondence']]
const COUNTS = [100, 300, 1000]

/** Prepare for an opponent: their openings, how they score, and where they go wrong. */
export function PrepEditor() {
  const p = useStore((s) => s.prep)
  const bases = useStore((s) => s.bases)
  const source = p.source === 'lichess' ? 'lichess' : String(p.slot ?? 0)
  return (
    <div className="review prep">
      <div className="review-form">
        <h2>Prepare for an opponent</h2>
        <div className="form-grid">
          <label>Games from
            <select value={source} onChange={(e) => e.target.value === 'lichess' ? R.setPrep({ source: 'lichess', slot: undefined }) : R.setPrep({ source: 'base', slot: Number(e.target.value) })}>
              <option value="lichess">Lichess</option>
              {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
            </select>
          </label>
          <label>Player<input value={p.player} placeholder={p.source === 'lichess' ? 'Lichess username' : 'Name in the games'} onChange={(e) => R.setPrep({ player: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') R.loadPrep() }} /></label>
          <label>Last
            <select value={p.count} onChange={(e) => R.setPrep({ count: Number(e.target.value) })}>
              {COUNTS.map((c) => <option key={c} value={c}>{c} games</option>)}
            </select>
          </label>
          {p.source === 'lichess' && (
            <label>Speed
              <select value={p.speed} onChange={(e) => R.setPrep({ speed: e.target.value })}>
                {SPEEDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="form-actions">
          {p.loading
            ? <><button onClick={() => R.cancelPrep()}>Stop</button><span className="spinner" /><span className="dim">Getting {p.player}'s games…</span></>
            : <button className="primary" disabled={!p.player.trim()} onClick={() => R.loadPrep()}>Prepare</button>}
        </div>
        {p.error && <div className="error">{p.error}</div>}
      </div>
      {p.report && <Report r={p.report} />}
    </div>
  )
}

const pctText = (x: number) => `${x}%`
const res = (g: PrepGame) => (g.score === 1 ? 'Won' : g.score === 0 ? 'Lost' : g.score === 0.5 ? 'Drew' : '–')

function Report({ r }: { r: PrepReport }) {
  const worst = useMemo(() => worstMoves(r.games, 15), [r])
  const [w, b] = r.byColor
  return (
    <div className="report">
      <div className="cards">
        <Card label="Games" value={String(r.games.length)} hint={r.skipped ? `${r.skipped} skipped (other variants or not their games)` : undefined} />
        <Card label={`Score as White (${w.games})`} value={w.games ? pctText(w.score) : '–'} hint={`${w.wins} won, ${w.draws} drawn, ${w.losses} lost`} />
        <Card label={`Score as Black (${b.games})`} value={b.games ? pctText(b.score) : '–'} hint={`${b.wins} won, ${b.draws} drawn, ${b.losses} lost`} />
        <Card label="Analysed games" value={String(r.analysed)} />
        <Card label="Blunders" value={String(r.mistakes[0].count)} tone="bad" />
        <Card label="Mistakes" value={String(r.mistakes[1].count)} tone="warn" />
      </div>
      <h3>What to expect</h3>
      <ul className="feedback">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
      <Tree r={r} />
      <h3>By opening</h3>
      <table className="stat-table">
        <thead><tr><th>Opening</th><th>They had</th><th className="r">Games</th><th className="bar-col">Won / Drawn / Lost</th><th className="r">Score</th></tr></thead>
        <tbody>
          {r.openings.slice(0, 16).map((o) => (
            <tr key={o.color + o.name}>
              <td>{o.name}</td><td>{o.color === 'white' ? 'White' : 'Black'}</td><td className="r">{o.games}</td>
              <td className="bar-col"><Wdl w={o.wins} d={o.draws} l={o.losses} /></td>
              <td className={'r ' + (o.games >= 3 && o.score < 40 ? 'good-for-you' : '')}>{pctText(o.score)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Where they go wrong</h3>
      {r.analysed === 0
        ? <p className="dim">None of these games has an engine analysis, so their mistakes are not known. Games analysed on Lichess show up here.</p>
        : worst.length === 0
          ? <p className="dim">No mistakes in their {r.analysed} analysed games.</p>
          : (
            <>
              <p className="dim">From their {r.analysed} analysed games: {r.phases.map((ph) => `${ph.count} in the ${ph.phase}`).join(', ')}.</p>
              <table className="stat-table clickable">
                <tbody>
                  {worst.map(({ game, m }, i) => (
                    <tr key={i} onClick={() => R.openPrepGame(game, m.ply)} title="Open the game at this move">
                      <td className={m.judgement === 'blunder' ? 'bad' : 'warn'}>{m.judgement}</td>
                      <td className="mono">{m.moveNo} {m.san}</td>
                      <td>{m.phase}</td>
                      <td className="dim">{game.opening}</td>
                      <td className="dim">vs {game.opponent}{game.date ? `, ${game.date}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
      <h3>Games</h3>
      <table className="stat-table clickable">
        <thead><tr><th>Opponent</th><th>They had</th><th>Result</th><th>Opening</th><th>Speed</th><th>Date</th></tr></thead>
        <tbody>
          {r.games.slice(0, 50).map((g, i) => (
            <tr key={i} onClick={() => R.openPrepGame(g)} title="Open the game">
              <td className="strong">{g.opponent}</td><td>{g.color === 'white' ? 'White' : 'Black'}</td><td>{res(g)}</td>
              <td>{g.opening}</td><td>{g.speed}</td><td className="dim">{g.date}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {r.games.length > 50 && <p className="dim small">Showing the last 50 of {r.games.length} games.</p>}
    </div>
  )
}

/** The fen after playing `path` from the start. */
function fenAfter(path: string[]): { fen: string; last?: string } {
  const pos = positionFromFen(INITIAL_FEN)
  for (const u of path) { const m = parseUci(u); if (!m || !pos.isLegal(m)) break; pos.play(m) }
  return { fen: makeFen(pos.toSetup()), last: path[path.length - 1] }
}

function Tree({ r }: { r: PrepReport }) {
  const color = useStore((s) => s.prep.color)
  const path = useStore((s) => s.prep.path)
  const node = useMemo(() => treeAt(r.games, color, path), [r, color, path])
  const { fen, last } = useMemo(() => fenAfter(path), [path])
  const check = useMemo(() => positionFromFen(fen).isCheck(), [fen])
  const theirTurn = (path.length % 2 === 0) === (color === 'white')
  const sans = node.sans.length ? node.sans : []
  return (
    <>
      <h3>Their opening tree</h3>
      <div className="prep-tree">
        <div className="prep-board">
          <Board fen={fen} lastMove={last} check={check} orientation={color === 'white' ? 'black' : 'white'} onMove={(o, d, promo) => R.prepMove(o + d + (promo ?? ''))} />
        </div>
        <div className="prep-moves">
          <div className="view-tools">
            <div className="seg">
              <button className={color === 'white' ? 'on' : ''} onClick={() => R.setPrepColor('white')}>They have White</button>
              <button className={color === 'black' ? 'on' : ''} onClick={() => R.setPrepColor('black')}>They have Black</button>
            </div>
          </div>
          <div className="prep-path">
            <a onClick={() => R.prepBack(0)}>Start</a>
            {sans.map((s, i) => <a key={i} onClick={() => R.prepBack(i + 1)}>{i % 2 === 0 ? `${i / 2 + 1}.` : ''}{s}</a>)}
          </div>
          <div className="dim small">
            {node.games} game{node.games === 1 ? '' : 's'} reach this position, and they score {pctText(node.score)} from here.
            {node.moves.length > 0 && (theirTurn ? ' Their moves:' : ' What their opponents played:')}
          </div>
          {node.moves.length === 0
            ? <div className="empty-hint">{node.games ? 'Their games leave the tree here.' : 'They have not reached this position.'}</div>
            : (
              <table className="stat-table">
                <thead><tr><th>Move</th><th className="r">Games</th><th className="bar-col">Their result</th><th className="r">Score</th></tr></thead>
                <tbody>{node.moves.map((m) => <MoveRow key={m.uci} m={m} total={node.games} />)}</tbody>
              </table>
            )}
          <div className="form-actions">
            {path.length > 0 && <button onClick={() => R.prepBack(path.length - 1)}>Back</button>}
            <button onClick={() => R.openPrepLine()}>Open this line on a board</button>
          </div>
        </div>
      </div>
    </>
  )
}

function MoveRow({ m, total }: { m: MoveStat; total: number }) {
  return (
    <tr onClick={() => R.prepMove(m.uci)}>
      <td className="mono strong">{m.san}</td>
      <td className="r">{m.games} <span className="dim">{total ? Math.round((m.games / total) * 100) : 0}%</span></td>
      <td className="bar-col"><Wdl w={m.wins} d={m.draws} l={m.losses} /></td>
      <td className="r">{pctText(m.score)}</td>
    </tr>
  )
}

export function Wdl({ w, d, l }: { w: number; d: number; l: number }) {
  const n = w + d + l || 1
  const W = (w / n) * 100, D = (d / n) * 100, L = 100 - W - D
  return <div className="wdl"><i className="w" style={{ width: `${W}%` }}>{W >= 18 ? Math.round(W) : ''}</i><i className="d" style={{ width: `${D}%` }}>{D >= 18 ? Math.round(D) : ''}</i><i className="b" style={{ width: `${L}%` }}>{L >= 18 ? Math.round(L) : ''}</i></div>
}

export function Card({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return <div className="card" title={hint}><div className={'card-value ' + (tone ?? '')}>{value}</div><div className="dim small">{label}</div></div>
}
