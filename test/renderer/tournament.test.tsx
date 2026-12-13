import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState } from '../../src/renderer/src/store'
import * as Tn from '../../src/renderer/src/tournamentActions'
import { pairings, standings, ruleEnd, adjudicate, whiteCp, repKey } from '../../src/renderer/src/lib/tournament'
import { runCommand } from '../../src/renderer/src/commands'
import { TournamentEditor } from '../../src/renderer/src/components/TournamentEditor'

const S = studio as any
const flush = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)) })
const SF = { id: 'sf', name: 'Stockfish', path: '/sf', options: {} }
const KO = { id: 'ko', name: 'Komodo', path: '/ko', options: {} }
const clip = { slot: 1, name: 'Clipbase', file: '', numGames: 0, filterCount: 0, readOnly: false, clipbase: true }
const withEngines = async (engines: any[]) => setState({ settings: await S.settings.set({ engines }), bases: [clip] })
/** Every game is a fool's mate: whoever has White blunders, Black mates on move 2. */
const foolsMate = () => {
  const moves: Record<string, string> = {}
  const line = ['f2f3', 'e7e5', 'g2g4', 'd8h4']
  let i = 0
  S.match.move.mockImplementation(async (_p: number, _c: any, fen: string) => {
    const key = fen.split(' ').slice(0, 2).join(' ')
    if (!(key in moves)) moves[key] = line[i++ % 4]
    return { best: moves[key], scoreCp: 0, depth: 1 }
  })
}

describe('tournament rules', () => {
  it('pairs everyone once per cycle with balanced colours', () => {
    const p = pairings(4, 2)
    expect(p).toHaveLength(12)
    const meets = new Map<string, number>()
    for (const g of p) { const k = [g.white, g.black].sort().join('-'); meets.set(k, (meets.get(k) ?? 0) + 1) }
    expect([...meets.values()].every((n) => n === 2)).toBe(true)
    const whites = [0, 1, 2, 3].map((x) => p.filter((g) => g.white === x).length)
    expect(whites).toEqual([3, 3, 3, 3])
    // An odd number of players sits one out each round.
    expect(pairings(3, 1)).toHaveLength(3)
    expect(pairings(1, 2)).toEqual([])
    expect(Math.max(...pairings(3, 1).map((g) => g.round))).toBe(3)
  })

  it('ranks by points, then Sonneborn-Berger', () => {
    const t = standings(3, [{ white: 0, black: 1, result: '1-0' }, { white: 1, black: 2, result: '1-0' }, { white: 2, black: 0, result: '1/2-1/2' }])
    expect(t.map((r) => r.player)).toEqual([0, 1, 2])
    expect(t[0]).toMatchObject({ points: 1.5, wins: 1, draws: 1, losses: 0, sb: 1 + 0.25 })
    expect(t[2]).toMatchObject({ points: 0.5, losses: 1 })
  })

  it('knows when the rules end a game', () => {
    expect(ruleEnd('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', new Map())).toEqual({ result: '0-1', reason: 'Black mates' })
    expect(ruleEnd('k7/8/1Q6/8/8/8/8/7K b - - 0 1', new Map())).toEqual({ result: '1/2-1/2', reason: 'Stalemate' })
    expect(ruleEnd('k7/8/8/8/8/8/8/6NK b - - 0 1', new Map())!.reason).toMatch(/material/)
    const fen = 'k7/8/8/8/8/8/8/5RRK b - - 0 1'
    expect(ruleEnd(fen, new Map([[repKey(fen), 3]]))!.reason).toBe('Threefold repetition')
    expect(ruleEnd('k7/8/8/8/8/8/8/5RRK b - - 100 80', new Map())!.reason).toBe('Fifty-move rule')
    expect(ruleEnd(fen, new Map())).toBeNull()
  })

  it('adjudicates lost and dead-level games', () => {
    expect(adjudicate([-1200, -900, -1100, -1000, -1500], 5, 300, true)).toEqual({ result: '0-1', reason: 'White resigns' })
    expect(adjudicate([1200, 900, 1100, 1000, 1500], 5, 300, false)).toEqual({ result: '1-0', reason: 'Black resigns' })
    expect(adjudicate([-1200, -900, -1100, -1000, 0], 5, 300, true)).toBeNull()
    expect(adjudicate(Array(10).fill(5), 80, 300, true)!.result).toBe('1/2-1/2')
    expect(adjudicate(Array(10).fill(5), 60, 300, true)).toBeNull()
    expect(adjudicate([50], 300, 300, true)).toEqual({ result: '1/2-1/2', reason: 'Drawn after 150 moves' })
    expect(whiteCp({ scoreCp: 30 }, false)).toBe(-30)
    expect(whiteCp({ mate: 2 }, true)).toBe(100000)
    expect(whiteCp({ mate: -1 }, false)).toBe(100000)
    expect(whiteCp({}, true)).toBe(0)
  })
})

