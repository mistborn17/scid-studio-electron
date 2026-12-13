import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, focusGame } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import * as Bm from '../../src/renderer/src/bookmarkActions'
import { GameModel } from '../../src/renderer/src/lib/game'
import { pathOf, nodeAt, moveName, gameTitle } from '../../src/renderer/src/lib/bookmarks'
import { runCommand } from '../../src/renderer/src/commands'
import { BookmarksEditor } from '../../src/renderer/src/components/BookmarksEditor'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'

const S = studio as any
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const base = (slot: number, name: string, numGames: number, extra: any = {}) => ({ slot, name, file: `/db/${name}`, numGames, filterCount: numGames, readOnly: false, clipbase: false, ...extra })
const PGN = '[White "Kasparov"]\n[Black "Topalov"]\n[Date "1999.01.20"]\n\n1. e4 d6 (1... e5 2. Nf3) 2. d4 Nf6 *'

describe('bookmark helpers', () => {
  const m = GameModel.fromPgn(PGN)
  const side = m.root.children[0].children[1].children[0] // 2.Nf3 in the variation
  it('keeps the path through variations', () => {
    expect(pathOf(m, side)).toEqual(['e2e4', 'e7e5', 'g1f3'])
    expect(nodeAt(m, ['e2e4', 'e7e5', 'g1f3'], side.fen)).toEqual({ node: side, exact: true })
    expect(nodeAt(m, [], m.root.fen)).toEqual({ node: m.root, exact: true })
  })
  it('falls back to the main line, then the start', () => {
    const d4 = m.root.children[0].children[0].children[0]
    expect(nodeAt(m, ['e2e4', 'c7c5'], d4.fen)).toEqual({ node: d4, exact: false })
    expect(nodeAt(m, ['a2a3'], 'x y')).toEqual({ node: m.root, exact: false })
  })
  it('names moves and games', () => {
    expect(moveName(m.root)).toBe('Start')
    expect(moveName(side)).toBe('2.Nf3')
    expect(moveName(m.root.children[0].children[0])).toBe('1…d6')
    expect(gameTitle(m)).toBe('Kasparov – Topalov, 1999')
    expect(gameTitle(GameModel.fromPgn('[Event "Club night"]\n[Date "????.??.??"]\n\n1. e4 *'))).toBe('Club night')
    expect(gameTitle(new GameModel())).toMatch(/^New game, \d{4}$/)
  })
})

