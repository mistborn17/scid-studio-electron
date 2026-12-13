import { getState, setState, focusGame, SetupState, SetupTool } from './store'
import { openModel, singleTab, searchBase, searchSlot, toastError } from './actions'
import { GameModel } from './lib/game'
import { fromFen, toFen, problem, place, swapColors, startSetup, EMPTY_BOARD_FEN, SetupPos } from './lib/setup'
import { positionQuery } from './lib/search'
import { chess960Fen, randomChess960 } from './lib/chess960'

const patch = (p: Partial<SetupState>) => setState((s) => ({ setup: { ...s.setup, ...p } }))
const setup = () => getState().setup
const setPos = (p: Partial<SetupPos>) => patch({ pos: { ...setup().pos, ...p }, fenError: '' })

/** Opens the position editor, starting from the current game's position (or the start). */
export function openSetup() {
  const g = focusGame()
  const fresh = !getState().tabs.some((t) => t.kind === 'setup')
  const from = g ? fromFen(g.cursor.fen) : null
  if (fresh || from) patch({ pos: from ?? startSetup(), tool: 'move', fenText: '', fenError: '', orientation: getState().flipped ? 'black' : 'white' })
  singleTab('setup')
}

export function setTool(tool: SetupTool) { patch({ tool }) }

/** The board after chessground moved or removed a piece. */
export function boardChanged(board: string) { if (board !== setup().pos.board) setPos({ board }) }

/** A click on a square with a piece or the eraser picked. */
export function squareClicked(square: string) {
  const s = setup()
  if (s.tool === 'move') return
  setPos({ board: place(s.pos.board, square, s.tool === 'erase' ? null : s.tool) })
}

export function setTurn(turn: 'w' | 'b') { setPos({ turn }) }
export function toggleCastling(right: 'K' | 'Q' | 'k' | 'q', on: boolean) {
  const c = setup().pos.castling.replace('-', '')
  setPos({ castling: on ? (c.includes(right) ? c : c + right) : c.replace(right, '') || '-' })
}
export function setEp(ep: string) { setPos({ ep }) }
export function setMoveNumber(fullmove: number) { setPos({ fullmove: Math.max(1, Math.floor(fullmove) || 1) }) }

export function startPosition() { patch({ pos: startSetup(), fenError: '' }) }
/** Sets up Chess960 start position `n`, or a random one. */
export function chess960Position(n: number = randomChess960()) {
  patch({ pos: { ...fromFen(chess960Fen(n))!, chess960: true }, fenError: '', fenText: '' })
}
export function setChess960(on: boolean) { setPos({ chess960: on }) }
export function clearBoard() { setPos({ board: EMPTY_BOARD_FEN, castling: '-', ep: '-' }) }
export function flipSetup() { patch({ orientation: setup().orientation === 'white' ? 'black' : 'white' }) }
/** Swaps the colours of all pieces, so the same position can be studied from the other side. */
export function swapSetup() {
  const p = setup().pos
  const c = p.castling === '-' ? '-' : p.castling.replace(/[KQkq]/g, (x) => (x === x.toUpperCase() ? x.toLowerCase() : x.toUpperCase()))
  setPos({ board: swapColors(p.board), turn: p.turn === 'w' ? 'b' : 'w', castling: c, ep: '-' })
}

export function setFenText(fenText: string) { patch({ fenText, fenError: '' }) }
/** Loads the typed FEN onto the board. */
export function loadFenText() {
  const p = fromFen(setup().fenText)
  if (!p) { patch({ fenError: 'That isn’t a FEN this app can read.' }); return }
  patch({ pos: p, fenText: '', fenError: '' })
}

/** The FEN of the position, once it can be played from. */
function readyFen(): string | null {
  const p = setup().pos
  const why = problem(p)
  if (why) { toastError(why); return null }
  return toFen(p)
}

/** Opens a new game from the position, to play through or analyse. */
export function playFromSetup() {
  const fen = readyFen()
  if (!fen) return
  const m = new GameModel(fen)
  if (setup().pos.chess960) m.headers.set('Variant', 'Chess960')
  openModel(m)
}

/** Finds the games in a database that reach the position. */
export function searchSetup() {
  const fen = readyFen()
  if (!fen) return
  const slot = searchSlot()
  if (slot == null) { toastError('Open a database to search first.'); return }
  searchBase(slot, positionQuery(fen))
}

export function copySetupFen() {
  void navigator.clipboard.writeText(toFen(setup().pos))
}
