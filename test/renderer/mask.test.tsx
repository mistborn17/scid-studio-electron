import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, focusGame } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import * as Mk from '../../src/renderer/src/maskActions'
import { GameModel } from '../../src/renderer/src/lib/game'
import * as L from '../../src/renderer/src/lib/mask'
import { runCommand } from '../../src/renderer/src/commands'
import { TreeView } from '../../src/renderer/src/views/TreeView'

const S = studio as any
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const base = (slot: number, name: string, numGames: number) => ({ slot, name, file: `/db/${name}`, numGames, filterCount: numGames, readOnly: false, clipbase: false })
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('tree mask helpers', () => {
  it('marks moves and notes positions, dropping empty entries', () => {
    let m = L.setMaskMove({ positions: {} }, START, 'e4', { mine: true, nag: '!' })
    expect(L.maskMove(m, START.replace(' 0 1', ' 5 9'), 'e4')).toEqual({ mine: true, nag: '!' })
    m = L.setMaskMove(m, START, 'e4', { comment: '  Best by test ', color: 'green' })
    expect(L.maskMove(m, START, 'e4')).toEqual({ mine: true, nag: '!', comment: 'Best by test', color: 'green' })
    m = L.setMaskNote(m, START, ' Start here ')
    expect(L.maskPos(m, START)?.comment).toBe('Start here')
    m = L.setMaskMove(m, START, 'e4', null)
    expect(L.maskPos(m, START)).toEqual({ comment: 'Start here', moves: {} })
    m = L.setMaskNote(m, START, '')
    expect(m.positions).toEqual({})
    m = L.setMaskMove(m, START, 'd4', { mine: false })
    expect(m.positions).toEqual({})
    expect(L.maskSize(null)).toEqual({ positions: 0, moves: 0 })
  })

  it('adds a game with its variations, symbols and comments', () => {
    const g = GameModel.fromPgn('1. e4 $1 {King pawn} e5 (1... c5 $5) 2. Nf3 *')
    let m = L.setMaskMove({ positions: {} }, START, 'e4', { nag: '?!', mine: true })
    const r = L.addGameToMask(m, g)
    expect(r.added).toBe(3)
    m = r.mask
    expect(L.maskMove(m, START, 'e4')).toEqual({ mine: true, nag: '?!', comment: 'King pawn' })
    const afterE4 = g.root.children[0].fen
    expect(L.maskMove(m, afterE4, 'c5')).toEqual({ mine: true, nag: '!?' })
    expect(L.maskSize(m)).toEqual({ positions: 3, moves: 4 })
    expect(L.addGameToMask(m, g).added).toBe(0)
  })

  it('merges marks into the tree rows', () => {
    const rows = [{ san: 'e4', total: 5, pct: 50, score: 50, draws: 20, elo: null, perf: null, year: null, eco: '' }, { san: 'd4', total: 5, pct: 50, score: 50, draws: 20, elo: null, perf: null, year: null, eco: '' }]
    const m = L.setMaskMove(L.setMaskMove({ positions: {} }, START, 'd4', { mine: true }), START, 'b3', { color: 'red' })
    expect(L.maskRows(rows, m, START).map((r) => [r.san, !!r.row, !!r.mark])).toEqual([['e4', true, false], ['d4', true, true], ['b3', false, true]])
    expect(L.maskRows(rows, m, START, true).map((r) => r.san)).toEqual(['d4', 'b3'])
    expect(L.maskRows(rows, null, START)).toHaveLength(2)
  })
})

