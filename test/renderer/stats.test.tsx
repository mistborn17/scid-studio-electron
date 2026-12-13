import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab, focusGame } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/stats'
import * as T from '../../src/renderer/src/statsActions'
import { StatsEditor, RatingChart } from '../../src/renderer/src/components/StatsEditor'

const S = studio as any
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

interface G { white?: string; black?: string; result?: string; moves?: string; opening?: string; eco?: string; date?: string; welo?: number | string; belo?: number | string; event?: string; tc?: string; extra?: string }
const pgn = (o: G) =>
  `[Event "${o.event ?? 'Rated Blitz game'}"]\n[Date "${o.date ?? '2026.11.02'}"]\n[White "${o.white ?? 'Me'}"]\n[Black "${o.black ?? 'Opp'}"]\n[Result "${o.result ?? '1-0'}"]\n` +
  (o.welo != null ? `[WhiteElo "${o.welo}"]\n` : '') + (o.belo != null ? `[BlackElo "${o.belo}"]\n` : '') +
  (o.eco ? `[ECO "${o.eco}"]\n` : '') + (o.opening ? `[Opening "${o.opening}"]\n` : '') + (o.tc ? `[TimeControl "${o.tc}"]\n` : '') +
  `${o.extra ?? ''}\n${o.moves ?? '1. e4 e5 2. Nf3 Nc6 3. Bb5'} ${o.result ?? '1-0'}\n`

/** Newest first, as Lichess sends them. */
function sample(): string[] {
  const out: string[] = []
  // Ten wins as White in the Sicilian, rising rating.
  for (let i = 0; i < 10; i++) out.push(pgn({ date: `2026.10.${String(20 - i).padStart(2, '0')}`, welo: 1600 - i * 5, belo: 1500 + i * 30, opening: 'Sicilian Defense: Najdorf', moves: '1. e4 c5 ' + '2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be2 e5 7. Nb3 Be7 8. O-O O-O 9. Be3 Be6 10. f4 Qc7 11. a4 Nbd7 12. Kh1 exf4'.repeat(1) }))
  // Six losses as Black in the French, short games.
  for (let i = 0; i < 6; i++) out.push(pgn({ white: 'Strong', black: 'me', result: '1-0', date: `2026.09.${String(20 - i).padStart(2, '0')}`, welo: 1900, belo: 1550, opening: 'French Defense', moves: '1. e4 e6 2. d4 d5' }))
  // Draws with no dates or ratings.
  out.push(pgn({ black: 'Me', white: 'Drawer', result: '1/2-1/2', date: '????.??.??', opening: '' , eco: 'A00' }))
  out.push(pgn({ black: 'Me', white: '?', result: '1/2-1/2', date: '2024.??.??', opening: '', moves: '1. d4' }))
  // Skipped: no result, another variant, not their game, no moves at all.
  out.push(pgn({ result: '*' }))
  out.push(pgn({ extra: '[Variant "Chess960"]' }))
  out.push(pgn({ white: 'A', black: 'B' }))
  out.push('')
  return out
}

