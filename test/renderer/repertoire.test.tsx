import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { cg } from './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab, focusGame } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/repertoire'
import * as Rep from '../../src/renderer/src/repActions'
import * as A from '../../src/renderer/src/actions'
import { GameModel } from '../../src/renderer/src/lib/game'
import { RepertoireEditor } from '../../src/renderer/src/components/RepertoireEditor'

const S = studio as any
const flush = () => new Promise((r) => setTimeout(r, 0))
const TREE = '1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6 3. d4) 3. d4) 2. Nf3 Nc6 3. Bb5 *'
const NOW = 1_000_000_000_000

describe('repertoire rules', () => {
  it('makes cards for one side from every variation', () => {
    const m = GameModel.fromPgn(TREE)
    const w = L.cardsFromGame(m, 'white', NOW)
    expect(w.map((c) => [L.lineText(c.line), c.san])).toEqual([
      ['', 'e4'], ['1.e4 e5', 'Nf3'], ['1.e4 e5 2.Nf3 Nc6', 'Bb5'], ['1.e4 c5', 'Nf3'], ['1.e4 c5 2.Nf3 d6', 'd4'], ['1.e4 c5 2.Nf3 Nc6', 'd4']
    ])
    expect(w[0]).toMatchObject({ color: 'white', move: 'e2e4', due: NOW, reps: 0, ease: 2.5, key: L.posKey(m.root.fen) })
    const b = L.cardsFromGame(m, 'black', NOW)
    expect(b.map((c) => c.san)).toEqual(['e5', 'Nc6'])
    // Only the moves up to a point.
    const end = m.mainlineEnd()
    expect(L.cardsFromGame(m, 'black', NOW, end).map((c) => c.san)).toEqual(['e5', 'Nc6'])
    expect(L.cardsFromGame(m, 'white', NOW, end.parent!).map((c) => c.san)).toEqual(['e4', 'Nf3'])
    // The same position reached twice gives one card.
    const twice = GameModel.fromPgn('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 *')
    expect(L.cardsFromGame(twice, 'white', NOW).map((c) => c.san)).toEqual(['Nf3', 'Ng1'])
  })

  it('merges cards, keeping schedules and replacing changed moves', () => {
    const m = GameModel.fromPgn(TREE)
    const first = L.cardsFromGame(m, 'white', NOW)
    first[0] = { ...first[0], reps: 3 }
    const again = L.mergeCards(first, L.cardsFromGame(m, 'white', NOW + 1))
    expect(again).toMatchObject({ added: 0, changed: 0 })
    expect(again.cards[0].reps).toBe(3)
    const d4 = L.cardsFromGame(GameModel.fromPgn('1. d4 *'), 'white', NOW)
    const changed = L.mergeCards(first, d4)
    expect(changed).toMatchObject({ added: 0, changed: 1 })
    expect(changed.cards.find((c) => c.line.length === 0)!.san).toBe('d4')
    expect(L.mergeCards([], d4).added).toBe(1)
  })

  it('schedules repeats further apart and brings misses back soon', () => {
    const c = L.cardsFromGame(GameModel.fromPgn('1. e4 *'), 'white', NOW)[0]
    const a = L.grade(c, true, NOW)
    expect(a).toMatchObject({ reps: 1, interval: 1, due: NOW + L.DAY })
    const b = L.grade(a, true, NOW)
    expect(b).toMatchObject({ reps: 2, interval: 3 })
    const d = L.grade(b, true, NOW)
    expect(d.interval).toBe(Math.round(3 * b.ease))
    expect(L.grade({ ...d, ease: 3 }, true, NOW).ease).toBe(3)
    const miss = L.grade(d, false, NOW)
    expect(miss).toMatchObject({ reps: 0, lapses: 1, interval: 0, due: NOW + L.RETRY })
    expect(L.grade({ ...d, ease: 1.3 }, false, NOW).ease).toBe(1.3)
    const cards = [{ ...a, due: NOW + 5 }, { ...c, color: 'black' as const }, c]
    expect(L.dueCards(cards, NOW)).toHaveLength(2)
    expect(L.dueCards(cards, NOW, 'black')).toHaveLength(1)
    expect(L.repStats([a, c, { ...a, color: 'black' as const, due: 0 }], NOW)).toEqual({ total: 3, white: 2, black: 1, due: 1, fresh: 1, learned: 2 })
  })

  it('says when things are due and finds the last move of a line', () => {
    expect(L.whenText(NOW - 1, NOW)).toBe('now')
    expect(L.whenText(NOW + 5 * 60000, NOW)).toBe('in 5 minutes')
    expect(L.whenText(NOW + 1000, NOW)).toBe('in 1 minutes')
    expect(L.whenText(NOW + 3 * 3600000, NOW)).toBe('in 3 hours')
    expect(L.whenText(NOW + L.DAY - 1, NOW)).toBe('tomorrow')
    expect(L.whenText(NOW + 3 * L.DAY, NOW)).toBe('in 3 days')
    expect(L.lastUci(['e4', 'e5'])).toBe('e7e5')
    expect(L.lastUci([])).toBeUndefined()
    expect(L.lastUci(['e5'])).toBeUndefined()
    expect(L.sideToMove(GameModel.fromPgn('1. e4 *').mainlineEnd().fen)).toBe('black')
  })

  it('finds where a game left the repertoire', () => {
    const rep = GameModel.fromPgn(TREE)
    const cards = [...L.cardsFromGame(rep, 'white', NOW), ...L.cardsFromGame(rep, 'black', NOW)]
    const g = (pgn: string) => GameModel.fromPgn(pgn)
    expect(L.checkGame(cards, g('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *'), 'white')).toBeNull()
    expect(L.checkGame(cards, g('1. e4 e5 2. Bc4 *'), 'white')).toEqual({ kind: 'you', ply: 3, moveNo: '2.', played: 'Bc4', expected: 'Nf3', line: ['e4', 'e5'] })
    expect(L.checkGame(cards, g('1. e4 e6 2. d4 *'), 'white')).toEqual({ kind: 'them', ply: 2, moveNo: '1...', played: 'e6', line: ['e4', 'e6'] })
    expect(L.checkGame(cards, g('1. d4 d5 *'), 'white')).toEqual({ kind: 'you', ply: 1, moveNo: '1.', played: 'd4', expected: 'e4', line: [] })
    expect(L.checkGame(cards, g('1. d4 d5 *'), 'black')).toEqual({ kind: 'them', ply: 1, moveNo: '1.', played: 'd4', line: ['d4'] })
    expect(L.checkGame(cards, g('1. e4 e5 2. Nf3 d6 *'), 'black')).toEqual({ kind: 'you', ply: 4, moveNo: '2...', played: 'd6', expected: 'Nc6', line: ['e4', 'e5', 'Nf3'] })
    expect(L.checkGame([], g('1. e4 *'), 'white')).toBeNull()
    expect(L.checkGame(cards, g('[FEN "8/8/8/8/8/k7/8/K7 w - - 0 1"]\n[SetUp "1"]\n\n1. Kb1 *'), 'white')).toBeNull()
    // Never in book: White cards but a position the repertoire doesn't start from.
    const onlyLater = cards.filter((c) => c.color === 'white' && c.line.length > 0)
    expect(L.checkGame(onlyLater, g('1. d4 d5 *'), 'white')).toBeNull()
  })
})

