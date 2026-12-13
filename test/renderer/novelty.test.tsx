import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, useStore, focusGame, GameTab } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import * as Nv from '../../src/renderer/src/noveltyActions'
import { runCommand } from '../../src/renderer/src/commands'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'

const S = studio as any
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const base = (slot: number, name: string, numGames: number, extra: any = {}) => ({ slot, name, file: `/${name}`, numGames, filterCount: numGames, readOnly: false, clipbase: false, ...extra })
const PGN = '[Date "2021.05.??"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 *'

describe('novelty helpers', () => {
  it('reads the game date as a search limit', () => {
    expect(Nv.dateLimit('2021.05.17')).toBe('2021.05.17')
    expect(Nv.dateLimit('2021.??.??')).toBe('2021.01.01')
    expect(Nv.dateLimit('2021.05.??')).toBe('2021.05.01')
    expect(Nv.dateLimit('????.??.??')).toBe('')
    expect(Nv.dateLimit(undefined)).toBe('')
  })

  it('picks the database to compare with', () => {
    setState({ bases: [base(0, 'Clipbase', 5, { clipbase: true }), base(1, 'small', 10), base(2, 'big', 900), base(3, 'empty', 0)] })
    expect(Nv.referenceBase()).toBe(2)
    expect(Nv.referenceBase({ slot: 1 } as GameTab)).toBe(1)
    setState({ treeSlot: 1 })
    expect(Nv.referenceBase({ slot: 2 } as GameTab)).toBe(1)
    setState({ novelty: { tabId: 'x', slot: 2, olderOnly: true, running: false } })
    expect(Nv.referenceBase()).toBe(2)
    setState({ bases: [base(0, 'Clipbase', 0, { clipbase: true })], treeSlot: null, novelty: null })
    expect(Nv.referenceBase()).toBeNull()
  })
})

