import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, focusGame, ListTab } from '../../src/renderer/src/store'
import * as Eco from '../../src/renderer/src/ecoActions'
import * as L from '../../src/renderer/src/lib/eco'
import { runCommand } from '../../src/renderer/src/commands'
import { EcoEditor } from '../../src/renderer/src/components/EcoEditor'

const S = studio as any
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const base = (slot: number, name: string, numGames: number, extra: any = {}) => ({ slot, name, file: `/${name}`, numGames, filterCount: numGames, readOnly: false, clipbase: false, ...extra })
const BOOK = [{ code: 'B20', name: 'Sicilian Defence', moves: '1.e4 c5' }, { code: 'B20a', name: 'Sicilian: Wing Gambit', moves: '1.e4 c5 2.b4' }, { code: 'C20', name: 'Open Game', moves: '1.e4 e5' }]

describe('ECO helpers', () => {
  const stats: L.EcoStats = { B20: [10, 4, 3, 2, 1], B21: [2, 1, 0, 1, 0], C20: [5, 2, 2, 1, 0] }
  it('walks the code tree', () => {
    expect(L.children('')).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(L.children('B')).toHaveLength(10)
    expect(L.children('B2')[9]).toBe('B29')
    expect(L.children('B20')).toEqual([])
    expect(L.pathTo('B20')).toEqual(['', 'B', 'B2', 'B20'])
    expect(L.rangeOf('B')).toBe('B00–B99')
    expect(L.rangeOf('B2')).toBe('B20–B29')
    expect(L.rangeOf('B20')).toBe('B20')
  })
  it('adds up games and scores', () => {
    expect(L.countOf(stats, 'B2')).toEqual([12, 5, 3, 3, 1])
    expect(L.countOf(stats, '')[0]).toBe(17)
    expect(L.whiteScore([12, 5, 3, 3, 1])).toBe(59)
    expect(L.whiteScore([1, 0, 0, 0, 1])).toBeNull()
  })
  it('names codes from the ECO file', () => {
    expect(L.nameOf(BOOK, 'B')).toBe('Semi-open games')
    expect(L.nameOf(BOOK, 'B2')).toBe('Sicilian Defence')
    expect(L.nameOf(BOOK, 'D9')).toBe('')
    expect(L.nameOf(BOOK, 'Z')).toBe('Z')
    expect(L.linesOf(BOOK, 'B20').map((l) => l.code)).toEqual(['B20', 'B20a'])
  })
})

