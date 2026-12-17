import { describe, it, expect, vi } from 'vitest'
import { cg } from './cg-mock'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { Board } from '../../src/renderer/src/components/Board'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'
import { Panel } from '../../src/renderer/src/components/Panel'
import { Splitter } from '../../src/renderer/src/components/Splitter'
import { EvalBar } from '../../src/renderer/src/components/EvalBar'
import { CommandPalette } from '../../src/renderer/src/components/CommandPalette'
import { GameListEditor } from '../../src/renderer/src/components/GameListEditor'
import * as A from '../../src/renderer/src/actions'
import { getState, setState, focusGame, useStore, GameTab, ListTab } from '../../src/renderer/src/store'
import { studio } from '../../src/renderer/src/api'

const S = studio as any
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

function LiveEditor() {
  const tab = useStore((s) => focusGame(s)) as GameTab | undefined
  return tab ? <GameEditor tab={tab} /> : null
}

describe('Board', () => {
  it('sets up chessground, passes moves through and asks which piece to promote to', () => {
    cg.sets.length = 0
    const onMove = vi.fn()
    const { rerender, unmount } = render(<Board fen={START} check={false} orientation="white" onMove={onMove} />)
    expect(cg.configs.at(-1).coordinates).toBe(true)
    let set = cg.sets.at(-1)
    expect(set).toMatchObject({ fen: START, turnColor: 'white', check: false, lastMove: undefined })
    expect(set.movable.dests.get('e2')).toEqual(['e3', 'e4'])
    set.movable.events.after('e2', 'e4')
    expect(onMove).toHaveBeenCalledWith('e2', 'e4')
    const promo = '8/4P3/8/8/8/8/8/k5K1 w - - 0 1'
    rerender(<Board fen={promo} lastMove="e6e7" check={true} orientation="black" shapes={[{ orig: 'e7', brush: 'green' }]} onMove={onMove} />)
    set = cg.sets.at(-1)
    expect(set).toMatchObject({ lastMove: ['e6', 'e7'], check: 'white', orientation: 'black' })
    expect(cg.shapes.at(-1)).toEqual([{ orig: 'e7', brush: 'green' }])
    act(() => set.movable.events.after('e7', 'e8'))
    fireEvent.click(screen.getByTitle('Knight'))
    expect(onMove).toHaveBeenLastCalledWith('e7', 'e8', 'n')
    act(() => set.movable.events.after('e7', 'e8'))
    fireEvent.click(document.querySelector('.promo')!)
    expect(screen.queryByTitle('Queen')).toBeNull()
    expect(cg.sets.at(-1)).toEqual({ fen: promo })
    const blackPromo = 'k7/8/8/8/8/8/4p3/6K1 b - - 0 1'
    rerender(<Board fen={blackPromo} check={false} orientation="white" onMove={onMove} />)
    act(() => cg.sets.at(-1).movable.events.after('e2', 'e1'))
    fireEvent.click(screen.getByTitle('Queen'))
    expect(onMove).toHaveBeenLastCalledWith('e2', 'e1', 'q')
    unmount()
    expect(cg.destroyed).toBeGreaterThan(0)
  })
})

