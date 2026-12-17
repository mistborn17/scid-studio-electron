import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { Board } from './Board'
import type { MoveNode } from '../lib/game'
import { PLAY_LEVELS, TIME_CONTROLS, clockText, playLevel } from '../lib/play'
import * as Pl from '../playActions'

/** Play a game against an engine at a level you choose, with or without a clock. */
export function PlayEditor() {
  const p = useStore((s) => s.play)
  const engines = useStore((s) => s.settings?.engines ?? [])
  const activeEngine = useStore((s) => s.activeEngine)
  const engineId = p.engineId ?? activeEngine ?? engines[0]?.id ?? ''
  const node = p.node
  const moves = useMemo(() => (p.model && node ? p.model.path(node) : []), [p.model, node, p.rev])
  const live = p.status === 'you' || p.status === 'thinking'
  const [, tick] = useState(0)
  useEffect(() => {
    if (!p.clocks || !live) return
    const t = setInterval(() => tick((n) => n + 1), 200)
    return () => clearInterval(t)
  }, [p.clocks, live])
  const turn = node ? (node.fen.split(' ')[1] === 'w' ? 'white' : 'black') : 'white'
  const clock = (side: 'white' | 'black') => {
    if (!p.clocks) return null
    const ms = live && turn === side ? p.clocks[side] - (Date.now() - p.turnStarted) : p.clocks[side]
    return <div className={'play-clock' + (live && turn === side ? ' running' : '') + (ms < 20000 ? ' low' : '')}>{clockText(ms)}</div>
  }
  const opp = p.color === 'white' ? 'black' : 'white'
  const names = p.model ? { white: p.model.headers.get('White') ?? '', black: p.model.headers.get('Black') ?? '' } : null
  const tone = p.status === 'over' ? (/You win|Well played/.test(p.message) ? 'good' : /draw/.test(p.message) ? '' : 'bad') : p.error ? 'bad' : ''

  return (
    <div className="puzzle play">
      <div className="board-col"><div className="board-square">
        {node
          ? <Board fen={node.fen} lastMove={node.uci || undefined} check={node.check} orientation={p.color} resetKey={p.rev} movableColor={p.status === 'you' ? p.color : 'none'} onMove={Pl.playerMove} />
          : <div className="puzzle-empty dim">Choose your settings and start a game</div>}
      </div></div>
      <div className="puzzle-side">
        <h2>Play the engine</h2>
        {names && (
          <div className="play-players">
            <div className="play-player"><span className={'turn-dot ' + opp} /><span className="grow">{names[opp]}</span>{clock(opp)}</div>
            <div className="play-player"><span className={'turn-dot ' + p.color} /><span className="grow">{names[p.color]}</span>{clock(p.color)}</div>
          </div>
        )}
        {p.model && <div className={'puzzle-msg ' + tone} role="status">{p.message}</div>}
        {p.error && <div className="error">{p.error}</div>}
        {live && (
          <div className="form-actions">
            {p.error && <button className="primary" onClick={() => Pl.engineMove()}>Try again</button>}
            <button onClick={Pl.takeBack} disabled={!Pl.canTakeBack(p)}>Take back</button>
            <button onClick={() => { if (confirm('Resign this game?')) Pl.resignPlay() }}>Resign</button>
          </div>
        )}
        {p.status === 'over' && (
          <div className="form-actions">
            <button className="primary" onClick={Pl.newPlayGame}>Play again</button>
            <button onClick={Pl.takeBack} disabled={!Pl.canTakeBack(p)}>Take back</button>
            <button onClick={Pl.openPlayedGame}>Open as a game</button>
          </div>
        )}
        {moves.length > 0 && <MoveList moves={moves} />}

        {!live && (
          <div className="play-setup">
            <div className="form-grid">
              <label>You play
                <select value={p.pick} onChange={(e) => Pl.setPlayOptions({ pick: e.target.value as typeof p.pick })}>
                  <option value="white">White</option>
                  <option value="black">Black</option>
                  <option value="random">Either, at random</option>
                </select>
              </label>
              <label>Chess
                <select value={p.variant} onChange={(e) => Pl.setPlayOptions({ variant: e.target.value as typeof p.variant })}>
                  <option value="standard">Standard</option>
                  <option value="chess960">Chess960 (random start)</option>
                </select>
              </label>
              <label>Level
                <select value={p.level} onChange={(e) => Pl.setPlayOptions({ level: Number(e.target.value) })}>
                  {PLAY_LEVELS.map((l) => <option key={l.level} value={l.level}>{l.level} ({l.label})</option>)}
                </select>
              </label>
              <label>Clock
                <select value={p.tc} onChange={(e) => Pl.setPlayOptions({ tc: e.target.value })}>
                  {TIME_CONTROLS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
              <label>Engine
                <select value={engineId} onChange={(e) => Pl.setPlayOptions({ engineId: e.target.value })} disabled={!engines.length}>
                  {engines.length ? engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>) : <option value="">No engine yet</option>}
                </select>
              </label>
            </div>
            <div className="form-actions">
              <button className={p.model ? '' : 'primary'} onClick={Pl.newPlayGame}>New game</button>
            </div>
            <p className="dim small">Level {p.level} plays at {playLevel(p.level).label}. The ratings are rough: an engine that limits itself still plays very differently from a person.</p>
          </div>
        )}
      </div>
    </div>
  )
}

export function MoveList({ moves }: { moves: MoveNode[] }) {
  const rows: { no: number; w?: string; b?: string }[] = []
  for (const m of moves) {
    const no = Math.ceil(m.ply / 2)
    const white = m.ply % 2 === 1
    if (white || !rows.length || rows[rows.length - 1].no !== no) rows.push({ no })
    rows[rows.length - 1][white ? 'w' : 'b'] = m.san
  }
  // Keep the newest move in view, unless you've scrolled up to read earlier ones.
  const box = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  useEffect(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight }, [moves.length])
  const onScroll = () => { const el = box.current; if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24 }
  return (
    <div className="play-moves mono" ref={box} onScroll={onScroll}>
      {rows.map((r) => <div key={r.no} className="play-move-row"><span className="dim">{r.no}.</span><span>{r.w ?? '…'}</span><span>{r.b ?? ''}</span></div>)}
    </div>
  )
}
