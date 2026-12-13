import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab, focusGame, GameTab } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import * as X from '../../src/renderer/src/crosstableActions'
import { runCommand } from '../../src/renderer/src/commands'
import { buildCrosstable, ratingDiff, roundOf, whiteScore, scoreText, TGame, MAX_ROUNDS } from '../../src/renderer/src/lib/crosstable'
import { CrosstableEditor } from '../../src/renderer/src/components/CrosstableEditor'

const S = studio as any
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
let n = 0
const g = (white: string, black: string, result: string, round = '', welo = 0, belo = 0): TGame => ({ n: ++n, white, black, result, round, welo, belo, date: '2026.01.01' })
const row = (x: TGame, event = 'Club', site = 'Pune', del = '') =>
  [x.n, x.white, x.black, x.result, x.date, event, 30, x.welo || '', x.belo || '', 'D02', site, x.round, '', del].join('\t')

describe('crosstable maths', () => {
  it('scores results and rounds', () => {
    expect([whiteScore('1-0'), whiteScore('0-1'), whiteScore('=-='), whiteScore('1/2-1/2'), whiteScore('*')]).toEqual([1, 0, 0.5, 0.5, null])
    expect([roundOf('5'), roundOf('5.2'), roundOf('?'), roundOf('')]).toEqual([5, 5, 0, 0])
    expect([ratingDiff(1), ratingDiff(0.857), ratingDiff(0.5), ratingDiff(0.25), ratingDiff(0), ratingDiff(1.2)]).toEqual([800, 309, 0, -193, -800, 800])
    expect([scoreText(0.5), scoreText(3), scoreText(2.5)]).toEqual(['½', '3', '2½'])
  })

  it('builds an all-play-all table with Sonneborn-Berger and performance', () => {
    const t = buildCrosstable([
      g('A', 'B', '1-0', '1', 2400, 2300), g('C', 'A', '=-=', '2', 2200, 2400), g('B', 'C', '0-1', '3', 2300, 2200),
      g('A', 'B', '1-0', '4', 2400, 2300), g('X', 'Y', '*', '1')
    ])
    expect(t.kind).toBe('allplay')
    expect(t.games).toBe(4)
    expect(t.rows.map((r) => [r.name, r.score, r.games])).toEqual([['A', 2.5, 3], ['C', 1.5, 2], ['B', 0, 3]])
    expect(t.rows[0].sb).toBe(0 + 0 + 0.5 * 1.5)
    expect(t.rows[0].cells[2].map((c) => c.score)).toEqual([1, 1]) // two games against B
    expect(t.rows[0].cells[0]).toEqual([])
    expect(t.rows[2].perf).toBe(Math.round((2400 * 2 + 2200) / 3) - 800)
    expect(buildCrosstable([g('P', 'Q', '1-0')]).rows.map((r) => r.perf)).toEqual([0, 0])
  })

  it('builds a Swiss table by round, and only standings when rounds make no sense', () => {
    const t = buildCrosstable([
      g('A', 'B', '1-0', '1'), g('C', 'D', '0-1', '1'),
      g('A', 'D', '=-=', '2'), g('B', 'C', '1-0', '2'),
      g('C', 'A', '1-0', '') // no round: its own column
    ])
    expect(t.kind).toBe('swiss')
    expect(t.rounds).toBe(3)
    const a = t.rows.find((r) => r.name === 'A')!
    expect(a.cells.map((c) => c.map((x) => `${t.rows[x.opp].name}${x.color}${x.score}`))).toEqual([['Bw1'], ['Dw0.5'], ['Cb0']])
    const many = Array.from({ length: MAX_ROUNDS + 2 }, () => g('A', 'B', '1-0', '1')).concat(g('A', 'C', '1-0', '1'))
    const st = buildCrosstable(many)
    expect(st.kind).toBe('standings')
    expect(st.rows[0].cells).toEqual([])
  })
})

