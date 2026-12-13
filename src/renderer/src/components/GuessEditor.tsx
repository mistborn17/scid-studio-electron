import { useEffect, useMemo } from 'react'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { useStore } from '../store'
import { Board } from './Board'
import { summarize } from '../lib/guess'
import * as Gu from '../guessActions'

const ELOS = [0, 2200, 2400, 2500, 2600, 2700]
/** An arrow for a move; castling is stored king-takes-rook, so point it at the king's square instead. */
export function arrow(uci: string, brush: string, san = ''): DrawShape {
  const rank = uci[1]
  const dest = san.startsWith('O-O-O') ? `c${rank}` : san.startsWith('O-O') ? `g${rank}` : uci.slice(2, 4)
  return { orig: uci.slice(0, 2) as Key, dest: dest as Key, brush }
}

/** Guess the move: play through a master game from one side and score each move against the master's. */
export function GuessEditor() {
  const p = useStore((s) => s.guess)
  const bases = useStore((s) => s.bases.filter((b) => b.numGames > 0))
  const hasGame = useStore((s) => s.tabs.some((t) => t.kind === 'game'))
  const engine = useStore((s) => !!s.settings?.engines.length)
  const node = p.node
  const sum = summarize(p.results)
  const slot = Gu.guessSlot()
  const live = p.status === 'guess' || p.status === 'checking' || p.status === 'reveal'

  const shapes = useMemo<DrawShape[]>(() => {
    if (p.status !== 'reveal' || !node?.uci) return []
    const yours = p.results[p.results.length - 1]?.guess ?? ''
    return [arrow(node.uci, 'green', node.san), ...(p.missed ? [arrow(p.missed, 'red', yours)] : [])]
  }, [p.status, node, p.missed, p.results])

  // Enter or → goes on after the master's move is shown.
  useEffect(() => {
    if (p.status !== 'reveal') return
    const on = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); Gu.nextGuess() } }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [p.status])

  const h = p.model?.headers
  const year = h?.get('Date')?.slice(0, 4).replace(/\?/g, '')
  const title = h ? `${h.get('White') ?? '?'} – ${h.get('Black') ?? '?'}` : ''
  const sub = h ? [h.get('Event'), year].filter((x) => x && x !== '?').join(', ') : ''

  return (
    <div className="puzzle play guess">
      <div className="board-col"><div className="board-square">
        {node
          ? <Board fen={node.fen} lastMove={node.uci || undefined} check={node.check} orientation={p.side} resetKey={p.rev} shapes={shapes} movableColor={p.status === 'guess' ? p.side : 'none'} onMove={Gu.guessMove} />
          : <div className="puzzle-empty dim">Pick where the games come from, then start</div>}
      </div></div>
      <div className="puzzle-side">
        <h2>Guess the move</h2>
        {p.model && (
          <div>
            <div className="strong">{title}</div>
            {sub && <div className="dim small">{sub}</div>}
          </div>
        )}
        {p.model && <div className={'puzzle-msg ' + p.tone} role="status">{p.status === 'checking' && <span className="spinner" />}{p.message}</div>}
        {p.error && <div className="error">{p.error}</div>}
        {p.model && (
          <div className="cards">
            <div className="card"><div className="card-value">{sum.points}<span className="dim small"> / {sum.max}</span></div><div className="dim small">Points</div></div>
            <div className="card"><div className="card-value">{sum.matches}<span className="dim small"> / {sum.moves}</span></div><div className="dim small">Master's moves found</div></div>
            <div className="card"><div className={'card-value ' + (sum.moves ? (sum.percent >= 60 ? 'good' : sum.percent < 40 ? 'bad' : '') : '')}>{sum.moves ? `${sum.percent}%` : '–'}</div><div className="dim small">Score</div></div>
          </div>
        )}
        {live && (
          <div className="form-actions">
            {p.status === 'reveal'
              ? <button className="primary" onClick={Gu.nextGuess} title="Enter or →">Next move</button>
              : <button onClick={Gu.showMove} disabled={p.status !== 'guess'}>Show the move</button>}
            <button onClick={() => { if (confirm('Stop this game? Your score so far is dropped.')) Gu.stopGuess() }}>Stop</button>
          </div>
        )}
        {p.status === 'done' && (
          <div className="form-actions">
            <button className="primary" onClick={Gu.startGuess}>Another game</button>
            <button onClick={Gu.openGuessGame}>Open the game</button>
          </div>
        )}
        {p.results.length > 0 && (
          <table className="stat-table guess-table">
            <thead><tr><th>Move</th><th>Master</th><th>You</th><th className="r">Points</th></tr></thead>
            <tbody>
              {[...p.results].reverse().map((r) => (
                <tr key={r.ply} className={r.match ? 'hit' : r.points ? '' : 'miss'}>
                  <td className="dim">{r.label}</td><td className="strong">{r.master}</td><td>{r.guess || <span className="dim">shown</span>}</td><td className="r">{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {!live && p.status !== 'loading' && (
          <div className="play-setup">
            <div className="form-grid">
              <label>Games from
                <select value={p.source === 'open' ? 'open' : String(slot ?? '')} onChange={(e) => e.target.value === 'open' ? Gu.setGuessOptions({ source: 'open' }) : Gu.setGuessOptions({ source: 'base', slot: Number(e.target.value) })}>
                  {bases.map((b) => <option key={b.slot} value={b.slot}>{b.name} ({b.numGames.toLocaleString()} games)</option>)}
                  {!bases.length && <option value="">No database open</option>}
                  {hasGame && <option value="open">The game I have open</option>}
                </select>
              </label>
              {p.source === 'base' && (
                <label>Players rated
                  <select value={p.minElo} onChange={(e) => Gu.setGuessOptions({ minElo: Number(e.target.value) })}>
                    {ELOS.map((e) => <option key={e} value={e}>{e ? `${e} or more` : 'Any rating'}</option>)}
                  </select>
                </label>
              )}
              <label>You guess for
                <select value={p.pick} onChange={(e) => Gu.setGuessOptions({ pick: e.target.value as typeof p.pick })}>
                  <option value="winner">The side that won</option>
                  <option value="white">White</option>
                  <option value="black">Black</option>
                </select>
              </label>
            </div>
            <div className="form-actions">
              <button className={p.model ? '' : 'primary'} onClick={Gu.startGuess}>{p.model ? 'New game' : 'Start'}</button>
            </div>
            <p className="dim small">
              The master's move scores 3. {engine ? 'Another move scores 2 if the engine rates it as good, 1 if it is a little worse, and 0 otherwise.' : 'Add an engine, such as the built-in Stockfish, to get points for other good moves too.'}
            </p>
          </div>
        )}
        {p.status === 'loading' && <div className="dim"><span className="spinner" /> Finding a game…</div>}
      </div>
    </div>
  )
}
