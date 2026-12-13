import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { cg } from './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab, focusGame, GameTab } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/puzzle'
import * as P from '../../src/renderer/src/puzzleActions'
import { mistakePuzzles, reviewGame } from '../../src/renderer/src/lib/review'
import { GameModel } from '../../src/renderer/src/lib/game'
import { PuzzleEditor } from '../../src/renderer/src/components/PuzzleEditor'

const S = studio as any
const flush = () => new Promise((r) => setTimeout(r, 0))
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const MATE = { id: 'm1', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', moves: ['g8f6', 'h5f7'], rating: 1500, themes: ['mateIn1'], source: 'lichess' as const, opening: 'Kings Pawn', gameUrl: 'https://lichess.org/x#6' }
const LONG = { id: 'l1', fen: START, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], rating: 1200, themes: ['opening'], source: 'lichess' as const }
const MINE = { id: 'me1', fen: START, moves: ['e2e4'], rating: 1400, themes: ['blunder'], source: 'mine' as const, title: 'A – B, move 1.', played: 'a3' }

describe('puzzle rules', () => {
  it('plays moves and turns stored puzzles into runs', () => {
    expect(L.playOn(START, 'e2e4')).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')
    expect(L.playOn(START, 'e2e5')).toBeNull()
    expect(L.playOn(START, 'zz')).toBeNull()
    const run = L.fromStored(MATE)!
    expect(run).toMatchObject({ lastMove: 'g8f6', solution: ['h5f7'], color: 'white', source: 'lichess', opening: 'Kings Pawn' })
    expect(L.fromStored({ ...MATE, moves: ['a1a1', 'b1b1'] })).toBeNull()
    expect(L.fromStored({ ...MATE, moves: ['g8f6'] })).toBeNull()
    expect(L.fromStored(MINE)).toMatchObject({ startFen: START, solution: ['e2e4'], color: 'white', source: 'mine', played: 'a3' })
  })

  it('reads online puzzles', () => {
    const run = L.fromOnline({ id: 'o', rating: 1600, themes: [], solution: ['h5f7'], initialPly: 5, pgn: 'e4 e5 Bc4 Nc6 Qh5 Nf6', gameId: 'g' })!
    expect(run).toMatchObject({ lastMove: 'g8f6', color: 'white', source: 'online', gameUrl: 'https://lichess.org/g' })
    expect(L.fromOnline({ id: 'o', rating: 1, themes: [], solution: ['a'], initialPly: 0, pgn: '' })).toBeNull()
    expect(L.fromOnline({ id: 'o', rating: 1, themes: [], solution: [], initialPly: 0, pgn: 'e4' })).toBeNull()
    expect(L.fromOnline({ id: 'o', rating: 1, themes: [], solution: ['e7e5'], initialPly: 0, pgn: 'e4' })!.gameUrl).toBeUndefined()
  })

  it('accepts the expected move, the other way to castle, and any mate', () => {
    expect(L.isCorrect(START, 'e2e4', 'e2e4')).toBe(true)
    expect(L.isCorrect(START, 'e2e4', 'd2d4')).toBe(false)
    expect(L.isCorrect(START, 'e2e4', 'e2e5')).toBe(false)
    const castle = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
    expect(L.isCorrect(castle, 'e1g1', 'e1h1')).toBe(true)
    expect(L.isCorrect(castle, 'zz', 'e1h1')).toBe(false)
    expect(L.isCorrect('6k1/5ppp/8/8/8/8/8/R2R2K1 w - - 0 1', 'a1a8', 'd1d8')).toBe(true)
  })

  it('rates the solver and picks rating windows', () => {
    const a = L.rate(L.NEW_STATS, 1500, true, 'x')
    expect(a).toMatchObject({ rating: 1520, solved: 1, failed: 0, streak: 1, bestStreak: 1, recent: ['x'] })
    const b = L.rate({ ...a, solved: 50 }, 1500, false, 'x')
    expect(b).toMatchObject({ rating: 1507, failed: 1, streak: 0, bestStreak: 1, recent: ['x'] })
    expect(L.rate({ ...a, solved: 500, rating: 3200 }, 400, true, 'y').rating).toBe(3200)
    expect(L.rate({ ...a, solved: 500, rating: 400 }, 3000, false, 'y').rating).toBe(400)
    expect(L.ratingWindow(1500, 'harder')).toEqual({ min: 1650, max: 1950 })
    expect(L.ratingWindow(1500, 'odd')).toEqual({ min: 1350, max: 1650 })
    expect(L.themeName('fork')).toBe('Fork')
    expect(L.themeName('smotheredMate')).toBe('Smothered Mate')
  })

  it('turns review mistakes into puzzles', () => {
    const pgn = '[White "Ann"]\n[Black "Bob"]\n[Date "2026.01.01"]\n\n1. e4 e5 *'
    const r = reviewGame(GameModel.fromPgn(pgn), 'white', [{ mate: 5, best: 'd2d4' }, { scoreCp: -400 }, {}])
    const list = mistakePuzzles(r)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ fen: START, moves: ['d2d4'], rating: 1400, themes: ['blunder', 'opening', 'mate'], played: 'e4', title: 'Ann – Bob, 2026.01.01, move 1.' })
    const r2 = reviewGame(GameModel.fromPgn('1. e4 *'), 'white', [{ scoreCp: 150, best: 'd2d4' }, { scoreCp: 0 }])
    expect(mistakePuzzles(r2)[0]).toMatchObject({ rating: 1600, themes: ['mistake', 'opening'], title: '? – ?, move 1.' })
  })
})

