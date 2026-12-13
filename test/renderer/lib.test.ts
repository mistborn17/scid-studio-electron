import { describe, it, expect } from 'vitest'
import { INITIAL_FEN } from 'chessops/fen'
import { GameModel, nagText, moveLabel, positionFromFen } from '../../src/renderer/src/lib/game'
import { formatScore, winChance, formatNodes, baseName, prettyResult } from '../../src/renderer/src/lib/format'
import { pvToSan } from '../../src/renderer/src/lib/pv'
import { polyglotKey, polyglotMoveToUci } from '../../src/renderer/src/lib/polyglot'

describe('GameModel', () => {
  it('reads PGN with comments, NAGs and variations, and writes it back', () => {
    const pgn = '[Event "T"]\n[White "W"]\n[Black "B"]\n[Result "1-0"]\n\n{Intro} 1. e4 $1 {best} ( 1. d4 d5 ) 1... e5 2. Nf3 Qh4 3. Nxh4 1-0'
    const m = GameModel.fromPgn(pgn)
    expect(m.gameComment).toBe('Intro')
    expect(m.sanLine(m.mainlineEnd())).toEqual(['e4', 'e5', 'Nf3', 'Qh4', 'Nxh4'])
    const e4 = m.root.children[0]
    expect(e4.nags).toEqual([1])
    expect(e4.comment).toBe('best')
    expect(m.root.children[1].san).toBe('d4')
    expect(m.title()).toBe('W – B')
    const out = m.toPgn()
    expect(out).toContain('{ Intro }')
    expect(out).toContain('$1')
    expect(out).toContain('( 1. d4 d5 )')
    expect(GameModel.fromPgn(out).sanLine(GameModel.fromPgn(out).mainlineEnd())).toEqual(['e4', 'e5', 'Nf3', 'Qh4', 'Nxh4'])
  })

  it('keeps starting comments and a custom start position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 12'
    const m = GameModel.fromPgn(`[FEN "${fen}"]\n[SetUp "1"]\n\n12... Kd7 ( { start } 12... Ke7 ) 13. e4 *`)
    expect(m.isStandardStart).toBe(false)
    expect(m.root.ply).toBe(23)
    expect(m.root.children[1].startComment).toBe('start')
    const out = m.toPgn()
    expect(out).toContain(`[FEN "${fen}"]`)
    expect(out).toContain('{ start }')
  })

  it('cuts illegal moves and handles empty input', () => {
    const m = GameModel.fromPgn('1. e4 Ke3 2. d4 *')
    expect(m.sanLine(m.mainlineEnd())).toEqual(['e4'])
    const e = GameModel.fromPgn('')
    expect(e.isStandardStart).toBe(true)
    expect(e.root.children).toEqual([])
    expect(e.title()).toBe('New game')
    e.headers.delete('White'); e.headers.delete('Black')
    expect(e.title()).toBe('New game')
    e.headers.set('White', 'X')
    expect(e.title()).toBe('X – ?')
  })

  it('plays moves, reuses existing ones and rejects illegal ones', () => {
    const m = new GameModel()
    expect(m.startFen).toBe(INITIAL_FEN)
    const a = m.playUci(m.root, 'e2e4')!
    expect(a.san).toBe('e4')
    expect(m.playUci(m.root, 'e2e4')).toBe(a)
    expect(m.playSan(m.root, 'e4')).toBe(a)
    expect(m.playUci(m.root, 'e2e5')).toBeNull()
    expect(m.playUci(m.root, 'zz')).toBeNull()
    expect(m.playSan(m.root, 'Ke2')).toBeNull()
    const b = m.playSan(m.root, 'd4')!
    expect(m.isMainline(a)).toBe(true)
    expect(m.isMainline(b)).toBe(false)
    const b2 = m.playSan(b, 'd5')!
    m.promote(b2)
    expect(m.root.children[0]).toBe(b)
    m.promote(b)
    m.promote(m.root)
    expect(m.path(b2).map((n) => n.san)).toEqual(['d4', 'd5'])
    expect(m.deleteFrom(b)).toBe(m.root)
    expect(m.byId.has(b2.id)).toBe(false)
    expect(m.deleteFrom(m.root)).toBe(m.root)
  })

  it('marks checks and castling', () => {
    const m = GameModel.fromPgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0')
    expect(m.mainlineEnd().check).toBe(true)
    const c = new GameModel('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    expect(c.playUci(c.root, 'e1g1')!.san).toBe('O-O')
    expect(c.playUci(c.root, 'e1a1')!.san).toBe('O-O-O')
  })
})

