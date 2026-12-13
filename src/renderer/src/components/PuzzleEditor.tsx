import { useMemo } from 'react'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { useStore } from '../store'
import { studio } from '../api'
import { Board } from './Board'
import { THEMES, themeName, NEW_STATS } from '../lib/puzzle'
import { positionFromFen } from '../lib/game'
import * as P from '../puzzleActions'

const LEVELS = [['easiest', 'Easiest'], ['easier', 'Easier'], ['normal', 'Around my rating'], ['harder', 'Harder'], ['hardest', 'Hardest']]

/** Solve puzzles from the Lichess set, from Lichess online, or from your own mistakes. */
export function PuzzleEditor() {
  const p = useStore((s) => s.puzzle)
  const stats = useStore((s) => s.settings?.puzzleStats ?? NEW_STATS)
  const run = p.run
  const check = useMemo(() => (p.fen ? positionFromFen(p.fen).isCheck() : false), [p.fen])
  const next = run?.solution[p.step]
  const shapes: DrawShape[] = next && p.hint === 1 ? [{ orig: next.slice(0, 2) as Key, brush: 'green' }]
    : next && p.hint === 2 ? [{ orig: next.slice(0, 2) as Key, dest: next.slice(2, 4) as Key, brush: 'green' }] : []
  const done = p.status === 'solved' || p.status === 'shown'
  const tone = p.status === 'wrong' ? 'bad' : p.status === 'solved' && !p.failed ? 'good' : p.status === 'good' ? 'good' : ''

  return (
    <div className="puzzle">
      <div className="board-col"><div className="board-square">
        {run
          ? <Board fen={p.fen} lastMove={p.lastMove} check={check} orientation={run.color} shapes={shapes} resetKey={p.tries} movableColor={p.status === 'play' || p.status === 'wrong' ? run.color : 'none'} onMove={P.puzzleMove} />
          : <div className="puzzle-empty dim">{p.status === 'loading' ? 'Finding a puzzle…' : 'No puzzle loaded'}</div>}
      </div></div>
      <div className="puzzle-side">
        <h2>Puzzles</h2>
        <div className="form-grid">
          <label>Puzzles from
            <select value={p.source} onChange={(e) => P.setPuzzleOptions({ source: e.target.value as typeof p.source })}>
              <option value="lichess">Lichess puzzle set{p.pack ? ` (${p.pack.toLocaleString()})` : ' (not downloaded)'}</option>
              <option value="online">Lichess online</option>
              <option value="mine">My mistakes ({p.mine})</option>
            </select>
          </label>
          {p.source !== 'mine' && (
            <label>Theme
              <select value={p.theme} onChange={(e) => P.setPuzzleOptions({ theme: e.target.value })}>
                {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          )}
          {p.source !== 'mine' && (
            <label>Difficulty
              <select value={p.level} onChange={(e) => P.setPuzzleOptions({ level: e.target.value })}>
                {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          )}
        </div>

        <div className={'puzzle-msg ' + tone} role="status">
          {run && <span className={'turn-dot ' + run.color} />}
          {p.message}
        </div>
        {run?.source === 'mine' && run.played && <div className="dim">In the game you played {run.played}. {run.title}</div>}

        <div className="form-actions">
          {!done && run && <button onClick={P.puzzleHint} disabled={p.status === 'good' || p.hint === 2}>{p.hint ? 'Show the move' : 'Hint'}</button>}
          {!done && run && <button onClick={P.showSolution} disabled={p.status === 'good'}>Show solution</button>}
          <button className={done || !run ? 'primary' : ''} onClick={() => P.nextPuzzle()} disabled={p.status === 'loading'}>Next puzzle</button>
        </div>

        {done && run && (
          <div className="puzzle-info">
            <div>Puzzle rating <b>{run.rating}</b></div>
            {run.themes.length > 0 && <div className="tags">{run.themes.map((t) => <span key={t} className="tag">{themeName(t)}</span>)}</div>}
            {run.opening && <div className="dim">{run.opening}</div>}
            <div className="links">
              <a onClick={P.puzzleAsGame}>Open as a game</a>
              {run.gameUrl && <a onClick={() => studio.app.openExternal(run.gameUrl!)}>See the game on Lichess</a>}
              {run.source === 'mine' && <a onClick={() => P.removeMyPuzzle()}>Remove from my mistakes</a>}
            </div>
          </div>
        )}

        <div className="cards puzzle-stats">
          <div className="card"><div className="card-value">{stats.rating}</div><div className="dim small">Your puzzle rating</div></div>
          <div className="card"><div className="card-value">{stats.streak}</div><div className="dim small">Streak (best {stats.bestStreak})</div></div>
          <div className="card"><div className="card-value">{stats.solved}</div><div className="dim small">Solved</div></div>
          <div className="card"><div className="card-value">{stats.failed}</div><div className="dim small">Missed</div></div>
        </div>

        {p.pack === 0 && (
          <div className="puzzle-download">
            <div className="strong">Lichess puzzle set</div>
            <p className="dim">Lichess shares millions of puzzles for free. Download about 200,000 of the best-liked ones to solve them offline, by theme and rating. It takes a minute or two.</p>
            {p.downloading == null
              ? <button onClick={P.downloadPuzzleSet}>Download puzzles</button>
              : <div className="form-actions"><span className="dim">Saved {p.downloading.toLocaleString()} puzzles…</span><button onClick={P.cancelPuzzleDownload}>Cancel</button></div>}
          </div>
        )}
        <p className="dim small">Puzzles from the <a onClick={() => studio.app.openExternal('https://lichess.org/training')}>Lichess puzzle database</a>, shared by Lichess under CC0.</p>
      </div>
    </div>
  )
}
