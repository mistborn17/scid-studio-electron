import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { cg } from './cg-mock'
import { getState, setState, activeTab, GameTab, ListTab } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/setup'
import * as Su from '../../src/renderer/src/setupActions'
import * as A from '../../src/renderer/src/actions'
import { runCommand } from '../../src/renderer/src/commands'
import { App } from '../../src/renderer/src/App'
import { SetupEditor } from '../../src/renderer/src/components/SetupEditor'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const KK = '4k3/8/8/8/8/8/8/4K3'
const su = () => getState().setup
const fen = () => L.toFen(su().pos)

describe('position rules', () => {
  it('reads and writes FENs, keeping only castling and en passant the board allows', () => {
    expect(L.toFen(L.startSetup())).toBe(START)
    expect(L.fromFen('')).toBeNull()
    expect(L.fromFen('nonsense here')).toBeNull()
    expect(L.fromFen('xx')).toBeNull()
    expect(L.fromFen(KK)).toMatchObject({ board: KK, turn: 'w', castling: '-' })
    const sic = L.fromFen('rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2')!
    expect(sic).toMatchObject({ turn: 'w', castling: 'KQkq', ep: 'c6', fullmove: 2 })
    expect(L.epOptions(sic)).toEqual(['c6'])
    expect(L.toFen(sic)).toBe('rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2')
    expect(L.toFen({ ...sic, ep: 'e6' })).toContain(' KQkq - 0 2')
    expect(L.epOptions({ ...L.fromFen('4k3/8/8/8/3P4/8/8/4K3 b - - 0 1')! })).toEqual(['d3'])
    const noRooks = { ...L.startSetup(), board: 'rnbqkbn1/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR' }
    expect(L.validCastling(noRooks)).toBe('Kq')
    expect(L.canCastle(noRooks, 'Q')).toBe(false)
    expect(L.validCastling({ ...L.startSetup(), castling: '-' })).toBe('-')
    expect(L.toFen({ ...L.startSetup(), halfmove: -3, fullmove: 0 })).toBe(START)
  })

  it('says why a position cannot be played', () => {
    expect(L.problem(L.startSetup())).toBeNull()
    expect(L.problem({ ...L.startSetup(), board: L.EMPTY_BOARD_FEN })).toMatch(/empty/)
    expect(L.problem({ ...L.startSetup(), board: '8/8/8/8/8/8/8/4K3' })).toMatch(/one king/)
    expect(L.problem({ ...L.startSetup(), board: 'P3k3/8/8/8/8/8/8/4K3' })).toMatch(/Pawns/)
    expect(L.problem({ ...L.startSetup(), board: '4k3/4R3/8/8/8/8/8/4K3' })).toMatch(/just moved is in check/)
  })

  it('puts pieces down, removes them and swaps colours', () => {
    expect(L.place(KK, 'd4', 'wN')).toBe('4k3/8/8/8/3N4/8/8/4K3')
    expect(L.place(KK, 'a8', 'bq')).toBe('q3k3/8/8/8/8/8/8/4K3')
    expect(L.place(KK, 'e8', null)).toBe('8/8/8/8/8/8/8/4K3')
    expect(L.swapColors('4k3/8/8/8/3N4/8/8/4K3')).toBe('4k3/8/8/3n4/8/8/8/4K3')
  })
})