describe('the ECO browser', () => {
  it('opens on the biggest database and drills down', async () => {
    Eco.forgetEcoBook()
    setState({ bases: [base(0, 'Clipbase', 0, { clipbase: true }), base(1, 'masters', 900), base(2, 'club', 30)], tabs: [], activeId: null as any, treeSlot: null, novelty: null })
    runCommand('view.eco')
    await flush()
    expect(getState().activeId).toBe('eco')
    expect(S.scid.ecoStats).toHaveBeenLastCalledWith(1)
    render(<EcoEditor />)
    await flush()
    expect(screen.getByText('17 games · 3 have no code')).toBeTruthy()
    expect(screen.getByText('Semi-open games')).toBeTruthy()
    fireEvent.click(screen.getByText('B00–B99'))
    fireEvent.keyDown(screen.getByText('B20–B29'), { key: 'Enter' })
    expect(getState().eco.code).toBe('B2')
    fireEvent.click(screen.getByText('B20'))
    expect(screen.getByText('Lines under B20')).toBeTruthy()
    expect(screen.getByText('Sicilian: Wing Gambit')).toBeTruthy()
    expect(screen.getByText(/White scores/).textContent).toBe('White scores 61%')

    // Open a line as a new game.
    fireEvent.click(screen.getAllByText('Open')[1])
    expect(focusGame()!.model.path(focusGame()!.cursor).map((n) => n.san)).toEqual(['e4', 'c5', 'b4'])
    expect(focusGame()!.model.headers.get('ECO')).toBe('B20')
    setState({ activeId: 'eco' })

    // Show the games in the list.
    fireEvent.click(screen.getByText('Show games'))
    const list = getState().tabs.find((t) => t.kind === 'list' && t.slot === 1) as ListTab
    expect(list.filter).toBe('eco:B20')

    // Back up the path.
    fireEvent.click(within(screen.getByRole('navigation')).getByText('B'))
    expect(getState().eco.code).toBe('B')
    fireEvent.click(within(screen.getByRole('navigation')).getByText('All'))
    expect(getState().eco.code).toBe('')
  })

  it('keeps the database picked before and switches on request', async () => {
    setState({ bases: [base(1, 'masters', 900), base(2, 'club', 30)], tabs: [], activeId: null as any, eco: { ...getState().eco, slot: 2, stats: {} } })
    S.scid.ecoStats.mockClear()
    await Eco.openEcoBrowser()
    expect(S.scid.ecoStats).not.toHaveBeenCalled()
    render(<EcoEditor />)
    await flush()
    fireEvent.change(screen.getByLabelText('Database'), { target: { value: '1' } })
    await flush()
    expect(getState().eco.slot).toBe(1)
    await Eco.openEcoBrowser(2)
    expect(S.scid.ecoStats).toHaveBeenLastCalledWith(2)
  })

  it('says when there is no database or the count fails', async () => {
    setState({ bases: [], eco: { slot: null, code: '', stats: null, none: 0, loading: false, error: '' } })
    await Eco.openEcoBrowser()
    render(<EcoEditor />)
    expect(screen.getByText('Open a database to see how often each opening was played.')).toBeTruthy()
    Eco.showEcoGames('B')
    S.scid.ecoStats.mockRejectedValueOnce(new Error('broken base'))
    setState({ bases: [base(1, 'masters', 900)] })
    await act(() => Eco.loadEcoStats(1))
    expect(getState().eco.error).toBe('broken base')
    // An answer for a database that is no longer picked is dropped.
    let done: (v: any) => void = () => {}
    S.scid.ecoStats.mockReturnValueOnce(new Promise((r) => { done = r }))
    const p = Eco.loadEcoStats(1)
    setState((s) => ({ eco: { ...s.eco, slot: 5 } }))
    done({ codes: { A00: [1, 1, 0, 0, 0] }, none: 0 })
    await p
    expect(getState().eco.stats).toBeNull()
    S.scid.ecoStats.mockReturnValueOnce(new Promise((_, rej) => { done = rej }))
    const q = Eco.loadEcoStats(1)
    setState((s) => ({ eco: { ...s.eco, slot: 5 } }))
    done(new Error('late'))
    await q
    expect(getState().eco.error).toBe('')
  })

  it('shows a code with no lines and no games', async () => {
    setState({ bases: [base(1, 'masters', 900)], eco: { slot: 1, code: 'D99', stats: { D99: [0, 0, 0, 0, 0] }, none: 0, loading: false, error: '' } })
    render(<EcoEditor />)
    await flush()
    expect(screen.getByText('The ECO file lists no lines for D99.')).toBeTruthy()
    expect(screen.queryByText('Show games')).toBeNull()
  })
})

describe('adding missing codes', () => {
  it('classifies games without a code and counts again', async () => {
    setState({ bases: [base(1, 'masters', 900), base(2, 'ro', 9, { readOnly: true })], eco: { slot: 1, code: '', stats: { B20: [1, 1, 0, 0, 0] }, none: 4, loading: false, error: '' } })
    S.scid.classify.mockResolvedValueOnce(4)
    render(<EcoEditor />)
    await flush()
    fireEvent.click(screen.getByText('Add codes to those games'))
    await flush()
    expect(S.scid.classify).toHaveBeenLastCalledWith(1, false)
    expect(getState().toast?.text).toBe('Added opening codes to 4 games')
    expect(getState().eco.none).toBe(3)
    S.scid.classify.mockRejectedValueOnce(new Error('disk full'))
    await act(() => Eco.classifyMissing())
    expect(getState().toast?.text).toBe('disk full')
    S.scid.classify.mockClear()
    setState((s) => ({ eco: { ...s.eco, slot: 2 } }))
    expect(Eco.canClassify()).toBe(false)
    await Eco.classifyMissing()
    expect(S.scid.classify).not.toHaveBeenCalled()
  })
})