describe('player stats', () => {
  it('finds the player by full or short name', () => {
    expect(L.sideOf('Carlsen, Magnus', 'X', 'carlsen')).toBe('white')
    expect(L.sideOf('X', 'Carlsen Magnus', 'Carlsen')).toBe('black')
    expect(L.sideOf('X', 'Carlsen, M.', 'Carlsen')).toBe('black')
    expect(L.sideOf('X', 'Y', 'Carlsen')).toBeNull()
    expect(L.sideOf('X', 'Y', ' ')).toBeNull()
  })

  it('reads one game: colour, score, ratings, opening, length and speed', () => {
    const g = L.parseStatGame(pgn({ black: 'Me', white: 'Opp', result: '0-1', welo: 1700, belo: '?', opening: 'Italian Game: Two Knights', tc: '600+5' }), 'me')!
    expect(g).toMatchObject({ color: 'black', opponent: 'Opp', score: 1, elo: null, oppElo: 1700, opening: 'Italian Game', moves: 3, speed: 'blitz', date: '2026.11.02' })
    expect(L.parseStatGame(pgn({ eco: 'C60', event: 'Casual', tc: '60+0' }), 'Me')).toMatchObject({ opening: 'C60', speed: 'bullet' })
    expect(L.parseStatGame(pgn({ event: 'x', tc: '15+0' }), 'Me')!.speed).toBe('ultrabullet')
    expect(L.parseStatGame(pgn({ event: 'x', tc: '900+10' }), 'Me')!.speed).toBe('rapid')
    expect(L.parseStatGame(pgn({ event: 'x', tc: '5400+30' }), 'Me')!.speed).toBe('classical')
    expect(L.parseStatGame(pgn({ event: 'x', tc: '-' }), 'Me')!.speed).toBe('')
    expect(L.parseStatGame(pgn({ event: 'x' }), 'Me')!.speed).toBe('')
    expect(L.parseStatGame(pgn({ moves: '' }), 'Me')!.opening).toBe('No moves')
    expect(L.parseStatGame(pgn({ moves: '1. d4 Nf6 2. c4 e6 3. Nc3' }), 'Me')!.opening).toBe('1.d4 Nf6 2.c4 e6')
    expect(L.parseStatGame(pgn({ extra: '[Variant "Standard"]' }), 'Me')).not.toBeNull()
    expect(L.parseStatGame('', 'Me')).toBeNull()
  })

  it('works out a performance rating', () => {
    expect(L.performance(2000, 0.5)).toBe(2000)
    expect(L.performance(2000, 0.75)).toBe(2191)
    expect(L.performance(2000, 1)).toBe(2798)
    expect(L.performance(2000, 0)).toBe(1202)
  })

  it('smooths a rating record', () => {
    const pts = [1, 3, 5, 7].map((elo, index) => ({ elo, index, date: '' }))
    expect(L.smooth(pts, 2)).toEqual([1, 2, 4, 6])
    expect(L.smooth(pts, 0)).toEqual([1, 3, 5, 7])
  })

  it('builds the whole report', () => {
    const r = L.buildStats('Me', sample())
    expect(r.games).toHaveLength(18)
    expect(r.skipped).toBe(4)
    expect(r.total).toEqual({ games: 18, wins: 10, draws: 2, losses: 6, score: 61 })
    expect(r.byColor[0]).toMatchObject({ color: 'white', games: 10, score: 100 })
    expect(r.byColor[1]).toMatchObject({ color: 'black', games: 8, wins: 0, score: 13 })
    expect(r.openings[0]).toMatchObject({ name: 'Sicilian Defense', color: 'white', games: 10 })
    expect(r.openings.find((o) => o.name === 'A00')).toBeTruthy()
    expect(r.openings.find((o) => o.name === '1.d4')).toBeTruthy()
    expect(r.bands.map((b) => b.games)).toEqual([0, 2, 3, 4, 7])
    expect(r.years.map((y) => y.name)).toEqual(['2026', '2024'])
    expect(r.opponents[0]).toMatchObject({ name: 'Opp', games: 10 })
    expect(r.opponents.find((o) => o.name === '?')).toBeUndefined()
    // The chart follows blitz, oldest first.
    expect(r.ratingSpeed).toBe('blitz')
    expect(r.rating[0]).toMatchObject({ date: '2026.09.15', elo: 1550, index: 0 })
    expect(r.rating.at(-1)).toMatchObject({ date: '2026.10.20', elo: 1600 })
    expect(r.peak).toMatchObject({ elo: 1600 })
    expect(r.avgOppElo).toBe(1734)
    expect(r.performance).toBeGreaterThan(1734)
    expect(r.form).toEqual(['W', 'W', 'W', 'W', 'W', 'W', 'W', 'W', 'W', 'W'])
    expect(r.streak).toEqual({ kind: 'W', length: 10 })
    expect(r.longestWins).toBe(10)
    expect(r.avgMoves.losses).toBeLessThan(r.avgMoves.wins)
    expect(r.bestWins[0].oppElo).toBe(1770)
    expect(r.notes.join(' ')).toContain('Me scores 100% as White and 13% as Black.')
    expect(r.notes.join(' ')).toContain('The rating went up 50 points')
    expect(r.notes.join(' ')).toContain('The best opening is Sicilian Defense as White, at 100% over 10 games.')
    expect(r.notes.join(' ')).toContain('The weakest is French Defense as Black, at 0% over 6 games.')
    expect(r.notes.join(' ')).toContain('Me won 10 of the last 10 games.')
    expect(r.notes.join(' ')).toContain('The last 10 games in a row were wins.')
    expect(r.notes.join(' ')).toContain('Losses are short')
  })

  it('says less when there is less to say', () => {
    const even = L.buildStats('Me', [
      pgn({ welo: 1500, belo: 1500, result: '1/2-1/2' }),
      pgn({ white: 'Opp', black: 'Me', welo: 1500, belo: 1500, result: '1/2-1/2' })
    ])
    expect(even.notes).toContain('Me scores about the same with both colours: 50% as White and 50% as Black.')
    expect(even.notes).toContain('The rating ended where it started, at 1500.')
    expect(even.streak).toEqual({ kind: 'D', length: 2 })
    const down = L.buildStats('Me', [pgn({ welo: 1400, result: '0-1' }), pgn({ welo: 1500, result: '0-1' })])
    expect(down.notes.join(' ')).toContain('went down 100 points')
    expect(down.performance).toBeNull()
    expect(L.buildStats('Me', []).streak).toBeNull()
  })
})