describe('GameEditor', () => {
  it('shows the players, moves, toolbar and engine arrows', async () => {
    await S.settings.set({ engines: [{ id: 'e', name: 'E', path: '/e' }] })
    setState({ settings: await S.settings.get() })
    act(() => A.loadPgnText('[White "Carlsen"]\n[Black "Nepo"]\n[WhiteElo "2850"]\n[BlackElo "0"]\n[Event "WCh"]\n[Site "?"]\n[Date "2021.??.??"]\n[Result "1/2-1/2"]\n\n1. e4 e5 1/2-1/2'))
    render(<LiveEditor />)
    expect(screen.getByText('Carlsen')).toBeTruthy()
    expect(screen.getByText('2850')).toBeTruthy()
    expect(screen.getAllByText('½-½').length).toBe(2)
    expect(screen.getByText(/WCh/)).toBeTruthy()
    fireEvent.click(screen.getByTitle('Start (Home)'))
    expect(screen.getByTitle('Promote variation')).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByTitle('Forward (→)'))
    fireEvent.click(screen.getByTitle('Good move'))
    expect(focusGame()!.cursor.nags).toEqual([1])
    expect(screen.getByTitle('Good move').className).toBe('on')
    fireEvent.click(screen.getByTitle('End (End)'))
    fireEvent.click(screen.getByTitle('Back (←)'))
    fireEvent.click(screen.getByTitle('Flip board (⌘F)'))
    expect(getState().flipped).toBe(true)
    fireEvent.click(screen.getByTitle('Promote variation'))
    act(() => cg.sets.at(-1).movable.events.after('g8', 'f6'))
    expect(focusGame()!.cursor.san).toBe('Nf6')
    fireEvent.click(screen.getByTitle('Delete from here (Delete)'))
    expect(focusGame()!.cursor.san).toBe('e4')
    const fen = focusGame()!.cursor.fen
    act(() => setState({ engineOn: true, engineUpdate: { fen, engineName: 'E', running: true, lines: [
      { multipv: 1, depth: 20, scoreCp: -30, pv: ['e7e5'] }, { multipv: 2, depth: 20, scoreCp: -40, pv: ['c7c5'] }, { multipv: 3, depth: 20, pv: [] }
    ] } }))
    expect(cg.shapes.at(-1)).toEqual([
      { orig: 'e7', dest: 'e5', brush: 'paleBlue', modifiers: { lineWidth: 12 } },
      { orig: 'c7', dest: 'c5', brush: 'paleGrey', modifiers: { lineWidth: 7 } }
    ])
    expect(document.querySelector('.evalbar-label')!.textContent).toBe('0.30')
  })

  it('edits comments and game details', () => {
    act(() => A.loadPgnText('1. e4 *'))
    render(<LiveEditor />)
    const box = screen.getByPlaceholderText('Comment after e4') as HTMLTextAreaElement
    box.focus()
    fireEvent.change(box, { target: { value: 'Best by test' } })
    fireEvent.keyDown(box, { key: 'a' })
    fireEvent.keyDown(box, { key: 'Enter', metaKey: true })
    expect(focusGame()!.cursor.comment).toBe('Best by test')
    fireEvent.blur(screen.getByPlaceholderText('Comment after e4'))
    act(() => A.nav('start'))
    expect(screen.getByPlaceholderText('Game comment')).toBeTruthy()
    const details = document.querySelector('details')!
    details.open = true
    fireEvent(details, new Event('toggle'))
    const white = screen.getByText('White').nextSibling as HTMLInputElement
    fireEvent.keyDown(white, { key: 'x' })
    fireEvent.blur(white, { target: { value: 'Morphy' } })
    expect(focusGame()!.model.headers.get('White')).toBe('Morphy')
    fireEvent.blur(screen.getByText('White').nextSibling as HTMLInputElement)
    const eco = screen.getByText('ECO').nextSibling as HTMLInputElement
    fireEvent.blur(eco, { target: { value: 'C20' } })
    expect(focusGame()!.model.headers.get('ECO')).toBe('C20')
    fireEvent.blur(screen.getByText('ECO').nextSibling as HTMLInputElement, { target: { value: '' } })
    fireEvent.change(screen.getByDisplayValue('*'), { target: { value: '1-0' } })
    expect(focusGame()!.model.headers.get('Result')).toBe('1-0')
    act(() => { focusGame()!.model.headers.delete('Result'); A.setHeader('Round', '1') })
    expect(screen.getAllByText('*').length).toBeGreaterThan(0)
    details.open = false
    fireEvent(details, new Event('toggle'))
  })

  it('lists variations and comments, and jumps to a clicked move', () => {
    act(() => A.loadPgnText('{Start} 1. e4 {King pawn} (1. d4 d5 (1... Nf6 2. c4)) 1... e5 $2 ( { alt } 1... c5 ) 2. Nf3 *'))
    render(<LiveEditor />)
    expect(screen.getByText('Start')).toBeTruthy()
    expect(screen.getByText('King pawn')).toBeTruthy()
    expect(screen.getByText('alt')).toBeTruthy()
    expect(document.querySelectorAll('.var.block').length).toBe(2)
    expect(document.querySelectorAll('.var.inline').length).toBe(1)
    fireEvent.click(screen.getByText('Nf6'))
    expect(focusGame()!.cursor.san).toBe('Nf6')
    expect(document.querySelector('.mv.active')!.textContent).toContain('Nf6')
    fireEvent.click(document.querySelector('.notation')!)
    act(() => A.nav('start'))
    expect(document.querySelector('.mv.active')).toBeNull()
    const el = screen.getByText('Nf3').closest('.mv') as HTMLElement
    el.getBoundingClientRect = () => ({ top: 500, bottom: 520 } as DOMRect)
    act(() => A.nav('end'))
    // Only the move list scrolls, so the column around it stays put.
    expect(document.querySelector('.notation')!.scrollTop).toBeGreaterThan(0)
    expect(document.querySelector('.notation-col')!.scrollTop).toBe(0)
  })

  it('invites a first move in an empty game', () => {
    act(() => A.newGame())
    render(<LiveEditor />)
    expect(screen.getByText('Make a move on the board to start.')).toBeTruthy()
  })
})

