import { useMemo, useState } from 'react'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { useStore } from '../store'
import { Board } from './Board'
import { positionFromFen } from '../lib/game'
import { lineText, repStats, whenText, RepCard } from '../lib/repertoire'
import * as Rep from '../repActions'
import * as A from '../actions'

/** Train your opening repertoire, browse it, and check your games against it. */
export function RepertoireEditor() {
  const r = useStore((s) => s.rep)
  const card = r.card
  const now = Date.now()
  const stats = useMemo(() => repStats(r.cards, now), [r.cards, now])
  const check = useMemo(() => (r.fen ? positionFromFen(r.fen).isCheck() : false), [r.fen])
  const shapes: DrawShape[] = card && r.shown && r.status !== 'right' ? [{ orig: card.move.slice(0, 2) as Key, dest: card.move.slice(2, 4) as Key, brush: 'green' }] : []
  const tone = r.status === 'wrong' ? 'bad' : r.status === 'right' ? 'good' : ''
  return (
    <div className="puzzle repertoire">
      <div className="board-col"><div className="board-square">
        {card
          ? <Board fen={r.fen} lastMove={r.lastMove} check={check} orientation={card.color} shapes={shapes} resetKey={r.tries} movableColor={r.status === 'play' || r.status === 'wrong' ? card.color : 'none'} onMove={Rep.repMove} />
          : <div className="puzzle-empty dim">{r.loaded ? 'No position to repeat' : 'Loading your repertoire…'}</div>}
      </div></div>
      <div className="puzzle-side">
        <h2>My repertoire</h2>
        <div className="cards puzzle-stats">
          <Card label="Positions" value={String(stats.total)} hint={`${stats.white} as White, ${stats.black} as Black`} />
          <Card label="Due now" value={String(stats.due)} />
          <Card label="New" value={String(stats.fresh)} />
        </div>
        <div className="form-grid">
          <label>Train
            <select value={r.side} onChange={(e) => Rep.setRepSide(e.target.value as typeof r.side)}>
              <option value="both">White and Black</option>
              <option value="white">White only</option>
              <option value="black">Black only</option>
            </select>
          </label>
        </div>
        <div className={'puzzle-msg ' + tone} role="status">
          {card && <span className={'turn-dot ' + card.color} />}
          {r.message || 'Press Start to repeat your due positions.'}
        </div>
        {card && card.line.length > 0 && <div className="mono small dim">{lineText(card.line)}</div>}
        <div className="form-actions">
          {r.status === 'play' && !r.shown && <button onClick={() => Rep.showRepMove()}>Show my move</button>}
          {(r.status === 'idle' || r.status === 'done') && <button className="primary" onClick={() => Rep.nextRepCard()}>Start</button>}
          {r.status === 'wrong' && <button onClick={() => Rep.nextRepCard()}>Skip</button>}
          {card && <a className="link-btn" onClick={() => Rep.openRepLine(card)}>Open this line</a>}
        </div>
        {(r.session.right > 0 || r.session.wrong > 0) && <div className="dim small">This session: {r.session.right} right, {r.session.wrong} missed.</div>}
        <div className="dim small rep-help">
          To add moves, open a game, put your side at the bottom of the board, and press the repertoire button under the moves, or use the command palette.
        </div>
        <CheckGames />
        <Browse cards={r.cards} now={now} />
      </div>
    </div>
  )
}

function CheckGames() {
  const r = useStore((s) => s.rep)
  const sync = useStore((s) => s.settings?.lichessSync)
  const bases = useStore((s) => s.bases)
  const [source, setSource] = useState<'lichess' | number>('lichess')
  const [player, setPlayer] = useState(sync?.username ?? '')
  const run = () => Rep.checkRepGames({ source: source === 'lichess' ? 'lichess' : 'base', slot: source === 'lichess' ? undefined : source, player, count: 50 })
  return (
    <div className="puzzle-download">
      <h3>Check my games</h3>
      <p className="dim small">Find where your last 50 games left the repertoire.</p>
      <div className="form-grid">
        <label>Games from
          <select value={String(source)} onChange={(e) => setSource(e.target.value === 'lichess' ? 'lichess' : Number(e.target.value))}>
            <option value="lichess">Lichess</option>
            {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
          </select>
        </label>
        <label>Player<input value={player} placeholder="Your name in the games" onChange={(e) => setPlayer(e.target.value)} /></label>
      </div>
      <div className="form-actions">
        <button disabled={r.checking || !player.trim()} onClick={run}>{r.checking ? 'Checking…' : 'Check'}</button>
      </div>
      {r.checkError && <div className="error">{r.checkError}</div>}
      {r.checks && (
        r.checks.length === 0
          ? <p className="dim small">All {r.checked} games stayed in your repertoire, or never reached it.</p>
          : (
            <ul className="rep-checks">
              {r.checks.map((c, i) => (
                <li key={i}>
                  <a onClick={() => A.openPgnAt(c.pgn, c.dev.ply)}>{c.title}</a>
                  <span className={c.dev.kind === 'you' ? 'bad' : 'warn'}>
                    {c.dev.kind === 'you'
                      ? ` You played ${c.dev.moveNo}${c.dev.played}, your repertoire has ${c.dev.expected}.`
                      : ` ${c.dev.moveNo}${c.dev.played} isn't in your repertoire yet.`}
                  </span>
                </li>
              ))}
            </ul>
          )
      )}
    </div>
  )
}

function Browse({ cards, now }: { cards: RepCard[]; now: number }) {
  const [color, setColor] = useState<'white' | 'black'>('white')
  const list = useMemo(() => cards.filter((c) => c.color === color).sort((a, b) => lineText(a.line).localeCompare(lineText(b.line))), [cards, color])
  return (
    <div className="puzzle-download">
      <h3>Browse</h3>
      <div className="view-tools">
        <div className="seg">
          <button className={color === 'white' ? 'on' : ''} onClick={() => setColor('white')}>White</button>
          <button className={color === 'black' ? 'on' : ''} onClick={() => setColor('black')}>Black</button>
        </div>
        {list.length > 0 && <a className="link-btn" onClick={() => Rep.clearRep(color)}>Delete all</a>}
      </div>
      {list.length === 0
        ? <p className="dim small">No {color === 'white' ? 'White' : 'Black'} moves yet.</p>
        : (
          <table className="stat-table rep-list">
            <tbody>
              {list.slice(0, 200).map((c) => (
                <tr key={c.key} onClick={() => Rep.openRepLine(c)} title="Open this line">
                  <td className="mono">{lineText(c.line) || 'Start'}</td>
                  <td className="mono strong">{c.san}</td>
                  <td className="dim">{c.reps ? whenText(c.due, now) : 'new'}</td>
                  <td><span className="tab-close" title="Remove this position" onClick={(e) => { e.stopPropagation(); Rep.removeRepCard(c) }}>✕</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {list.length > 200 && <p className="dim small">Showing 200 of {list.length} positions.</p>}
    </div>
  )
}

function Card({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="card" title={hint}><div className="card-value">{value}</div><div className="dim small">{label}</div></div>
}