describe('engine tournament', () => {
  it('starts with one engine playing a weaker copy of itself', async () => {
    await withEngines([SF])
    runCommand('engine.tournament')
    const t = getState().tournament
    expect(getState().tabs.some((x) => x.kind === 'tournament')).toBe(true)
    expect(t.entrants.map((e) => e.name)).toEqual(['Stockfish (Elo 2200)', 'Stockfish (Elo 1600)'])
    expect(t.slot).toBe(1)
    // Opening it again keeps the players.
    Tn.setEntrant(0, { elo: null })
    Tn.openTournament()
    expect(getState().tournament.entrants[0].name).toBe('Stockfish')
  })

  it('plays every game, saves them and shows the table', async () => {
    await withEngines([SF, KO])
    foolsMate()
    Tn.openTournament()
    render(<TournamentEditor />)
    expect(getState().tournament.entrants.map((e) => e.name)).toEqual(['Stockfish', 'Komodo'])
    fireEvent.click(screen.getByText(/Start \(2 games\)/))
    await flush()
    const t = getState().tournament
    expect(t.status).toBe('done')
    expect(t.games.map((g) => g.result)).toEqual(['0-1', '0-1'])
    expect(t.games[0].reason).toBe('Black mates')
    expect(S.scid.save).toHaveBeenCalledTimes(2)
    const pgn = S.scid.save.mock.calls[0][2] as string
    expect(pgn).toMatch(/\[White "Stockfish"\]/)
    expect(pgn).toMatch(/\[Termination "Black mates"\]/)
    expect(pgn).toMatch(/Qh4# \{ Black mates \} 0-1/)
    // The first move of each player starts a new game in its engine.
    expect(S.match.move.mock.calls[0][5]).toBe(true)
    expect(S.match.move.mock.calls[2][5]).toBe(false)
    expect(getState().toast!.text).toMatch(/Tournament over: .* wins with 1 of 2/)
    expect(screen.getAllByText('0–1')).toHaveLength(2)
    expect(screen.getByText('W / D / L')).toBeTruthy()
    const before = getState().tabs.length
    fireEvent.click(screen.getAllByText('Open')[0])
    await flush()
    expect(getState().tabs.length).toBe(before + 1)
    fireEvent.click(screen.getByText('Clear results'))
    expect(getState().tournament.games).toEqual([])
  })

  it('opens a game that was not saved', async () => {
    await withEngines([SF, KO])
    foolsMate()
    Tn.openTournament()
    Tn.setTournamentOptions({ slot: null, cycles: 1 })
    await Tn.startTournament()
    expect(S.scid.save).not.toHaveBeenCalled()
    const before = getState().tabs.length
    Tn.openTourGame(0)
    expect(getState().tabs.length).toBe(before + 1)
    Tn.openTourGame(5)
    expect(getState().tabs.length).toBe(before + 1)
  })

  it('stops when asked, and when an engine fails', async () => {
    await withEngines([SF, KO])
    Tn.openTournament()
    let release: () => void = () => {}
    S.match.move.mockImplementation(() => new Promise((r) => { release = () => r({ best: 'e2e4', scoreCp: 0, depth: 1 }) }))
    render(<TournamentEditor />)
    fireEvent.click(screen.getByText(/Start/))
    await flush()
    expect(getState().tournament.status).toBe('running')
    expect(screen.getByText(/Game 1 of 2/)).toBeTruthy()
    void Tn.startTournament() // already running: ignored
    fireEvent.click(screen.getByText('Stop'))
    release()
    await flush()
    expect(getState().tournament.status).toBe('stopped')
    expect(S.match.stop).toHaveBeenCalled()

    S.match.move.mockRejectedValueOnce(new Error('engine crashed'))
    await Tn.startTournament()
    expect(getState().tournament.error).toBe('Game 1 stopped: engine crashed')
    Tn.stopTournament() // not running: nothing to do
    expect(getState().tournament.status).toBe('stopped')
  })

  it('scores an illegal or missing move as a loss, and reports a failed save', async () => {
    await withEngines([SF, KO])
    Tn.openTournament()
    Tn.setTournamentOptions({ cycles: 1 })
    S.match.move.mockResolvedValue({ best: '', depth: 0 })
    S.scid.save.mockRejectedValueOnce(new Error('disk full'))
    await Tn.startTournament()
    const t = getState().tournament
    expect(t.games[0]).toMatchObject({ result: '0-1', reason: 'Stockfish gave no legal move' })
    expect(t.error).toBe("Couldn't save game 1: disk full")
  })

  it('edits the players and settings', async () => {
    await withEngines([])
    Tn.openTournament()
    render(<TournamentEditor />)
    expect(screen.getByText(/Add a UCI engine/)).toBeTruthy()
    Tn.addEntrant()
    expect(getState().toast!.text).toMatch(/Add a UCI engine first/)
    await act(async () => { await withEngines([SF, KO]) })
    fireEvent.click(screen.getByText('＋ Add player'))
    fireEvent.click(screen.getByText('＋ Add player'))
    fireEvent.click(screen.getByText('＋ Add player'))
    expect(getState().tournament.entrants.map((e) => e.engineId)).toEqual(['sf', 'ko', 'sf'])
    fireEvent.change(screen.getByLabelText('Player 2 engine'), { target: { value: 'sf' } })
    fireEvent.change(screen.getByLabelText('Player 2 Elo limit'), { target: { value: '1800' } })
    expect(getState().tournament.entrants[1].name).toBe('Stockfish (Elo 1800)')
    fireEvent.change(screen.getByLabelText('Player 2 Elo limit'), { target: { value: '' } })
    expect(getState().tournament.entrants[1].elo).toBeUndefined()
    fireEvent.click(screen.getByLabelText('Remove player 3'))
    expect(getState().tournament.entrants).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('Games per pair'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('Time per move'), { target: { value: '1000' } })
    fireEvent.change(screen.getByLabelText('Draw after moves'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Save games to'), { target: { value: '' } })
    expect(getState().tournament).toMatchObject({ cycles: 4, ms: 1000, maxMoves: 20, slot: null })
    fireEvent.change(screen.getByLabelText('Save games to'), { target: { value: '1' } })
    expect(getState().tournament.slot).toBe(1)
    expect(screen.getByText(/Start \(4 games\)/)).toBeTruthy()
    // A removed engine is flagged and stops the start.
    await act(async () => { await withEngines([KO]) })
    expect(screen.getAllByText('Missing engine').length).toBeGreaterThan(0)
    await act(() => Tn.startTournament())
    expect(screen.getByText(/has been removed/)).toBeTruthy()
    Tn.removeEntrant(1)
    await Tn.startTournament()
    expect(getState().tournament.error).toBe('Add at least two players.')
  })
})

it('drops "(built-in)" from player names', () => {
  expect(Tn.entrantName({ id: 'b', name: 'Stockfish 19 lite (built-in)', path: '', options: {} } as any, 1600)).toBe('Stockfish 19 lite (Elo 1600)')
})