describe('the position editor', () => {
  it('starts from the current game, or the start position', () => {
    Su.openSetup()
    expect(activeTab(getState())?.kind).toBe('setup')
    expect(fen()).toBe(START)
    A.loadPgnText('1. e4 c5 *')
    setState({ flipped: true })
    Su.openSetup()
    expect(fen()).toBe('rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2')
    expect(su().orientation).toBe('black')
    // Reopening without a game keeps what you set up.
    Su.clearBoard()
    setState({ tabs: getState().tabs.filter((t) => t.kind === 'setup'), lastGameId: null })
    Su.openSetup()
    expect(su().pos.board).toBe(L.EMPTY_BOARD_FEN)
  })

  it('edits the board, side to move, castling, en passant and move number', () => {
    Su.openSetup()
    Su.squareClicked('e4')
    expect(su().pos.board).toBe(L.INITIAL_BOARD_FEN)
    Su.setTool('wQ')
    Su.squareClicked('e4')
    expect(su().pos.board).toBe('rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNBQKBNR')
    Su.setTool('erase')
    Su.squareClicked('e4')
    Su.squareClicked('h1')
    expect(fen()).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1')
    Su.boardChanged(su().pos.board)
    Su.boardChanged('4k3/8/8/8/8/8/8/R3K2R')
    Su.setTurn('b')
    Su.toggleCastling('K', false)
    Su.toggleCastling('Q', false)
    Su.toggleCastling('k', false)
    Su.toggleCastling('q', false)
    expect(su().pos.castling).toBe('-')
    Su.toggleCastling('K', true)
    Su.toggleCastling('K', true)
    expect(fen()).toBe('4k3/8/8/8/8/8/8/R3K2R b K - 0 1')
    Su.setMoveNumber(12.7)
    expect(su().pos.fullmove).toBe(12)
    Su.setMoveNumber(NaN)
    expect(su().pos.fullmove).toBe(1)
    Su.setEp('e3')
    expect(su().pos.ep).toBe('e3')
    Su.flipSetup()
    expect(su().orientation).toBe('black')
    Su.swapSetup()
    expect(fen()).toBe('r3k2r/8/8/8/8/8/8/4K3 w k - 0 1')
    Su.toggleCastling('k', false)
    Su.swapSetup()
    expect(su().pos.castling).toBe('-')
    Su.startPosition()
    expect(fen()).toBe(START)
  })

  it('loads a typed FEN', () => {
    Su.setFenText('bad fen')
    Su.loadFenText()
    expect(su().fenError).toMatch(/isn’t a FEN/)
    Su.setFenText(KK)
    expect(su().fenError).toBe('')
    Su.loadFenText()
    expect(su()).toMatchObject({ fenText: '', pos: { board: KK } })
  })

  it('opens the position as a game, or searches for it', () => {
    Su.clearBoard()
    Su.playFromSetup()
    expect(getState().toast?.text).toMatch(/empty/)
    Su.startPosition()
    Su.boardChanged('4k3/8/8/8/8/8/8/4K2R')
    Su.searchSetup()
    expect(getState().toast?.text).toMatch(/Open a database/)
    Su.playFromSetup()
    const g = activeTab(getState()) as GameTab
    expect(g.kind).toBe('game')
    expect(g.model.startFen).toBe('4k3/8/8/8/8/8/8/4K2R w K - 0 1')
    setState({ bases: [{ slot: 2, name: 'db', file: '/db', numGames: 9, filterCount: 9, readOnly: false, clipbase: false }] })
    Su.searchSetup()
    expect((activeTab(getState()) as ListTab).filter).toBe('fen:"4k3/8/8/8/8/8/8/4K2R w K - 0 1"')
    Su.clearBoard()
    Su.searchSetup()
    expect(getState().toast?.text).toMatch(/empty/)
  })

  it('draws the editor and wires up the board and the spare pieces', async () => {
    Su.openSetup()
    cg.configs.length = 0; cg.sets.length = 0; cg.drags.length = 0
    render(<SetupEditor />)
    const config = cg.configs.at(-1)
    expect(config.movable).toMatchObject({ free: true, color: 'both' })
    // Dragging a piece on the board.
    cg.fen = '4k3/8/8/8/8/8/8/4K3'
    act(() => config.events.change())
    expect(su().pos.board).toBe(KK)
    // Dragging a spare piece on.
    fireEvent.mouseDown(screen.getByLabelText('White queen'))
    expect(cg.drags.at(-1)).toMatchObject({ piece: { color: 'white', role: 'queen' }, force: true })
    fireEvent.mouseDown(screen.getByLabelText('Black knight'))
    expect(cg.drags.at(-1).piece).toEqual({ color: 'black', role: 'knight' })
    // Picking a piece and clicking squares.
    fireEvent.click(screen.getByLabelText('Black rook'))
    expect(su().tool).toBe('bR')
    expect(cg.sets.at(-1)).toMatchObject({ movable: { color: undefined }, draggable: { enabled: false } })
    const drags = cg.drags.length
    fireEvent.mouseDown(screen.getByLabelText('Black rook'))
    expect(cg.drags.length).toBe(drags)
    act(() => config.events.select('a8'))
    expect(su().pos.board).toBe('r3k3/8/8/8/8/8/8/4K3')
    fireEvent.click(screen.getByLabelText('Black rook'))
    expect(su().tool).toBe('move')
    fireEvent.click(screen.getByText('Erase'))
    expect(su().tool).toBe('erase')
    fireEvent.click(screen.getByText('Move pieces'))
    // Options.
    fireEvent.change(screen.getByLabelText('Side to move'), { target: { value: 'b' } })
    expect(su().pos.turn).toBe('b')
    fireEvent.change(screen.getByLabelText('Move number'), { target: { value: '30' } })
    expect(su().pos.fullmove).toBe(30)
    const oo = screen.getByLabelText('Black O-O-O') as HTMLInputElement
    expect(oo.disabled).toBe(false)
    fireEvent.click(oo)
    expect(su().pos.castling).toBe('KQk')
    expect((screen.getByLabelText('White O-O') as HTMLInputElement).disabled).toBe(true)
    // En passant, once a pawn could have just moved two squares.
    act(() => Su.boardChanged('r3k3/8/8/8/3P4/8/8/4K3'))
    fireEvent.change(screen.getByLabelText('En passant'), { target: { value: 'd3' } })
    expect(fen()).toBe('r3k3/8/8/8/3P4/8/8/4K3 b - d3 0 30')
    for (const b of ['Start position', 'Clear board', 'Flip board', 'Swap colours']) fireEvent.click(screen.getByText(b))
    expect(screen.getByText('The board is empty.')).toBeTruthy()
    expect((screen.getByText('Open as a new game') as HTMLButtonElement).disabled).toBe(true)
    // The FEN box: copy, or type and load.
    fireEvent.click(screen.getByText('Copy'))
    expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith(fen())
    const box = screen.getByDisplayValue(fen())
    fireEvent.change(box, { target: { value: START } })
    fireEvent.keyDown(box, { key: 'a' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(fen()).toBe(START)
    fireEvent.change(screen.getByDisplayValue(START), { target: { value: 'oops' } })
    fireEvent.click(screen.getByText('Load'))
    expect(screen.getByText('That isn’t a FEN this app can read.')).toBeTruthy()
    act(() => Su.setFenText(''))
    fireEvent.click(screen.getByText('Find games with this position'))
    fireEvent.click(screen.getByText('Open as a new game'))
    expect(activeTab(getState())?.kind).toBe('game')
  })

  it('opens from the app, the command palette and the game toolbar', () => {
    render(<App />)
    fireEvent.click(screen.getByText('Set up a position…'))
    expect(activeTab(getState())?.kind).toBe('setup')
    expect(document.title).toBe('Set up a position — Scid Studio')
    expect(document.querySelector('.tab.on')?.textContent).toContain('Set up position')
    A.closeTab('setup')
    runCommand('setup.open')
    expect(activeTab(getState())?.kind).toBe('setup')
    act(() => A.newGame())
    fireEvent.click(screen.getByTitle('Set up a position from here (⌘⇧N)'))
    expect(activeTab(getState())?.kind).toBe('setup')
  })
})
