import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, focusGame } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import * as M from '../../src/renderer/src/mergeActions'
import { GameModel } from '../../src/renderer/src/lib/game'
import { mergeGame } from '../../src/renderer/src/lib/merge'
import { runCommand } from '../../src/renderer/src/commands'
import { MergeDialog } from '../../src/renderer/src/components/MergeDialog'

const S = studio as any
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const base = (slot: number, name: string, numGames: number) => ({ slot, name, file: `/db/${name}`, numGames, filterCount: numGames, readOnly: false, clipbase: false })
const MINE = '[White "Me"]\n[Black "You"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 *'
const THEIRS = '[White "Anand"]\n[Black "Topalov"]\n[Date "2005.??.??"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 {English attack} e5 7. Nb3 Be6 8. f3 *'
const sans = (m: GameModel, n = m.root) => { const out: string[] = []; for (let c = n.children[0]; c; c = c.children[0]) out.push(c.san); return out }

describe('merging games', () => {
  it('adds the rest of the other game as a variation', () => {
    const m = GameModel.fromPgn(MINE + '\n')
    m.playSan(m.mainlineEnd(), 'f4')
    const r = mergeGame(m, GameModel.fromPgn(THEIRS), 'Anand – Topalov, 2005')
    expect(r.at!.san).toBe('a6')
    expect(r.first!.san).toBe('Be3')
    expect(r.added).toBe(5)
    expect(r.first!.startComment).toBe('Anand – Topalov, 2005')
    expect(r.first!.comment).toBe('English attack')
    expect(r.at!.children.map((c) => c.san)).toEqual(['f4', 'Be3'])
    expect(sans(m, r.first!)).toEqual(['e5', 'Nb3', 'Be6', 'f3'])
  })

  it('merges through a transposition and stops at the limit', () => {
    const m = GameModel.fromPgn('1. Nf3 d6 2. e4 c5 3. d4 *')
    const r = mergeGame(m, GameModel.fromPgn(THEIRS), '', 2)
    expect(r.at!.san).toBe('d4')
    expect(r.added).toBe(2)
    expect(sans(m, r.at!.children[0])).toEqual(['Nxd4'])
    expect(r.first!.startComment).toBe('')
  })

  it('says when there is nothing to add or nowhere to add it', () => {
    const m = GameModel.fromPgn(THEIRS)
    expect(mergeGame(m, GameModel.fromPgn(MINE)).first).toBeNull()
    const other = GameModel.fromPgn('[FEN "8/8/8/8/8/k7/8/K7 w - - 0 1"]\n[SetUp "1"]\n\n1. Kb1 *')
    expect(mergeGame(m, other).at).toBeNull()
  })
})

describe('the merge dialog', () => {
  it('merges another open game', async () => {
    act(() => A.loadPgnText(THEIRS))
    act(() => A.loadPgnText(MINE))
    runCommand('game.merge')
    render(<MergeDialog />)
    expect(screen.getByRole('dialog', { name: 'Merge game' })).toBeTruthy()
    fireEvent.click(screen.getByText('Merge'))
    await flush()
    expect(getState().mergeOpen).toBe(false)
    expect(getState().toast?.text).toBe('Added 5 moves from Anand – Topalov, 2005 after 5…a6')
    const t = focusGame()!
    expect(t.cursor.san).toBe('Be3')
    expect(t.dirty).toBe(true)
    // Undo takes it back.
    act(() => A.undo())
    expect(focusGame()!.cursor.san).toBe('a6')
  })

  it('merges a game from a database with a move limit', async () => {
    setState({ bases: [base(1, 'masters', 9)] })
    act(() => A.loadPgnText(MINE))
    S.scid.game.mockResolvedValueOnce({ number: 4, pgn: THEIRS })
    M.openMerge()
    render(<MergeDialog />)
    expect((screen.getByLabelText('Database to merge from') as HTMLSelectElement).value).toBe('1')
    fireEvent.change(screen.getByLabelText('Game number'), { target: { value: '40' } })
    fireEvent.click(screen.getByText('Merge'))
    await flush()
    expect(screen.getByText('Pick a game number from 1 to 9.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Game number'), { target: { value: '4' } })
    fireEvent.click(screen.getByLabelText(/All the moves/))
    fireEvent.change(screen.getByLabelText('Moves to add'), { target: { value: '2' } })
    fireEvent.click(screen.getByText('Merge'))
    await flush()
    expect(S.scid.game).toHaveBeenLastCalledWith(1, 4)
    expect(getState().toast?.text).toBe('Added 2 moves from Anand – Topalov, 2005 after 5…a6')
  })

  it('merges pasted PGN and explains what goes wrong', async () => {
    setState({ bases: [] })
    act(() => A.loadPgnText(MINE))
    M.openMerge()
    render(<MergeDialog />)
    const text = screen.getByLabelText('PGN to merge')
    fireEvent.click(screen.getByText('Merge'))
    await flush()
    expect(screen.getByText('Paste the game to merge, as PGN.')).toBeTruthy()
    fireEvent.change(text, { target: { value: '[Event "x"]\n\n*' } })
    fireEvent.click(screen.getByText('Merge'))
    await flush()
    expect(screen.getByText("Couldn't read any moves in that PGN.")).toBeTruthy()
    fireEvent.change(text, { target: { value: '1. e4 c5 *' } })
    fireEvent.click(screen.getByText('Merge'))
    await flush()
    expect(screen.getByText('Every move of that game is already in this one.')).toBeTruthy()
    fireEvent.change(text, { target: { value: '[FEN "8/8/8/8/8/k7/8/K7 w - - 0 1"]\n[SetUp "1"]\n\n1. Kb1 *' } })
    fireEvent.click(screen.getByText('Merge'))
    await flush()
    expect(screen.getByText("The two games never reach the same position, so there's nowhere to add the moves.")).toBeTruthy()
    fireEvent.change(text, { target: { value: '1. d4 *' } })
    fireEvent.click(screen.getByText('Merge'))
    await flush()
    expect(getState().toast?.text).toBe('Added 1 move from the pasted game from the start')
  })

  it('closes, and needs a game to merge into', async () => {
    setState({ tabs: [], activeId: null as any })
    M.openMerge()
    expect(getState().toast?.text).toBe('Open the game to merge into first.')
    expect(await M.mergeInto({ kind: 'pgn', text: '1. e4 *' })).toBe('Open the game to merge into first.')
    act(() => A.loadPgnText(MINE))
    expect(await M.mergeInto({ kind: 'tab', tabId: 'gone' })).toBe('That game is no longer open.')
    M.openMerge()
    render(<MergeDialog />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(getState().mergeOpen).toBe(false)
    act(() => M.openMerge())
    fireEvent.click(screen.getByLabelText('Close'))
    expect(getState().mergeOpen).toBe(false)
    act(() => M.openMerge())
    fireEvent.click(screen.getByText('Cancel'))
    expect(getState().mergeOpen).toBe(false)
  })
})