describe('finding the novelty', () => {
  it('needs a game and a database', async () => {
    setState({ tabs: [], activeId: null as any })
    await Nv.findNovelty()
    expect(getState().toast?.text).toBe('Open a game to look for its novelty.')
    act(() => A.loadPgnText(PGN))
    setState({ bases: [] })
    await Nv.findNovelty()
    expect(getState().novelty).toMatchObject({ slot: null, error: 'Open a database of games to compare the game with.' })
  })

  it('jumps to the novelty and explains it', async () => {
    setState({ bases: [base(2, 'masters', 900), base(3, 'club', 30)] })
    act(() => A.loadPgnText(PGN))
    S.scid.novelty.mockResolvedValueOnce({ first: 6, games: 12, example: 77, searched: 800 })
    runCommand('game.novelty')
    expect(getState().novelty?.running).toBe(true)
    await flush()
    expect(S.scid.novelty).toHaveBeenLastCalledWith(2, '', ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6'], '2021.05.01', 0)
    expect(getState().novelty?.result).toMatchObject({ move: '3…Bc5', text: '12 games in masters (before 2021.05.01) reached the position before it.', example: 77 })
    expect(focusGame()!.cursor.san).toBe('Bc5')

    // Every position known, all dates, another base.
    S.scid.novelty.mockResolvedValueOnce({ first: -1, games: 1, example: 5, searched: 30 })
    await Nv.findNovelty({ slot: 3, olderOnly: false })
    expect(S.scid.novelty).toHaveBeenLastCalledWith(3, '', expect.any(Array), '', 0)
    expect(getState().novelty?.result).toMatchObject({ move: '', text: 'Every position of this game is in club: it has no novelty. 1 game reaches the final position.' })
    S.scid.novelty.mockResolvedValueOnce({ first: -1, games: 4, example: 5, searched: 30 })
    await Nv.findNovelty()
    expect(getState().novelty?.result?.text).toContain('4 games reach')

    S.scid.novelty.mockResolvedValueOnce({ first: 0, games: 0, example: 0, searched: 30 })
    await Nv.findNovelty()
    expect(getState().novelty?.result?.text).toBe('No game in club starts from this position.')
    S.scid.novelty.mockResolvedValueOnce({ first: 0, games: 0, example: 0, searched: 0 })
    await Nv.findNovelty({ olderOnly: true })
    expect(getState().novelty?.result?.text).toBe('No games to compare with in club (before 2021.05.01).')
    S.scid.novelty.mockResolvedValueOnce({ first: 2, games: 1, example: 9, searched: 3 })
    await Nv.findNovelty()
    expect(getState().novelty?.result).toMatchObject({ move: '1…e5', text: '1 game in club (before 2021.05.01) reached the position before it.' })

    S.scid.novelty.mockRejectedValueOnce(new Error('closed'))
    await Nv.findNovelty()
    expect(getState().novelty?.error).toBe('closed')
    Nv.closeNovelty()
    expect(getState().novelty).toBeNull()
  })

  it('leaves out the game itself, from a non-standard start, and drops an answer for a closed strip', async () => {
    setState({ bases: [base(2, 'masters', 900)] })
    act(() => A.loadPgnText('[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n[SetUp "1"]\n[Date "2000.01.01"]\n\n1. e4 Kd7 *'))
    setState({ tabs: getState().tabs.map((t) => (t.kind === 'game' ? { ...t, slot: 2, gameNumber: 14 } : t)) })
    let done!: (v: any) => void
    S.scid.novelty.mockImplementationOnce(() => new Promise((r) => { done = r }))
    const p = Nv.findNovelty()
    expect(S.scid.novelty).toHaveBeenLastCalledWith(2, '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', ['e2e4', 'e8d7'], '2000.01.01', 14)
    Nv.closeNovelty()
    done({ first: 1, games: 3, example: 1, searched: 9 })
    await p
    expect(getState().novelty).toBeNull()
    S.scid.novelty.mockImplementationOnce(() => Promise.reject(new Error('late')))
    const q = Nv.findNovelty()
    Nv.closeNovelty()
    await q
    expect(getState().novelty).toBeNull()
  })

  it('shows the answer above the moves, with its options', async () => {
    setState({ bases: [base(2, 'masters', 900), base(3, 'club', 30)] })
    act(() => A.loadPgnText(PGN))
    function Live() { const t = useStore((s) => focusGame(s)) as GameTab; return <GameEditor tab={t} /> }
    render(<Live />)
    S.scid.novelty.mockResolvedValueOnce({ first: 6, games: 12, example: 77, searched: 800 })
    fireEvent.click(screen.getByTitle(/Find the novelty/))
    expect(screen.getByText('Looking for the novelty…')).toBeTruthy()
    await flush()
    expect(screen.getByText('Novelty: 3…Bc5')).toBeTruthy()
    fireEvent.click(screen.getByText('Open game 77'))
    await flush()
    expect(S.scid.game).toHaveBeenLastCalledWith(2, 77)
    act(() => setState({ activeId: getState().tabs.find((t) => t.kind === 'game' && !(t as GameTab).gameNumber)!.id }))
    S.scid.novelty.mockResolvedValueOnce({ first: -1, games: 2, example: 0, searched: 30 })
    fireEvent.change(screen.getByLabelText('Database to compare with'), { target: { value: '3' } })
    await flush()
    expect(screen.queryByText(/Open game/)).toBeNull()
    S.scid.novelty.mockResolvedValueOnce({ first: -1, games: 2, example: 0, searched: 30 })
    fireEvent.click(screen.getByLabelText(/Older games only/))
    await flush()
    expect(getState().novelty?.olderOnly).toBe(false)
    act(() => setState({ novelty: { ...getState().novelty!, error: 'broken', result: undefined } }))
    expect(screen.getByText('broken')).toBeTruthy()
    act(() => setState({ novelty: { ...getState().novelty!, slot: null } }))
    expect(screen.getByText('No database')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Close'))
    expect(screen.queryByRole('status', { name: 'Novelty' })).toBeNull()
    act(() => Nv.openNoveltyExample())
  })
})