describe('Panel', () => {
  it('shows engine lines you can click into the game, and the log', async () => {
    await S.settings.set({ engines: [{ id: 'e', name: 'E', path: '/e' }] })
    setState({ settings: await S.settings.get() })
    act(() => A.loadPgnText('1. e4 *'))
    render(<Panel />)
    expect(screen.getByText('Engine idle')).toBeTruthy()
    expect(screen.getByText(/Press ⌘E/)).toBeTruthy()
    fireEvent.click(screen.getByText('▶ Analyse'))
    expect(screen.getByText('Thinking…')).toBeTruthy()
    const fen = focusGame()!.cursor.fen
    act(() => setState({ engineUpdate: { fen, engineName: 'Stockfish', running: true, lines: [
      { multipv: 1, depth: 18, seldepth: 25, scoreCp: -20, nodes: 2e6, nps: 1.5e6, pv: ['e7e5', 'g1f3'] },
      { multipv: 2, depth: 18, mate: -2, pv: ['c7c5'] }
    ] } }))
    expect(screen.getByText('Stockfish')).toBeTruthy()
    expect(screen.getByText('depth 18/25 · 1.5M n/s · 2.0M nodes')).toBeTruthy()
    expect(screen.getByText('+0.20')).toBeTruthy()
    expect(screen.getByText('#2')).toBeTruthy()
    fireEvent.click(screen.getByText('Nf3'))
    expect(focusGame()!.cursor.san).toBe('Nf3')
    act(() => setState({ engineUpdate: { ...getState().engineUpdate!, fen: getState().engineUpdate!.fen, lines: [{ multipv: 1, depth: 5, pv: ['e7e5'] }] } }))
    fireEvent.click(screen.getByText('＋'))
    await tick()
    expect(getState().settings?.multiPv).toBe(4)
    fireEvent.click(screen.getByText('－'))
    await tick()
    fireEvent.click(screen.getByText('■ Stop'))
    act(() => setState({ engineError: 'crashed' }))
    expect(screen.getByText('crashed')).toBeTruthy()
    act(() => A.toastInfo('x'))
    fireEvent.click(screen.getByText('OUTPUT'))
    act(() => setState({ logs: ['one', 'two'] }))
    expect(screen.getByText(/one\s+two/)).toBeTruthy()
    fireEvent.click(screen.getByText('ANALYSIS'))
    fireEvent.click(screen.getByTitle('Close panel (⌘J)'))
    expect(getState().panelOpen).toBe(false)
  })

  it('offers to add an engine when there is none', async () => {
    setState({ settings: await S.settings.get() })
    render(<Panel />)
    expect(screen.getByText('No engine configured')).toBeTruthy()
    fireEvent.click(screen.getByText('Add engine…'))
    expect(S.dialog.chooseEngine).toHaveBeenCalled()
    act(() => setState({ settings: null }))
    expect(screen.getByText('3')).toBeTruthy()
  })
})

