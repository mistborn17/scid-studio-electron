import { describe, it, expect } from 'vitest'
import { GameModel } from '../../src/renderer/src/lib/game'
import {
  whiteCp, winPct, moveAccuracy, judge, gameAccuracy, phaseOf, uciToSan, terminalScore,
  mainline, playerColor, reviewGame, summarize, GameReview, MoveReview, Phase, Judgement
} from '../../src/renderer/src/lib/review'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const SCHOLAR = '[White "Ann"]\n[Black "Bob"]\n[Result "1-0"]\n[Opening "Scholar"]\n[Date "2026.03.??"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'

describe('scores and judgements', () => {
  it('turns scores into White centipawns', () => {
    expect(whiteCp({ scoreCp: 50 }, true)).toBe(50)
    expect(whiteCp({ scoreCp: 50 }, false)).toBe(-50)
    expect(whiteCp({ mate: 2 }, true)).toBe(9998)
    expect(whiteCp({ mate: -3 }, true)).toBe(-9997)
    expect(whiteCp({}, true)).toBe(0)
  })
  it('gives win chances, accuracy and judgements like Lichess', () => {
    expect(winPct(0)).toBe(50)
    expect(winPct(5000)).toBeCloseTo(winPct(1000))
    expect(winPct(-300)).toBeLessThan(30)
    expect(moveAccuracy(0)).toBe(100)
    expect(moveAccuracy(-5)).toBe(100)
    expect(moveAccuracy(100)).toBe(0)
    expect([judge(20), judge(12), judge(6), judge(1)]).toEqual(['blunder', 'mistake', 'inaccuracy', null])
    expect(gameAccuracy([])).toBe(100)
    expect(gameAccuracy([100, 0])).toBeCloseTo((50 + 2 / (1 / 100 + 1)) / 2)
  })
  it('names the phase of the game', () => {
    expect(phaseOf(START, 4)).toBe('opening')
    expect(phaseOf(START, 40)).toBe('middlegame')
    expect(phaseOf('4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1', 4)).toBe('endgame')
  })
  it('writes engine moves in SAN', () => {
    expect(uciToSan(START, 'g1f3')).toBe('Nf3')
    expect(uciToSan(START, 'zz')).toBe('zz')
    expect(uciToSan('not a fen', 'e2e4')).toBe('e2e4')
  })
  it('scores finished positions without an engine', () => {
    expect(terminalScore('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toEqual({ mate: 0 })
    expect(terminalScore('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toEqual({ scoreCp: 0 })
    expect(terminalScore('4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toEqual({ scoreCp: 0 })
    expect(terminalScore(START)).toBeNull()
  })
  it('finds the mainline and the player', () => {
    const m = GameModel.fromPgn(SCHOLAR)
    expect(mainline(m)).toHaveLength(8)
    expect(playerColor(m, ' ann ')).toBe('white')
    expect(playerColor(m, 'BOB')).toBe('black')
    expect(playerColor(m, 'Cat')).toBeNull()
    expect(playerColor(m, '  ')).toBeNull()
  })
})

describe('reviewGame', () => {
  it('marks a blunder and a missed mate, and adds comments to the game', () => {
    const m = GameModel.fromPgn(SCHOLAR)
    // Scores from the side to move, one per position (0 = start).
    const scores = [
      { scoreCp: 30, best: 'e2e4' }, { scoreCp: -30, best: 'e7e5' }, { scoreCp: 30, best: 'g1f3' },
      { scoreCp: 0, best: 'b8c6' }, { scoreCp: 0, best: 'f1c4' }, { scoreCp: 0, best: 'g7g6' },
      { mate: 1, best: 'h5f7' }, { mate: 0 }
    ]
    const black = reviewGame(m, 'black', scores)
    expect(black.title).toBe('Ann – Bob')
    expect(black.opponent).toBe('Ann')
    expect(black.score).toBe(0)
    expect(black.opening).toBe('Scholar')
    expect(black.date).toBe('2026.03')
    expect(black.counts.blunder).toBe(1)
    const nf6 = black.moves.find((x) => x.san === 'Nf6')!
    expect(nf6.judgement).toBe('blunder')
    expect(nf6.bestSan).toBe('g6')
    expect(black.pgn).toContain('Blunder (0.00 → #1). Best was g6.')
    expect(black.acpl).toBeGreaterThan(0)

    const white = reviewGame(GameModel.fromPgn(SCHOLAR), 'white', scores)
    expect(white.score).toBe(1)
    expect(white.counts.blunder).toBe(0)
    expect(white.moves.every((x) => x.bestSan === '' || x.san !== 'Qxf7#')).toBe(true)
  })

  it('counts a missed mate as at least an inaccuracy, and handles draws and unknown results', () => {
    const pgn = '[White "A"]\n[Black "B"]\n[Result "1/2-1/2"]\n[ECO "C20"]\n\n1. e4 e5 1/2-1/2'
    const r = reviewGame(GameModel.fromPgn(pgn), 'white', [{ mate: 3, best: 'd2d4' }, { mate: -3 }, {}])
    expect(r.moves[0].missedMate).toBe(false) // still mate after the move
    const r2 = reviewGame(GameModel.fromPgn(pgn), 'white', [{ mate: 5, best: 'd2d4' }, { scoreCp: -400 }, {}])
    expect(r2.moves[0].missedMate).toBe(true)
    expect(r2.moves[0].judgement).toBe('blunder')
    expect(r2.pgn).toContain('There was a forced mate.')
    const r3 = reviewGame(GameModel.fromPgn(pgn), 'white', [{ mate: 5, best: 'e2e4' }, { mate: -9 }, {}])
    expect(r3.moves[0]).toMatchObject({ judgement: null, missedMate: false, bestSan: '' })
    const r4 = reviewGame(GameModel.fromPgn(pgn), 'white', [{ mate: 9, best: 'd2d4' }, { scoreCp: -900 }, {}])
    expect(r4.score).toBe(0.5)
    expect(r4.opening).toBe('C20')
    const small = reviewGame(GameModel.fromPgn(pgn), 'white', [{ mate: 40, best: 'd2d4' }, { scoreCp: -1000 }, {}])
    expect(small.moves[0].judgement).not.toBeNull()
    const none = reviewGame(GameModel.fromPgn('1. e4 *'), 'black', [])
    expect(none).toMatchObject({ result: '*', score: null, opening: 'Unknown opening', title: '? – ?', opponent: '?', acpl: 0, accuracy: 100 })
    const lost = reviewGame(GameModel.fromPgn('[Result "0-1"]\n[ECO "?"]\n\n1. e4 0-1'), 'black', [])
    expect(lost.score).toBe(1)
    expect(lost.opening).toBe('Unknown opening')
    expect(reviewGame(GameModel.fromPgn('[Result "0-1"]\n\n1. e4 0-1'), 'white', []).score).toBe(0)
    expect(reviewGame(GameModel.fromPgn('[Result "1-0"]\n\n1. e4 1-0'), 'black', []).score).toBe(0)
  })

  it('flags a small missed mate as an inaccuracy', () => {
    const pgn = '1. e4 *'
    const r = reviewGame(GameModel.fromPgn(pgn), 'white', [{ mate: 30, best: 'd2d4' }, { scoreCp: -2000 }])
    expect(r.moves[0].missedMate).toBe(true)
    const r2 = reviewGame(GameModel.fromPgn(pgn), 'white', [{ scoreCp: 1200, best: 'd2d4' }, { scoreCp: -1150 }])
    expect(r2.moves[0].judgement).toBeNull()
    const r3 = reviewGame(GameModel.fromPgn(pgn), 'white', [{ mate: 30, best: 'd2d4' }, { scoreCp: -1500 }])
    expect(r3.moves[0].judgement).toBe('inaccuracy')
  })
})

let n = 0
function mv(phase: Phase, drop: number, judgement: Judgement | null = null, missedMate = false): MoveReview {
  return { ply: ++n, moveNo: '1.', san: 'e4', best: '', bestSan: '', drop, cpLoss: drop * 2, judgement, phase, missedMate, fen: '' }
}
function game(p: Partial<GameReview> & { moves: MoveReview[] }): GameReview {
  const counts = { inaccuracy: 0, mistake: 0, blunder: 0 }
  for (const m of p.moves) if (m.judgement) counts[m.judgement]++
  return { title: 't', opponent: 'o', color: 'white', result: '1-0', score: 1, opening: 'O', date: '', accuracy: 90, acpl: 10, counts, bestWin: 50, pgn: '', ...p }
}
const five = (phase: Phase, drop: number, j: Judgement | null = null) => [mv(phase, drop, j), mv(phase, drop), mv(phase, drop), mv(phase, drop), mv(phase, drop)]

describe('summarize', () => {
  it('handles no games', () => {
    const r = summarize('me', [])
    expect(r.feedback).toEqual([])
    expect(r.accuracy).toBe(0)
    expect(r.acpl).toBe(0)
    expect(r.phases.every((p) => p.accuracy === 0)).toBe(true)
    expect(summarize('me', [], 1).feedback[0]).toBe("1 game didn't have me as White or Black, so I left it out.")
    expect(summarize('me', [], 2).feedback[0]).toContain('left them out')
  })

  it('writes feedback about blunders, phases, mates, openings and colours', () => {
    const games = [
      game({ opening: 'Italian', score: 1, accuracy: 95, moves: [...five('opening', 0), ...five('endgame', 20, 'blunder')] }),
      game({ opening: 'Italian', score: 1, accuracy: 94, moves: [mv('middlegame', 12, 'mistake', true)] }),
      game({ opening: 'French', score: 0, color: 'black', accuracy: 70, bestWin: 90, moves: [mv('endgame', 30, 'blunder')] }),
      game({ opening: 'French', score: 0.5, color: 'black', accuracy: 72, bestWin: 85, moves: [mv('endgame', 6, 'inaccuracy')] }),
      game({ opening: 'Odd', score: null, result: '*', moves: [] })
    ]
    const r = summarize('me', games, 0)
    expect(r.record).toEqual({ wins: 2, draws: 1, losses: 1 })
    expect(r.counts).toEqual({ inaccuracy: 1, mistake: 1, blunder: 2 })
    expect(r.openings[0].name).toBe('Italian')
    const text = r.feedback.join('\n')
    expect(text).toContain('Over 5 games you scored 2 wins, 1 draws and 1 losses')
    expect(text).toContain('You blundered 2 times, about 0.4 per game, most often in the endgame.')
    expect(text).toContain('Your weakest phase is the endgame')
    expect(text).toContain('endgame lessons in Learn')
    expect(text).toContain('You missed a forced mate 1 time.')
    expect(text).toContain('You let 2 winning positions slip')
    expect(text).toContain('Your best opening here is Italian (2 of 2); your worst is French (0.5 of 2)')
    expect(text).toContain('You play less accurately with Black (71% against 93%).')
  })

  it('praises a game with no blunders and points at the opening or middlegame', () => {
    const op = summarize('me', [game({ moves: [...five('opening', 8, 'inaccuracy'), ...five('middlegame', 0)] })])
    expect(op.feedback[1]).toContain('You made no blunders')
    expect(op.feedback.join(' ')).toContain('opening tree')
    const mid = summarize('me', [game({ color: 'black', moves: [...five('opening', 0), ...five('middlegame', 8)] })])
    expect(mid.feedback.join(' ')).toContain('tactics puzzles')
    const even = summarize('me', [game({ moves: [...five('opening', 0), ...five('middlegame', 0)] })])
    expect(even.feedback.join(' ')).not.toContain('weakest phase')
    const sameOpenings = summarize('me', [
      game({ opening: 'A', moves: [] }), game({ opening: 'A', moves: [] }),
      game({ opening: 'B', moves: [] }), game({ opening: 'B', moves: [] })
    ])
    expect(sameOpenings.feedback.join(' ')).not.toContain('best opening')
    const whiteWeak = summarize('me', [
      game({ accuracy: 60, moves: [] }), game({ accuracy: 60, moves: [] }),
      game({ color: 'black', accuracy: 90, moves: [] }), game({ color: 'black', accuracy: 90, moves: [] })
    ])
    expect(whiteWeak.feedback.join(' ')).toContain('less accurately with White')
  })
})
