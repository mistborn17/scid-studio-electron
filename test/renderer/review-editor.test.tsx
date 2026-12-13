import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, focusGame } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import { settings } from './fake-studio'
import { ReviewEditor } from '../../src/renderer/src/components/ReviewEditor'

const S = studio as any
const flush = () => new Promise((r) => setTimeout(r, 0))
const game = (white: string, black: string, moves: string, result = '1-0', opening = 'Italian Game') =>
  `[Event "Rated Blitz game"]\n[Date "2026.11.02"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n[Opening "${opening}"]\n\n${moves} ${result}`

describe('game review tab', () => {
  it('asks for an engine and a player first', async () => {
    A.openReviewTab()
    render(<ReviewEditor />)
    await act(async () => { await A.runReview({ source: 'lichess', player: 'me', count: 2, seconds: 0.1 }) })
    expect(screen.getByText('Add an engine first, such as the built-in Stockfish.')).toBeTruthy()
    setState({ settings: { ...settings(), engines: [{ id: 'sf', name: 'SF', path: 'builtin:stockfish' }] } as any })
    await act(async () => { await A.runReview({ source: 'lichess', player: ' ', count: 2, seconds: 0.1 }) })
    expect(screen.getByText('Type the player whose games to review.')).toBeTruthy()
  })

  it('reviews games, shows the report, saves mistakes and opens games', async () => {
    setState({ settings: { ...settings(), engines: [{ id: 'sf', name: 'SF', path: 'builtin:stockfish' }], lichessSync: { username: 'me' } } as any, activeEngine: 'sf' })
    // The engine likes White until White hangs the queen with 3.Qxf7+?? in the first game.
    S.review.evaluate.mockImplementation(async (_cfg: any, fen: string) => {
      if (fen.startsWith('rnbqkb1r/pppp1Qpp')) return { scoreCp: 900, best: 'e8f7', depth: 10 }
      return { scoreCp: fen.includes(' w ') ? 30 : -30, best: fen.includes(' w ') ? 'd2d4' : 'e7e5', depth: 10 }
    })
    S.lichess.games.mockResolvedValue([
      game('me', 'you', '1. e4 e5 2. Qh5 Nf6 3. Qxf7+ Kxf7', '0-1'),
      game('them', 'me', '1. d4 d5', '1/2-1/2', "Queen's Pawn Game"),
      game('a', 'b', '1. e4', '1-0'),
      `[Variant "Chess960"]\n[White "me"]\n[Black "x"]\n\n1. e4 *`
    ])
    A.openReviewTab()
    render(<ReviewEditor />)
    expect((screen.getByDisplayValue('me') as HTMLInputElement).value).toBe('me')
    fireEvent.change(screen.getByDisplayValue('10'), { target: { value: '4' } })
    fireEvent.change(screen.getByDisplayValue('Normal (0.3 s a move)'), { target: { value: '0.1' } })
    await act(async () => { fireEvent.click(screen.getByText('Review 4 games')); await flush(); await flush() })
    expect(S.lichess.games).toHaveBeenCalledWith('me', 4)
    expect(S.settings.set).toHaveBeenCalledWith({ reviewTime: 0.1 })
    const r = getState().review
    expect(r.running).toBe(false)
    expect(r.report!.games).toHaveLength(2)
    expect(screen.getByText('Feedback')).toBeTruthy()
    expect(screen.getByText('By phase')).toBeTruthy()
    expect(screen.getByText('Biggest mistakes')).toBeTruthy()
    expect(screen.getByText(/I saved \d+ positions? where you went wrong as puzzles/)).toBeTruthy()
    fireEvent.click(screen.getByText('Practise my mistakes'))
    expect(getState().activeId).toBe('puzzle')
    setState({ activeId: 'review' })
    fireEvent.click(screen.getByText('3. Qxf7+'))
    expect(focusGame(getState())!.cursor.san).toBe('Qxf7+')
    setState({ activeId: 'review' })
    fireEvent.click(screen.getByText('you'))
    expect(focusGame(getState())!.cursor.ply).toBe(0)
    expect(screen.getAllByText('Drew').length).toBe(1)
    expect(screen.getAllByText('Lost').length).toBe(1)
  })

  it('reviews from a database, shows progress, and can be stopped', async () => {
    setState({ settings: { ...settings(), engines: [{ id: 'sf', name: 'SF', path: 'builtin:stockfish' }] } as any, bases: [{ slot: 5, name: 'club', numGames: 3 } as any] })
    A.openReviewTab()
    render(<ReviewEditor />)
    fireEvent.change(screen.getByDisplayValue('Lichess'), { target: { value: '5' } })
    fireEvent.change(screen.getByPlaceholderText('Your name in the games'), { target: { value: 'me' } })
    S.scid.filterText.mockResolvedValueOnce(0)
    await act(async () => { fireEvent.click(screen.getByText('Review 10 games')); await flush() })
    expect(S.scid.filterText).toHaveBeenCalledWith(5, 'me')
    expect(screen.getByText('This database has no games by me.')).toBeTruthy()

    let release!: (v: any) => void
    S.scid.filterText.mockResolvedValueOnce(1)
    S.scid.list.mockResolvedValueOnce({ text: '1\tme\n' })
    S.scid.game.mockResolvedValueOnce({ pgn: game('me', 'x', '1. e4 e5') })
    S.review.evaluate.mockReturnValueOnce(new Promise((r) => { release = r }))
    let run!: Promise<void>
    act(() => { run = A.runReview({ source: 'base', slot: 5, player: 'me', count: 1, seconds: 0.1 }) })
    await act(async () => { await flush(); await flush() })
    expect(screen.getByText(/Game 1 of 1, move 0 of/)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByText('Stop')) })
    expect(S.review.stop).toHaveBeenCalled()
    await act(async () => { release({ scoreCp: 0 }); await run })
    expect(getState().review).toMatchObject({ running: false, report: null })
  })

  it('says when none of the games are the player\'s', async () => {
    setState({ settings: { ...settings(), engines: [{ id: 'sf', name: 'SF', path: 'builtin:stockfish' }] } as any })
    S.lichess.games.mockResolvedValueOnce([game('a', 'b', '1. e4')])
    await act(async () => { await A.runReview({ source: 'lichess', player: 'me', count: 1, seconds: 0.1 }) })
    expect(getState().review.error).toBe('None of these games had me as White or Black.')
    S.lichess.games.mockResolvedValueOnce([])
    await act(async () => { await A.runReview({ source: 'lichess', player: 'me', count: 1, seconds: 0.1 }) })
    expect(getState().review.error).toBe('Lichess has no games for me.')
    // Saving puzzles is a bonus: a failure there doesn't stop the review.
    S.puzzles.addMine.mockRejectedValueOnce(new Error('disk'))
    S.lichess.games.mockResolvedValueOnce([game('me', 'b', '1. e4 e5')])
    await act(async () => { await A.runReview({ source: 'lichess', player: 'me', count: 1, seconds: 0.1 }) })
    expect(getState().review.report!.games).toHaveLength(1)
  })
})
