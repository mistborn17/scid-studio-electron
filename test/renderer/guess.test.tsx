import { describe, it, expect, vi } from 'vitest'
import { cg } from './cg-mock'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, focusGame, GameTab } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/guess'
import * as Gu from '../../src/renderer/src/guessActions'
import * as A from '../../src/renderer/src/actions'
import { GameModel } from '../../src/renderer/src/lib/game'
import { GuessEditor, arrow } from '../../src/renderer/src/components/GuessEditor'
import { runCommand } from '../../src/renderer/src/commands'

const S = studio as any
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const base = (slot: number, numGames = 10, o: any = {}) => ({ slot, name: `db${slot}`, file: `/db${slot}`, numGames, filterCount: numGames, readOnly: false, clipbase: false, ...o })
const PGN = '[White "Tal"]\n[Black "Botvinnik"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0'
const GAME = '[White "Tal"]\n[Black "Botvinnik"]\n[Event "Match"]\n[Date "1960.??.??"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0'
const engine = () => setState((s) => ({ settings: { ...s.settings!, engines: [{ id: 'sf', name: 'Stockfish', path: '/sf' } as any] } }))
const g = () => getState().guess

describe('guess the move scoring', () => {
  it('reads moves, scores and labels', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    expect(L.sanOf(start, 'g1f3')).toBe('Nf3')
    expect(L.sanOf(start, 'e2e5')).toBeNull()
    expect(L.sanOf(start, 'zz')).toBeNull()
    expect(L.fenAfter(start, 'e2e4')).toContain('4P3')
    expect(L.sameMove('Nf3+', 'Nf3')).toBe(true)
    expect(L.sameMove('Nf3', 'Nc3')).toBe(false)
    expect(L.cpOf({ scoreCp: 45 })).toBe(45)
    expect(L.cpOf({})).toBe(0)
    expect(L.cpOf({ mate: 2 })).toBe(9980)
    expect(L.cpOf({ mate: -3 })).toBe(-9970)
    expect(L.cpOf({ mate: 0 })).toBe(-10000)
    expect([null, 10, 30, 60, 100, 300].map(L.pointsFor)).toEqual([0, 2, 2, 1, 1, 0])
    expect(L.moveLabel(1)).toBe('1.')
    expect(L.moveLabel(4)).toBe('2...')
    expect(L.winnerSide('0-1')).toBe('black')
    expect(L.winnerSide('1/2-1/2')).toBe('white')
    expect(L.winnerSide(undefined)).toBe('white')
  })

  it('sums up a game', () => {
    const r = (points: number, match = false) => ({ ply: 1, label: '1.', master: 'e4', guess: 'd4', match, points, loss: 0 })
    expect(L.summarize([])).toMatchObject({ moves: 0, percent: 0, verdict: '' })
    expect(L.summarize([r(3, true), r(3, true), r(3, true), r(3, true), r(0)])).toMatchObject({ points: 12, max: 15, matches: 4, percent: 80, verdict: 'You think like the master.' })
    expect(L.summarize([r(2), r(2)]).verdict).toMatch(/Strong play/)
    expect(L.summarize([r(1), r(2)]).verdict).toMatch(/Decent/)
    expect(L.summarize([r(0), r(1)]).verdict).toMatch(/hard game/)
  })

  it('points castling arrows at the king square', () => {
    expect(arrow('e1h1', 'green', 'O-O')).toEqual({ orig: 'e1', dest: 'g1', brush: 'green' })
    expect(arrow('e8a8', 'red', 'O-O-O+')).toEqual({ orig: 'e8', dest: 'c8', brush: 'red' })
    expect(arrow('g1f3', 'red')).toEqual({ orig: 'g1', dest: 'f3', brush: 'red' })
  })
})