describe('repertoire tab', () => {
  const addTree = async (flipped = false, whole = true) => {
    A.loadPgnText(TREE)
    setState({ flipped })
    await act(async () => { await Rep.addGameToRep(whole) })
  }

  it('adds a game for the side at the bottom and trains it', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
    await addTree()
    expect(S.repertoire.save).toHaveBeenCalled()
    expect(getState().toast?.text).toBe('Added 6 new positions to your White repertoire')
    await act(async () => { await Rep.addGameToRep(true) })
    expect(getState().toast?.text).toBe('Your White repertoire already has these moves.')

    await act(async () => { await Rep.openRep() })
    expect(activeTab(getState())?.kind).toBe('repertoire')
    render(<RepertoireEditor />)
    const r = getState().rep
    expect(r.card!.san).toBe('e4')
    expect(screen.getByRole('status').textContent).toContain('New position. Your move as White: e4.')
    expect(cg.shapes.at(-1)).toEqual([{ orig: 'e2', dest: 'e4', brush: 'green' }])
    expect(screen.getAllByText('6', { selector: '.card-value' })).toHaveLength(2)

    // A slip on a new card is not a miss.
    await act(async () => { await Rep.repMove('d2', 'd4') })
    expect(getState().rep).toMatchObject({ status: 'wrong', tries: 1, session: { right: 0, wrong: 0 } })
    expect(screen.getByRole('status').className).toContain('bad')
    await act(async () => { await Rep.repMove('e2', 'e4') })
    expect(getState().rep.status).toBe('right')
    expect(screen.getByRole('status').textContent).toContain("You'll see this one again soon")
    // Moves are ignored while the next card is coming.
    await act(async () => { await Rep.repMove('e2', 'e4') })
    act(() => Rep.nextRepCard())
    const second = getState().rep.card!
    expect(second.line.length).toBeGreaterThan(0)
    expect(screen.getByText(L.lineText(second.line), { selector: 'div.mono' })).toBeTruthy()
    vi.useFakeTimers()
    await act(async () => { await Rep.repMove(second.move.slice(0, 2), second.move.slice(2, 4)) })
    expect(getState().rep.session.right).toBe(1)
    await act(async () => { vi.advanceTimersByTime(800) })
    expect(getState().rep.card!.key).not.toBe(second.key)
    vi.useRealTimers()
  })

  it('counts a miss on a card you have seen, and shows the move when asked', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
    const seen = L.cardsFromGame(GameModel.fromPgn('1. e4 e5 2. Nf3 *'), 'white', NOW).map((c) => ({ ...c, reps: 2, interval: 3 }))
    S.repertoire.load.mockResolvedValueOnce(seen)
    await act(async () => { await Rep.openRep() })
    render(<RepertoireEditor />)
    expect(screen.getByRole('status').textContent).toBe('Your move as White.')
    expect(cg.shapes.at(-1)).toEqual([])
    await act(async () => { await Rep.repMove('a2', 'a3') })
    expect(getState().rep.session.wrong).toBe(1)
    expect(getState().rep.cards[0]).toMatchObject({ reps: 0, lapses: 1 })
    fireEvent.click(screen.getByText('Skip'))
    expect(getState().rep.card!.san).toBe('Nf3')
    fireEvent.click(screen.getByText('Show my move'))
    await act(flush)
    expect(getState().rep).toMatchObject({ shown: true, status: 'wrong' })
    expect(screen.getByText('This session: 0 right, 2 missed.')).toBeTruthy()
    await act(async () => { await Rep.showRepMove() })
    expect(getState().rep.session.wrong).toBe(2)
  })

  it('says when nothing is due, and when the repertoire is empty', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
    await act(async () => { await Rep.openRep() })
    render(<RepertoireEditor />)
    expect(screen.getByRole('status').textContent).toContain('Your repertoire is empty')
    const later = L.cardsFromGame(GameModel.fromPgn('1. e4 e5 *'), 'black', NOW).map((c) => ({ ...c, reps: 1, due: NOW + 3 * L.DAY }))
    setState((s) => ({ rep: { ...s.rep, cards: later } }))
    fireEvent.click(screen.getByText('Start'))
    expect(screen.getByRole('status').textContent).toBe('Nothing to repeat now. The next position is due in 3 days.')
    fireEvent.change(screen.getByDisplayValue('White and Black'), { target: { value: 'white' } })
    expect(screen.getByRole('status').textContent).toContain('Your repertoire is empty')
  })

  it('handles adding without a game, a side with no moves, and changed moves', async () => {
    await act(async () => { await Rep.addGameToRep(true) })
    expect(getState().toast?.text).toBe('Open a game first, then add its moves to your repertoire.')
    A.loadPgnText('1. e4 *')
    setState({ flipped: true })
    await act(async () => { await Rep.addGameToRep(true) })
    expect(getState().toast?.text).toBe('There are no Black moves here to add. Flip the board to add the other side.')
    setState({ flipped: false })
    await act(async () => { await Rep.addGameToRep(false) })
    expect(getState().toast?.text).toBe('Added 1 new position to your White repertoire')
    A.loadPgnText('1. d4 d5 2. c4 *')
    await act(async () => { await Rep.addGameToRep(true) })
    expect(getState().toast?.text).toBe('Added 1 new position and 1 changed move to your White repertoire')
    A.loadPgnText('1. e4 *')
    await act(async () => { await Rep.addGameToRep(true) })
    expect(getState().toast?.text).toBe('Added 1 changed move to your White repertoire')
  })

  it('reports load and save failures', async () => {
    S.repertoire.load.mockRejectedValueOnce(new Error('disk'))
    await act(async () => { await Rep.loadRep() })
    expect(getState().toast?.text).toBe("Couldn't read your repertoire: disk")
    S.repertoire.save.mockRejectedValueOnce(new Error('full'))
    A.loadPgnText('1. e4 *')
    await act(async () => { await Rep.addGameToRep(true) })
    expect(getState().toast?.text).toBe("Couldn't save your repertoire: full")
  })

  it('browses, opens and removes positions', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
    await addTree()
    await addTree(true)
    await act(async () => { await Rep.openRep() })
    render(<RepertoireEditor />)
    expect(screen.getByText('Start')).toBeTruthy()
    fireEvent.click(screen.getByText('1.e4 e5 2.Nf3 Nc6'))
    expect(focusGame(getState())!.cursor.san).toBe('Bb5')
    expect(getState().flipped).toBe(false)
    setState({ activeId: 'repertoire' })
    fireEvent.click(screen.getByText('Black'))
    expect(screen.getAllByText('e5').length).toBeGreaterThan(0)
    const before = getState().rep.cards.length
    const cur = getState().rep.card!
    await act(async () => { await Rep.removeRepCard(cur) })
    expect(getState().rep.cards.length).toBe(before - 1)
    await act(async () => { fireEvent.click(screen.getAllByTitle('Remove this position')[0]); await flush() })
    expect(getState().rep.cards.length).toBe(before - 2)
    fireEvent.click(screen.getByText('Open this line'))
    setState({ activeId: 'repertoire' })
    await act(async () => { fireEvent.click(screen.getByText('Delete all')); await flush() })
    expect(getState().rep.cards.every((c) => c.color === 'white')).toBe(true)
    expect(screen.getByText('No Black moves yet.')).toBeTruthy()
    ;(window.confirm as any).mockReturnValueOnce(false)
    fireEvent.click(screen.getByText('White', { selector: 'button' }))
    await act(async () => { fireEvent.click(screen.getByText('Delete all')); await flush() })
    expect(getState().rep.cards.length).toBeGreaterThan(0)
  })

  it('checks your games against the repertoire', async () => {
    await addTree()
    setState({ settings: { lichessSync: { username: 'me' } } as any, bases: [{ slot: 2, name: 'club.si4', numGames: 3 } as any] })
    await act(async () => { await Rep.openRep() })
    render(<RepertoireEditor />)
    const pg = (w: string, b: string, moves: string) => `[White "${w}"]\n[Black "${b}"]\n\n${moves} *`
    S.lichess.games.mockResolvedValueOnce([pg('me', 'x', '1. e4 e5 2. Bc4'), pg('me', 'y', '1. e4 e6 2. d4'), pg('me', 'z', '1. e4 e5 2. Nf3'), pg('a', 'b', '1. e4')])
    await act(async () => { fireEvent.click(screen.getByText('Check')); await flush() })
    expect(S.lichess.games).toHaveBeenCalledWith('me', 50)
    expect(screen.getByText('You played 2.Bc4, your repertoire has Nf3.', { exact: false })).toBeTruthy()
    expect(screen.getByText("1...e6 isn't in your repertoire yet.", { exact: false })).toBeTruthy()
    fireEvent.click(screen.getByText('me – x'))
    expect(focusGame(getState())!.cursor.san).toBe('Bc4')
    setState({ activeId: 'repertoire' })

    S.lichess.games.mockResolvedValueOnce([pg('me', 'z', '1. e4 e5 2. Nf3')])
    await act(async () => { fireEvent.click(screen.getByText('Check')); await flush() })
    expect(screen.getByText('All 1 games stayed in your repertoire, or never reached it.')).toBeTruthy()
    S.lichess.games.mockResolvedValueOnce([pg('a', 'b', '1. e4')])
    await act(async () => { fireEvent.click(screen.getByText('Check')); await flush() })
    expect(screen.getByText('None of these games had me as White or Black.')).toBeTruthy()

    fireEvent.change(screen.getByDisplayValue('Lichess'), { target: { value: '2' } })
    S.scid.filterText.mockResolvedValueOnce(0)
    await act(async () => { fireEvent.click(screen.getByText('Check')); await flush() })
    expect(S.scid.filterText).toHaveBeenCalledWith(2, 'me')
    fireEvent.change(screen.getByDisplayValue('club.si4'), { target: { value: 'lichess' } })
    fireEvent.change(screen.getByPlaceholderText('Your name in the games'), { target: { value: ' ' } })
    await act(async () => { await Rep.checkRepGames({ source: 'lichess', player: ' ', count: 5 }) })
    expect(getState().rep.checkError).toBe('Type your name in the games.')
  })

  it('adds from the game toolbar and the command palette', async () => {
    const { GameEditor } = await import('../../src/renderer/src/components/GameEditor')
    const { COMMANDS } = await import('../../src/renderer/src/commands')
    A.loadPgnText('1. e4 e5 *')
    const tab = focusGame(getState())!
    render(<GameEditor tab={tab} />)
    await act(async () => { fireEvent.click(screen.getByTitle('Add the moves up to here to my White repertoire')); await flush() })
    expect(getState().rep.cards.map((c) => c.san)).toEqual(['e4'])
    for (const id of ['rep.addLine', 'rep.addGame', 'rep.open', 'prep.open']) {
      await act(async () => { COMMANDS.find((c) => c.id === id)!.run(); await flush() })
    }
    expect(activeTab(getState())?.kind).toBe('prep')
  })
})
