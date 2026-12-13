import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, useStore, CleanupTab, GameTab } from '../../src/renderer/src/store'
import * as N from '../../src/renderer/src/lib/names'
import * as C from '../../src/renderer/src/cleanupActions'
import * as A from '../../src/renderer/src/actions'
import { runCommand } from '../../src/renderer/src/commands'
import { CleanupEditor } from '../../src/renderer/src/components/CleanupEditor'

const S = studio as any
const flush = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const base = (slot: number, o: any = {}) => ({ slot, name: `db${slot}`, file: `/db${slot}`, numGames: 10, filterCount: 10, readOnly: false, clipbase: false, ...o })

describe('player name spellings', () => {
  it('reads surname and first names however the name is written', () => {
    expect(N.nameParts('Carlsén, Magnus')).toEqual({ surname: 'carlsen', given: ['magnus'] })
    expect(N.nameParts('Magnus Carlsen')).toEqual({ surname: 'carlsen', given: ['magnus'] })
    expect(N.nameParts('DrNykterstein')).toEqual({ surname: 'drnykterstein', given: [] })
    expect(N.nameParts('')).toEqual({ surname: '', given: [] })
    expect(N.nameKey('Carlsen,Magnus')).toBe(N.nameKey('Magnus Carlsen'))
  })

  it('groups spellings, picks the most played one and matches initials only when unambiguous', () => {
    const g = N.spellingGroups([
      { name: 'Carlsen, Magnus', games: 40 },
      { name: 'Carlsen,Magnus', games: 3 },
      { name: 'Magnus Carlsen', games: 3 },
      { name: 'Carlsen, M', games: 2 },
      { name: 'Polgar, Judit', games: 9 },
      { name: 'Polgar, Susan', games: 5 },
      { name: 'Polgar, J', games: 1 },
      { name: 'Polgar, Julia', games: 1 },
      { name: 'Anand, V', games: 4 },
      { name: 'Anand,V.', games: 4 },
      { name: 'Xu', games: 1 }, { name: 'xu', games: 1 },
      { name: 'Solo, Player', games: 5 }
    ])
    expect(g.map((x) => x.target)).toEqual(['Carlsen, Magnus', 'Anand, V'])
    expect(g[0].names.map((n) => n.name)).toEqual(['Carlsen, Magnus', 'Carlsen,Magnus', 'Magnus Carlsen', 'Carlsen, M'])
    expect(g[0]).toMatchObject({ games: 48, byInitial: true })
    expect(g[1].byInitial).toBe(false)
  })
})

