import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/report'
import * as Rp from '../../src/renderer/src/reportActions'
import * as A from '../../src/renderer/src/actions'
import { buildStats } from '../../src/renderer/src/lib/stats'
import { runCommand } from '../../src/renderer/src/commands'
import { ReportEditor } from '../../src/renderer/src/components/ReportEditor'
import { StatsEditor } from '../../src/renderer/src/components/StatsEditor'

const S = studio as any
const flush = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)) })
const row = (n: number, white: string, black: string, result: string, date: string, moves: number, welo: number, belo: number, eco = 'B90', flags = '') =>
  [n, white, black, result, date, 'Event ' + n, moves, welo || '', belo || '', eco, 'Site', '1', '', flags].join('\t')
const ROWS = [
  row(1, 'Carlsen', 'Caruana', '1-0', '2022.05.01', 41, 2864, 2786),
  row(2, 'Nakamura', 'Carlsen', '=-=', '2023.01.10', 35, 2768, 2859),
  row(3, 'Anand', 'Topalov', '0-1', '2005.10.01', 28, 2788, 2758),
  row(4, 'Carlsen', 'Giri', '1-0', '2019.06.01', 22, 2875, 2779),
  row(5, 'Club', 'Player', '*', '????.??.??', 0, 0, 0, ''),
  row(6, 'Gone', 'Deleted', '1-0', '2020.01.01', 10, 0, 0, 'B90', 'D')
].join('\n')
const TREE = [{ san: 'Be3', total: 2, pct: 50, score: 75, draws: 50, elo: 2800, perf: 2850, year: 2022, eco: 'B90' }, { san: 'f3', total: 1, pct: 4.25, score: 0, draws: 0, elo: null, perf: null, year: 2005, eco: 'B90' }, { san: '[end]', total: 1, pct: 25, score: 50, draws: 100, elo: null, perf: null, year: null, eco: '' }]
const BOOK = [{ code: 'B90', name: 'Sicilian: Najdorf', moves: '1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6' }, { code: 'B20', name: 'Sicilian', moves: '1.e4 c5' }, { code: 'C20', name: 'Open Game', moves: '1.e4 e5' }]
const base = (slot: number, name: string, numGames: number, clipbase = false) => ({ slot, name, file: `/db/${name}`, numGames, filterCount: numGames, readOnly: false, clipbase })
const NAJDORF = ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6']

