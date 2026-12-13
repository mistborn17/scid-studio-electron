import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { cg } from './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/play'
import * as Pl from '../../src/renderer/src/playActions'
import * as A from '../../src/renderer/src/actions'
import { runCommand } from '../../src/renderer/src/commands'
import { App } from '../../src/renderer/src/App'
import { PlayEditor } from '../../src/renderer/src/components/PlayEditor'

const S = studio as any
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve() })
const SF = { id: 'sf', name: 'Stockfish', path: '/sf' }
const withEngine = (engines: any[] = [SF]) => setState({ settings: { theme: 'dark', engines, books: [], recentBases: [], openBases: [] } as any })
const play = () => getState().play
const sans = () => play().model!.path(play().node!).map((n) => n.san)
const replies = (...ucis: string[]) => { const q = [...ucis]; S.play.move.mockImplementation(async () => q.shift() ?? null) }

describe('play rules', () => {
  it('has levels, clocks and think times', () => {
    expect(L.PLAY_LEVELS).toHaveLength(8)
    expect(L.playLevel(8).strength).toEqual({})
    expect(L.playLevel(99).level).toBe(3)
    expect(L.timeControl('5+0')).toMatchObject({ base: 300, inc: 0 })
    expect(L.timeControl('nope').id).toBe('none')
    expect(L.thinkTime(L.playLevel(8))).toBe(1000)
    expect(L.thinkTime(L.playLevel(8), 6000)).toBe(200)
    expect(L.thinkTime(L.playLevel(1), 60000)).toBe(50)
    expect(L.thinkTime(L.playLevel(8), 100)).toBe(30)
    expect(L.clockText(185000)).toBe('3:05')
    expect(L.clockText(9450)).toBe('9.4')
    expect(L.clockText(-5)).toBe('0.0')
  })

  it('knows when a game is over', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    expect(L.gameEnd([start])).toBeNull()
    expect(L.gameEnd(['rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'])).toMatchObject({ result: '0-1', reason: 'Checkmate. Black wins.' })
    expect(L.gameEnd(['r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'])).toMatchObject({ result: '1-0' })
    expect(L.gameEnd(['7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'])?.reason).toMatch(/Stalemate/)
    expect(L.gameEnd(['7k/8/6K1/8/8/8/8/8 b - - 0 1'])?.reason).toMatch(/Neither side/)
    expect(L.gameEnd([start, 'x', start.replace(' 0 1', ' 4 3'), start.replace(' 0 1', ' 8 5')])?.reason).toMatch(/three times/)
    expect(L.gameEnd(['7k/8/6K1/8/8/8/8/R7 w - - 100 80'])?.reason).toMatch(/Fifty moves/)
  })
})