describe('Splitter and EvalBar', () => {
  it('reports drag distance, reversed when asked, and never leaves the resize cursor behind', () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 1 })
    const onResize = vi.fn()
    const { container, rerender, unmount } = render(<Splitter dir="x" onResize={onResize} />)
    const el = container.firstChild as HTMLElement
    const down = (init: object) => fireEvent.pointerDown(el, { button: 0, pointerId: 1, ...init })
    const move = (init: object) => fireEvent.pointerMove(window, { buttons: 1, pointerId: 1, ...init })
    down({ clientX: 100 })
    expect(document.body.classList.contains('resizing-x')).toBe(true)
    move({ clientX: 110 })
    move({ clientX: 110 })
    move({ clientX: 115 })
    move({ clientX: 200, pointerId: 2 })                 // another pointer is ignored
    expect(onResize.mock.calls).toEqual([[10], [5]])
    fireEvent.pointerUp(window, { pointerId: 1 })
    expect(document.body.classList.contains('resizing-x')).toBe(false)
    move({ clientX: 150 })                               // after the release, moves do nothing
    expect(onResize).toHaveBeenCalledTimes(2)

    rerender(<Splitter dir="y" reverse onResize={onResize} />)
    down({ clientY: 50 })
    move({ clientY: 40 })
    expect(onResize).toHaveBeenLastCalledWith(10)
    // A release outside the window is missed; the next move has no button down and ends the drag.
    move({ clientY: 0, buttons: 0 })
    expect(onResize).toHaveBeenCalledTimes(3)
    expect(document.body.classList.contains('resizing-y')).toBe(false)

    // The window losing focus ends it too.
    down({ clientY: 50 })
    fireEvent.blur(window)
    expect(document.body.classList.contains('resizing-y')).toBe(false)
    // So does the system cancelling the pointer, and the handle going away mid-drag.
    down({ clientY: 50 })
    fireEvent.pointerCancel(window, { pointerId: 1 })
    expect(document.body.classList.contains('resizing-y')).toBe(false)
    down({ clientY: 50 })
    unmount()
    expect(document.body.classList.contains('resizing-y')).toBe(false)
    // A cursor left behind by anything else goes at the next click.
    document.body.classList.add('resizing-x')
    fireEvent.pointerDown(document.body)
    expect(document.body.classList.contains('resizing-x')).toBe(false)
    raf.mockRestore()
  })

  it('fills to White\'s winning chances', () => {
    const { container, rerender } = render(<EvalBar whiteToMove flipped={false} />)
    expect((container.querySelector('.evalbar-white') as HTMLElement).style.height).toBe('50%')
    expect(container.firstElementChild!.getAttribute('title')).toBe('No analysis')
    rerender(<EvalBar line={{ multipv: 1, depth: 1, mate: 2, pv: [] }} whiteToMove flipped />)
    expect((container.querySelector('.evalbar-white') as HTMLElement).style.height).toBe('100%')
    expect(container.querySelector('.evalbar-label')!.textContent).toBe('#2')
  })
})