describe('opening report data', () => {
  it('reads list rows, leaving out deleted games', () => {
    const g = L.parseListRows(ROWS + '\n\n')
    expect(g).toHaveLength(5)
    expect(g[1]).toMatchObject({ n: 2, white: 'Nakamura', result: '1/2-1/2', moves: 35, welo: 2768 })
    expect(g[4]).toMatchObject({ result: '*', welo: 0, eco: '' })
    expect(L.parseListRows('7')).toEqual([{ n: 7, white: '', black: '', result: '*', date: '', event: '', moves: 0, welo: 0, belo: 0, eco: '' }])
  })

  it('names the opening by the longest ECO line and writes the moves', () => {
    expect(L.openingName(BOOK, ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3'])?.name).toBe('Sicilian: Najdorf')
    expect(L.openingName(BOOK, ['e4', 'c5', 'Nc3'])?.code).toBe('B20')
    expect(L.openingName(BOOK, ['d4'])).toBeNull()
    expect(L.moveLine(['e4', 'c5', 'Nf3'])).toBe('1.e4 c5 2.Nf3')
    expect(L.moveLine(['Nf6', 'Nc3'], 9)).toBe('5...Nf6 6.Nc3')
  })

  it('adds up results, lengths, players, years and key games', () => {
    const r = L.buildOpeningReport({ title: 'Najdorf', eco: '', line: '1.e4', fen: 'x w', base: 'masters', baseGames: 50004, games: L.parseListRows(ROWS), tree: TREE })
    expect(r.eco).toBe('B90')
    expect(r.results).toEqual({ white: 2, draws: 1, black: 1, unfinished: 1 })
    expect(r.score).toBe(63)
    expect(L.decisiveShare(r)).toBe(75)
    expect(r.avgElo).toBe(2810)
    expect(r.length).toEqual({ white: 32, black: 28, draws: 35 })
    expect(r.years.map((y) => y.name)).toEqual(['2000s', '2010s', '2020s'])
    expect(r.moves.map((m) => m.san)).toEqual(['Be3', 'f3'])
    expect(r.whitePlayers[0]).toEqual({ name: 'Carlsen', games: 2, score: 100, elo: 2875 })
    expect(r.blackPlayers.map((p) => p.name)).toContain('Topalov')
    expect(r.best[0].n).toBe(4)
    expect(r.fastWhite.map((g) => g.n)).toEqual([4, 1])
    expect(r.fastBlack.map((g) => g.n)).toEqual([3])
    expect(r.recent.map((g) => g.n)).toEqual([2, 1, 4, 3])
    // A few years go one by one; nothing at all gives empty sections.
    const near = L.buildOpeningReport({ title: '', eco: 'A00', line: '', fen: 'x', base: 'b', baseGames: 0, games: L.parseListRows(ROWS).slice(0, 2), tree: [] })
    expect(near.years.map((y) => y.name)).toEqual(['2022', '2023'])
    const none = L.buildOpeningReport({ title: '', eco: '', line: '', fen: 'x', base: 'b', baseGames: 0, games: [], tree: [] })
    expect([none.score, none.avgElo, none.length.white, L.decisiveShare(none), none.years]).toEqual([null, null, null, null, []])
    expect(L.resultText('1/2-1/2')).toBe('½–½')
    expect(L.resultText('*')).toBe('*')
    expect(L.sharePct(4.25)).toBe('4.3%')
    expect(L.sharePct(0)).toBe('0%')
    expect(L.count(50004)).toBe('50,004')
  })

  it('writes a printable page with a board and every section', () => {
    const r = L.buildOpeningReport({ title: 'Sicilian <Najdorf>', eco: 'B90', line: '1.e4 c5', fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', base: 'masters', baseGames: 50004, games: L.parseListRows(ROWS), tree: TREE, capped: true })
    const html = L.openingReportHtml(r)
    expect(html).toMatch(/^<!DOCTYPE html>/)
    expect(html).toContain('<h1>Sicilian &lt;Najdorf&gt;</h1>')
    expect(html).toContain('(the first ones read), out of 50,004')
    expect(html).toContain('♚')
    expect((html.match(/<td class="(lt|dk)">/g) ?? []).length).toBe(64)
    for (const h of ['Moves played here', 'Over the years', 'Who plays it as White', 'Games between the strongest players', 'Quickest wins', 'Most recent games']) expect(html).toContain(h)
    const bare = L.openingReportHtml(L.buildOpeningReport({ title: 'Start', eco: '', line: '', fen: '8/8/8/8/8/8/8/8 w - - 0 1', base: 'b', baseGames: 1, games: [], tree: [] }))
    expect(bare).toContain('Start position')
    expect(bare).not.toContain('Moves played here')
  })

  it('writes a player report page from the stats', () => {
    const pgn = (w: string, b: string, res: string, date: string, opening: string) => `[White "${w}"]\n[Black "${b}"]\n[Result "${res}"]\n[Date "${date}"]\n[WhiteElo "1500"]\n[BlackElo "1600"]\n[Opening "${opening}"]\n\n1. e4 e5 ${res}\n`
    const games = [pgn('Me', 'A', '1-0', '2026.01.01', 'Italian'), pgn('B', 'Me', '1-0', '2025.01.01', 'French'), pgn('Me', 'A', '1/2-1/2', '2024.01.01', 'Italian')]
    const html = L.playerReportHtml(buildStats('Me', games), 'Lichess')
    expect(html).toContain('<h1>Me</h1>')
    expect(html).toContain('3 games from Lichess')
    for (const h of ['By opening', 'By year', 'Most played opponents', 'Recent form']) expect(html).toContain(h)
    const one = L.playerReportHtml(buildStats('Me', [games[1]]), 'x')
    expect(one).not.toContain('By year')
  })
})

describe('opening report', () => {
  it('reports on the position in front, from the tree database', async () => {
    setState({ bases: [base(1, 'Clipbase', 0, true), base(2, 'masters', 50004)] })
    S.scid.tree.mockResolvedValue(TREE)
    S.scid.list.mockResolvedValue({ filterCount: 5, text: ROWS })
    S.eco.book.mockResolvedValue(BOOK)
    A.newGame()
    for (const m of NAJDORF) A.boardMove(m.slice(0, 2), m.slice(2))
    runCommand('game.openingReport')
    await flush()
    expect(activeTab(getState())?.kind).toBe('report')
    const r = getState().openingReport
    expect(r.slot).toBe(2)
    expect(S.scid.tree).toHaveBeenLastCalledWith(2, '', NAJDORF.map((m) => (m === 'b1c3' ? 'b1c3' : m)))
    expect(S.scid.list.mock.calls.at(-1)[1]).toMatch(/^fen:"rnbqkb1r\/1p2pppp/)
    expect(r.data).toMatchObject({ title: 'Sicilian: Najdorf', eco: 'B90', line: '1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6', games: 5, capped: false })
    render(<ReportEditor />)
    expect(screen.getByText('Sicilian: Najdorf')).toBeTruthy()
    expect(screen.getByText('63%')).toBeTruthy()
    expect(screen.getByText('Who plays it as Black')).toBeTruthy()
    expect(screen.getByText('4.3%')).toBeTruthy()

    fireEvent.click(screen.getByText('Show the 5 games'))
    expect(getState().tabs.some((t) => t.kind === 'list')).toBe(true)
    S.scid.game.mockResolvedValue({ pgn: '[White "Carlsen"]\n\n1. e4 c5 *' })
    fireEvent.click(screen.getAllByText('Carlsen (2875) – Giri (2779)')[0])
    await flush()
    expect(S.scid.game).toHaveBeenCalledWith(2, 4)

    A.selectTab?.(getState().tabs.find((t) => t.kind === 'report')!.id)
  })

  it('saves the report as PDF or a web page', async () => {
    setState({ bases: [base(2, 'masters', 50004)] })
    S.scid.list.mockResolvedValue({ filterCount: 5, text: ROWS })
    await Rp.openOpeningReport()
    render(<ReportEditor />)
    fireEvent.click(screen.getByText('Save as PDF'))
    await flush()
    expect(S.dialog.saveReport).toHaveBeenLastCalledWith(expect.stringContaining('<!DOCTYPE html>'), 'Start position report', 'pdf')
    expect(getState().toast!.text).toBe('Saved Start position report.pdf')
    S.dialog.saveReport.mockResolvedValueOnce(null)
    fireEvent.click(screen.getByText('Save as web page'))
    await flush()
    expect(S.dialog.saveReport.mock.calls.at(-1)[2]).toBe('html')
    S.dialog.saveReport.mockRejectedValueOnce(new Error('disk full'))
    await Rp.saveOpeningReport('html')
    expect(getState().toast!.text).toBe("Couldn't save the report: disk full")
    await Rp.saveOpeningReport('html', null)
  })

  it('switches databases, rebuilds, and reports problems', async () => {
    setState({ bases: [base(1, 'Clipbase', 0, true), base(2, 'masters', 50004), base(3, 'club', 30)], treeSlot: 3 })
    S.scid.list.mockResolvedValue({ filterCount: 50000, text: ROWS })
    await Rp.openOpeningReport()
    expect(getState().openingReport.slot).toBe(3)
    render(<ReportEditor />)
    fireEvent.change(screen.getByLabelText('Database'), { target: { value: '2' } })
    await flush()
    expect(getState().openingReport.slot).toBe(2)
    expect(S.scid.tree).toHaveBeenLastCalledWith(2, '', [])
    // Too many games to read them all.
    S.scid.list.mockResolvedValueOnce({ filterCount: Rp.REPORT_MAX + 1, text: ROWS })
    fireEvent.click(screen.getByText('Rebuild'))
    await flush()
    expect(getState().openingReport.data!.capped).toBe(true)
    S.scid.tree.mockRejectedValueOnce(new Error('base closed'))
    await Rp.loadOpeningReport()
    expect(screen.getByText('base closed')).toBeTruthy()
    // With nothing open there is nothing to read.
    setState({ bases: [] })
    await Rp.openOpeningReport()
    expect(getState().openingReport.error).toMatch(/Open a database/)
    Rp.showReportGames()
    Rp.openReportGame(1)
  })

  it('reports on a set-up position without an opening name, and with no games', async () => {
    setState({ bases: [base(2, 'masters', 10)] })
    S.scid.list.mockResolvedValue({ filterCount: 0, text: '' })
    S.eco.book.mockRejectedValueOnce(new Error('no book'))
    A.newGame('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')
    A.boardMove('e2', 'e4')
    await Rp.openOpeningReport()
    const r = getState().openingReport
    expect(r.startFen).toBe('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')
    expect(r.data!.title).toBe('1.e4')
    render(<ReportEditor />)
    expect(screen.getByText(/No game in masters reaches this position/)).toBeTruthy()
  })

  it('saves the player stats as a report', async () => {
    const pgn = '[White "Me"]\n[Black "A"]\n[Result "1-0"]\n[Date "2026.01.01"]\n\n1. e4 e5 1-0\n'
    setState({ stats: { ...getState().stats, player: 'Me', report: buildStats('Me', [pgn]) } })
    render(<StatsEditor />)
    fireEvent.click(screen.getByText('Save report as PDF'))
    await flush()
    expect(S.dialog.saveReport).toHaveBeenLastCalledWith(expect.stringContaining('<h1>Me</h1>'), 'Me report', 'pdf')
    setState({ stats: { ...getState().stats, source: 'base', slot: 9 } })
    fireEvent.click(screen.getByText('Save as web page'))
    await flush()
    expect(S.dialog.saveReport.mock.calls.at(-1)[0]).toContain('from a database')
    setState({ bases: [base(9, 'club', 3)] })
    await Rp.savePlayerReport('html')
    expect(S.dialog.saveReport.mock.calls.at(-1)[0]).toContain('from club')
    setState({ stats: { ...getState().stats, report: null } })
    await Rp.savePlayerReport('html')
  })
})
