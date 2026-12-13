import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, focusGame } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import { settings } from './fake-studio'
import { BooksView } from '../../src/renderer/src/views/BooksView'
import { EnginesView } from '../../src/renderer/src/views/EnginesView'
import { TreeView } from '../../src/renderer/src/views/TreeView'
import { ExplorerView } from '../../src/renderer/src/views/ExplorerView'
import { LearnView } from '../../src/renderer/src/views/LearnView'
import { SupportEditor } from '../../src/renderer/src/components/SupportEditor'
import { Section } from '../../src/renderer/src/components/Section'
import { upiLink } from '../../src/renderer/src/support'

const S = studio as any
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const withSettings = (p: any = {}) => { S.settings.set({ ...settings(), ...p }); setState({ settings: { ...settings(), ...p } as any }) }
const cursorSan = () => focusGame(getState())?.cursor.san

describe('opening books view', () => {
  it('shows legal book moves once each, and plays them', async () => {
    withSettings({ books: ['/books/gm.bin', '/books/two.bin'] })
    setState({ activeBook: '/books/gm.bin' })
    // e2e4 twice, d2d4, an illegal e2e5, and a nonsense move.
    S.book.lookup.mockResolvedValue([{ move: 796, weight: 30 }, { move: 731, weight: 10 }, { move: 796, weight: 5 }, { move: 804, weight: 3 }, { move: 0, weight: 1 }])
    render(<BooksView />)
    expect(screen.getByText('Open or start a game to see book moves.')).toBeTruthy()
    act(() => A.newGame())
    await wait(0)
    expect(screen.getByText('e4')).toBeTruthy()
    expect(screen.getByText('d4')).toBeTruthy()
    expect(screen.getAllByText(/^[a-h]\d$/)).toHaveLength(2)
    fireEvent.click(screen.getByText('e4'))
    expect(cursorSan()).toBe('e4')
    S.book.lookup.mockResolvedValue([])
    await wait(0)
    expect(screen.getByText('Out of book.')).toBeTruthy()
    S.book.lookup.mockRejectedValueOnce(new Error('bad book'))
    fireEvent.change(screen.getByDisplayValue('gm'), { target: { value: '/books/two.bin' } })
    await wait(0)
    expect(screen.getByText('bad book')).toBeTruthy()
    fireEvent.click(screen.getByTitle('Add opening books'))
    expect(S.dialog.chooseBook).toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByTitle('Remove this book from the list')) })
    expect(S.settings.set).toHaveBeenCalled()
  })

  it('says when there are no books', () => {
    withSettings()
    render(<BooksView />)
    expect(screen.getByText('No books yet')).toBeTruthy()
    expect(screen.queryByTitle('Remove this book from the list')).toBeNull()
  })
})

describe('engines view', () => {
  it('lists engines, picks one, changes lines and starts analysis', async () => {
    render(<EnginesView />)
    expect(screen.getByText(/No engine yet/)).toBeTruthy()
    expect((screen.getByText('Analyse') as HTMLButtonElement).disabled).toBe(true)
    act(() => withSettings({ engines: [{ id: 'sf', name: 'Stockfish', path: 'builtin:stockfish' }, { id: 'lc', name: 'Lc0', path: '/usr/bin/lc0' }], multiPv: 3 }))
    act(() => setState({ activeEngine: 'sf' }))
    expect(screen.getByText('◉')).toBeTruthy()
    expect(screen.getByTitle(/Bundled with Scid Studio/)).toBeTruthy()
    fireEvent.click(screen.getByText('Lc0'))
    expect(getState().activeEngine).toBe('lc')
    await act(async () => { fireEvent.click(screen.getByText('＋')) })
    expect(S.settings.set).toHaveBeenCalledWith(expect.objectContaining({ multiPv: 4 }))
    await act(async () => { fireEvent.click(screen.getByText('－')) })
    act(() => A.newGame())
    await act(async () => { fireEvent.click(screen.getByText('Analyse')) })
    expect(getState().engineOn).toBe(true)
    expect(screen.getByText('Stop analysis')).toBeTruthy()
    // Picking another engine while analysing restarts it.
    await act(async () => { fireEvent.click(screen.getByText('Stockfish')) })
    expect(getState()).toMatchObject({ activeEngine: 'sf', engineOn: true })
    await act(async () => { fireEvent.click(screen.getAllByTitle('Remove')[1]) })
    expect(S.settings.set).toHaveBeenCalledWith(expect.objectContaining({ engines: [expect.objectContaining({ id: 'sf' })] }))
    fireEvent.click(screen.getByText('Add engine…'))
    expect(S.dialog.chooseEngine).toHaveBeenCalled()
  })
})

