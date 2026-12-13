import { describe, it, expect } from 'vitest'
import { readGames, gamesPage, gamesTex, diagramSvg, texEsc } from '../../src/main/gameExport'

const PGN = `[Event "Cup"]
[Site "?"]
[Date "2024.04.05"]
[Round "1"]
[White "Nakamura, H"]
[Black "Caruana <F>"]
[WhiteElo "2789"]
[BlackElo "0"]
[Result "1/2-1/2"]

{Before the game, 50% & #1 [%clk 0:01:00]} 1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 4. d3 Bc5 $201 5. Bxc6 {A choice} (5. c3 {Quiet} O-O 6. O-O d6 $1 (6... Re8 7. Re1 $220)) 5... dxc6 $6 6. Nbd2 {} Bd6 $14 7. O-O $999 1/2-1/2

[White "Setup"]
[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1"]
[SetUp "1"]
[Result "1-0"]

1... Kd7 {} 2. e4 Ke6 3. Kxx5 1-0

[FEN "not a fen"]

1. e4 *

[White "Empty"]
[Result "*"]

*`

describe('game export', () => {
  const games = readGames(PGN)

  it('reads moves, comments, variations and diagrams', () => {
    expect(games).toHaveLength(4)
    const t = games[0].toks
    expect(t[0]).toEqual({ t: 'comment', text: 'Before the game, 50% & #1', depth: 0 })
    const diagrams = t.filter((k) => k.t === 'diagram')
    // Only the main line's mark counts, so there is no final diagram.
    expect(diagrams).toEqual([{ t: 'diagram', fen: 'r1bqk2r/pppp1ppp/2n2n2/1Bb1p3/4P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5', caption: 'After 4...Bc5' }])
    const moves = t.filter((k) => k.t === 'move') as any[]
    expect(moves.find((m) => m.san === 'O-O' && m.depth === 1)).toMatchObject({ no: 5, white: false, showNo: true })
    expect(moves.find((m) => m.san === 'Bxc6')).toMatchObject({ showNo: true })
    expect(moves.find((m) => m.san === 'Re8')).toMatchObject({ depth: 2, showNo: true })
    expect(moves.find((m) => m.san === 'dxc6')).toMatchObject({ showNo: true, nags: [6] })
    expect(moves.find((m) => m.san === 'Bd6')).toMatchObject({ showNo: false })
    expect(t.filter((k) => k.t === 'open')).toHaveLength(2)
    // A set-up start gets a diagram, and the game stops at a move that can't be played.
    const s = games[1].toks
    expect(s[0]).toEqual({ t: 'diagram', fen: '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1', caption: 'Black to move' })
    expect(s.filter((k) => k.t === 'move').map((k: any) => k.san)).toEqual(['Kd7', 'e4', 'Ke6'])
    expect(s[1]).toMatchObject({ t: 'move', no: 1, white: false, showNo: true })
    expect(s.at(-1)).toMatchObject({ t: 'diagram', caption: 'Final position, 1-0' })
    expect(games[2].toks).toEqual([])
    expect(games[3].toks).toEqual([])
  })

  it('writes a web page with pictures of the boards', () => {
    const html = gamesPage(games, 'My <games>')
    expect(html).toContain('<title>My &lt;games&gt;</title>')
    expect(html).toContain('Nakamura, H (2789) – Caruana &lt;F&gt;</span><b>1/2-1/2</b>')
    expect(html).toContain('Cup · 2024.04.05 · Round 1')
    expect(html).toContain('<span class="var d1">(<span class="mv">5.c3</span> <span class="cm">Quiet</span>')
    expect(html).toContain('<span class="mv">6.O-O</span> <span class="mv">d6!</span> <span class="var d2">(')
    expect(html).toContain('7.Re1</span>)</span>)</span>')
    expect(html).toContain('<span class="mv main">Bd6⩲</span> <span class="mv main">7.O-O</span>')
    expect(html).toContain('<figcaption>After 4...Bc5</figcaption>')
    expect(html).toContain('<h2><span>? – ?</span><b>*</b></h2>')
    const svg = diagramSvg('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')
    expect((svg.match(/<rect x=/g) ?? []).length).toBe(32)
    expect(svg.match(/<text/g)).toHaveLength(3)
    expect(svg).toContain('class="w">♟')
    expect(diagramSvg('X7/8/8/8/8/8/8/8 w - - 0 1')).toContain('>?&#xFE0E;')
  })

  it('writes LaTeX that pdfLaTeX can read', () => {
    const tex = gamesTex(games, 'Club_games 100%')
    expect(tex).toContain('\\title{Club\\_games 100\\%}')
    expect(tex).toContain('\\usepackage{chessboard}')
    expect(tex).toContain('\\section*{Nakamura, H (2789) -- Caruana <F> \\hfill \\textonehalf--\\textonehalf}')
    expect(tex).toContain('\\textit{Before the game, 50\\% \\& \\#1}')
    expect(tex).toContain('\\chessboard[setfen={r1bqk2r/pppp1ppp/2n2n2/1Bb1p3/4P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5}]')
    expect(tex).toContain('{\\small (5.c3 \\textit{Quiet} 5...O-O 6.O-O d6! {\\small (6...Re8 7.Re1)})}')
    expect(tex).toContain('\\textbf{Bd6+/=}')
    expect(tex).toContain('\\hfill 1--0}')
    expect(tex).toContain('\\begin{document}')
    expect(texEsc('a\\b{c}$d&e#f^g_h%i~j½ “q” ‘s’ – — … ♔ é')).toBe('a\\textbackslash{}b\\{c\\}\\$d\\&e\\#f\\textasciicircum{}g\\_h\\%i\\textasciitilde{}j\\textonehalf{} "q" \'s\' -- --- ...  é')
  })
})