describe('clean-up actions', () => {
  it('opens one tab per database, for the database you are looking at', () => {
    act(() => C.openCleanup())
    expect(getState().toast?.text).toBe('Open a database first.')
    setState({ bases: [base(1, { clipbase: true }), base(3, { readOnly: true }), base(2)] })
    expect(C.cleanupSlot()).toBe(2)
    setState({ bases: [base(1, { clipbase: true }), base(3, { readOnly: true })] })
    expect(C.cleanupSlot()).toBe(3)
    act(() => runCommand('base.cleanup'))
    expect(getState().activeId).toBe('cleanup-3')
    expect(C.cleanupSlot()).toBe(3)
    act(() => C.openCleanup(3))
    expect(getState().tabs.filter((t) => t.kind === 'cleanup')).toHaveLength(1)
    setState({ tabs: [{ kind: 'list', id: 'l', slot: 1, filter: '', rev: 0, preview: false }], activeId: 'l' })
    expect(C.cleanupSlot()).toBe(1)
    act(() => A.newGame())
    expect(C.cleanupSlot()).toBe(3)
    setState((s) => ({ tabs: s.tabs.map((t) => (t.kind === 'game' ? { ...t, slot: 1 } : t)) }))
    expect(C.cleanupSlot()).toBe(1)
  })

  it('exports from the command palette and says how many games went', async () => {
    setState({ bases: [base(2)] })
    await act(async () => runCommand('base.exportPgn'))
    expect(S.scid.export).toHaveBeenLastCalledWith(2, 'pgn', 'db2', '', false)
    expect(getState().toast?.text).toBe('Exported 10 games')
    S.scid.export.mockResolvedValueOnce({ path: '/a.pdf', count: 2000, capped: true })
    await act(async () => runCommand('base.exportPdf'))
    expect(getState().toast?.text).toContain('an export holds at most 2,000')
    await act(async () => { runCommand('base.exportHtml'); runCommand('base.exportTex') })
    expect(S.scid.export.mock.calls.slice(-2).map((c: any[]) => c[1])).toEqual(['html', 'tex'])
    S.scid.export.mockResolvedValueOnce(null)
    expect(await C.exportGames(2, 'pgn', 'elo:2500')).toBeNull()
    expect(S.scid.export).toHaveBeenLastCalledWith(2, 'pgn', 'db2', 'elo:2500', true)
    S.scid.export.mockResolvedValueOnce({ path: '/a', count: 1 })
    await C.exportGames(9, 'pgn')
    expect(getState().toast?.text).toBe('Exported 1 game')
    setState({ bases: [] })
    await act(async () => { runCommand('base.exportPgn'); runCommand('base.exportPdf'); runCommand('base.exportHtml'); runCommand('base.exportTex') })
  })

  it('finds duplicates with titles, and deletes the extra copies', async () => {
    S.scid.duplicates.mockResolvedValue([[4, 1], [7, 8, 9], [2, 3]])
    S.scid.game.mockImplementation(async (_s: number, n: number) => {
      if (n === 7) throw new Error('bad')
      return { number: n, pgn: '[White "Kasparov"]\n[Black "Karpov"]\n[Date "1985.??.??"]\n[Result "1-0"]\n\n1.e4 1-0' }
    })
    const g = await C.findDuplicates(2, 2)
    expect(g.map((x) => x.title)).toEqual(['Kasparov – Karpov, 1985, 1-0', 'Games 7, 8, 9', 'Games 2, 3'])
    S.scid.game.mockResolvedValueOnce({ number: 1, pgn: '' })
    expect((await C.findDuplicates(2))[0].title).toBe('? – ?, ?, ?')
    setState({ tabs: [{ kind: 'list', id: 'l', slot: 2, filter: '', rev: 0, preview: false }, { kind: 'list', id: 'm', slot: 5, filter: '', rev: 0, preview: false }] })
    expect(await C.deleteDuplicates(2, g)).toBe(4)
    expect(S.scid.setDeleted).toHaveBeenLastCalledWith(2, [1, 8, 9, 3], true)
    expect(getState().tabs.map((t: any) => t.rev)).toEqual([1, 0])
    expect(await C.deleteDuplicates(2, [{ nums: [1], title: '' }])).toBe(0)
  })

  it('renames, classifies, restores and compacts', async () => {
    setState({ bases: [base(2, { numGames: 3 })] })
    expect(await C.mergeNames(2, ['A', 'B', 'C'], 'B')).toBe(4)
    expect(S.scid.renamePlayer.mock.calls).toEqual([[2, 'A', 'B'], [2, 'C', 'B']])
    expect(await C.renamePlayer(2, ' A ', ' Z ')).toBe(2)
    expect(S.scid.renamePlayer).toHaveBeenLastCalledWith(2, 'A', 'Z')
    expect(await C.classify(2, true)).toBe(4)
    expect(await C.undeleteAll(2)).toBe(3)
    expect(S.scid.setDeleted).toHaveBeenLastCalledWith(2, [1, 2, 3], false)
    await C.undeleteAll(8)
    expect(S.scid.setDeleted).toHaveBeenLastCalledWith(8, [], false)
    await C.toggleDeleted(2, 5, true)
    expect(S.scid.setDeleted).toHaveBeenLastCalledWith(2, [5], true)

    const conf = vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    expect(await C.compact(2, 1)).toBeNull()
    expect(conf).toHaveBeenLastCalledWith("Remove 1 deleted game for good? This can't be undone.")
    act(() => A.newGame())
    setState((s) => ({ tabs: s.tabs.map((t) => (t.kind === 'game' ? { ...t, slot: 2, gameNumber: 5 } : t)) }))
    conf.mockReturnValueOnce(true)
    expect(await C.compact(2, 3)).toEqual({ removed: 1, numGames: 9 })
    expect(conf).toHaveBeenLastCalledWith("Remove 3 deleted games for good? This can't be undone.")
    const g = getState().tabs.find((t) => t.kind === 'game') as GameTab
    expect(g).toMatchObject({ slot: undefined, gameNumber: undefined, dirty: true })
    conf.mockRestore()
  })

  it('closes the clean-up tab with its database', async () => {
    setState({ bases: [base(2)] })
    act(() => C.openCleanup(2))
    await act(async () => { await A.closeBase(2) })
    expect(getState().tabs.some((t) => t.kind === 'cleanup')).toBe(false)
  })
})

