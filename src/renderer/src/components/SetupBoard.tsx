import { useEffect, useRef } from 'react'
import { Chessground } from 'chessground'
import type { Api } from 'chessground/api'
import type { Key } from 'chessground/types'

interface Props {
  board: string
  orientation: 'white' | 'black'
  /** With 'move' pieces are dragged freely; otherwise a click calls onSquare. */
  tool: string
  onChange: (board: string) => void
  onSquare: (square: string) => void
  /** Gets a function that starts dragging a new piece onto the board. */
  onReady?: (drag: (piece: string, e: MouseEvent | TouchEvent) => void) => void
}

const ROLES: Record<string, 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn'> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' }

/** A board where pieces go anywhere: for setting up a position. */
export function SetupBoard({ board, orientation, tool, onChange, onSquare, onReady }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  const cb = useRef({ onChange, onSquare })
  cb.current = { onChange, onSquare }

  useEffect(() => {
    const a = Chessground(el.current!, {
      fen: board,
      orientation,
      coordinates: true,
      animation: { enabled: false },
      highlight: { lastMove: false, check: false },
      movable: { free: true, color: 'both', showDests: false },
      premovable: { enabled: false },
      draggable: { enabled: true, deleteOnDropOff: true, showGhost: true },
      drawable: { enabled: false },
      events: {
        change: () => cb.current.onChange(a.getFen()),
        select: (key: Key) => cb.current.onSquare(key)
      }
    })
    api.current = a
    onReady?.((piece, e) => a.dragNewPiece({ color: piece[0] === 'w' ? 'white' : 'black', role: ROLES[piece[1]] }, e, true))
    return () => a.destroy()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const moving = tool === 'move'
    api.current?.set({
      fen: board,
      orientation,
      selected: undefined,
      movable: { free: true, color: moving ? 'both' : undefined },
      draggable: { enabled: moving }
    })
  }, [board, orientation, tool])

  return <div ref={el} className="cg-board-host setup-board" />
}
