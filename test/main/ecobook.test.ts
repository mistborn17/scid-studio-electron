import { describe, it, expect } from 'vitest'
import { join } from 'path'
import { parseEcoBook, ecoBook } from '../../src/main/ecobook'

describe('ECO file', () => {
  it('reads codes, names and moves, over several lines and past comments', () => {
    const text = '# Scid ECO file\nA00a "Start"  *\nB20 "Sicilian: Wing Gambit, Marienbad Variation"\n  1.e4 c5 2.b4 cxb4 3.a3 d5 4.exd5 Qxd5 5.axb4 *\n# B21 "commented" 1.e4 *\nE99c3 "Deep" 1.d4 *\n'
    expect(parseEcoBook(text)).toEqual([
      { code: 'A00a', name: 'Start', moves: '' },
      { code: 'B20', name: 'Sicilian: Wing Gambit, Marienbad Variation', moves: '1.e4 c5 2.b4 cxb4 3.a3 d5 4.exd5 Qxd5 5.axb4' },
      { code: 'E99c3', name: 'Deep', moves: '1.d4' }
    ])
  })

  it('reads the ECO file that ships with the app once', () => {
    const path = join(__dirname, '../../resources/scid.eco')
    const lines = ecoBook(path)
    expect(lines.length).toBeGreaterThan(10000)
    expect(lines.find((l) => l.code === 'B20')).toEqual({ code: 'B20', name: 'Sicilian Defence', moves: '1.e4 c5' })
    expect(new Set(lines.map((l) => l.code.slice(0, 3))).size).toBe(500)
    expect(ecoBook(path)).toBe(lines)
  })
})