describe('guess the move', () => {
  it('needs a game to start', async () => {
    await act(async () => { await Gu.startGuess() })
    expect(g().error).toMatch(/Open a database/)
    Gu.setGuessOptions({ source: 'open' })
    await act(async () => { await Gu.startGuess() })
    expect(g().error).toBe('Open a game with moves first.')
    setState({ bases: [base(2)] })
    Gu.setGuessOptions({ source: 'base' })
    S.scid.filterText.mockResolvedValue(0)
    await act(async () => { await Gu.startGuess() })
    expect(g().error).toBe('This database has no games with moves.')
    S.scid.filterText.mockResolvedValue(3)
    S.scid.list.mockResolvedValue({ filterCount: 3, text: '5\tx\n' })
    S.scid.game.mockResolvedValue({ number: 5, pgn: '[Result "*"]\n\n*' })
    await act(async () => { await Gu.startGuess() })
    expect(g().error).toBe('This database has no games with moves.')
  })

  it('picks the database: the chosen one, else the biggest', () => {
    setState({ bases: [base(1, 0, { clipbase: true }), base(2, 10), base(3, 500)] })
    expect(Gu.guessSlot()).toBe(3)
    Gu.setGuessOptions({ slot: 2 })
    expect(Gu.guessSlot()).toBe(2)
    Gu.setGuessOptions({ slot: 1 })
    expect(Gu.guessSlot()).toBe(3)
  })

  it('plays through a master game, scoring hits, near misses and shown moves', async () => {
    engine()
    setState({ bases: [base(2, 100)] })
    S.scid.filterText.mockResolvedValue(100)
    S.scid.list.mockResolvedValue({ filterCount: 100, text: '42\tTal\n' })
    S.scid.game.mockResolvedValue({ number: 42, pgn: GAME })
    render(<GuessEditor />)
    expect(screen.getByText(/Pick where the games come from/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Players rated'), { target: { value: '2600' } })
    fireEvent.change(screen.getByLabelText('You guess for'), { target: { value: 'winner' } })
    fireEvent.click(screen.getByText('Start'))
    await tick()
    expect(S.scid.filterText).toHaveBeenCalledWith(2, 'elo:2600 moves:30-')
    expect(S.scid.game).toHaveBeenCalledWith(2, 42)
    expect(g()).toMatchObject({ status: 'guess', side: 'white' })
    expect(screen.getByText('Tal – Botvinnik')).toBeTruthy()
    expect(screen.getByText('Match, 1960')).toBeTruthy()
    expect(screen.getByText("You are White. Find the master's move.")).toBeTruthy()

    // Illegal: the pieces go back.
    const rev = g().rev
    await act(async () => { await Gu.guessMove('e2', 'e5') })
    expect(g().rev).toBe(rev + 1)
    // The master's move: 3 points, and Black's reply is played.
    await act(async () => { await Gu.guessMove('e2', 'e4') })
    expect(g().node!.san).toBe('e5')
    expect(screen.getByText("Yes: 1. e4 is the master's move.")).toBeTruthy()

    // A near miss: the engine says Nc3 is 0.2 pawns worse.
    S.review.evaluate.mockResolvedValueOnce({ scoreCp: -10, best: '', depth: 1 }).mockResolvedValueOnce({ scoreCp: -30, best: '', depth: 1 })
    await act(async () => { await Gu.guessMove('b1', 'c3') })
    expect(g()).toMatchObject({ status: 'reveal', missed: 'b1c3', tone: 'good' })
    expect(g().results[1]).toMatchObject({ master: 'Nf3', guess: 'Nc3', points: 2, loss: 20 })
    expect(screen.getByText('The master played 2. Nf3. Your Nc3 is just as good.')).toBeTruthy()
    expect(cg.configs.length).toBeGreaterThan(0)
    // Keys while the move is shown: only Enter or → goes on.
    fireEvent.keyDown(window, { key: 'a' })
    expect(g().status).toBe('reveal')
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(g().status).toBe('guess')
    expect(g().node!.san).toBe('Nc6')

    // Show the move without guessing, then go on with the button.
    fireEvent.click(screen.getByText('Show the move'))
    expect(g().results[2]).toMatchObject({ master: 'Bb5', guess: '', points: 0 })
    expect(screen.getByText('shown')).toBeTruthy()
    fireEvent.click(screen.getByText('Next move'))
    expect(g().status).toBe('done')
    expect(screen.getByText(/Game over, 1-0\. Decent/)).toBeTruthy()
    expect(screen.getByText('56%')).toBeTruthy()

    fireEvent.click(screen.getByText('Open the game'))
    expect((focusGame() as GameTab).model.headers.get('White')).toBe('Tal')
    act(() => Gu.openGuess())
    expect(screen.getByText('New game')).toBeTruthy()
  })

  it('scores worse moves by how much they lose, and copes without an engine', async () => {
    act(() => A.openModel(GameModel.fromPgn(PGN)))
    Gu.setGuessOptions({ source: 'open', pick: 'black' })
    await act(async () => { await Gu.startGuess() })
    expect(g()).toMatchObject({ side: 'black', status: 'guess' })
    expect(g().node!.san).toBe('e4')
    // No engine: a miss scores nothing and says nothing more.
    await act(async () => { await Gu.guessMove('d7', 'd5') })
    expect(g().message).toBe('The master played 1... e5.')
    expect(g().tone).toBe('bad')
    act(() => Gu.nextGuess())
    engine()
    S.review.evaluate.mockResolvedValueOnce({ scoreCp: 100, best: '', depth: 1 }).mockResolvedValueOnce({ scoreCp: 40, best: '', depth: 1 })
    await act(async () => { await Gu.guessMove('g8', 'f6') })
    expect(g().message).toBe('The master played 2... Nc6. Your Nf6 is a little weaker, by 0.6 pawns.')
    expect(g().results[1].points).toBe(1)
    act(() => Gu.nextGuess())
    expect(g().status).toBe('done')

    Gu.setGuessOptions({ pick: 'white' })
    await act(async () => { await Gu.startGuess() })
    S.review.evaluate.mockResolvedValueOnce({ mate: 2, best: '', depth: 1 }).mockResolvedValueOnce({ scoreCp: 0, best: '', depth: 1 })
    await act(async () => { await Gu.guessMove('f2', 'f3') })
    expect(g().message).toContain('gives away the game')
    act(() => Gu.nextGuess())
    S.review.evaluate.mockResolvedValueOnce({ scoreCp: 300, best: '', depth: 1 }).mockResolvedValueOnce({ scoreCp: 0, best: '', depth: 1 })
    await act(async () => { await Gu.guessMove('g1', 'h3') })
    expect(g().message).toContain('gives away 3.0 pawns')
    act(() => Gu.nextGuess())
    expect(g().status).toBe('done')
    await act(async () => { await Gu.startGuess() })
    S.review.evaluate.mockRejectedValueOnce(new Error('dead'))
    await act(async () => { await Gu.guessMove('d2', 'd4') })
    expect(g().message).toContain('The engine could not check your move.')
    expect(g().results.at(-1)!.loss).toBeNull()
  })

  it('ignores moves at the wrong time and drops a check that comes back too late', async () => {
    engine()
    await act(async () => { await Gu.guessMove('e2', 'e4') })
    Gu.showMove(); Gu.nextGuess()
    act(() => A.openModel(GameModel.fromPgn(GAME)))
    Gu.setGuessOptions({ source: 'open', pick: 'white' })
    await act(async () => { await Gu.startGuess() })
    let release!: (v: any) => void
    S.review.evaluate.mockImplementationOnce(() => new Promise((r) => { release = r }))
    const pending = Gu.guessMove('d2', 'd4')
    await tick()
    expect(g().status).toBe('checking')
    Gu.nextGuess(); Gu.showMove()
    await act(async () => { await Gu.guessMove('e2', 'e4') })
    expect(g().status).toBe('checking')
    act(() => Gu.stopGuess())
    release({ scoreCp: 0, best: '', depth: 1 })
    await act(async () => { await pending })
    expect(g()).toMatchObject({ status: 'idle', model: null, results: [] })
  })

  it('opens from the command palette and stops after asking', async () => {
    setState({ bases: [base(2, 100)] })
    act(() => runCommand('guess.open'))
    expect(getState().activeId).toBe('guess')
    act(() => A.openModel(GameModel.fromPgn(GAME)))
    act(() => A.activate('guess'))
    render(<GuessEditor />)
    fireEvent.change(screen.getByLabelText('Games from'), { target: { value: 'open' } })
    expect(g().source).toBe('open')
    expect(screen.queryByLabelText('Players rated')).toBeNull()
    expect(screen.getByText(/Add an engine/)).toBeTruthy()
    fireEvent.click(screen.getByText('Start'))
    await tick()
    const conf = vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    fireEvent.click(screen.getByText('Stop'))
    expect(g().status).toBe('guess')
    conf.mockReturnValueOnce(true)
    fireEvent.click(screen.getByText('Stop'))
    expect(g().status).toBe('idle')
    fireEvent.change(screen.getByLabelText('Games from'), { target: { value: '2' } })
    expect(g()).toMatchObject({ source: 'base', slot: 2 })
    conf.mockRestore()
    act(() => setState({ bases: [] }))
    expect(screen.getByText('No database open')).toBeTruthy()
  })

  it('shows a spinner while it finds a game', async () => {
    setState({ bases: [base(2, 100)] })
    let done!: (v: any) => void
    S.scid.filterText.mockImplementationOnce(() => new Promise((r) => { done = r }))
    render(<GuessEditor />)
    const p = Gu.startGuess()
    await tick()
    expect(screen.getByText('Finding a game…')).toBeTruthy()
    act(() => Gu.stopGuess())
    done(0)
    await act(async () => { await p })
    expect(g().error).toBe('')
  })
})