describe('tree mask in the tree', () => {
  it('shows, edits and filters marks', async () => {
    setState({ bases: [base(2, 'masters', 100)] })
    S.scid.tree.mockResolvedValue([
      { san: 'e4', total: 60, pct: 60, score: 55, draws: 30, elo: 2500, year: 2001, eco: 'B00' },
      { san: 'd4', total: 40, pct: 40, score: 52, draws: 40 }
    ])
    S.mask.load.mockResolvedValueOnce({ file: '/user/tree-mask.json', mask: { positions: { [L.maskKey(START)]: { comment: 'Pick one', moves: { c4: { mine: true, comment: 'English' } } } } } })
    act(() => A.newGame())
    render(<TreeView />)
    await wait(150)
    expect(screen.getByText('Pick one')).toBeTruthy()
    expect(screen.getByText('English')).toBeTruthy()
    expect(screen.getByTitle(/Only in your tree mask/)).toBeTruthy()

    // Right-click to mark e4.
    fireEvent.contextMenu(screen.getByText('e4'), { clientX: 10, clientY: 10 })
    expect(screen.getByRole('dialog', { name: 'Mask marks for e4' })).toBeTruthy()
    fireEvent.click(screen.getByLabelText('In my repertoire'))
    await wait(0)
    fireEvent.click(screen.getByLabelText('Colour green'))
    await wait(0)
    fireEvent.click(screen.getByText('!!'))
    await wait(0)
    const note = screen.getByLabelText('Note on this move')
    fireEvent.change(note, { target: { value: 'Main weapon' } })
    fireEvent.keyDown(note, { key: 'Enter' })
    fireEvent.blur(note)
    await wait(0)
    expect(L.maskMove(getState().mask!.data, START, 'e4')).toEqual({ mine: true, color: 'green', nag: '!!', comment: 'Main weapon' })
    expect(S.mask.save).toHaveBeenLastCalledWith('/user/tree-mask.json', getState().mask!.data)
    // Click the same colour and symbol again to take them off.
    fireEvent.click(screen.getByLabelText('Colour green'))
    await wait(0)
    fireEvent.click(screen.getByText('!!', { selector: '.mask-chips button' }))
    await wait(0)
    expect(L.maskMove(getState().mask!.data, START, 'e4')).toEqual({ mine: true, comment: 'Main weapon' })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    // Mask only.
    fireEvent.click(screen.getByLabelText(/Mask only/))
    expect(screen.queryByText('d4')).toBeNull()
    expect(screen.getByText('e4')).toBeTruthy()

    // Remove c4 from the mask.
    fireEvent.contextMenu(screen.getByText('c4'))
    fireEvent.click(screen.getByText('Remove from the mask'))
    await wait(0)
    expect(screen.queryByText('c4')).toBeNull()
    fireEvent.contextMenu(screen.getByText('e4'))
    fireEvent.click(screen.getByLabelText('Close'))
    fireEvent.contextMenu(screen.getByText('e4'))
    fireEvent.click(document.querySelector('.menu-shade')!)
    expect(screen.queryByRole('dialog')).toBeNull()

    // Edit the position note.
    fireEvent.click(screen.getByText('Pick one'))
    const area = screen.getByLabelText('Note on this position')
    fireEvent.change(area, { target: { value: '' } })
    fireEvent.blur(area)
    await wait(0)
    expect(screen.getByText('Add a note on this position')).toBeTruthy()
    fireEvent.click(screen.getByText('Add a note on this position'))
    fireEvent.keyDown(screen.getByLabelText('Note on this position'), { key: 'Escape' })
    expect(screen.queryByLabelText('Note on this position')).toBeNull()

    // Nothing marked after a move.
    act(() => A.playSan('d4'))
    await wait(150)
    expect(screen.getByText('Your tree mask marks no moves here.')).toBeTruthy()
  })

  it('adds a game, opens, saves as and clears masks', async () => {
    setState({ bases: [] })
    await Mk.addGameMoves()
    expect(getState().toast?.text).toBe('Open a game to add its moves to the tree mask.')
    act(() => A.loadPgnText('1. e4 e5 2. Nf3 *'))
    render(<TreeView />)
    fireEvent.click(screen.getByText('Mask ▾'))
    fireEvent.click(screen.getByText("Add this game's moves"))
    await wait(0)
    expect(getState().toast?.text).toBe('Added 3 moves to the tree mask')
    runCommand('mask.addGame')
    await wait(0)
    expect(getState().toast?.text).toBe('Every move of this game is already in the tree mask')
    expect(screen.getByText(/3 marked moves · tree-mask.json/)).toBeTruthy()

    S.dialog.saveMask.mockResolvedValueOnce('/x/Sicilian.json')
    fireEvent.click(screen.getByText('Save as…'))
    await wait(0)
    expect(S.mask.save).toHaveBeenLastCalledWith('/x/Sicilian.json', getState().mask!.data)
    expect(getState().settings?.maskFile).toBe('/x/Sicilian.json')
    expect(getState().toast?.text).toBe('Tree mask: 3 marked moves in 3 positions')

    S.dialog.openMask.mockResolvedValueOnce('/x/Other.json')
    S.mask.load.mockResolvedValueOnce({ file: '/x/Other.json', mask: { positions: { k: { moves: { e4: { mine: true } } } } } })
    fireEvent.click(screen.getByText('Open…'))
    await wait(0)
    expect(getState().mask!.file).toBe('/x/Other.json')
    expect(getState().toast?.text).toBe('Tree mask: 1 marked move in 1 position')
    S.dialog.openMask.mockResolvedValueOnce('/x/bad.json')
    S.mask.load.mockRejectedValueOnce(new Error("/x/bad.json isn't a tree mask file."))
    await Mk.openMaskFile()
    expect(getState().toast?.text).toBe("/x/bad.json isn't a tree mask file.")
    await Mk.openMaskFile()
    await Mk.saveMaskAs()

    const confirm = vi.spyOn(window, 'confirm')
    confirm.mockReturnValueOnce(false)
    fireEvent.click(screen.getByText('Clear'))
    await wait(0)
    expect(getState().mask!.data.positions.k).toBeTruthy()
    confirm.mockReturnValueOnce(true)
    await Mk.clearMask()
    expect(getState().mask!.data.positions).toEqual({})
    await Mk.clearMask()
    expect(focusGame()).toBeTruthy()
  })

  it('falls back to an empty mask and reports saving problems', async () => {
    setState({ settings: { maskFile: '/gone.json' } as any })
    S.mask.load.mockRejectedValueOnce(new Error("/gone.json isn't a tree mask file."))
    await Mk.ensureMask()
    expect(getState().toast?.text).toBe("/gone.json isn't a tree mask file. Using an empty mask.")
    expect(getState().mask!.file).toBe('/user/tree-mask.json')
    await Mk.ensureMask()
    S.mask.save.mockRejectedValueOnce(new Error('disk full'))
    await Mk.markMove(START, 'e4', { mine: true })
    expect(getState().toast?.text).toBe("Couldn't save the tree mask: disk full")
    // No file at all: changes stay in memory.
    setState({ mask: null })
    S.mask.load.mockRejectedValueOnce(new Error('a')).mockRejectedValueOnce(new Error('b'))
    await Mk.ensureMask()
    expect(getState().mask).toEqual({ file: '', data: { positions: {} } })
    S.mask.save.mockClear()
    await Mk.notePosition(START, 'Hello')
    expect(S.mask.save).not.toHaveBeenCalled()
    expect(L.maskPos(getState().mask!.data, START)?.comment).toBe('Hello')
  })
})