describe('opening tree view', () => {
  const base = (slot: number, name: string, numGames: number, clipbase = false) => ({ slot, name, file: name, numGames, filterCount: numGames, readOnly: false, clipbase })

  it('shows moves from the database and plays them', async () => {
    setState({ bases: [base(1, 'Clipbase', 0, true), base(2, 'masters', 100), base(3, 'club', 5)] })
    S.scid.tree.mockResolvedValue([
      { san: 'e4', total: 60, pct: 60, score: 55, draws: 30, elo: 2500, year: 2001, eco: 'B00' },
      { san: 'd4', total: 40, pct: 40, score: 52, draws: 40 },
      { san: '', total: 100, pct: 100, score: 50, draws: 30 }
    ])
    render(<TreeView />)
    expect(screen.getByText('Open or start a game to see which moves were played here.')).toBeTruthy()
    act(() => A.newGame())
    await wait(150)
    expect(S.scid.tree).toHaveBeenCalledWith(2, '', [])
    expect(screen.getByText('Total')).toBeTruthy()
    expect(screen.getByTitle(/avg year 2001 · B00/)).toBeTruthy()
    fireEvent.click(screen.getByText('d4'))
    expect(cursorSan()).toBe('d4')
    S.scid.tree.mockResolvedValue([])
    fireEvent.change(screen.getByDisplayValue('masters'), { target: { value: '3' } })
    await wait(150)
    expect(getState().treeSlot).toBe(3)
    expect(screen.getByText('No games in this database reach this position.')).toBeTruthy()
    S.scid.tree.mockRejectedValueOnce(new Error('tree failed'))
    act(() => A.playUci('d7d5'))
    await wait(150)
    expect(screen.getByText('tree failed')).toBeTruthy()
  })

  it('asks for a database with games, and uses the start position of a set-up game', async () => {
    render(<TreeView />)
    expect(screen.getByText('No database with games')).toBeTruthy()
    setState({ bases: [base(2, 'masters', 10)] })
    act(() => A.newGame('8/8/8/8/8/k7/8/K7 w - - 0 1'))
    await wait(150)
    expect(S.scid.tree).toHaveBeenCalledWith(2, '8/8/8/8/8/k7/8/K7 w - - 0 1', [])
  })
})