describe('notation helpers', () => {
  it('formats NAGs and move numbers', () => {
    expect(nagText([1, 14, 99])).toBe('!⩲$99')
    const m = GameModel.fromPgn('1. e4 e5')
    const e4 = m.root.children[0], e5 = e4.children[0]
    expect(moveLabel(e4, false)).toBe('1.')
    expect(moveLabel(e5, false)).toBe('')
    expect(moveLabel(e5, true)).toBe('1…')
    expect(positionFromFen(e5.fen).turn).toBe('white')
  })
})

describe('format', () => {
  it('formats scores from White\'s side', () => {
    expect(formatScore(35, undefined, true)).toBe('+0.35')
    expect(formatScore(35, undefined, false)).toBe('-0.35')
    expect(formatScore(0, undefined, true)).toBe('0.00')
    expect(formatScore(undefined, 3, true)).toBe('#3')
    expect(formatScore(undefined, 3, false)).toBe('#-3')
    expect(formatScore(undefined, undefined, true)).toBe('')
  })
  it('turns scores into winning chances', () => {
    expect(winChance(undefined, 2, true)).toBe(1)
    expect(winChance(undefined, 2, false)).toBe(0)
    expect(winChance(undefined, undefined, true)).toBe(0.5)
    expect(winChance(0, undefined, true)).toBe(0.5)
    expect(winChance(5000, undefined, true)).toBeCloseTo(winChance(1000, undefined, true))
    expect(winChance(100, undefined, false)).toBeLessThan(0.5)
  })
  it('formats node counts, file names and results', () => {
    expect(formatNodes()).toBe('')
    expect(formatNodes(500)).toBe('500')
    expect(formatNodes(4500)).toBe('5k')
    expect(formatNodes(2.5e6)).toBe('2.5M')
    expect(formatNodes(3e9)).toBe('3.0G')
    expect(baseName('/a/b/Games.si4')).toBe('Games')
    expect(baseName('C:\\x\\y.PGN')).toBe('y')
    expect(prettyResult(undefined)).toBe('')
    expect(prettyResult('1/2-1/2')).toBe('½-½')
    expect(prettyResult('=-=')).toBe('½-½')
    expect(prettyResult('1-0')).toBe('1-0')
  })
})

describe('pvToSan', () => {
  it('numbers moves and stops at an illegal one', () => {
    const pv = pvToSan(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3', 'zz'])
    expect(pv.map((m) => m.label + m.san)).toEqual(['1.e4', 'e5', '2.Nf3'])
    expect(pv[2].ucis).toEqual(['e2e4', 'e7e5', 'g1f3'])
    const black = pvToSan('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', ['e7e5', 'g1f3', 'b8c6', 'a1a8'])
    expect(black.map((m) => m.label + m.san)).toEqual(['1…e5', '2.Nf3', 'Nc6'])
    expect(pvToSan(INITIAL_FEN, ['e2e4', 'e7e5'], 1).length).toBe(1)
  })
})

describe('polyglot', () => {
  // Keys from the Polyglot book format's own examples.
  const cases: [string, string][] = [
    ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '463b96181691fc9c'],
    ['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', '823c9b50fd114196'],
    ['rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2', '0756b94461c50fb0'],
    ['rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', '22a48b5a8e47ff78'],
    ['rnbq1bnr/ppp1pkpp/8/3pPp2/8/8/PPPPKPPP/RNBQ1BNR w - - 0 4', '00fdd303c946bdd9'],
    ['rnbqkbnr/p1pppppp/8/8/PpP4P/8/1P1PPPP1/RNBQKBNR b KQkq c3 0 3', '3c8123ea7b067637'],
    ['rnbqkbnr/p1pppppp/8/8/P6P/R1p5/1P1PPPP1/1NBQKBNR b Kkq - 0 4', '5c3f9b829b279560']
  ]
  it.each(cases)('hashes %s', (fen, key) => {
    expect(polyglotKey(positionFromFen(fen))).toBe(key)
  })
  it('decodes book moves', () => {
    expect(polyglotMoveToUci((1 << 6) | (3 << 3) | 4)).toBe('b1e4'.replace('b1', 'b1'))
    expect(polyglotMoveToUci((6 << 9) | (0 << 6) | (7 << 3) | 0 | (4 << 12))).toBe('a7a8q')
  })
})