describe('CommandPalette', () => {
  it('filters and runs commands from the keyboard and mouse', async () => {
    render(<CommandPalette />)
    expect(document.querySelector('.palette')).toBeNull()
    act(() => setState({ palette: 'commands' }))
    const input = screen.getByPlaceholderText('Type a command')
    fireEvent.change(input, { target: { value: 'flip' } })
    expect(screen.getByText('Board: Flip')).toBeTruthy()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(getState().palette).toBeNull()
    await tick()
    expect(getState().flipped).toBe(true)
    act(() => setState({ palette: 'commands' }))
    fireEvent.change(screen.getByPlaceholderText('Type a command'), { target: { value: 'gmnw' } })
    expect(screen.getByText('Game: New Game')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('Type a command'), { target: { value: 'qqqqq' } })
    expect(document.querySelectorAll('.palette-item').length).toBe(0)
    fireEvent.keyDown(screen.getByPlaceholderText('Type a command'), { key: 'Enter' })
    fireEvent.change(screen.getByPlaceholderText('Type a command'), { target: { value: '' } })
    fireEvent.mouseEnter(screen.getByText('View: Toggle Panel'))
    fireEvent.click(screen.getByText('View: Toggle Panel'))
    await tick()
    expect(getState().panelOpen).toBe(false)
    act(() => setState({ palette: 'commands' }))
    fireEvent.mouseDown(document.querySelector('.palette')!)
    expect(getState().palette).toBe('commands')
    fireEvent.keyDown(screen.getByPlaceholderText('Type a command'), { key: 'Escape' })
    expect(getState().palette).toBeNull()
    act(() => setState({ palette: 'commands' }))
    fireEvent.mouseDown(document.querySelector('.palette-backdrop')!)
    expect(getState().palette).toBeNull()
  })

  it('finds commands from the game search too', async () => {
    render(<CommandPalette />)
    act(() => setState({ palette: 'games' }))
    const box = () => screen.getByPlaceholderText(/Search games/)
    fireEvent.change(box(), { target: { value: 'flip' } })
    expect(screen.getByText('Board: Flip')).toBeTruthy()
    expect(screen.getByText(/^Command/)).toBeTruthy()
    // Other words for it work too, and > lists commands only.
    fireEvent.change(box(), { target: { value: 'rotate screen' } })
    expect(screen.getByText('Board: Flip')).toBeTruthy()
    fireEvent.change(box(), { target: { value: '>daily' } })
    expect(screen.getByText('Train: Daily Training (openings and endgames)')).toBeTruthy()
    fireEvent.change(box(), { target: { value: 'flip' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    await tick(10)
    expect(getState().flipped).toBe(true)
  })

  it('finds games in the current database', async () => {
    S.list = S.scid.list
    S.scid.list.mockResolvedValue({ filterCount: 2, text: '12\tCarlsen\tCaruana\t1-0\t2018.11.09\tWCh\n13\tCarlsen\tCaruana\t=-=\t????.??.??\t?\n' })
    render(<CommandPalette />)
    act(() => setState({ palette: 'games' }))
    expect(screen.getByText('Type a player, event or site name, or a command such as flip')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText(/Search games/), { target: { value: 'carlsen' } })
    await tick(10)
    expect(S.scid.list).not.toHaveBeenCalled()
    act(() => setState({ palette: null }))
    act(() => setState({ bases: [{ slot: 1, name: 'C', file: '[clipbase]', numGames: 0, filterCount: 0, readOnly: false, clipbase: true }, { slot: 4, name: 'db', file: '/db', numGames: 2, filterCount: 2, readOnly: false, clipbase: false }], palette: 'games' }))
    fireEvent.change(screen.getByPlaceholderText(/Search games/), { target: { value: 'carlsen' } })
    await tick(150)
    expect(S.scid.list).toHaveBeenCalledWith(4, 'carlsen', 1, 50)
    expect(screen.getByText('Carlsen – Caruana 1-0')).toBeTruthy()
    expect(screen.getByText('WCh · 2018.11.09')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText(/Search games/), { target: { value: ' ' } })
    await tick(150)
    expect(screen.getByText('No games or commands found')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText(/Search games/), { target: { value: 'carlsen' } })
    await tick(150)
    fireEvent.keyDown(screen.getByPlaceholderText(/Search games/), { key: 'Enter' })
    await tick(10)
    expect(S.scid.game).toHaveBeenCalledWith(4, 12)
    act(() => { A.openList(4); setState({ palette: 'games' }) })
    fireEvent.change(screen.getByPlaceholderText(/Search games/), { target: { value: 'x' } })
    await tick(150)
    expect(S.scid.list).toHaveBeenLastCalledWith(4, 'x', 1, 50)
    act(() => { setState({ palette: null }); A.newGame(); setState({ palette: 'games' }) })
    fireEvent.change(screen.getByPlaceholderText(/Search games/), { target: { value: 'y' } })
    await tick(150)
    expect(S.scid.list).toHaveBeenLastCalledWith(4, 'y', 1, 50)
    fireEvent.change(screen.getByPlaceholderText(/Search games/), { target: { value: 'z' } })
    act(() => setState({ palette: null }))
    await tick(150)
  })
})

describe('GameListEditor', () => {
  const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => [from + i, 'White ' + (from + i), 'Black', i % 2 ? '=-=' : '1-0  ', '2020.??.??', 'Open', '40', '2500', '?', 'B20', 'Site', '1'].join('\t')).join('\n')

  function mount(extra: Partial<ListTab> = {}, b: any = {}) {
    setState({ bases: [{ slot: 2, name: 'db', file: '/db', numGames: 450, filterCount: 450, readOnly: false, clipbase: false, ...b }] })
    const tab: ListTab = { kind: 'list', id: 'l1', slot: 2, filter: '', rev: 0, preview: false, ...extra }
    setState({ tabs: [tab], activeId: 'l1' })
    function Live() { const t = useStore((s) => s.tabs.find((x) => x.id === 'l1')) as ListTab; return <GameListEditor tab={t} /> }
    return render(<Live />)
  }

  it('fetches only the rows on screen and opens games from them', async () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1000, height: 600, top: 0, left: 0, bottom: 600, right: 1000, x: 0, y: 0, toJSON() {} } as DOMRect)
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 600 })
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 1000 })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1000 })
    S.scid.filterText.mockResolvedValue(450)
    S.scid.list.mockImplementation(async (_s: number, _f: string, start: number) => ({ filterCount: 450, text: rows(start, 200) }))
    mount()
    await tick(10)
    await tick(10)
    expect(screen.getByText('450 games')).toBeTruthy()
    expect(S.scid.list).toHaveBeenCalledWith(2, '', 1, 200, '')
    expect(screen.getByText('White 1')).toBeTruthy()
    expect(screen.getAllByText('½-½').length).toBeGreaterThan(0)
    expect(screen.getAllByText('2020').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByText('White 2'))
    await tick()
    expect(S.scid.game).toHaveBeenCalledWith(2, 2)
    expect((focusGame() as GameTab).preview).toBe(true)
    act(() => setState({ activeId: 'l1' }))
    fireEvent.doubleClick(screen.getByText('White 3'))
    await tick()
    expect(S.scid.game).toHaveBeenLastCalledWith(2, 3)
    act(() => setState({ activeId: 'l1' }))
    const list = document.querySelector('.list-scroll')!
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    fireEvent.keyDown(list, { key: 'ArrowUp' })
    fireEvent.keyDown(list, { key: 'ArrowUp' })
    fireEvent.keyDown(list, { key: 'PageDown' })
    fireEvent.keyDown(list, { key: 'PageUp' })
    fireEvent.keyDown(list, { key: ' ' })
    await tick()
    expect(S.scid.game).toHaveBeenLastCalledWith(2, 1)
    act(() => setState({ activeId: 'l1' }))
    fireEvent.keyDown(list, { key: 'Enter' })
    await tick()
    fireEvent.keyDown(list, { key: 'x' })
    act(() => setState({ activeId: 'l1' }))
    fireEvent.click(screen.getByText('New game'))
    act(() => setState({ activeId: 'l1' }))
    fireEvent.click(screen.getByText('Import PGN…'))
    rect.mockRestore()
  })

  it('sorts by a column or the Sort menu, and remembers the sort for the database', async () => {
    S.scid.filterText.mockResolvedValue(3)
    S.scid.list.mockImplementation(async () => ({ filterCount: 3, text: rows(1, 3) }))
    setState((s) => ({ settings: { ...s.settings!, listSorts: { '/other': 'white+' } } }))
    const view = mount()
    await tick(10)
    const head = (name: string) => screen.getAllByRole('button', { name: new RegExp(`^${name}`) })[0]
    fireEvent.click(head('Date'))
    await tick(10)
    expect(getState().tabs[0]).toMatchObject({ sort: 'date-' })
    expect(S.scid.list).toHaveBeenLastCalledWith(2, '', 1, 200, 'date-')
    expect(head('Date').textContent).toBe('Date ▼')
    expect(head('Date').getAttribute('aria-sort')).toBe('descending')
    expect(getState().settings?.listSorts).toEqual({ '/other': 'white+', '/db': 'date-' })
    expect((screen.getByLabelText('Sort') as HTMLSelectElement).value).toBe('date-')
    fireEvent.click(head('Date'))
    await tick(10)
    expect(head('Date').textContent).toBe('Date ▲')
    fireEvent.click(head('Date'))
    await tick(10)
    expect(getState().tabs[0]).toMatchObject({ sort: undefined })
    expect(getState().settings?.listSorts).toEqual({ '/other': 'white+' })
    fireEvent.click(head('Event'))
    fireEvent.click(head('Event'))
    await tick(10)
    expect((screen.getByLabelText('Sort') as HTMLSelectElement).value).toBe('event-')
    expect(screen.getByText('Event, Z to A')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'elo-' } })
    await tick(10)
    expect(S.scid.list).toHaveBeenLastCalledWith(2, '', 1, 200, 'elo-')
    // A new list for the same database opens with its sort.
    view.unmount()
    setState({ tabs: [] })
    A.openList(2)
    expect(getState().tabs.find((t) => t.kind === 'list')).toMatchObject({ sort: 'elo-' })
  })

  it('works out the next sort for a column', () => {
    expect(A.nextSort(undefined, 'white')).toBe('white+')
    expect(A.nextSort('white+', 'white')).toBe('white-')
    expect(A.nextSort('white-', 'white')).toBe('')
    expect(A.nextSort('white-', 'moves')).toBe('moves-')
    expect(A.nextSort('moves-', 'moves')).toBe('moves+')
    expect(A.nextSort(undefined, 'n')).toBe('n-')
    expect(A.nextSort('n-', 'n')).toBe('')
    A.setListSort('nope', 'date-')
    setState({ bases: [], tabs: [{ kind: 'list', id: 'x', slot: 9, filter: '', rev: 0, preview: false }] })
    A.setListSort('x', 'date-')
    expect(getState().tabs[0]).toMatchObject({ sort: 'date-' })
  })

  it('marks games as deleted with the Delete key and greys them out', async () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1000, height: 600, top: 0, left: 0, bottom: 600, right: 1000, x: 0, y: 0, toJSON() {} } as DOMRect)
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 600 })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
    S.scid.filterText.mockResolvedValue(2)
    S.scid.list.mockResolvedValue({ filterCount: 2, text: '1\tKept\tB\t1-0\t2020\tE\t40\t0\t0\tB20\tS\t1\tf\t\n2\tGone\tB\t1-0\t2020\tE\t40\t0\t0\tB20\tS\t1\tf\tD\n' })
    mount()
    await tick(10); await tick(10)
    const row = (t: string) => screen.getByText(t).closest('.list-row')!
    expect(row('Gone').className).toContain('deleted')
    expect(row('Kept').className).not.toContain('deleted')
    const list = document.querySelector('.list-scroll')!
    fireEvent.keyDown(list, { key: 'Delete' })
    await tick()
    expect(S.scid.setDeleted).toHaveBeenLastCalledWith(2, [1], true)
    expect(row('Kept').className).toContain('deleted')
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    fireEvent.keyDown(list, { key: 'Backspace' })
    await tick()
    expect(S.scid.setDeleted).toHaveBeenLastCalledWith(2, [2], false)
    expect(row('Gone').className).not.toContain('deleted')
    S.scid.setDeleted.mockRejectedValueOnce(new Error('This database is read-only.'))
    fireEvent.keyDown(list, { key: 'Delete' })
    await tick()
    expect(screen.getByText('This database is read-only.')).toBeTruthy()
    fireEvent.click(screen.getByText('Clean up…'))
    expect(getState().activeId).toBe('cleanup-2')
    rect.mockRestore()
  })

  it('leaves Delete alone in a read-only base', async () => {
    S.scid.filterText.mockResolvedValue(0)
    mount({}, { readOnly: true })
    await tick(10)
    fireEvent.keyDown(document.querySelector('.list-scroll')!, { key: 'Delete' })
    expect(S.scid.setDeleted).not.toHaveBeenCalled()
  })

  it('searches as you type', async () => {
    S.scid.filterText.mockImplementation(async (_s: number, f: string) => (f ? 1 : 450))
    mount()
    await tick(10)
    const input = screen.getByPlaceholderText(/^Search 450 games by player/)
    fireEvent.change(input, { target: { value: 'kasp' } })
    fireEvent.keyDown(input, { key: 'a' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    await tick(250)
    await tick(10)
    expect(S.scid.filterText).toHaveBeenLastCalledWith(2, 'kasp')
    expect(screen.getByText('1 game of 450')).toBeTruthy()
    S.scid.filterText.mockResolvedValue(0)
    fireEvent.change(input, { target: { value: 'zzz' } })
    await tick(250)
    await tick(10)
    expect(screen.getByText('No games match.')).toBeTruthy()
  })

  it('handles an empty, read-only or closed database, and drops stale answers', async () => {
    let release!: (n: number) => void
    S.scid.filterText.mockImplementationOnce(() => new Promise((r) => { release = r }))
    const { unmount } = mount({}, { readOnly: true, numGames: 0 })
    act(() => setState({ tabs: [{ ...(getState().tabs[0] as ListTab), rev: 1 }] }))
    await tick(10)
    release(99)
    await tick(10)
    expect(screen.getByText('This database has no games yet. Import a PGN file or save a game into it.')).toBeTruthy()
    expect(screen.queryByText('Import PGN…')).toBeNull()
    act(() => setState({ bases: [] }))
    expect(screen.getByText('This database is closed.')).toBeTruthy()
    unmount()
  })
})

describe('Guard', () => {
  it('keeps a failing view to itself and lets it try again', async () => {
    const { Guard } = await import('../../src/renderer/src/components/Guard')
    let fail = true
    const Boom = () => { if (fail) throw new Error('kaboom'); return <span>fine now</span> }
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rerender } = render(<div><span>board</span><Guard name="Opening tree" resetKey="a"><Boom /></Guard></div>)
    expect(screen.getByRole('alert').textContent).toContain('Opening tree ran into a problem.')
    expect(screen.getByText('kaboom')).toBeTruthy()
    expect(screen.getByText('board')).toBeTruthy()
    fail = false
    fireEvent.click(screen.getByText('Try again'))
    expect(screen.getByText('fine now')).toBeTruthy()
    fail = true
    rerender(<div><Guard name="Opening tree" resetKey="b"><Boom /></Guard></div>)
    fail = false
    rerender(<div><Guard name="Opening tree" resetKey="c"><Boom /></Guard></div>)
    expect(screen.getByText('fine now')).toBeTruthy()
    err.mockRestore()
  })
})