describe('bookmarks', () => {
  it('bookmarks a database game, lists it and opens it again', async () => {
    setState({ bases: [base(1, 'masters', 10)] })
    S.scid.game.mockResolvedValue({ number: 7, pgn: PGN })
    await act(() => A.openGame(1, 7))
    const t = focusGame()!
    act(() => A.setCursor(t.model.root.children[0].children[1].children[0]))
    render(<GameEditor tab={focusGame()!} />)
    fireEvent.click(screen.getByTitle('Bookmark this position (⌘D)'))
    await flush()
    expect(getState().toast?.text).toBe('Bookmarked Kasparov – Topalov, 1999 at 2.Nf3')
    const [b] = Bm.bookmarks()
    expect(b).toMatchObject({ file: '/db/masters', n: 7, path: ['e2e4', 'e7e5', 'g1f3'], move: '2.Nf3' })
    expect(b.pgn).toBeUndefined()
    expect(Bm.bookmarkHere()).toBe(b)
    expect(screen.getByTitle('Remove the bookmark on this position (⌘D)').textContent).toBe('★')

    // Away from the position and back.
    act(() => A.setCursor(focusGame()!.model.root))
    expect(Bm.bookmarkHere()).toBeUndefined()
    A.closeTab(focusGame()!.id)
    runCommand('view.bookmarks')
    expect(getState().activeId).toBe('bookmarks')
    const { unmount } = render(<BookmarksEditor />)
    expect(screen.getByText('masters, game 7 · ' + new Date(b.added).toLocaleDateString())).toBeTruthy()
    fireEvent.click(screen.getByText('Kasparov – Topalov, 1999'))
    await flush()
    expect(focusGame()!.gameNumber).toBe(7)
    expect(focusGame()!.cursor.san).toBe('Nf3')
    unmount()

    // Press ⌘D again to take it off.
    runCommand('game.bookmark')
    await flush()
    expect(Bm.bookmarks()).toEqual([])
    expect(getState().toast?.text).toBe('Bookmark removed')
  })

  it('keeps a game with no database as PGN', async () => {
    setState({ bases: [base(0, 'Clipbase', 1, { clipbase: true })] })
    act(() => A.loadPgnText(PGN))
    await Bm.toggleBookmark()
    const [b] = Bm.bookmarks()
    expect(b.file).toBeUndefined()
    expect(b.pgn).toContain('Kasparov')
    expect(b.move).toBe('2…Nf6')
    expect(Bm.bookmarkHere()).toBe(b)
    setState({ tabs: [], activeId: null as any })
    render(<BookmarksEditor />)
    expect(screen.getByText(/Saved with the bookmark/)).toBeTruthy()
    fireEvent.click(screen.getByText('Kasparov – Topalov, 1999'))
    await flush()
    expect(focusGame()!.cursor.san).toBe('Nf6')
  })

  it('renames, reorders and removes', async () => {
    const mk = (id: string, title: string) => ({ id, title, file: '/db/gone', n: 3, path: [], fen: 'x', move: 'Start', added: '2026-01-02T00:00:00Z' })
    setState({ settings: await S.settings.set({ bookmarks: [mk('a', 'First'), mk('b', 'Second')] }) })
    render(<BookmarksEditor />)
    expect(screen.getAllByText(/gone, game 3 \(closed\)/)).toHaveLength(2)
    fireEvent.click(screen.getAllByText('Rename')[0])
    const input = screen.getByLabelText('Bookmark name')
    fireEvent.change(input, { target: { value: 'Opening trap' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await flush()
    expect(Bm.bookmarks()[0].title).toBe('Opening trap')
    fireEvent.click(screen.getAllByText('Rename')[1])
    fireEvent.keyDown(screen.getByLabelText('Bookmark name'), { key: 'Escape' })
    await Bm.renameBookmark('b', '   ')
    expect(Bm.bookmarks()[1].title).toBe('Second')
    fireEvent.click(screen.getAllByLabelText('Move down')[0])
    await flush()
    expect(Bm.bookmarks().map((b) => b.id)).toEqual(['b', 'a'])
    await Bm.moveBookmark('b', -1)
    await Bm.moveBookmark('zz', 1)
    expect(Bm.bookmarks().map((b) => b.id)).toEqual(['b', 'a'])
    fireEvent.click(screen.getAllByText('Remove')[0])
    await flush()
    expect(Bm.bookmarks().map((b) => b.id)).toEqual(['a'])
  })

  it('says when it cannot open or save a bookmark', async () => {
    await Bm.toggleBookmark()
    expect(getState().toast?.text).toBe('Open a game to bookmark a position in it.')
    // A database that won't open.
    setState({ settings: await S.settings.set({ bookmarks: [{ id: 'a', title: 'T', file: '/db/gone', n: 3, path: [], fen: 'x', move: 'Start', added: '' }] }) })
    S.scid.open.mockRejectedValueOnce(new Error('no file'))
    await Bm.openBookmark('a')
    expect(getState().toast?.text).toBe("Couldn't open /db/gone. Has it moved?")
    await Bm.openBookmark('nothing')
    // A game that fails to load leaves other tabs alone.
    S.scid.game.mockRejectedValueOnce(new Error('bad game'))
    await Bm.openBookmark('a')
    expect(getState().toast?.text).toBe("Couldn't load game 3: bad game")
    // A game that has changed.
    S.scid.game.mockResolvedValueOnce({ number: 3, pgn: PGN })
    await Bm.openBookmark('a')
    expect(getState().toast?.text).toBe("The game has changed since you bookmarked it, so Start isn't in it now.")
    // A settings file that won't save.
    setState({ settings: await S.settings.set({ bookmarks: [{ id: 'p', title: 'T', pgn: '1. e4 e5 2. Kxe8', path: [], fen: 'x', move: 'Start', added: '' }] }) })
    S.settings.set.mockRejectedValueOnce(new Error('read-only disk'))
    await Bm.removeBookmark('p')
    expect(getState().toast?.text).toBe('read-only disk')
    render(<BookmarksEditor />)
    expect(screen.getByText(/Saved with the bookmark/)).toBeTruthy()
  })

  it('shows an empty list', () => {
    render(<BookmarksEditor />)
    expect(screen.getByText(/No bookmarks yet/)).toBeTruthy()
  })
})