describe('crosstable tab', () => {
  it('needs a game from a database with an event', async () => {
    runCommand('game.crosstable')
    expect(getState().toast?.text).toMatch(/Open a game/)
    A.newGame()
    await X.openCrosstable()
    expect(getState().toast?.text).toMatch(/Save the game/)
    ;(focusGame() as GameTab).slot = 2
    await X.openCrosstable()
    expect(getState().toast?.text).toMatch(/no event name/)
  })

  it('reads the event from the database and opens games from the table', async () => {
    n = 0
    const rr = [g('Ann', 'Bo', '1-0', '1', 2400, 2300), g('Cy', 'Ann', '=-=', '2'), g('Bo', 'Cy', '0-1', '3')]
    const text = [...rr.map((x) => row(x)), row(g('Ann', 'Bo', '0-1', '9'), 'Club Blitz'), row(g('Ann', 'Bo', '0-1', '9'), 'Club', 'Elsewhere'), row(g('Bo', 'Ann', '1-0', '4'), 'Club', 'Pune', 'D'), ''].join('\n')
    S.scid.list.mockResolvedValueOnce({ filterCount: 6, text })
    S.scid.game.mockResolvedValue({ number: 1, pgn: '[Event "Club"]\n[Site "Pune"]\n\n1. e4 *' })
    await A.openGame(2, 1)
    await X.openCrosstable()
    expect(S.scid.list).toHaveBeenLastCalledWith(2, 'event:"Club"', 1, X.MAX_GAMES, '')
    expect(activeTab()?.kind).toBe('crosstable')
    const t = getState().crosstable!.table!
    expect(t.games).toBe(3)
    render(<CrosstableEditor />)
    expect(screen.getByText('Club · Pune')).toBeTruthy()
    expect(screen.getByText(/3 players · 3 games · all-play-all/)).toBeTruthy()
    fireEvent.click(screen.getByTitle('Ann with White: game 1'))
    await flush()
    expect(S.scid.game).toHaveBeenLastCalledWith(2, 1)
  })

  it('shows errors, empty events and the hint', async () => {
    const view = render(<CrosstableEditor />)
    expect(screen.getByText(/choose Game/)).toBeTruthy()
    S.scid.list.mockRejectedValueOnce(new Error('base closed'))
    await act(() => X.showCrosstable(3, 'Open', '?'))
    expect(screen.getByText('base closed')).toBeTruthy()
    S.scid.list.mockResolvedValueOnce({ filterCount: 0, text: '' })
    await act(() => X.showCrosstable(3, 'Open', '?'))
    expect(screen.getByText(/No finished games/)).toBeTruthy()
    expect(screen.getByText('Open')).toBeTruthy()
    // A tournament switched while the first was loading keeps the newer one.
    let release!: (v: unknown) => void
    S.scid.list.mockReturnValueOnce(new Promise((r) => { release = r }))
    const first = X.showCrosstable(3, 'First', '')
    setState({ crosstable: { ...getState().crosstable!, event: 'Second' } })
    release({ filterCount: 0, text: '' })
    await act(() => first)
    expect(getState().crosstable!.table).toBeNull()
    view.unmount()
  })

  it('draws a Swiss table', async () => {
    n = 0
    const sw = [g('A', 'B', '1-0', '1'), g('C', 'D', '0-1', '1'), g('A', 'D', '=-=', '2'), g('B', 'C', '1-0', '2')]
    S.scid.list.mockResolvedValueOnce({ filterCount: 4, text: sw.map((x) => row(x, 'Open', '?')).join('\n') })
    await X.showCrosstable(3, 'Open', '?')
    render(<CrosstableEditor />)
    expect(screen.getByText(/Swiss, 2 rounds/)).toBeTruthy()
    expect(screen.getByText('R2')).toBeTruthy()
    expect(screen.getAllByTitle(/A with White/).map((b) => b.textContent)).toEqual(['3w1', '2w½'])
  })
})
