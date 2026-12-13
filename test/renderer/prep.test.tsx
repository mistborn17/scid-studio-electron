import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { cg } from './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab, focusGame } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/prep'
import * as R from '../../src/renderer/src/prepActions'
import { PrepEditor } from '../../src/renderer/src/components/PrepEditor'

const S = studio as any
const flush = () => new Promise((r) => setTimeout(r, 0))

const pgn = (o: { white?: string; black?: string; result?: string; moves: string; opening?: string; event?: string; extra?: string; site?: string }) =>
  `[Event "${o.event ?? 'Rated Blitz game'}"]\n[Site "${o.site ?? 'https://lichess.org/abcdefgh'}"]\n[Date "2026.11.02"]\n[White "${o.white ?? 'Rival'}"]\n[Black "${o.black ?? 'Other'}"]\n[Result "${o.result ?? '1-0'}"]\n[ECO "B90"]\n[Opening "${o.opening ?? 'Sicilian Defense: Najdorf Variation'}"]\n${o.extra ?? ''}\n${o.moves} ${o.result ?? '1-0'}\n`

const SIC = '1. e4 c5 2. Nf3 d6'
const games = [
  pgn({ moves: SIC, result: '1-0' }),
  pgn({ moves: SIC, result: '0-1' }),
  pgn({ moves: SIC, result: '1/2-1/2' }),
  pgn({ moves: '1. e4 e5 2. Nf3', opening: 'King\'s Pawn Game', result: '1-0' }),
  pgn({ white: 'Other', black: 'rival', moves: '1. d4 d5', opening: "Queen's Gambit", result: '1-0' }),
  pgn({ white: 'Other', black: 'Rival', moves: '1. d4 d5', opening: "Queen's Gambit", result: '0-1' }),
  pgn({ white: 'Other', black: 'Rival', moves: '1. d4 d5', opening: "Queen's Gambit", result: '0-1' }),
  pgn({ white: 'Other', black: 'Rival', moves: '1. e4 e6', opening: 'French Defense', result: '*' }),
  // Analysed: White (Rival) blunders on move 2.
  pgn({ moves: '1. e4 { [%eval 0.3] } 1... e5 { [%eval 0.3] } 2. Qh5 { [%eval -4.0] } 2... Nc6 { [%eval #-3] } 3. Qxf7+ { [%eval #2] }', opening: "King's Pawn Game", result: '0-1' }),
  pgn({ moves: '1. e4', extra: '[Variant "Chess960"]' }),
  pgn({ white: 'A', black: 'B', moves: '1. e4' }),
  pgn({ moves: '1. Kb1', extra: '[FEN "8/8/8/8/8/k7/8/K7 w - - 0 1"]\n[SetUp "1"]' }),
  pgn({ moves: '1. e4', extra: '[FEN "8/8/8/8/8/8/k7/K7 w - - 0 1"]\n[SetUp "1"]' })
]