describe('player stats tab', () => {
  it('opens for the connected Lichess account and shows the report', async () => {
    setState({ settings: { ...(await S.settings.get()), lichessSync: { enabled: true, username: 'Me', base: '', since: 0 } } })
    T.openStats()
    expect(activeTab()?.kind).toBe('stats')
    expect(getState().stats.player).toBe('Me')
    S.lichess.games = vi.fn(async () => sample())
    render(<StatsEditor />)
    fireEvent.change(screen.getByDisplayValue('All speeds'), { target: { value: 'blitz' } })
    fireEvent.change(screen.getByDisplayValue('300 games'), { target: { value: '1000' } })
    fireEvent.click(screen.getByText('Show stats'))
    await flush()
    expect(S.lichess.games).toHaveBeenCalledWith('Me', 1000, { perfType: 'blitz', evals: undefined })
    expect(screen.getByText('What stands out')).toBeTruthy()
    expect(screen.getByText('Blitz rating')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Rating from 1550 to 1600' })).toBeTruthy()
    expect(screen.getByText('By opponent rating')).toBeTruthy()
    expect(screen.getByText('By year')).toBeTruthy()
    expect(screen.getByText('Most played opponents')).toBeTruthy()
    expect(screen.getByText(/10 wins in a row/)).toBeTruthy()
    fireEvent.click(document.querySelector('.form-W')!)
    expect(focusGame()).toBeTruthy()
    T.openStats()
    fireEvent.click(screen.getAllByTitle('Open the game')[0])
    expect(focusGame()!.model.headers.get('Black')).toBe('Opp')
  })

  it('reads games from a database and handles typing and Enter', async () => {
    setState({ bases: [{ slot: 2, name: 'mine', numGames: 3 } as any, { slot: 3, name: 'empty', numGames: 0 } as any] })
    T.openStats('Me')
    S.scid.filterText = vi.fn(async () => 2)
    S.scid.list = vi.fn(async () => ({ filterCount: 2, text: '1\tx\n2\ty\n' }))
    S.scid.game = vi.fn(async (_s: number, n: number) => ({ number: n, pgn: pgn({ result: n === 1 ? '1-0' : '0-1', date: '????.??.??' }) }))
    render(<StatsEditor />)
    fireEvent.change(screen.getByDisplayValue('Lichess'), { target: { value: '2' } })
    expect(getState().stats).toMatchObject({ source: 'base', slot: 2 })
    expect(screen.queryByDisplayValue('All speeds')).toBeNull()
    expect(screen.getByPlaceholderText('Name in the games')).toBeTruthy()
    fireEvent.keyDown(screen.getByDisplayValue('Me'), { key: 'Enter' })
    await flush()
    expect(getState().stats.report!.games).toHaveLength(2)
    expect(screen.queryByText(/rating$/i)).toBeNull()
    expect(screen.queryByText('By year')).toBeNull()
    fireEvent.change(screen.getByDisplayValue('mine'), { target: { value: 'lichess' } })
    expect(getState().stats).toMatchObject({ source: 'lichess', slot: undefined })
    fireEvent.change(screen.getByDisplayValue('Me'), { target: { value: '' } })
    expect((screen.getByText('Show stats') as HTMLButtonElement).disabled).toBe(true)
  })

  it('explains empty results and errors, and can be stopped', async () => {
    T.openStats('')
    await T.loadStats()
    expect(getState().stats.error).toMatch(/Type the player/)
    T.setStats({ player: 'Nobody' })
    S.lichess.games = vi.fn(async () => [])
    await T.loadStats()
    expect(getState().stats.error).toBe('Lichess has no games for Nobody.')
    T.setStats({ speed: 'rapid' })
    await T.loadStats()
    expect(getState().stats.error).toBe('Lichess has no rapid games for Nobody.')
    T.setStats({ source: 'base', slot: 0 })
    await T.loadStats()
    expect(getState().stats.error).toBe('This database has no games by Nobody.')
    T.setStats({ source: 'lichess' })
    S.lichess.games = vi.fn(async () => [pgn({ white: 'A', black: 'B' })])
    await T.loadStats()
    expect(getState().stats.error).toMatch(/None of these games had Nobody/)
    S.lichess.games = vi.fn(async () => { throw new Error('Offline') })
    await T.loadStats()
    expect(getState().stats.error).toBe('Offline')

    let release!: (v: string[]) => void
    S.lichess.games = vi.fn(() => new Promise((r) => { release = r }))
    render(<StatsEditor />)
    const p = T.loadStats()
    await flush()
    expect(screen.getByText(/Getting Nobody's games/)).toBeTruthy()
    fireEvent.click(screen.getByText('Stop'))
    release(sample())
    await act(() => p)
    expect(getState().stats.report).toBeNull()
    expect(getState().stats.loading).toBe(false)
  })

  it('draws a short rating record without a trend line', () => {
    render(<RatingChart points={[{ elo: 1500, index: 0, date: '' }, { elo: 1510, index: 1, date: '2026.01.01' }]} />)
    expect(document.querySelectorAll('polyline')).toHaveLength(1)
    expect(screen.getByText('First game: 1500')).toBeTruthy()
    expect(screen.getByText('2026.01.01: 1510')).toBeTruthy()
  })
})