describe('puzzle actions', () => {
  it('opens the tab, uses the puzzle set when there is one, and solves a one-move puzzle', async () => {
    S.puzzles.status.mockResolvedValue({ pack: 10, mine: 0 })
    S.puzzles.pick.mockResolvedValue(MATE)
    await P.openPuzzles()
    expect(activeTab()?.kind).toBe('puzzle')
    expect(getState().puzzle).toMatchObject({ source: 'lichess', status: 'play', pack: 10, message: 'Your turn. Find the best move for White.' })
    expect(S.puzzles.pick).toHaveBeenCalledWith({ source: 'lichess', theme: undefined, min: 1350, max: 1650, exclude: [] })
    P.puzzleMove('h5', 'f7')
    expect(getState().puzzle).toMatchObject({ status: 'solved', message: 'Solved! Well done.' })
    await flush()
    expect(getState().settings?.puzzleStats).toMatchObject({ solved: 1 })
    P.puzzleMove('h5', 'f7') // finished: ignored
    P.puzzleHint()
    P.showSolution()
    expect(getState().puzzle.status).toBe('solved')
    await P.openPuzzles() // a puzzle is loaded: nothing new
    expect(S.puzzles.pick).toHaveBeenCalledTimes(1)
  })

  it('plays the reply after a right move, and a wrong move counts as a miss', async () => {
    vi.useFakeTimers()
    S.puzzles.pick.mockResolvedValue(LONG)
    await P.setPuzzleOptions({ source: 'lichess', theme: 'opening' })
    expect(S.puzzles.pick.mock.calls[0][0].theme).toBe('opening')
    expect(getState().puzzle.run?.color).toBe('black')
    P.puzzleMove('d7', 'd5')
    expect(getState().puzzle).toMatchObject({ status: 'wrong', failed: true, tries: 1 })
    P.puzzleMove('e7', 'e5')
    expect(getState().puzzle).toMatchObject({ status: 'good', step: 1 })
    P.puzzleMove('a7', 'a6') // waiting for the reply: ignored
    vi.advanceTimersByTime(P.REPLY_DELAY)
    expect(getState().puzzle).toMatchObject({ status: 'play', step: 2, lastMove: 'g1f3' })
    P.puzzleMove('b8', 'c6')
    expect(getState().puzzle).toMatchObject({ status: 'solved', message: 'Solved, though it took more than one try.' })
    vi.useRealTimers()
    await flush()
    expect(getState().settings?.puzzleStats).toMatchObject({ solved: 0, failed: 1 })
  })

  it('ends the puzzle when the last move is a reply, and drops stale replies', async () => {
    vi.useFakeTimers()
    S.puzzles.pick.mockResolvedValue({ ...LONG, moves: ['e2e4', 'e7e5', 'g1f3'] })
    await P.setPuzzleOptions({ source: 'lichess', theme: '' })
    P.puzzleMove('e7', 'e5')
    vi.advanceTimersByTime(P.REPLY_DELAY)
    expect(getState().puzzle.status).toBe('solved')
    S.puzzles.pick.mockResolvedValue(LONG)
    await P.nextPuzzle()
    P.puzzleMove('e7', 'e5')
    await P.nextPuzzle() // a new puzzle before the reply
    vi.advanceTimersByTime(P.REPLY_DELAY)
    expect(getState().puzzle.step).toBe(0)
    vi.useRealTimers()
  })

  it('gives hints and shows the solution move by move', async () => {
    vi.useFakeTimers()
    S.puzzles.pick.mockResolvedValue(LONG)
    await P.setPuzzleOptions({ source: 'lichess' })
    P.puzzleHint()
    expect(getState().puzzle).toMatchObject({ hint: 1, failed: true })
    P.puzzleHint()
    expect(getState().puzzle.hint).toBe(2)
    P.showSolution()
    expect(getState().puzzle).toMatchObject({ status: 'shown', step: 1, lastMove: 'e7e5' })
    vi.advanceTimersByTime(P.REPLY_DELAY * 3)
    expect(getState().puzzle.step).toBe(3)
    P.showSolution() // already shown
    P.puzzleHint()
    vi.useRealTimers()
  })

  it('opens the puzzle as a game', async () => {
    P.puzzleAsGame() // nothing loaded
    S.puzzles.pick.mockResolvedValue(LONG)
    await P.setPuzzleOptions({ source: 'lichess' })
    P.puzzleAsGame()
    const g = focusGame() as GameTab
    expect(g.model.sanLine(g.cursor)).toEqual(['e5', 'Nf3', 'Nc6'])
  })

  it('loads online puzzles and my mistakes, and says when there are none', async () => {
    await P.setPuzzleOptions({ source: 'online', theme: 'fork', level: 'harder' })
    expect(S.puzzles.online).toHaveBeenCalledWith('fork', 'harder')
    expect(getState().puzzle.run?.source).toBe('online')
    S.puzzles.online.mockResolvedValueOnce({ id: 'x', rating: 1, themes: [], solution: [], initialPly: 0, pgn: 'e4' })
    await P.nextPuzzle()
    expect(getState().puzzle).toMatchObject({ status: 'empty', message: 'Lichess sent a puzzle this app could not read. Try another.' })
    S.puzzles.online.mockRejectedValueOnce(new Error("Error invoking remote method 'puzzles:online': Error: Could not reach Lichess."))
    await P.nextPuzzle()
    expect(getState().puzzle.message).toBe('Could not reach Lichess.')
    await P.setPuzzleOptions({ source: 'mine' })
    expect(getState().puzzle.message).toContain('No saved mistakes yet')
    await P.setPuzzleOptions({ source: 'lichess' })
    expect(getState().puzzle.message).toContain('isn’t downloaded yet')
    S.puzzles.pick.mockResolvedValueOnce({ ...MATE, moves: ['a1a1', 'b2b2'] })
    await P.nextPuzzle()
    expect(getState().puzzle.message).toBe('That puzzle could not be read. Try another.')
    S.puzzles.pick.mockResolvedValue(MINE)
    S.puzzles.status.mockResolvedValue({ pack: 0, mine: 3 })
    await P.openPuzzles('mine')
    expect(S.puzzles.pick).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'mine', theme: undefined }))
    expect(getState().puzzle.mine).toBe(3)
    await P.removeMyPuzzle()
    expect(S.puzzles.removeMine).toHaveBeenCalledWith('me1')
    expect(getState().puzzle.mine).toBe(0)
  })

  it('skips removing a puzzle that is not one of mine, and survives a failed status check', async () => {
    await P.removeMyPuzzle()
    S.puzzles.pick.mockResolvedValue(MATE)
    await P.setPuzzleOptions({ source: 'lichess' })
    await P.removeMyPuzzle()
    expect(S.puzzles.removeMine).not.toHaveBeenCalled()
    S.puzzles.status.mockRejectedValueOnce(new Error('x'))
    await P.refreshPuzzleStatus()
  })

  it('downloads the puzzle set with progress, and handles cancel and errors', async () => {
    P.onPuzzleProgress(5) // not downloading: ignored
    expect(getState().puzzle.downloading).toBeNull()
    let finish!: (n: number) => void
    S.puzzles.download.mockImplementationOnce(() => new Promise((ok) => { finish = ok }))
    S.puzzles.pick.mockResolvedValue(MATE)
    const p = P.downloadPuzzleSet()
    await P.downloadPuzzleSet() // already running
    P.onPuzzleProgress(2000)
    expect(getState().puzzle.downloading).toBe(2000)
    finish(2500)
    await p
    expect(getState().puzzle).toMatchObject({ pack: 2500, source: 'lichess', downloading: null, status: 'play' })
    expect(getState().toast?.text).toBe('Saved 2,500 Lichess puzzles')
    S.puzzles.download.mockRejectedValueOnce(new Error('CANCELLED'))
    setState({ toast: null })
    await P.downloadPuzzleSet()
    expect(getState().toast).toBeNull()
    S.puzzles.download.mockRejectedValueOnce(new Error('No internet'))
    await P.downloadPuzzleSet()
    expect(getState().toast).toEqual({ text: 'No internet', kind: 'error' })
    P.cancelPuzzleDownload()
    expect(S.puzzles.cancel).toHaveBeenCalled()
  })

  it('ignores moves and hints with no puzzle', () => {
    P.puzzleMove('e2', 'e4')
    P.puzzleHint()
    P.showSolution()
    expect(getState().puzzle.status).toBe('idle')
  })
})

