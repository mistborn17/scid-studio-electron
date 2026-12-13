import { it, expect } from 'vitest'
import { OPENINGS, ENDGAMES } from '../../src/renderer/src/lib/learn'
import { GameModel } from '../../src/renderer/src/lib/game'
import { mainline } from '../../src/renderer/src/lib/review'
it('lessons parse fully', () => {
  for (const l of [...OPENINGS, ...ENDGAMES]) {
    const m = GameModel.fromPgn(l.pgn)
    const moveTokens = l.pgn.replace(/\{[^}]*\}/g, '').replace(/\[[^\]]*\]/g, '').replace(/\d+\.(\.\.)?/g, '').split(/\s+/).filter((t) => t && t !== '*')
    console.log(l.id, mainline(m).length - 1, moveTokens.length, m.mainlineEnd().fen)
    expect(mainline(m).length - 1).toBe(moveTokens.length)
  }
  const ids = [...OPENINGS, ...ENDGAMES].map((l) => l.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(OPENINGS.every((l) => l.group)).toBe(true)
})
