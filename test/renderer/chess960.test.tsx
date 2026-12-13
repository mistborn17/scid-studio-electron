import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { cg } from './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab, GameTab } from '../../src/renderer/src/store'
import { backRank, chess960Fen, chess960Number, randomChess960, needs960, isChess960Variant } from '../../src/renderer/src/lib/chess960'
import { GameModel } from '../../src/renderer/src/lib/game'
import * as L from '../../src/renderer/src/lib/setup'
import * as A from '../../src/renderer/src/actions'
import * as Su from '../../src/renderer/src/setupActions'
import * as Pl from '../../src/renderer/src/playActions'
import * as Tn from '../../src/renderer/src/tournamentActions'
import { runCommand } from '../../src/renderer/src/commands'
import { Board } from '../../src/renderer/src/components/Board'
import { SetupEditor } from '../../src/renderer/src/components/SetupEditor'
import { PlayEditor } from '../../src/renderer/src/components/PlayEditor'

const S = studio as any
// Position 0: bishops on a and b, king on g, rooks on f and h.
const P0 = 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KQkq - 0 1'
const gameTab = () => activeTab(getState()) as GameTab

describe('Chess960 positions', () => {
  it('numbers the 960 start positions the standard way', () => {
    expect(backRank(518)).toBe('RNBQKBNR')
    expect(backRank(0)).toBe('BBQNNRKR')
    expect(backRank(959)).toBe('RKRNNQBB')
    expect(chess960Fen(0)).toBe(P0)
    const all = new Set(Array.from({ length: 960 }, (_, n) => backRank(n)))
    expect(all.size).toBe(960)
    for (const r of all) {
      expect(r.indexOf('R')).toBeLessThan(r.indexOf('K'))
      expect(r.lastIndexOf('R')).toBeGreaterThan(r.indexOf('K'))
      expect((r.indexOf('B') + r.lastIndexOf('B')) % 2).toBe(1)
    }
    expect(() => backRank(960)).toThrow('There is no Chess960 position 960.')
    expect(() => backRank(1.5)).toThrow()
  })

  it('reads a position number back from a FEN', () => {
    expect(chess960Number(chess960Fen(337))).toBe(337)
    expect(chess960Number('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w FHfh - 0 1')).toBe(0)
    expect(chess960Number('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR')).toBe(0)
    expect(chess960Number('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBeNull()
    expect(chess960Number('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1')).toBeNull()
    expect(chess960Number('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w Kk - 0 1')).toBeNull()
    expect(chess960Number('kqbbnnrr/pppppppp/8/8/8/8/PPPPPPPP/KQBBNNRR w - - 0 1')).toBeNull()
    expect(chess960Number('nope')).toBeNull()
  })

  it('picks random positions, skipping the normal one unless asked', () => {
    const seq = [518 / 960, 0.5]
    expect(randomChess960(() => seq.shift()!)).toBe(480)
    expect(randomChess960(() => 518 / 960, true)).toBe(518)
  })

  it('tells when castling works the Chess960 way', () => {
    expect(needs960(P0)).toBe(true)
    expect(needs960('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(false)
    expect(needs960('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w - - 0 1')).toBe(false)
    expect(needs960('4k3/8/8/8/8/8/8/R3K1R1 w K - 0 1')).toBe(true)
    expect(needs960('4k3/8/8/8/8/8/8/1R2K2R w Q - 0 1')).toBe(true)
    expect(needs960('r3k1r1/8/8/8/8/8/8/4K3 b k - 0 1')).toBe(true)
    expect(needs960('1r2k2r/8/8/8/8/8/8/4K3 b q - 0 1')).toBe(true)
    expect(needs960('3k3r/8/8/8/8/8/8/4K3 b k - 0 1')).toBe(true)
    expect(needs960('4k3/8/8/8/8/8/8/R3K2R w Ha - 0 1')).toBe(true)
    expect(needs960('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')).toBe(false)
    expect(isChess960Variant('chess 960')).toBe(true)
    expect(isChess960Variant('Fischerandom')).toBe(true)
    expect(isChess960Variant('Standard')).toBe(false)
    expect(isChess960Variant(undefined)).toBe(false)
  })
})

describe('Chess960 games', () => {
  it('castles by moving the king onto its rook, and writes the variant', () => {
    const m = new GameModel(P0)
    expect(m.isChess960).toBe(true)
    m.playUci(m.root, 'e2e4')
    const pgn = m.toPgn()
    expect(pgn).toMatch(/\[Variant "Chess960"\]/)
    expect(pgn).toMatch(/\[FEN "bbqnnrkr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/BBQNNRKR w KQkq - 0 1"\]/)
    // King e1 with rooks on b1 and h1: the king takes the b1 rook to castle long, ending on c1 with the rook on d1.
    const c = new GameModel('1r2k2r/8/8/8/8/8/8/1R2K2R w KQk - 0 1')
    const ooo = c.playUci(c.root, 'e1b1')!
    expect(ooo.san).toBe('O-O-O')
    expect(ooo.fen.split(' ')[0]).toBe('1r2k2r/8/8/8/8/8/8/2KR3R')
    const oo = c.playUci(ooo, 'e8h8')!
    expect(oo.san).toBe('O-O')
    const back = GameModel.fromPgn(c.toPgn())
    expect(back.sanLine(back.mainlineEnd())).toEqual(['O-O-O', 'O-O'])
    expect(back.isChess960).toBe(true)
    expect(new GameModel().isChess960).toBe(false)
    // A normal-looking start marked as Chess960 keeps its mark.
    const g = GameModel.fromPgn('[Variant "chess 960"]\n\n1. e4 *')
    expect(g.isChess960).toBe(true)
    expect(g.toPgn()).toMatch(/\[Variant "chess 960"\]/)
  })

  it('lets the board castle onto the rook in Chess960 only', () => {
    const onMove = vi.fn()
    const fen = '1r2k2r/8/8/8/8/8/8/1R2K2R w KQk - 0 1'
    const { rerender } = render(<Board fen={fen} check={false} orientation="white" onMove={onMove} />)
    const dests = cg.sets.at(-1).movable.dests as Map<string, string[]>
    expect(dests.get('e1')).toEqual(expect.arrayContaining(['b1', 'h1']))
    expect(dests.get('e1')).not.toContain('c1')
    rerender(<Board fen="r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1" check={false} orientation="white" onMove={onMove} />)
    expect(cg.sets.at(-1).movable.dests.get('e1')).toEqual(expect.arrayContaining(['c1', 'g1']))
  })

  it('opens a new Chess960 game from the menu', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    runCommand('game.new960')
    vi.restoreAllMocks()
    const t = gameTab()
    expect(t.model.startFen).toBe(P0)
    expect(t.model.headers.get('Variant')).toBe('Chess960')
    expect(t.model.headers.get('Event')).toBe('Chess960 position 0')
    expect(getState().toast!.text).toMatch(/Chess960 position 0/)
    A.newChess960Game(518)
    expect(gameTab().model.isChess960).toBe(true)
    A.boardMove('g1', 'f3')
    expect(gameTab().cursor.san).toBe('Nf3')
  })
})

describe('saving Chess960 games', () => {
  it('keeps Chess960 castling out of Scid databases and saves it as PGN', async () => {
    setState({ bases: [{ slot: 2, name: 'mine', file: '/db/mine', numGames: 0, filterCount: 0, readOnly: false, clipbase: false }] })
    A.loadPgnText('[White "A"]\n[Black "B"]\n[Variant "Chess960"]\n[SetUp "1"]\n[FEN "1r2k2r/8/8/8/8/8/8/1R2K2R w KQk - 0 1"]\n\n1. O-O-O O-O *')
    expect(gameTab().model.has960Castling()).toBe(true)
    await A.saveGame()
    expect(S.scid.save).not.toHaveBeenCalled()
    expect(getState().toast!.text).toBe(A.NO_960_SAVE)
    await A.saveGamePgn()
    expect(S.dialog.savePgn).toHaveBeenCalledWith(expect.stringContaining('O-O-O O-O'), 'A – B')
    expect(getState().toast!.text).toBe('Saved A – B.pgn')
    S.dialog.savePgn.mockResolvedValueOnce(null)
    await A.saveGamePgn()
    expect(getState().toast!.text).toBe('Saved A – B.pgn')
    S.dialog.savePgn.mockRejectedValueOnce(new Error('disk full'))
    await A.saveGamePgn()
    expect(getState().toast!.text).toBe('Save failed: disk full')
    // Without Chess960 castling it saves as usual.
    A.newChess960Game(0)
    A.boardMove('e2', 'e4')
    await A.saveGame()
    expect(S.scid.save).toHaveBeenCalled()
    expect(new GameModel('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').playSan(new GameModel('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').root, 'O-O')?.san).toBe('O-O')
  })

  it('does not save a tournament game with Chess960 castling', async () => {
    setState({ settings: await S.settings.set({ engines: [{ id: 'sf', name: 'SF', path: '/sf' }, { id: 'ko', name: 'KO', path: '/ko' }] }), bases: [{ slot: 1, name: 'Clipbase', file: '', numGames: 0, filterCount: 0, readOnly: false, clipbase: true }] })
    Tn.openTournament()
    Tn.setTournamentOptions({ chess960: true, cycles: 1 })
    // Position 74 is NNRKBBQR: both sides castle long at once, king and rook swapping, then White gives no move.
    const line = ['d1c1', 'd8c8', '']
    S.match.move.mockImplementation(async () => ({ best: line.shift() ?? '', depth: 1 }))
    vi.spyOn(Math, 'random').mockReturnValue(74.5 / 960)
    await Tn.startTournament()
    vi.restoreAllMocks()
    const t = getState().tournament
    expect(t.games[0].pgn).toMatch(/1\. O-O-O O-O-O/)
    expect(S.scid.save).not.toHaveBeenCalled()
    expect(t.error).toMatch(/Game 1 wasn't saved/)
  })
})

describe('setting up Chess960', () => {
  it('reads Chess960 castling from a FEN', () => {
    const p = L.fromFen('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w FHfh - 0 1')!
    expect(p.castling).toBe('KQkq')
    expect(p.chess960).toBe(true)
    expect(L.toFen(p)).toBe(P0)
    expect(L.fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQ - 0 1')!.chess960).toBeUndefined()
    // A rook with no king beside it on its rank is no castling right.
    expect(L.fromFen('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1')!.castling).toBe('KQ')
  })

  it('allows castling from any file only in Chess960 mode', () => {
    const p = { ...L.startSetup(), board: '1r4k1/8/8/8/8/8/8/1R4K1' }
    expect(L.validCastling(p)).toBe('-')
    expect(L.validCastling({ ...p, chess960: true })).toBe('Qq')
    expect(L.toFen({ ...p, chess960: true })).toBe('1r4k1/8/8/8/8/8/8/1R4K1 w Qq - 0 1')
    expect(L.validCastling({ ...p, board: '8/8/8/8/8/8/8/1R4K1', chess960: true })).toBe('Q')
  })

  it('sets up a numbered or random start in the editor and opens it as a game', () => {
    Su.openSetup()
    render(<SetupEditor />)
    const box = screen.getByLabelText('Chess960 position number')
    fireEvent.change(box, { target: { value: '1000' } })
    expect((screen.getByText('Set up') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(box, { target: { value: '0' } })
    fireEvent.click(screen.getByText('Set up'))
    expect(getState().setup.pos.chess960).toBe(true)
    expect(screen.getByText('Position 0')).toBeTruthy()
    fireEvent.change(box, { target: { value: '518' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(L.toFen(getState().setup.pos)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    fireEvent.keyDown(box, { key: 'x' })
    vi.spyOn(Math, 'random').mockReturnValue(0)
    fireEvent.click(screen.getByText('Random'))
    vi.restoreAllMocks()
    expect(L.toFen(getState().setup.pos)).toBe(P0)
    fireEvent.click(screen.getByLabelText(/Chess960 castling/))
    expect(getState().setup.pos.chess960).toBe(false)
    expect(L.toFen(getState().setup.pos)).toBe('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w - - 0 1')
    fireEvent.click(screen.getByLabelText(/Chess960 castling/))
    Su.playFromSetup()
    expect(gameTab().model.headers.get('Variant')).toBe('Chess960')
  })
})

describe('Chess960 against engines', () => {
  it('plays the engine from a random Chess960 start', async () => {
    setState({ settings: { theme: 'dark', engines: [{ id: 'sf', name: 'SF', path: '/sf' }], books: [], recentBases: [], openBases: [] } as any })
    Pl.openPlay()
    render(<PlayEditor />)
    fireEvent.change(screen.getByDisplayValue('Standard'), { target: { value: 'chess960' } })
    expect(getState().play.variant).toBe('chess960')
    vi.spyOn(Math, 'random').mockReturnValue(0)
    Pl.newPlayGame()
    vi.restoreAllMocks()
    const m = getState().play.model!
    expect(m.startFen).toBe(P0)
    expect(m.headers.get('Event')).toMatch(/Chess960 position 0/)
    await act(async () => {})
  })

  it('gives each round of a tournament one start, replayed with colours swapped', async () => {
    setState({ settings: await S.settings.set({ engines: [{ id: 'sf', name: 'SF', path: '/sf' }, { id: 'ko', name: 'KO', path: '/ko' }] }) })
    Tn.openTournament()
    Tn.setTournamentOptions({ chess960: true, slot: null })
    S.match.move.mockResolvedValue({ best: '', depth: 0 })
    vi.spyOn(Math, 'random').mockReturnValue(0.25)
    await Tn.startTournament()
    vi.restoreAllMocks()
    const g = getState().tournament.games
    expect(g.map((x) => x.start)).toEqual([240, 240])
    expect(g[0].pgn).toMatch(/\[Variant "Chess960"\]/)
    expect(S.match.move.mock.calls[0][2]).toBe(chess960Fen(240))
  })
})