describe('PuzzleEditor', () => {
  it('shows the empty state with the download offer', async () => {
    render(<PuzzleEditor />)
    expect(screen.getByText('No puzzle loaded')).toBeTruthy()
    act(() => setState((s) => ({ puzzle: { ...s.puzzle, status: 'loading' } })))
    expect(screen.getAllByText('Finding a puzzle…').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByText('Download puzzles'))
    expect(S.puzzles.download).toHaveBeenCalled()
    await flush()
    act(() => setState((s) => ({ puzzle: { ...s.puzzle, downloading: 1200, pack: 0 } })))
    expect(screen.getByText('Saved 1,200 puzzles…')).toBeTruthy()
    fireEvent.click(screen.getByText('Cancel'))
    expect(S.puzzles.cancel).toHaveBeenCalled()
    fireEvent.click(screen.getByText('Lichess puzzle database'))
    expect(S.app.openExternal).toHaveBeenCalledWith('https://lichess.org/training')
  })

  it('plays a puzzle on the board, with hints, solution and links', async () => {
    S.puzzles.pick.mockResolvedValue(MATE)
    S.puzzles.status.mockResolvedValue({ pack: 3, mine: 1 })
    await P.openPuzzles()
    render(<PuzzleEditor />)
    expect(screen.getByText('Lichess puzzle set (3)')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Find the best move for White')
    fireEvent.click(screen.getByText('Hint'))
    expect(cg.shapes.at(-1)).toEqual([{ orig: 'h5', brush: 'green' }])
    fireEvent.click(screen.getByText('Show the move'))
    expect(cg.shapes.at(-1)).toEqual([{ orig: 'h5', dest: 'f7', brush: 'green' }])
    const last = cg.sets.at(-1)
    expect(last.movable.color).toBe('white')
    act(() => last.movable.events.after('h5', 'h7'))
    expect(screen.getByRole('status').className).toContain('bad')
    act(() => cg.sets.at(-1).movable.events.after('h5', 'f7'))
    expect(screen.getByText('Puzzle rating')).toBeTruthy()
    expect(document.querySelector('.tag')?.textContent).toBe('Mate in 1')
    expect(screen.getByText('Kings Pawn')).toBeTruthy()
    expect(cg.sets.at(-1).movable.color).toBeUndefined()
    fireEvent.click(screen.getByText('See the game on Lichess'))
    expect(S.app.openExternal).toHaveBeenCalledWith('https://lichess.org/x#6')
    fireEvent.click(screen.getByText('Open as a game'))
    expect(getState().tabs.some((t) => t.kind === 'game')).toBe(true)
  })

  it('changes options and shows my own mistakes', async () => {
    S.puzzles.pick.mockResolvedValue(MINE)
    S.puzzles.status.mockResolvedValue({ pack: 0, mine: 1 })
    await P.openPuzzles('mine')
    render(<PuzzleEditor />)
    expect(screen.getByText('In the game you played a3. A – B, move 1.')).toBeTruthy()
    expect(screen.queryByText('Theme')).toBeNull()
    fireEvent.click(screen.getByText('Show solution'))
    await flush()
    fireEvent.click(screen.getByText('Remove from my mistakes'))
    expect(S.puzzles.removeMine).toHaveBeenCalled()
    const selects = screen.getAllByRole('combobox')
    fireEvent.change(selects[0], { target: { value: 'online' } })
    await flush()
    expect(getState().puzzle.source).toBe('online')
    const s2 = screen.getAllByRole('combobox')
    fireEvent.change(s2[1], { target: { value: 'fork' } })
    fireEvent.change(s2[2], { target: { value: 'easier' } })
    await flush()
    expect(S.puzzles.online).toHaveBeenLastCalledWith('fork', 'easier')
    const before = S.puzzles.online.mock.calls.length
    fireEvent.click(screen.getByText('Next puzzle'))
    await flush()
    expect(S.puzzles.online).toHaveBeenCalledTimes(before + 1)
  })
})
