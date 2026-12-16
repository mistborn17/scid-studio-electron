import { useEffect, useRef, useState } from 'react'
import { Chessground } from 'chessground'
import type { Api } from 'chessground/api'
import type { Key, Dests } from 'chessground/types'
import type { DrawShape } from 'chessground/draw'
import { chessgroundDests } from 'chessops/compat'
import { needs960 } from '../lib/chess960'
import { positionFromFen } from '../lib/game'
import { useStore } from '../store'
import { getFlip } from '../actions'

interface Props {
  fen: string
  lastMove?: string
  check: boolean
  orientation: 'white' | 'black'
  shapes?: DrawShape[]
  /** Change this to put the pieces back as `fen` says, e.g. after a move that was refused. */
  resetKey?: number
  /** Only this side's pieces can be moved (default: the side to move). */
  movableColor?: 'white' | 'black' | 'none'
  onMove: (orig: string, dest: string, promotion?: string) => void
  /** Arrows and squares the user drew, saved with the position. */
  drawn?: DrawShape[]
  /** Called when the user draws or erases an arrow or a square. */
  onDraw?: (shapes: DrawShape[]) => void
  /** The board's owner keeps its own side (a game, flipped with ⌘F), so the shared trainer flip doesn't apply. */
  ownFlip?: boolean
}

/** Lichess's board (chessground): instant drag and click moves, premove-free analysis mode. */
export function Board({ fen, lastMove, check, orientation: side, shapes, resetKey, movableColor, onMove, drawn, onDraw, ownFlip }: Props) {
  const viewFlip = useStore((s) => s.viewFlip)
  const orientation = !ownFlip && viewFlip ? (side === 'white' ? 'black' : 'white') : side
  const el = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  const moveRef = useRef(onMove)
  moveRef.current = onMove
  const drawRef = useRef(onDraw)
  drawRef.current = onDraw
  const drawnRef = useRef(drawn)
  drawnRef.current = drawn
  const [promo, setPromo] = useState<{ orig: string; dest: string; color: 'white' | 'black' } | null>(null)

  useEffect(() => {
    api.current = Chessground(el.current!, {
      animation: { enabled: true, duration: 120 },
      highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: {} },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
      drawable: { enabled: true, defaultSnapToValidMove: true, eraseOnClick: false, onChange: (sh) => drawRef.current?.(sh.map((x) => ({ ...x }))) },
      coordinates: true
    })
    return () => api.current?.destroy()
  }, [])

  useEffect(() => {
    const pos = positionFromFen(fen)
    const turn = pos.turn
    // In Chess960 the king castles by moving onto its own rook.
    const dests = chessgroundDests(pos, { chess960: needs960(fen) }) as Dests
    const lm = lastMove ? ([lastMove.slice(0, 2), lastMove.slice(2, 4)] as Key[]) : undefined
    api.current?.set({
      fen,
      turnColor: turn,
      orientation,
      check: check ? turn : false,
      lastMove: lm,
      drawable: { shapes: [...(drawnRef.current ?? [])] },
      movable: {
        color: movableColor === 'none' ? undefined : movableColor ?? turn,
        dests,
        events: {
          after: (orig: Key, dest: Key) => {
            const piece = pos.board.get(parseSq(orig))
            const destRank = dest[1]
            if (piece?.role === 'pawn' && (destRank === '8' || destRank === '1')) {
              setPromo({ orig, dest, color: turn })
              return
            }
            moveRef.current(orig, dest)
          }
        }
      }
    })
    setPromo(null)
  }, [fen, lastMove, check, orientation, resetKey, movableColor])

  useEffect(() => { api.current?.setAutoShapes(shapes ?? []) }, [shapes])
  useEffect(() => { api.current?.setShapes([...(drawn ?? [])]) }, [drawn])

  const pick = (role: string) => {
    if (!promo) return
    moveRef.current(promo.orig, promo.dest, role)
    setPromo(null)
  }

  return (
    <div className="board-wrap">
      <div ref={el} className="cg-board-host" />
      {<button className={'board-flip' + (!ownFlip && viewFlip ? ' on' : '')} title="Flip board (⌘F)" aria-label="Flip board" onClick={() => getFlip()}>⇅</button>}
      {promo && (
        <div className="promo" onClick={() => { setPromo(null); api.current?.set({ fen }) }}>
          <div className="promo-choices cg-wrap" onClick={(e) => e.stopPropagation()}>
            {(['q', 'r', 'b', 'n'] as const).map((r) => (
              <button key={r} className="promo-btn" onClick={() => pick(r)} title={({ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' } as const)[r]}>
                {/* @ts-expect-error custom element styled by chessground's piece set */}
                <piece class={`${promo.color} ${({ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' } as const)[r]}`} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function parseSq(k: string): number {
  return (k.charCodeAt(1) - 49) * 8 + (k.charCodeAt(0) - 97)
}