describe('opponent prep analysis', () => {
  it('reads engine scores from comments', () => {
    expect(L.commentEval('[%eval 0.17]')).toBe(17)
    expect(L.commentEval('x [%eval -1.5] y')).toBe(-150)
    expect(L.commentEval('[%eval #3]')).toBe(9997)
    expect(L.commentEval('[%eval #-2]')).toBe(-9998)
    expect(L.commentEval('nothing')).toBeNull()
    expect(L.openingFamily('Sicilian Defense: Najdorf Variation')).toBe('Sicilian Defense')
  })

  it('reads a game for the player', () => {
    const g = L.parsePrepGame(games[0], 'rival')!
    expect(g).toMatchObject({ color: 'white', opponent: 'Other', score: 1, speed: 'blitz', url: 'https://lichess.org/abcdefgh', analysed: false, date: '2026.11.02' })
    expect(g.ucis).toEqual(['e2e4', 'c7c5', 'g1f3', 'd7d6'])
    expect(L.parsePrepGame(games[4], 'rival')).toMatchObject({ color: 'black', score: 0 })
    expect(L.parsePrepGame(games[7], 'rival')!.score).toBeNull()
    expect(L.parsePrepGame(games[9], 'rival')).toBeNull()
    expect(L.parsePrepGame(games[10], 'rival')).toBeNull()
    expect(L.parsePrepGame(games[11], 'rival')).toBeNull()
    expect(L.parsePrepGame(games[12], 'rival')).toBeNull()
    expect(L.parsePrepGame(pgn({ moves: '1. e4', event: 'Casual game', site: 'somewhere' }), 'rival')).toMatchObject({ speed: '', url: '' })
  })

  it('finds mistakes in analysed games, only for the player', () => {
    const g = L.parsePrepGame(games[8], 'rival')!
    expect(g.analysed).toBe(true)
    expect(g.mistakes.map((m) => [m.moveNo, m.san, m.judgement])).toEqual([['2.', 'Qh5', 'blunder']])
    expect(g.mistakes[0].fen).toContain('rnbqkbnr/pppp1ppp')
    const asBlack = L.parsePrepGame(pgn({ white: 'X', black: 'Rival', moves: '1. e4 { [%eval 0.3] } 1... f6 { [%eval 0.9] } 2. d4 { [%eval 0.9] } 2... g5 { [%eval #1] }' }), 'rival')!
    expect(asBlack.mistakes.map((m) => [m.moveNo, m.san, m.judgement])).toEqual([['1...', 'f6', 'inaccuracy'], ['2...', 'g5', 'blunder']])
    // A missing score skips the next move rather than guessing.
    const gap = L.parsePrepGame(pgn({ moves: '1. e4 { [%eval 0.3] } 1... e5 2. Qh5 { [%eval -4.0] }' }), 'rival')!
    expect(gap.mistakes).toEqual([])
  })

  it('builds the tree, openings and notes', () => {
    const r = L.buildPrep('Rival', games)
    expect(r.games.length).toBe(9)
    expect(r.skipped).toBe(4)
    expect(r.byColor[0]).toMatchObject({ color: 'white', games: 5, wins: 2, draws: 1, losses: 2, score: 50 })
    expect(r.byColor[1]).toMatchObject({ color: 'black', games: 4, wins: 2, losses: 1 })
    const root = L.treeAt(r.games, 'white', [])
    expect(root.moves[0]).toMatchObject({ uci: 'e2e4', san: 'e4', games: 5 })
    const sic = L.treeAt(r.games, 'white', ['e2e4', 'c7c5'])
    expect(sic).toMatchObject({ games: 3, score: 50, sans: ['e4', 'c5'] })
    expect(sic.moves[0]).toMatchObject({ san: 'Nf3', wins: 1, draws: 1, losses: 1, score: 50 })
    expect(L.treeAt(r.games, 'white', ['e2e4', 'c7c5', 'g1f3', 'd7d6']).moves).toEqual([])
    expect(L.treeAt(r.games, 'black', ['h2h4']).games).toBe(0)
    expect(r.openings.map((o) => [o.name, o.color, o.games])).toEqual([
      ['Sicilian Defense', 'white', 3], ["King's Pawn Game", 'white', 2], ["Queen's Gambit", 'black', 3], ['French Defense', 'black', 1]
    ].sort((a, b) => (b[2] as number) - (a[2] as number) || (a[0] as string).localeCompare(b[0] as string)))
    expect(r.analysed).toBe(1)
    expect(r.mistakes.find((m) => m.judgement === 'blunder')!.count).toBe(1)
    expect(r.notes[0]).toBe('As White they open e4 in 100% of games and score 50% with it.')
    expect(r.notes).toContain('As Black against 1.d4 they answer 1...d5 in 100% of games.')
    expect(r.notes.some((n) => n.startsWith('Avoid the Queen\'s Gambit when they have Black'))).toBe(true)
    expect(r.notes.at(-1)).toMatch(/In their 1 analysed games, 100% of their mistakes came in the opening/)
    expect(L.worstMoves(r.games)).toHaveLength(1)
  })

  it('names a weak opening and says when nothing was analysed', () => {
    const lost = [1, 2, 3].map(() => pgn({ moves: SIC, result: '0-1' }))
    const r = L.buildPrep('rival', lost)
    expect(r.notes).toContain('Their weakest opening is the Sicilian Defense as White: 0% in 3 games.')
    expect(r.notes.at(-1)).toBe('None of these games has an engine analysis on Lichess, so their mistakes are not known.')
    const unknown = L.buildPrep('rival', [pgn({ moves: '1. e4', opening: '' })])
    expect(unknown.openings[0].name).toBe('Unknown opening')
  })

  it('ranks the worst moves blunders first and drops inaccuracies', () => {
    const g = L.parsePrepGame(games[0], 'rival')!
    const mk = (judgement: any, drop: number) => ({ ply: 1, moveNo: '1.', san: 'e4', fen: '', judgement, phase: 'opening' as const, drop })
    g.mistakes = [mk('mistake', 12), mk('blunder', 20), mk('inaccuracy', 6), mk('blunder', 40)]
    expect(L.worstMoves([g], 2).map((x) => x.m.drop)).toEqual([40, 20])
  })
})

