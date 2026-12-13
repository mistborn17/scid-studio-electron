import { useRef } from 'react'
import { useStore } from '../store'
import { SetupBoard } from './SetupBoard'
import { PALETTE, canCastle, epOptions, problem, toFen } from '../lib/setup'
import * as Su from '../setupActions'

const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' }

/** Set up any position: drag pieces on, pick the side to move and castling, then play, analyse or search it. */
export function SetupEditor() {
  const s = useStore((x) => x.setup)
  const p = s.pos
  const drag = useRef<((piece: string, e: MouseEvent | TouchEvent) => void) | null>(null)
  const fen = toFen(p)
  const why = problem(p)
  const eps = epOptions(p)

  const palette = (color: 'w' | 'b') => (
    <div className="setup-palette cg-wrap">
      {PALETTE.map((r) => {
        const id = color + r
        return (
          <button
            key={id}
            className={'spare' + (s.tool === id ? ' on' : '')}
            title={`${color === 'w' ? 'White' : 'Black'} ${NAMES[r]}: click to pick, or drag onto the board`}
            aria-label={`${color === 'w' ? 'White' : 'Black'} ${NAMES[r]}`}
            onClick={() => Su.setTool(s.tool === id ? 'move' : id)}
            onMouseDown={(e) => { if (s.tool === 'move') drag.current?.(id, e.nativeEvent) }}
          >
            <piece className={`${color === 'w' ? 'white' : 'black'} ${NAMES[r]}`} />
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="puzzle setup">
      <div className="board-col">
        {palette(s.orientation === 'white' ? 'b' : 'w')}
        <div className="board-square">
          <SetupBoard board={p.board} orientation={s.orientation} tool={s.tool} onChange={Su.boardChanged} onSquare={Su.squareClicked} onReady={(d) => { drag.current = d }} />
        </div>
        {palette(s.orientation === 'white' ? 'w' : 'b')}
      </div>
      <div className="puzzle-side">
        <h2>Set up a position</h2>
        <div className="seg" role="group" aria-label="Board tool">
          <button className={s.tool === 'move' ? 'on' : ''} onClick={() => Su.setTool('move')}>Move pieces</button>
          <button className={s.tool === 'erase' ? 'on' : ''} onClick={() => Su.setTool('erase')}>Erase</button>
        </div>
        <p className="dim small">Drag pieces from the rows above and below the board, or pick one and click squares. Drag a piece off the board to remove it.</p>

        <div className="form-grid">
          <label>Side to move
            <select value={p.turn} onChange={(e) => Su.setTurn(e.target.value as 'w' | 'b')}>
              <option value="w">White</option>
              <option value="b">Black</option>
            </select>
          </label>
          <label>Move number
            <input type="number" min={1} value={p.fullmove} onChange={(e) => Su.setMoveNumber(Number(e.target.value))} />
          </label>
          <label>En passant
            <select value={eps.includes(p.ep) ? p.ep : '-'} onChange={(e) => Su.setEp(e.target.value)} disabled={!eps.length}>
              <option value="-">None</option>
              {eps.map((sq) => <option key={sq} value={sq}>{sq}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="setup-castling">
          <legend>Castling</legend>
          {([['K', 'White O-O'], ['Q', 'White O-O-O'], ['k', 'Black O-O'], ['q', 'Black O-O-O']] as const).map(([r, label]) => (
            <label key={r} className="check">
              <input type="checkbox" checked={p.castling.includes(r) && canCastle(p, r)} disabled={!canCastle(p, r)} onChange={(e) => Su.toggleCastling(r, e.target.checked)} /> {label}
            </label>
          ))}
        </fieldset>

        <div className="form-actions">
          <button onClick={Su.startPosition}>Start position</button>
          <button onClick={Su.clearBoard}>Clear board</button>
          <button onClick={Su.flipSetup}>Flip board</button>
          <button onClick={Su.swapSetup} title="Swap the colours of all pieces">Swap colours</button>
        </div>

        <label className="setup-fen">FEN
          <div className="fen-row">
            <input className="mono" value={s.fenText || fen} onChange={(e) => Su.setFenText(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') Su.loadFenText() }} />
            {s.fenText ? <button onClick={Su.loadFenText}>Load</button> : <button onClick={Su.copySetupFen}>Copy</button>}
          </div>
        </label>
        {s.fenError && <div className="error">{s.fenError}</div>}
        {why && <div className="puzzle-msg bad" role="status">{why}</div>}

        <div className="form-actions">
          <button className="primary" disabled={!!why} onClick={Su.playFromSetup}>Open as a new game</button>
          <button disabled={!!why} onClick={Su.searchSetup}>Find games with this position</button>
        </div>
      </div>
    </div>
  )
}