describe('Lichess view', () => {
  it('connects with a token', async () => {
    S.lichess.hasToken.mockResolvedValue(false)
    render(<ExplorerView />)
    await wait(0)
    fireEvent.click(screen.getByText('Create a token on lichess.org'))
    expect(S.app.openExternal).toHaveBeenCalledWith(expect.stringContaining('lichess.org/account/oauth/token/create'))
    const input = screen.getByPlaceholderText('Paste the token here')
    fireEvent.change(input, { target: { value: 'tok' } })
    S.lichess.hasToken.mockResolvedValue(true)
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }) })
    expect(S.lichess.setToken).toHaveBeenCalledWith('tok')
    expect(screen.getByText('Opening explorer')).toBeTruthy()
  })

  it('shows the explorer, switches databases and plays moves', async () => {
    withSettings({ explorerDb: 'masters' })
    S.lichess.explorer.mockResolvedValue({ white: 50, draws: 30, black: 20, opening: { eco: 'B20', name: 'Sicilian Defense' }, moves: [
      { uci: 'c7c5', san: 'c5', white: 50, draws: 30, black: 20, averageRating: 2400 },
      { uci: 'e7e5', san: 'e5', white: 0, draws: 0, black: 0 }
    ] })
    render(<ExplorerView />)
    await wait(0)
    expect(screen.getByText('Open or start a game to see what was played here.')).toBeTruthy()
    act(() => { A.newGame(); A.playUci('e2e4') })
    await wait(300)
    expect(screen.getByText('Sicilian Defense')).toBeTruthy()
    expect(screen.getByText('2400')).toBeTruthy()
    fireEvent.click(screen.getByText('c5'))
    expect(cursorSan()).toBe('c5')
    await act(async () => { fireEvent.click(screen.getByText('Lichess', { selector: 'button' })) })
    expect(S.settings.set).toHaveBeenCalledWith({ explorerDb: 'lichess' })
    S.lichess.explorer.mockResolvedValue({ white: 0, draws: 0, black: 0, opening: null, moves: [] })
    act(() => A.playUci('g1f3'))
    await wait(300)
    expect(screen.getByText('No Lichess games reach this position.')).toBeTruthy()
    S.lichess.explorer.mockRejectedValueOnce(new Error('net::ERR_FAILED'))
    act(() => A.playUci('d7d6'))
    await wait(300)
    expect(screen.getByText('Could not reach Lichess. Check your internet connection.')).toBeTruthy()
    S.lichess.explorer.mockRejectedValueOnce(new Error('Lichess answered 429.'))
    act(() => A.playUci('d2d4'))
    await wait(300)
    expect(screen.getByText('Lichess answered 429.')).toBeTruthy()
    S.lichess.explorer.mockRejectedValueOnce(new Error('NO_TOKEN'))
    S.lichess.hasToken.mockResolvedValue(false)
    act(() => A.playUci('c5d4'))
    await wait(300)
    expect(screen.getByPlaceholderText('Paste the token here')).toBeTruthy()
  })

  it('sets up pulling your games, then disconnects', async () => {
    withSettings()
    S.dialog.createBase.mockResolvedValueOnce('/docs/mine.si4')
    render(<ExplorerView />)
    await wait(0)
    expect(screen.getByText('Kishen')).toBeTruthy()
    expect(S.settings.set).toHaveBeenCalledWith({ lichessSync: expect.objectContaining({ username: 'Kishen' }) })
    expect(screen.getByTitle('/docs/Lichess Kishen.si4')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByText('Change…')) })
    expect(getState().settings!.lichessSync!.base).toBe('/docs/mine.si4')
    expect(screen.getByTitle('/docs/mine.si4')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('checkbox')) })
    expect(getState().settings!.lichessSync!.enabled).toBe(true)
    await act(async () => { fireEvent.change(screen.getByPlaceholderText('Lichess username'), { target: { value: ' other ' } }) })
    expect(getState().settings!.lichessSync).toMatchObject({ username: 'other', since: 0 })
    S.lichess.sync.mockResolvedValueOnce({ added: 2, username: 'other', slot: 4, base: '/docs/mine.si4', numGames: 2 })
    await act(async () => { fireEvent.click(screen.getByText('Pull new games now')) })
    expect(getState().toast?.text).toMatch(/Pulled 2 new Lichess games/)
    await act(async () => { setState({ settings: { ...getState().settings!, lichessSync: { ...getState().settings!.lichessSync!, lastRun: Date.now(), lastAdded: 2 } } }) })
    expect(screen.getByText(/Last pull/)).toBeTruthy()
    fireEvent.click(screen.getByText('Review my games…'))
    expect(getState().activeId).toBe('review')
    fireEvent.click(screen.getByText('Prepare for an opponent…'))
    expect(getState().activeId).toBe('prep')
    S.lichess.hasToken.mockResolvedValue(false)
    await act(async () => { fireEvent.click(screen.getByText('Disconnect Lichess')) })
    expect(S.lichess.setToken).toHaveBeenCalledWith('')
    expect(screen.getByPlaceholderText('Paste the token here')).toBeTruthy()
  })

  it('shows an account error', async () => {
    S.lichess.account.mockRejectedValueOnce(new Error('Lichess answered 401.'))
    render(<ExplorerView />)
    await wait(0)
    expect(screen.getByText('Lichess answered 401.')).toBeTruthy()
  })
})