describe('playing the engine', () => {
  it('needs an engine', () => {
    Pl.newPlayGame()
    expect(play().error).toMatch(/Add an engine/)
    expect(play().model).toBeNull()
  })

  it('plays a game as White and the engine answers at its level', async () => {
    withEngine()
    replies('e7e5', 'b8c6', 'g8f6')
    Pl.openPlay()
    expect(activeTab(getState())?.kind).toBe('play')
    Pl.setPlayOptions({ level: 3 })
    Pl.newPlayGame()
    expect(play()).toMatchObject({ status: 'you', color: 'white', message: 'Your move.' })
    expect(play().model!.headers.get('White')).toBe('You')
    expect(play().model!.headers.get('Black')).toBe('Stockfish, level 3')
    // Not legal: the pieces go back.
    Pl.playerMove('e2', 'e5')
    expect(play().rev).toBe(1)
    Pl.playerMove('e2', 'e4')
    expect(play().status).toBe('thinking')
    // While it thinks, your moves are ignored.
    Pl.playerMove('d2', 'd4')
    await flush()
    expect(S.play.move).toHaveBeenLastCalledWith(SF, expect.stringContaining(' b '), 150, { skill: 6 }, true)
    expect(sans()).toEqual(['e4', 'e5'])
    expect(play().status).toBe('you')
    Pl.playerMove('f1', 'c4'); await flush()
    expect(S.play.move).toHaveBeenLastCalledWith(SF, expect.any(String), 150, { skill: 6 }, false)
    Pl.playerMove('d1', 'h5'); await flush()
    Pl.playerMove('h5', 'f7')
    expect(play()).toMatchObject({ status: 'over', message: 'Checkmate. White wins. Well played.' })
    expect(play().model!.headers.get('Result')).toBe('1-0')
    // The finished game opens in a game tab at its last move.
    Pl.openPlayedGame()
    const tab = activeTab(getState()) as any
    expect(tab.kind).toBe('game')
    expect(tab.cursor.san).toBe('Qxf7#')
  })

  it('lets the engine start when you play Black, or pick at random', async () => {
    withEngine()
    replies('d2d4')
    Pl.setPlayOptions({ pick: 'black' })
    Pl.newPlayGame()
    expect(play()).toMatchObject({ status: 'thinking', color: 'black' })
    await flush()
    expect(sans()).toEqual(['d4'])
    // A take-back needs one move of yours first.
    expect(Pl.canTakeBack(play())).toBe(false)
    Pl.takeBack()
    expect(sans()).toEqual(['d4'])
    vi.spyOn(Math, 'random').mockReturnValue(0.2)
    Pl.setPlayOptions({ pick: 'random' })
    Pl.newPlayGame()
    expect(play().color).toBe('white')
  })

  it('ends when the engine mates you, and lets you take it back', async () => {
    withEngine()
    replies('e7e5', 'd8h4')
    Pl.newPlayGame()
    Pl.playerMove('f2', 'f3'); await flush()
    Pl.playerMove('g2', 'g4'); await flush()
    expect(play()).toMatchObject({ status: 'over', message: 'Checkmate. Black wins.' })
    expect(Pl.canTakeBack(play())).toBe(true)
    Pl.takeBack()
    expect(sans()).toEqual(['f3', 'e5'])
    expect(play()).toMatchObject({ status: 'you', message: 'Took back. Your move.' })
    expect(play().model!.headers.get('Result')).toBe('*')
    // Nothing to take back at the start, or for a game that never began.
    Pl.takeBack()
    expect(sans()).toEqual([])
    expect(Pl.canTakeBack(play())).toBe(false)
    Pl.takeBack()
    setState({ play: { ...play(), model: null } })
    expect(Pl.canTakeBack(play())).toBe(false)
  })

  it('reports an engine that fails or gives a bad move, and tries again', async () => {
    withEngine()
    S.play.move.mockRejectedValueOnce(new Error('engine died')).mockResolvedValueOnce('a1a8').mockResolvedValueOnce('e7e5')
    Pl.newPlayGame()
    Pl.playerMove('e2', 'e4'); await flush()
    expect(play()).toMatchObject({ status: 'thinking', error: 'engine died' })
    await act(async () => { await Pl.engineMove() })
    expect(play().error).toMatch(/isn't legal here \(a1a8\)/)
    await act(async () => { await Pl.engineMove() })
    expect(play()).toMatchObject({ status: 'you', error: '' })
    expect(sans()).toEqual(['e4', 'e5'])
  })

  it('ignores a late answer from a game you left', async () => {
    withEngine()
    let answer: (m: string) => void = () => {}
    S.play.move.mockImplementationOnce(() => new Promise((r) => { answer = r }))
    Pl.newPlayGame()
    Pl.playerMove('e2', 'e4')
    Pl.newPlayGame()
    answer('e7e5'); await flush()
    expect(sans()).toEqual([])
    // An error from an old game is dropped too.
    S.play.move.mockImplementationOnce(() => Promise.reject(new Error('late')))
    Pl.playerMove('e2', 'e4')
    Pl.newPlayGame(); await flush()
    expect(play().error).toBe('')
  })

  it('runs the clocks: increments, your flag and the engine’s', async () => {
    vi.useFakeTimers({ now: 1_000_000 })
    withEngine()
    replies('e7e5')
    Pl.setPlayOptions({ tc: '3+2' })
    Pl.newPlayGame()
    expect(play().clocks).toEqual({ white: 180000, black: 180000 })
    expect(play().model!.headers.get('TimeControl')).toBe('180+2')
    vi.advanceTimersByTime(1000)
    Pl.playerMove('e2', 'e4')
    expect(play().clocks!.white).toBe(181000)
    await flush()
    expect(play().clocks!.black).toBe(182000)
    // Your clock runs out.
    vi.advanceTimersByTime(181000)
    expect(play()).toMatchObject({ status: 'over', message: 'Your time ran out.' })
    expect(play().clocks!.white).toBe(0)
    // Moving after the flag, before the timer fires, also loses.
    Pl.newPlayGame()
    vi.setSystemTime(Date.now() + 200000)
    Pl.playerMove('e2', 'e4')
    expect(play().message).toBe('Your time ran out.')
    // The engine's clock runs out while it thinks.
    Pl.newPlayGame()
    S.play.move.mockImplementationOnce(async () => { vi.setSystemTime(Date.now() + 200000); return 'e7e5' })
    Pl.playerMove('e2', 'e4'); await flush()
    expect(play()).toMatchObject({ status: 'over', message: 'Stockfish ran out of time. You win. Well played.' })
  })

  it('resigns, and counts leaving the tab as resigning', async () => {
    withEngine()
    Pl.newPlayGame()
    Pl.resignPlay()
    expect(play()).toMatchObject({ status: 'over', message: 'You resigned.' })
    expect(play().model!.headers.get('Result')).toBe('0-1')
    Pl.resignPlay()
    expect(play().message).toBe('You resigned.')
    Pl.openPlay()
    Pl.newPlayGame()
    ;(window.confirm as any).mockReturnValueOnce(false)
    A.closeTab('play')
    expect(getState().tabs.some((t) => t.id === 'play')).toBe(true)
    A.closeTab('play')
    expect(getState().tabs.some((t) => t.id === 'play')).toBe(false)
    expect(play().message).toBe('You resigned.')
    expect(S.play.stop).toHaveBeenCalled()
    // Closing after the game ended asks nothing.
    Pl.openPlay()
    A.closeTab('play')
    expect(getState().tabs.some((t) => t.id === 'play')).toBe(false)
    // Opening a game that never started does nothing.
    setState({ play: { ...play(), model: null } })
    Pl.openPlayedGame()
    Pl.resignPlay()
    await Pl.engineMove()
  })
})

describe('the play view', () => {
  it('sets up and plays a game', async () => {
    withEngine([SF, { id: 'lc0', name: 'Lc0', path: '/lc0' }])
    replies('e7e5')
    render(<PlayEditor />)
    expect(screen.getByText('Choose your settings and start a game')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('You play'), { target: { value: 'black' } })
    fireEvent.change(screen.getByLabelText('Level'), { target: { value: '6' } })
    expect(screen.getByText(/Level 6 plays at about 1800/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Clock'), { target: { value: '5+0' } })
    fireEvent.change(screen.getByLabelText('Engine'), { target: { value: 'lc0' } })
    expect(play()).toMatchObject({ pick: 'black', level: 6, tc: '5+0', engineId: 'lc0' })
    fireEvent.change(screen.getByLabelText('You play'), { target: { value: 'white' } })
    fireEvent.change(screen.getByLabelText('Clock'), { target: { value: 'none' } })
    fireEvent.click(screen.getByText('New game'))
    expect(screen.getByText('You')).toBeTruthy()
    expect(screen.getByText('Lc0, level 6')).toBeTruthy()
    await act(async () => { cg.sets.at(-1).movable.events.after('e2', 'e4') })
    await flush()
    expect(S.play.move).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'lc0' }), expect.any(String), 400, { elo: 1800 }, true)
    expect(screen.getByText('e4')).toBeTruthy()
    expect(screen.getByText('e5')).toBeTruthy()
    fireEvent.click(screen.getByText('Take back'))
    expect(sans()).toEqual([])
    ;(window.confirm as any).mockReturnValueOnce(false)
    fireEvent.click(screen.getByText('Resign'))
    expect(play().status).toBe('you')
    fireEvent.click(screen.getByText('Resign'))
    expect(screen.getByText('You resigned.')).toBeTruthy()
    fireEvent.click(screen.getByText('Open as a game'))
    expect(activeTab(getState())?.kind).toBe('game')
  })

  it('shows the clocks, a win, a draw and an engine error', async () => {
    vi.useFakeTimers({ now: 1_000_000 })
    withEngine()
    Pl.setPlayOptions({ tc: '3+2' })
    Pl.newPlayGame()
    render(<PlayEditor />)
    expect(screen.getAllByText('3:00')).toHaveLength(2)
    await act(async () => { vi.advanceTimersByTime(5000) })
    expect(screen.getByText('2:55')).toBeTruthy()
    act(() => setState({ play: { ...play(), clocks: { white: 15000, black: 180000 } } }))
    expect(document.querySelector('.play-clock.low.running')).toBeTruthy()
    act(() => setState({ play: { ...play(), status: 'over', message: 'Checkmate. White wins. Well played.' } }))
    expect(document.querySelector('.puzzle-msg.good')).toBeTruthy()
    fireEvent.click(screen.getByText('Play again'))
    expect(play().status).toBe('you')
    act(() => setState({ play: { ...play(), status: 'over', message: 'Stalemate. The game is a draw.' } }))
    expect(document.querySelector('.puzzle-msg.bad')).toBeNull()
    act(() => setState({ play: { ...play(), status: 'over', message: 'You resigned.' } }))
    expect(document.querySelector('.puzzle-msg.bad')).toBeTruthy()
    act(() => setState({ play: { ...play(), status: 'thinking', error: 'engine died' } }))
    expect(screen.getByText('engine died')).toBeTruthy()
    S.play.move.mockResolvedValueOnce(null)
    await act(async () => { fireEvent.click(screen.getByText('Try again')) })
    expect(play().error).toMatch(/isn't legal here \(none\)/)
  })

  it('says when there is no engine', () => {
    render(<PlayEditor />)
    expect(screen.getByText('No engine yet')).toBeTruthy()
    expect((screen.getByLabelText('Engine') as HTMLSelectElement).disabled).toBe(true)
  })

  it('opens from the app, the command and the welcome page', () => {
    withEngine()
    render(<App />)
    fireEvent.click(screen.getByText('Play the engine'))
    expect(activeTab(getState())?.kind).toBe('play')
    expect(document.querySelector('.tab.on')?.textContent).toContain('Play')
    expect(document.title).toBe('Play the engine — Scid Studio')
    A.closeTab('play')
    runCommand('play.open')
    expect(activeTab(getState())?.kind).toBe('play')
  })
})
