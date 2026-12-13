import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, useStore, activeTab, ListTab, GameTab } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/search'
import * as A from '../../src/renderer/src/actions'
import { runCommand } from '../../src/renderer/src/commands'
import { GameModel } from '../../src/renderer/src/lib/game'
import { GameListEditor } from '../../src/renderer/src/components/GameListEditor'

const S = studio as any
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const SICILIAN = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2'
const base = (slot: number, numGames = 10) => ({ slot, name: `db${slot}`, file: `/db${slot}`, numGames, filterCount: numGames, readOnly: false, clipbase: false })
const lists = () => getState().tabs.filter((t) => t.kind === 'list') as ListTab[]

describe('search queries', () => {
  it('builds a query from the form', () => {
    expect(L.buildQuery(L.emptySearch())).toBe('')
    const f = { ...L.emptySearch(), white: 'Carlsen, M', black: 'anand', event: 'Wijk', site: 'NED', eloMin: '2500', dateFrom: '2010', dateTo: '2019.06', ecoFrom: 'b2', movesMin: '20', movesMax: '40' }
    expect(L.buildQuery(f)).toBe('white:"Carlsen, M" black:anand event:Wijk site:NED elo:2500 date:2010-2019.06 eco:B2- moves:20-40')
    expect(L.buildQuery({ ...L.emptySearch(), white: 'a', black: 'b', anyColor: true, eloMin: '2400', eloMax: '2600', dateTo: '1990', ecoFrom: 'B20', ecoTo: 'b99', movesMin: '30' }))
      .toBe('player:a player:b elo:2400-2600 date:-1990 eco:B20-B99 moves:30-')
    expect(L.buildQuery({ ...L.emptySearch(), eloMax: '2000', dateFrom: '2001', ecoTo: 'C', movesMax: '25', results: { white: true, black: false, draw: true, none: false } }))
      .toBe('elo:-2000 date:2001- result:1-0,draw eco:-C moves:-25')
    expect(L.buildQuery({ ...L.emptySearch(), eloMin: '2500', eloMax: '2500', results: { white: false, black: false, draw: false, none: false } })).toBe('elo:2500')
    expect(L.buildQuery({ ...L.emptySearch(), fen: SICILIAN })).toBe(`fen:"${SICILIAN}"`)
    expect(L.buildQuery({ ...L.emptySearch(), fen: SICILIAN, posType: 'pawns' })).toBe(`fen:"${SICILIAN}" pos:pawns`)
    expect(L.quote(' say "hi" ')).toBe('"say hi"')
  })

  it('reads a query back into the form', () => {
    const q = 'kasparov player:Carlsen player:"Anand, V" event:Wijk site:NED elo:2500 date:2010-2019.06 result:1-0,draw eco:b2- moves:20-40 fen:"8/8/8/8/8/8/8/K6k w - - 0 1" pos:pawns foo:bar "two words"'
    const f = L.formFromQuery(q)
    expect(f).toMatchObject({ words: 'kasparov foo:bar two words', white: 'Carlsen', black: 'Anand, V', anyColor: true, event: 'Wijk', site: 'NED', eloMin: '2500', eloMax: '', dateFrom: '2010', dateTo: '2019.06', ecoFrom: 'B2', ecoTo: '', movesMin: '20', movesMax: '40', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', posType: 'pawns' })
    expect(f.results).toEqual({ white: true, black: false, draw: true, none: false })
    expect(L.formFromQuery('white:x black:y elo:-2000 year:1990 eco:C moves:30 result:*,b pos:exact white:')).toMatchObject({ white: 'x', black: 'y', anyColor: false, eloMin: '', eloMax: '2000', dateFrom: '1990', dateTo: '1990', ecoFrom: 'C', ecoTo: 'C', movesMin: '30', posType: 'exact', results: { white: false, black: true, draw: false, none: true } })
    expect(L.formFromQuery('player:solo')).toMatchObject({ anyColor: true, white: 'solo', black: '' })
    for (const q2 of ['white:"Carlsen, M" elo:2400-2600 date:2001- result:0-1 eco:B20-B99 moves:-25', 'player:a player:b elo:2500 date:2019 eco:C', 'words "two words"']) {
      expect(L.buildQuery(L.formFromQuery(q2))).toBe(q2.replace('words "two words"', '"words two words"'))
    }
  })

  it('finds the position of an exact search in a game', () => {
    expect(L.searchFen(L.positionQuery(SICILIAN))).toBe(SICILIAN)
    expect(L.searchFen(`${L.positionQuery(SICILIAN)} pos:material`)).toBeUndefined()
    expect(L.searchFen('white:carlsen')).toBeUndefined()
    const m = GameModel.fromPgn('1. e4 c5 2. Nf3 *')
    // The en-passant square and move counters don't matter.
    expect(L.findPosition(m, SICILIAN.replace(' c6 0 2', ' - 5 9'))?.san).toBe('c5')
    expect(L.findPosition(m, 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2')).toBeUndefined()
  })
})

describe('searching databases', () => {
  it('opens the search form on the right database', () => {
    A.openSearch()
    expect(getState().toast?.text).toMatch(/Open a database/)
    setState({ bases: [base(1, 0), base(2)] })
    runCommand('search.open')
    expect(lists()).toMatchObject([{ slot: 2, searchOpen: true }])
    // From a list in view, that list.
    A.openList(1)
    A.openSearch()
    expect(lists().find((t) => t.slot === 1)?.searchOpen).toBe(true)
    // Otherwise the last list opened.
    A.newGame()
    expect(A.searchSlot()).toBe(1)
  })

  it('searches for the position of the current game, and opens games at it', async () => {
    A.searchPosition()
    expect(getState().toast?.text).toMatch(/Open a game first/)
    A.loadPgnText('1. e4 c5 *')
    A.searchPosition()
    expect(getState().toast?.text).toMatch(/Open a database/)
    setState({ bases: [base(2)], toast: null })
    const g = activeTab(getState()) as GameTab
    runCommand('search.position')
    expect(lists()[0].filter).toBe(`fen:"${g.cursor.fen}"`)
    // A game from its own database searches there.
    setState({ tabs: [{ ...g, slot: 5 }], activeId: g.id })
    expect(A.searchSlot()).toBe(5)
    A.searchBase(5, 'eco:B', true)
    expect(lists()[0]).toMatchObject({ slot: 5, filter: 'eco:B', searchOpen: true })
    // Opening a game from the results jumps to the position, also in a game that's already open.
    S.scid.game.mockResolvedValue({ number: 7, pgn: '1. e4 c5 2. Nf3 *' })
    await A.openGame(5, 7, false, SICILIAN)
    const opened = activeTab(getState()) as GameTab
    expect(opened.cursor.san).toBe('c5')
    A.setCursor(opened.model.root)
    await A.openGame(5, 7, false, SICILIAN)
    expect((activeTab(getState()) as GameTab).cursor.san).toBe('c5')
    await A.openGame(5, 7, false, 'k7/8/8/8/8/8/8/K7 w - - 0 1')
    expect((activeTab(getState()) as GameTab).cursor.san).toBe('c5')
  })
})

describe('the search panel', () => {
  function mount(extra: Partial<ListTab> = {}) {
    setState({ bases: [base(2, 450)] })
    const tab: ListTab = { kind: 'list', id: 'l1', slot: 2, filter: '', rev: 0, preview: false, ...extra }
    setState({ tabs: [tab], activeId: 'l1' })
    function Live() { const t = useStore((s) => s.tabs.find((x) => x.id === 'l1')) as ListTab; return <GameListEditor tab={t} /> }
    return render(<Live />)
  }
  const tab = () => getState().tabs.find((t) => t.id === 'l1') as ListTab

  it('builds the search from the form and shows it in the box', async () => {
    mount()
    await tick()
    fireEvent.click(screen.getByText('Search…'))
    expect(tab().searchOpen).toBe(true)
    expect(screen.getByText('All games')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('White'), { target: { value: 'Carlsen' } })
    fireEvent.change(screen.getByLabelText('Black'), { target: { value: 'Anand' } })
    fireEvent.click(screen.getByLabelText('Either colour'))
    fireEvent.change(screen.getByLabelText('Elo from'), { target: { value: '2700' } })
    fireEvent.click(screen.getByLabelText('½-½'))
    fireEvent.click(screen.getByLabelText('Unfinished'))
    fireEvent.click(screen.getByLabelText('1-0'))
    fireEvent.click(screen.getByLabelText('0-1'))
    expect(screen.getByText('player:Carlsen player:Anand elo:2700')).toBeTruthy()
    fireEvent.click(screen.getByText('Search'))
    expect(tab().filter).toBe('player:Carlsen player:Anand elo:2700')
    await tick(10)
    expect((screen.getByPlaceholderText(/^Search 450 games/) as HTMLInputElement).value).toBe('player:Carlsen player:Anand elo:2700')
    expect(S.scid.filterText).toHaveBeenLastCalledWith(2, 'player:Carlsen player:Anand elo:2700')
    // Enter in a field searches too.
    fireEvent.change(screen.getByLabelText('Event'), { target: { value: 'Wijk' } })
    fireEvent.keyDown(screen.getByLabelText('Event'), { key: 'Enter' })
    expect(tab().filter).toContain('event:Wijk')
    fireEvent.keyDown(screen.getByLabelText('Event'), { key: 'a' })
    fireEvent.click(screen.getByText('Clear'))
    expect(tab().filter).toBe('')
    fireEvent.click(screen.getByText('Close'))
    expect(tab().searchOpen).toBe(false)
  })

  it('searches for the board position of the open game', async () => {
    A.loadPgnText('1. e4 c5 *')
    const fen = (getState().tabs[0] as GameTab).cursor.fen
    const g = getState().tabs[0]
    mount({ searchOpen: true })
    setState({ tabs: [g, ...getState().tabs.filter((t) => t.id === 'l1')], lastGameId: g.id })
    await tick()
    expect(screen.getByText(/Reaches the board position of “/)).toBeTruthy()
    const match = screen.getByLabelText('Match') as HTMLSelectElement
    expect(match.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/Reaches the board position/))
    expect(screen.getByText(/Reaches the position from the board in “/)).toBeTruthy()
    fireEvent.change(match, { target: { value: 'material' } })
    fireEvent.click(screen.getByText('Search'))
    expect(tab().filter).toBe(`fen:"${fen}" pos:material`)
    fireEvent.click(screen.getByLabelText(/Reaches the position/))
    expect(screen.getByText('All games')).toBeTruthy()
  })

  it('shows the search in the box in the form, and keeps up as you type', async () => {
    mount({ searchOpen: true, filter: 'kasparov elo:2600 fen:"8/8/8/8/8/8/8/K6k w - - 0 1"' })
    await tick()
    expect((screen.getByLabelText('Words') as HTMLInputElement).value).toBe('kasparov')
    expect((screen.getByLabelText('Elo from') as HTMLInputElement).value).toBe('2600')
    expect(screen.getByText('Reaches the position from the search')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText(/^Search 450 games/), { target: { value: 'white:tal' } })
    await tick(250)
    expect((screen.getByLabelText('White') as HTMLInputElement).value).toBe('tal')
    expect((screen.getByLabelText('Words') as HTMLInputElement).value).toBe('')
    fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'riga' } })
    fireEvent.click(screen.getByText('Search'))
    expect(tab().filter).toBe('riga white:tal')
    await tick(10)
    expect((screen.getByLabelText('Words') as HTMLInputElement).value).toBe('riga')
  })

  it('says when there is no game to take a position from', async () => {
    mount({ searchOpen: true })
    await tick()
    expect(screen.getByText('Open a game to search for one of its positions.')).toBeTruthy()
    expect((screen.getByLabelText(/Reaches the board position of the current game/) as HTMLInputElement).disabled).toBe(true)
  })

  it('shows what is wrong with a search', async () => {
    S.scid.filterText.mockImplementation(async (_s: number, f: string) => { if (f === 'elo:abc') throw new Error("Error invoking remote method 'scid:filterText': Error: Can't read elo:abc. Use a number."); return 3 })
    mount({ filter: 'elo:abc' })
    await tick(10)
    expect(screen.getByText("Can't read elo:abc. Use a number.")).toBeTruthy()
    expect(screen.queryByText('No games match.')).toBeNull()
    act(() => A.searchBase(2, 'elo:2500'))
    await tick(10)
    expect(screen.queryByText(/Can't read/)).toBeNull()
    expect(screen.getByText('3 games of 450')).toBeTruthy()
  })

  it('drops a failed search that a newer one replaced', async () => {
    let fail!: (e: Error) => void
    S.scid.filterText.mockImplementationOnce(() => new Promise((_r, j) => { fail = j })).mockResolvedValue(4)
    mount({ filter: 'elo:x' })
    act(() => A.searchBase(2, 'elo:2500'))
    await tick(10)
    fail(new Error('late'))
    await tick(10)
    expect(screen.queryByText('late')).toBeNull()
  })
})