describe('opponent prep tab', () => {
  it('asks for a player, then loads games from Lichess with scores', async () => {
    R.openPrep()
    expect(activeTab(getState())?.kind).toBe('prep')
    render(<PrepEditor />)
    await act(async () => { await R.loadPrep() })
    expect(getState().prep.error).toBe('Type the player you want to prepare for.')
    S.lichess.games.mockResolvedValueOnce(games)
    fireEvent.change(screen.getByPlaceholderText('Lichess username'), { target: { value: 'Rival' } })
    fireEvent.change(screen.getByDisplayValue('All speeds'), { target: { value: 'blitz' } })
    fireEvent.change(screen.getByDisplayValue('300 games'), { target: { value: '100' } })
    await act(async () => { fireEvent.click(screen.getByText('Prepare')); await flush() })
    expect(S.lichess.games).toHaveBeenCalledWith('Rival', 100, { perfType: 'blitz', evals: true })
    expect(screen.getByText('What to expect')).toBeTruthy()
    expect(screen.getByText('Score as White (5)')).toBeTruthy()
    expect(screen.getByText(/5 games reach this position/)).toBeTruthy()

    // Walk the tree by clicking a move, then by moving on the board.
    fireEvent.click(screen.getAllByText('e4')[0])
    expect(getState().prep.path).toEqual(['e2e4'])
    act(() => { (cg.sets.at(-1) as any).movable.events.after('c7', 'c5') })
    expect(getState().prep.path).toEqual(['e2e4', 'c7c5'])
    expect(screen.getByText(/What their opponents played|Their moves/)).toBeTruthy()
    fireEvent.click(screen.getByText('Back'))
    expect(getState().prep.path).toEqual(['e2e4'])
    fireEvent.click(screen.getByText('Start'))
    expect(getState().prep.path).toEqual([])
    fireEvent.click(screen.getByText('They have Black'))
    expect(getState().prep.color).toBe('black')
    expect(screen.getByText(/4 games reach this position/)).toBeTruthy()
    fireEvent.click(screen.getByText('d4'))
    fireEvent.click(screen.getByText('d5'))
    expect(screen.getByText('Their games leave the tree here.')).toBeTruthy()
    fireEvent.click(screen.getByText('1.d4'))
    expect(getState().prep.path).toEqual(['d2d4'])

    // Open the line, a mistake and a game.
    fireEvent.click(screen.getByText('Open this line on a board'))
    expect(focusGame(getState())!.cursor.uci).toBe('d2d4')
    setState({ activeId: 'prep' })
    fireEvent.click(screen.getByText('2. Qh5'))
    expect(focusGame(getState())!.cursor.san).toBe('Qh5')
    setState({ activeId: 'prep' })
    fireEvent.click(screen.getAllByText('Other')[0])
    expect(focusGame(getState())!.model.headers.get('White')).toBe('Rival')
  })

  it('opens at the colour they played most and handles an empty board line', () => {
    R.openPrep('someone')
    expect(getState().prep.player).toBe('someone')
    R.openPrepLine()
    expect(focusGame(getState())!.cursor.ply).toBe(0)
  })

  it('reports errors and missing games', async () => {
    R.setPrep({ player: 'ghost' })
    render(<PrepEditor />)
    S.lichess.games.mockResolvedValueOnce([])
    await act(async () => { await R.loadPrep() })
    expect(screen.getByText('Lichess has no games for ghost.')).toBeTruthy()
    R.setPrep({ speed: 'rapid' })
    S.lichess.games.mockResolvedValueOnce([])
    await act(async () => { await R.loadPrep() })
    expect(getState().prep.error).toBe('Lichess has no rapid games for ghost.')
    S.lichess.games.mockResolvedValueOnce([games[10]])
    await act(async () => { await R.loadPrep() })
    expect(getState().prep.error).toBe('None of these games had ghost as White or Black in normal chess.')
    S.lichess.games.mockRejectedValueOnce(new Error('Lichess has no player called ghost.'))
    await act(async () => { await R.loadPrep() })
    expect(getState().prep.error).toBe('Lichess has no player called ghost.')
  })

  it('shows Black first when they played Black more, with no analysed games', async () => {
    S.lichess.games.mockResolvedValueOnce([games[4], games[5]])
    R.setPrep({ player: 'rival' })
    render(<PrepEditor />)
    await act(async () => { await R.loadPrep() })
    expect(getState().prep.color).toBe('black')
    expect(screen.getByText(/None of these games has an engine analysis, so/)).toBeTruthy()
  })

  it('says when analysed games had no mistakes, and lists many games', async () => {
    const clean = pgn({ moves: '1. e4 { [%eval 0.3] } 1... e5 { [%eval 0.3] }' })
    S.lichess.games.mockResolvedValueOnce(Array.from({ length: 51 }, () => clean))
    R.setPrep({ player: 'rival' })
    render(<PrepEditor />)
    await act(async () => { await R.loadPrep() })
    expect(screen.getByText('No mistakes in their 51 analysed games.')).toBeTruthy()
    expect(screen.getByText('Showing the last 50 of 51 games.')).toBeTruthy()
  })

  it('reads games from an open database and can be stopped', async () => {
    setState({ bases: [{ slot: 3, name: 'club.si4', numGames: 2 } as any] })
    S.scid.filterText.mockResolvedValueOnce(1)
    S.scid.list.mockResolvedValueOnce({ text: '1\tRival\n' })
    S.scid.game.mockResolvedValueOnce({ pgn: games[0] })
    render(<PrepEditor />)
    fireEvent.change(screen.getByDisplayValue('Lichess'), { target: { value: '3' } })
    expect(getState().prep).toMatchObject({ source: 'base', slot: 3 })
    expect(screen.queryByDisplayValue('All speeds')).toBeNull()
    fireEvent.change(screen.getByPlaceholderText('Name in the games'), { target: { value: 'Rival' } })
    await act(async () => { fireEvent.keyDown(screen.getByPlaceholderText('Name in the games'), { key: 'Enter' }); await flush() })
    expect(S.scid.list).toHaveBeenCalledWith(3, 'Rival', 1, 300)
    expect(getState().prep.report!.games).toHaveLength(1)
    S.scid.filterText.mockResolvedValueOnce(0)
    await act(async () => { await R.loadPrep() })
    expect(getState().prep.error).toBe('This database has no games by Rival.')
    fireEvent.change(screen.getByDisplayValue('club.si4'), { target: { value: 'lichess' } })
    expect(getState().prep.source).toBe('lichess')

    let release!: (v: string[]) => void
    S.lichess.games.mockReturnValueOnce(new Promise((r) => { release = r }))
    let p!: Promise<void>
    act(() => { p = R.loadPrep() })
    expect(screen.getByText(/Getting Rival's games/)).toBeTruthy()
    fireEvent.click(screen.getByText('Stop'))
    await act(async () => { release(games); await p })
    expect(getState().prep).toMatchObject({ loading: false, report: null })
  })
})

