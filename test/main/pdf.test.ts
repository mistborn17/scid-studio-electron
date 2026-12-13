import { describe, it, expect } from 'vitest'
import { gamesHtml, splitGame } from '../../src/main/pdf'

describe('PDF layout', () => {
  it('splits headers from moves and drops arrows and clocks', () => {
    const g = splitGame('[White "Carlsen, M"]\n[Event "A \\"B\\""]\n\n1.e4 { good [%cal Ge2e4] } e5 {[%clk 0:01:00]} 1-0')
    expect(g.headers.get('White')).toBe('Carlsen, M')
    expect(g.headers.get('Event')).toBe('A "B"')
    expect(g.moves).toBe('1.e4 { good } e5 1-0')
  })

  it('lays out each game with players, ratings, details and moves', () => {
    const html = gamesHtml([
      '[White "A<b>"]\n[Black "B"]\n[WhiteElo "2700"]\n[BlackElo "0"]\n[Event "Cup"]\n[Site "?"]\n[Date "2020.??.??"]\n[Round "3"]\n[Result "1-0"]\n\n1.e4 {nice} e5 1-0',
      '[Round "?"]\n\n1.d4 *'
    ], 'My games')
    expect(html).toContain('<title>My games</title>')
    expect(html).toContain('A&lt;b&gt; (2700) – B <b>1-0</b>')
    expect(html).toContain('Cup · 2020.??.?? · Round 3')
    expect(html).toContain('<i>nice</i>')
    expect(html).toContain('? – ? <b>*</b>')
    expect(html).not.toContain('Round ?')
  })
})