describe('CleanupEditor', () => {
  function mount(b: any = {}) {
    setState({ bases: [base(2, b)] })
    act(() => C.openCleanup(2))
    function Live() { const t = useStore((s) => s.tabs.find((x) => x.id === 'cleanup-2')) as CleanupTab; return t ? <CleanupEditor tab={t} /> : null }
    return render(<Live />)
  }

  it('shows the counts and runs every tool', async () => {
    S.scid.cleanupInfo.mockResolvedValue({ numGames: 10, deleted: 2, noEco: 0 })
    S.scid.duplicates.mockResolvedValue([[1, 2]])
    S.scid.bases.mockResolvedValue([base(2, { numGames: 9 })])
    S.scid.players.mockResolvedValue([{ name: 'Carlsen, Magnus', games: 5 }, { name: 'Carlsen,Magnus', games: 1 }, { name: 'Tal, M', games: 1 }, { name: 'Tal, Mikhail', games: 1 }])
    mount()
    await flush()
    expect(screen.getByText('Clean up db2')).toBeTruthy()
    expect(screen.getByText('Marked as deleted').previousElementSibling!.className).toContain('bad')
    expect((screen.getByText('Add missing codes') as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByText('Find repeated games'))
    await flush()
    expect(screen.getByText('#1 kept, #2 deleted')).toBeTruthy()
    fireEvent.click(screen.getByText('A – B, ?, 1-0'))
    await flush()
    expect(getState().activeId).not.toBe('cleanup-2')
    act(() => A.activate('cleanup-2'))
    fireEvent.click(screen.getByText('Delete 1 extra copy'))
    await flush()
    expect(getState().toast?.text).toBe('Marked 1 extra copy as deleted')
    expect(screen.getByText('No repeated games.')).toBeTruthy()

    fireEvent.click(screen.getByText('Find spellings'))
    await flush()
    expect(screen.getByText('Matched by first initial, so check it\'s the same person.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Name to use for Carlsen, Magnus'), { target: { value: 'Carlsen,Magnus' } })
    fireEvent.click(screen.getAllByText('Merge')[0])
    await flush()
    expect(S.scid.renamePlayer).toHaveBeenLastCalledWith(2, 'Carlsen, Magnus', 'Carlsen,Magnus')
    expect(getState().toast?.text).toBe('Renamed the player in 2 games')
    expect(screen.getAllByText('Merge')).toHaveLength(1)

    fireEvent.change(screen.getByPlaceholderText('Rename this player'), { target: { value: 'Fischer, R' } })
    fireEvent.keyDown(screen.getByPlaceholderText('Rename this player'), { key: 'a' })
    fireEvent.change(screen.getByPlaceholderText('New name'), { target: { value: 'Fischer, Robert James' } })
    fireEvent.keyDown(screen.getByPlaceholderText('New name'), { key: 'a' })
    fireEvent.click(screen.getByText('Rename'))
    await flush()
    expect(getState().toast?.text).toBe('Renamed Fischer, R in 2 games')
    expect((screen.getByPlaceholderText('New name') as HTMLInputElement).value).toBe('')

    fireEvent.click(screen.getByText('Redo all codes'))
    await flush()
    expect(getState().toast?.text).toBe('Set codes on 4 games')
    S.scid.cleanupInfo.mockResolvedValue({ numGames: 10, deleted: 2, noEco: 3 })
    fireEvent.click(screen.getByText('Restore them all'))
    await flush()
    expect(getState().toast?.text).toBe('Restored every deleted game')
    fireEvent.click(screen.getByText('Add missing codes'))
    await flush()
    expect(S.scid.classify).toHaveBeenLastCalledWith(2, false)

    const conf = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    fireEvent.click(screen.getByText('Remove deleted games'))
    await flush()
    expect(S.scid.compact).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Remove deleted games'))
    await flush()
    expect(getState().toast?.text).toBe('Removed 1 game. 9 games left.')
    conf.mockRestore()

    fireEvent.click(screen.getByText('Export PGN…'))
    await flush()
    fireEvent.click(screen.getByText('Export PDF…'))
    await flush()
    expect(S.scid.export).toHaveBeenLastCalledWith(2, 'pdf', 'db2', '', false)

    S.scid.duplicates.mockResolvedValue([])
    S.scid.players.mockResolvedValue([])
    fireEvent.click(screen.getByText('Find spellings'))
    await flush()
    expect(screen.getByText('Every player has one spelling.')).toBeTruthy()
    S.scid.duplicates.mockRejectedValueOnce(new Error("Error invoking remote method 'scid:duplicates': Error: broken"))
    fireEvent.click(screen.getByText('Find repeated games'))
    await flush()
    expect(screen.getByText('broken')).toBeTruthy()
  })

  it('lists many groups in short', async () => {
    S.scid.duplicates.mockResolvedValue(Array.from({ length: 45 }, (_, i) => [i * 2 + 1, i * 2 + 2]))
    mount()
    await flush()
    fireEvent.click(screen.getByText('Find repeated games'))
    await flush(10)
    expect(screen.getByText('And 5 more groups.')).toBeTruthy()
    expect(screen.getByText('Delete 45 extra copies')).toBeTruthy()
  })

  it('offers only export for a base it cannot change', async () => {
    mount({ readOnly: true })
    await flush()
    expect(screen.getByText(/This database is read-only. You can still export/)).toBeTruthy()
    expect(screen.queryByText('Find repeated games')).toBeNull()
    S.scid.cleanupInfo.mockRejectedValueOnce(new Error('This database is only in memory.'))
    act(() => setState({ bases: [base(2, { clipbase: true, numGames: 11 })] }))
    await flush()
    expect(screen.getByText(/only in memory/)).toBeTruthy()
    act(() => setState({ bases: [base(2, { clipbase: true, numGames: 12 })] }))
    await flush()
    expect(screen.getByText(/The clipbase only lives in memory/)).toBeTruthy()
    act(() => setState({ bases: [] }))
    expect(screen.getByText('This database is closed.')).toBeTruthy()
  })
})