describe('learn view', () => {
  it('reads opening theory and the tablebase for the position', async () => {
    S.lichess.wikibook.mockResolvedValue({ title: 'Chess Opening Theory/1. e4', url: 'https://en.wikibooks.org/wiki/x', blocks: [{ kind: 'h', text: 'Heading' }, { kind: 'p', text: 'Para' }] })
    render(<LearnView />)
    expect(screen.getByText('Open or start a game to read about its opening.')).toBeTruthy()
    expect(screen.getByText('Open or start a game to look up an endgame.')).toBeTruthy()
    act(() => { A.newGame(); A.playUci('e2e4') })
    await wait(350)
    expect(screen.getByText('1. e4')).toBeTruthy()
    expect(screen.getByText('Heading')).toBeTruthy()
    fireEvent.click(screen.getByText('Read the full page'))
    expect(S.app.openExternal).toHaveBeenCalledWith('https://en.wikibooks.org/wiki/x')
    expect(screen.getByText(/This one has 32/)).toBeTruthy()
    S.lichess.wikibook.mockResolvedValue(null)
    act(() => A.playUci('e7e5'))
    await wait(350)
    expect(screen.getByText('Wikibooks has no page for this exact move order.')).toBeTruthy()
    S.lichess.wikibook.mockRejectedValueOnce(new Error('wiki down'))
    act(() => A.playUci('g1f3'))
    await wait(350)
    expect(screen.getByText('wiki down')).toBeTruthy()
  })

  it('shows tablebase verdicts and moves, and practises', async () => {
    S.lichess.tablebase.mockResolvedValue({ category: 'win', dtz: 1, dtm: 3, checkmate: false, stalemate: false, insufficientMaterial: false, moves: [
      { uci: 'a1a2', san: 'Ka2', category: 'loss', dtz: -2, dtm: -2, zeroing: false, checkmate: false, stalemate: false },
      { uci: 'a1b1', san: 'Kb1', category: 'draw', dtz: 0, dtm: null, zeroing: false, checkmate: false, stalemate: false },
      { uci: 'a1b2', san: 'Kb2', category: 'win', dtz: null, dtm: null, zeroing: false, checkmate: false, stalemate: true },
      { uci: 'a1a3', san: 'Ka3', category: 'odd', dtz: null, dtm: null, zeroing: false, checkmate: true, stalemate: false }
    ] })
    act(() => A.newGame('8/8/8/8/8/2k5/8/K6Q w - - 0 1'))
    render(<LearnView />)
    await wait(350)
    expect(screen.getByText(/Win for White · mate in 2/)).toBeTruthy()
    expect(screen.getByText('Win')).toBeTruthy()
    expect(screen.getByText('Draw')).toBeTruthy()
    expect(screen.getByText('Stalemate')).toBeTruthy()
    expect(screen.getByText('Checkmate')).toBeTruthy()
    expect(screen.getByText('DTZ 0')).toBeTruthy()
    fireEvent.click(screen.getByText('Kb1'))
    expect(cursorSan()).toBe('Kb1')
    fireEvent.click(screen.getByText('Practise as Black'))
    expect(getState().practice).toMatchObject({ color: 'black' })
    fireEvent.click(screen.getByText('Stop practice'))
    expect(getState().practice).toBeNull()
    for (const v of [{ checkmate: true }, { stalemate: true }, { insufficientMaterial: true }, { category: 'mystery', dtm: null }]) {
      S.lichess.tablebase.mockResolvedValue({ category: 'draw', dtz: 0, dtm: null, checkmate: false, stalemate: false, insufficientMaterial: false, moves: [], ...v })
      act(() => A.nav('prev'))
      await wait(350)
      act(() => A.nav('next'))
      await wait(350)
    }
    expect(screen.getByText(/mystery for Black/)).toBeTruthy()
  })

  it('says when a game does not start from the usual position, and opens lessons and books', async () => {
    act(() => A.newGame('8/8/8/8/8/2k5/8/K6Q w - - 0 1'))
    render(<LearnView />)
    expect(screen.getByText("This game doesn't start from the usual position.")).toBeTruthy()
    fireEvent.click(screen.getAllByText('Practise')[0])
    expect(getState().practice).not.toBeNull()
    fireEvent.click(screen.getAllByTitle('Open the lesson')[0])
    // Openings are listed under their families, each family named once.
    fireEvent.click(screen.getByText('Opening lessons'))
    expect(screen.getAllByText("Queen's pawn: 1.d4")).toHaveLength(1)
    expect(screen.getByText('Flank openings')).toBeTruthy()
    expect(screen.getByText('Grünfeld Defence')).toBeTruthy()
    fireEvent.click(screen.getByText('Free books'))
    fireEvent.click(screen.getAllByTitle(/^https:/)[0])
    expect(S.app.openExternal).toHaveBeenCalled()
    fireEvent.click(screen.getByText('Solve puzzles'))
    expect(getState().activeId).toBe('puzzle')
  })
})

describe('support and small parts', () => {
  it('shows the coming-soon note with no details', () => {
    render(<SupportEditor />)
    expect(screen.getByText('Donation details are coming soon.')).toBeTruthy()
  })

  it('shows the coffee link and a UPI QR code', () => {
    render(<SupportEditor support={{ coffeeUrl: 'https://ko-fi.com/x', upiId: 'me@bank', upiName: 'Me' }} />)
    fireEvent.click(screen.getByText('☕ Buy me a coffee'))
    expect(S.app.openExternal).toHaveBeenCalledWith('https://ko-fi.com/x')
    expect(screen.getByRole('img', { name: 'QR code' }).querySelector('path')!.getAttribute('d')).toMatch(/^M\d/)
    expect(screen.getByText('me@bank')).toBeTruthy()
    expect(upiLink('me@bank', 'Me')).toBe('upi://pay?pa=me%40bank&pn=Me&cu=INR&tn=Support+Scid+Studio')
  })

  it('folds a section open and closed', () => {
    render(<Section title="Things" collapsed extra={<span>extra</span>}><p>inside</p></Section>)
    expect(screen.queryByText('inside')).toBeNull()
    fireEvent.click(screen.getByText('Things'))
    expect(screen.getByText('inside')).toBeTruthy()
  })
})

vi.setConfig({ testTimeout: 15000 })
