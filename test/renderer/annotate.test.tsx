import { describe, it, expect, vi } from 'vitest'
import './cg-mock'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, focusGame, analysisFen, GameTab } from '../../src/renderer/src/store'
import * as L from '../../src/renderer/src/lib/annotate'
import * as N from '../../src/renderer/src/annotateActions'
import * as A from '../../src/renderer/src/actions'
import { GameModel } from '../../src/renderer/src/lib/game'
import { mainline } from '../../src/renderer/src/lib/review'
import { parseAnnot } from '../../src/renderer/src/lib/annot'
import { AnnotateEditor, AnnotateStrip } from '../../src/renderer/src/components/AnnotateEditor'
import { runCommand } from '../../src/renderer/src/commands'

const S = studio as any
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const base = (slot: number, o: any = {}) => ({ slot, name: `db${slot}`, file: `/db${slot}`, numGames: 10, filterCount: 10, readOnly: false, clipbase: false, ...o })
const engine = () => {
  const engines = [{ id: 'sf', name: 'Stockfish', path: '/sf' } as any]
  S.settings.set({ engines })
  setState((s) => ({ settings: { ...s.settings!, engines } }))
}

// Scholar's mate: Black's 3...Nf6?? allows Qxf7#.
const MATE = '[White "Me"]\n[Black "You"]\n[Result "1-0"]\n\n1. e4 {[%clk 0:05:00]} e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'
// The engine's view of each main-line position, from the side to move.
const EVALS: L.PositionEval[] = [
  { scoreCp: 20, best: 'e2e4', depth: 18 },
  { scoreCp: -20, best: 'e7e5', depth: 18 },
  { scoreCp: 25, best: 'g1f3', depth: 18 },
  { scoreCp: 10, best: 'b8c6', depth: 18 },
  { scoreCp: 30, best: 'f1c4', depth: 18 },
  { scoreCp: 0, best: 'g7g6', pv: ['g7g6', 'h5f3', 'g8f6', 'g1e2', 'f8g7', 'b1c3', 'e8g8', 'd2d3', 'd7d6', 'c1g5', 'h7h6', 'g5h4'], depth: 18 },
  { mate: 1, best: 'h5f7', pv: ['h5f7'], depth: 30 },
  { mate: 0, terminal: true }
]

describe('annotation rules', () => {
  it('judges moves as Lichess does', () => {
    // Winning chances: a small slip is nothing, bigger drops are ?!, ? and ??.
    expect(L.judgeMove({ scoreCp: 30 }, { scoreCp: -10 }).judgement).toBeNull()
    expect(L.judgeMove({ scoreCp: 30 }, { scoreCp: 60 }).judgement).toBe('inaccuracy')
    expect(L.judgeMove({ scoreCp: 30 }, { scoreCp: 110 }).judgement).toBe('mistake')
    expect(L.judgeMove({ scoreCp: 30 }, { scoreCp: 300 }).judgement).toBe('blunder')
    // Walking into a forced mate.
    expect(L.judgeMove({ scoreCp: 0 }, { mate: 3 })).toEqual({ judgement: 'blunder', mateText: 'Checkmate is now unavoidable.' })
    expect(L.judgeMove({ scoreCp: -800 }, { mate: 3 }).judgement).toBe('mistake')
    expect(L.judgeMove({ scoreCp: -1200 }, { mate: 3 }).judgement).toBe('inaccuracy')
    expect(L.judgeMove({ mate: -4 }, { mate: 2 }).judgement).toBeNull()
    // Letting a forced mate go.
    expect(L.judgeMove({ mate: 2 }, { scoreCp: -300 })).toEqual({ judgement: 'blunder', mateText: 'Lost forced checkmate sequence.' })
    expect(L.judgeMove({ mate: 2 }, { scoreCp: -800 }).judgement).toBe('mistake')
    expect(L.judgeMove({ mate: 2 }, { scoreCp: -1200 }).judgement).toBe('inaccuracy')
    // Still mating, only more slowly: no mark.
    expect(L.judgeMove({ mate: 2 }, { mate: -4 }).judgement).toBeNull()
  })

  it('reads scores', () => {
    expect(L.numeric({ mate: 3 })).toBe(9997)
    expect(L.numeric({ mate: -2 })).toBe(-9998)
    expect(L.numeric({})).toBe(0)
    const black = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    expect(L.toWhite({ scoreCp: 30 }, black)).toEqual({ cp: -30 })
    expect(L.toWhite({ mate: 2 }, black)).toEqual({ mate: -2 })
    expect(L.lineScore({ mate: 2, depth: 20 }, black)).toBe('#-2/20')
    expect(L.lineScore({ scoreCp: -45 }, black)).toBe('+0.45')
    expect(L.cpLoss({ scoreCp: 50 }, { scoreCp: 20 })).toBe(70)
    expect(L.cpLoss({ scoreCp: 50 }, { scoreCp: -80 })).toBe(0)
    expect(L.cpLoss({ mate: 1 }, { mate: 5 })).toBe(2000)
  })

  it('ends a line with its result or its score', () => {
    const m = new GameModel('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1')
    const stale = m.playUci(m.root, 'f7f6')!
    expect(L.endText(stale, { scoreCp: 0 }, m.root.fen)).toBe('+0.00')
    const m2 = new GameModel('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
    expect(L.endText(m2.root, { scoreCp: 0 }, m2.root.fen)).toBe('Stalemate')
    const m3 = new GameModel('7k/8/6K1/8/8/8/8/8 w - - 0 1')
    expect(L.endText(m3.root, { scoreCp: 0 }, m3.root.fen)).toBe('Insufficient material')
    const m4 = new GameModel('6Qk/5K2/8/8/8/8/8/8 b - - 0 1')
    expect(L.endText(m4.root, { mate: 0 }, m4.root.fen)).toBe('')
  })

  it('clears a game down to its moves, keeping clock times', () => {
    const m = GameModel.fromPgn('{ old note } 1. e4 { good [%clk 0:05:00] [%eval 0.3] } $1 ( 1. d4 d5 ) e5 2. Nf3 *')
    L.cleanGame(m)
    const [, e4, e5] = mainline(m)
    expect(m.gameComment).toBe('')
    expect(e4.comment).toBe('[%clk 0:05:00]')
    expect(e4.nags).toEqual([])
    expect(m.root.children).toHaveLength(1)
    expect(e5.comment).toBe('')
  })

  it('finds where the opening book ends', () => {
    const m = GameModel.fromPgn('1. e4 c5 2. Nf3 a6 *')
    const nodes = mainline(m)
    expect(L.bookExit(nodes, [null, { eco: 'B00a', name: "King's Pawn" }, { eco: 'B20', name: 'Sicilian' }, null, null])).toEqual({ ply: 2, opening: { eco: 'B20', name: 'Sicilian' } })
    expect(L.bookExit(nodes, [])).toEqual({ ply: 0, opening: null })
  })

  it('annotates a game: scores, marks, a better line and the header', () => {
    const m = GameModel.fromPgn(MATE)
    const s = L.annotateModel(m, EVALS, { side: 'both', engine: 'Stockfish 17, depth 18', opening: { eco: 'C20a', name: "King's Pawn Game" } })
    const nodes = mainline(m)
    const nf6 = nodes[6]
    expect(nf6.san).toBe('Nf6')
    expect(nf6.nags).toEqual([4])
    expect(parseAnnot(nf6.comment).text).toBe('Checkmate is now unavoidable. g6 was best.')
    expect(parseAnnot(nf6.comment).eval).toEqual({ mate: 1 })
    expect(parseAnnot(nodes[1].comment)).toMatchObject({ eval: { cp: 20 }, others: ['[%clk 0:05:00]'] })
    expect(parseAnnot(nodes[7].comment).eval).toBeUndefined() // the final mate gets no score
    // The better line, cut to ten plies and ending in its score and depth.
    const alt = nodes[5].children[1]
    expect(alt.san).toBe('g6')
    let end = alt, plies = 1
    while (end.children.length) { end = end.children[0]; plies++ }
    expect(plies).toBe(10)
    expect(end.comment).toBe('+0.00/18')
    expect(m.headers.get('WhiteACPL')).toBe('9')
    expect(m.headers.get('BlackACPL')).toBe('333')
    expect(m.headers.get('ECO')).toBe('C20')
    expect(m.headers.get('Opening')).toBe("King's Pawn Game")
    expect(m.headers.get('Annotator')).toBe('Stockfish 17, depth 18')
    expect(s.notes).toEqual([{ ply: 6, moveNo: '3...', san: 'Nf6', white: false, judgement: 'blunder', comment: 'Checkmate is now unavoidable. g6 was best.' }])
    expect(s.black).toMatchObject({ moves: 3, blunder: 1, mistake: 0 })
    expect(s.white).toMatchObject({ moves: 4, blunder: 0 })
  })

  it('annotates one side, skips book moves and keeps your own words', () => {
    const m = GameModel.fromPgn(MATE.replace('Nf6', 'Nf6 { tempting }'))
    m.headers.set('Opening', 'Kept')
    const s = L.annotateModel(m, EVALS, { side: 'black', engine: '', bookPly: 2, opening: { eco: 'C20', name: '' } })
    expect(s.white).toBeNull()
    expect(s.black!.moves).toBe(2)
    const nf6 = mainline(m)[6]
    expect(parseAnnot(nf6.comment).text).toBe('Checkmate is now unavoidable. g6 was best. tempting')
    expect(m.headers.has('WhiteACPL')).toBe(false)
    expect(m.headers.get('Opening')).toBe('Kept')
    expect(m.headers.has('Annotator')).toBe(false)
    const w = L.annotateModel(GameModel.fromPgn(MATE), EVALS, { side: 'white', engine: 'x' })
    expect(w.black).toBeNull()
    expect(w.notes).toEqual([])
  })

  it('adds the whole line when it ends the game, and no line when there is none', () => {
    const m = GameModel.fromPgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 a6 *')
    const ev: L.PositionEval[] = [{ scoreCp: 20, best: 'e2e4' }, { scoreCp: -20, best: 'e7e5' }, { scoreCp: 20, best: 'g1f3' },
      { scoreCp: -20, best: 'b8c6' }, { scoreCp: 20, best: 'd1h5' }, { scoreCp: 0, best: 'g7g6', pv: ['g7g6', 'x9x9'] }, { mate: 1, best: 'h5f7', pv: ['h5f7'] }]
    L.annotateModel(m, ev, { side: 'both', engine: '' })
    expect(mainline(m)[5].children.map((c) => c.san)).toEqual(['a6', 'g6'])
    const m2 = GameModel.fromPgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 a6 *')
    L.annotateModel(m2, ev.map((e, i) => (i === 5 ? { scoreCp: 0 } : e)), { side: 'both', engine: '' })
    expect(mainline(m2)[5].children).toHaveLength(1)
    expect(mainline(m2)[6].nags).toEqual([4])
    expect(parseAnnot(mainline(m2)[6].comment).text).toBe('Checkmate is now unavoidable.')
    // A line that runs into a checkmate is kept whole.
    const m3 = GameModel.fromPgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 a6 *')
    L.annotateModel(m3, ev.map((e, i) => (i === 4 ? { scoreCp: 300, best: 'a2a3', pv: ['a2a3', 'a7a6', 'd1h5', 'g8f6', 'h5f7'] } : i === 5 ? { scoreCp: 900 } : e)), { side: 'white', engine: '', pvPlies: 2 })
    let n = mainline(m3)[4].children[1], line = [n.san]
    while (n.children.length) { n = n.children[0]; line.push(n.san) }
    expect(line).toEqual(['a3', 'a6', 'Qh5', 'Nf6', 'Qxf7#'])
    expect(n.comment).toBe('')
  })
})

describe('annotating in the app', () => {
  const evaluate = () => S.review.evaluate.mockImplementation(async (_c: any, fen: string) => {
    const i = mainline(GameModel.fromPgn(MATE)).findIndex((n) => n.fen === fen)
    return EVALS[i] ?? { scoreCp: 0, best: '', depth: 1 }
  })

  it('needs a game and an engine', async () => {
    await N.annotateGame()
    expect(getState().toast?.text).toBe('Open a game to annotate.')
    A.openPgnAt(MATE)
    await N.annotateGame()
    expect(getState().toast?.text).toMatch(/Add an engine/)
  })

  it('annotates the open game in place, without saving', async () => {
    engine(); evaluate()
    S.scid.eco.mockImplementation(async (fens: string[]) => fens.map((_f, i) => (i === 3 ? { eco: 'C20a', name: "King's Pawn" } : null)))
    A.openPgnAt(MATE, 2)
    const t = focusGame()!
    await N.annotateGame(t.id)
    const now = focusGame() as GameTab
    expect(now.dirty).toBe(true)
    expect(now.cursor.ply).toBe(2)
    expect(now.model.headers.get('Annotator')).toBe('Stockfish, depth 15')
    expect(now.model.headers.get('ECO')).toBe('C20')
    expect(mainline(now.model)[6].nags).toEqual([4])
    expect(S.review.evaluate).toHaveBeenCalledWith(expect.anything(), expect.any(String), 0, 15, 0, 1)
    expect(getState().toast?.text).toMatch(/^Annotated\. White 0 ACPL, 0\?\? 0\? 0\?! · Black 500 ACPL, 1\?\? 0\? 0\?!$/)
    expect(getState().annotate.running).toBe(false)
  })

  it('annotates your side and refuses variants and empty games', async () => {
    engine(); evaluate()
    setState((s) => ({ settings: { ...s.settings!, lichessSync: { enabled: true, username: 'You', base: '', since: 0 }, annotate: { depth: 12, side: 'auto', clean: false, skipBook: false } } }))
    expect(N.sideFor(GameModel.fromPgn(MATE), 'auto')).toBe('black')
    expect(N.sideFor(GameModel.fromPgn('[White "A"]\n\n1. e4 *'), 'auto')).toBe('both')
    expect(N.sideFor(GameModel.fromPgn(MATE), 'white')).toBe('white')
    A.openPgnAt('[Variant "Atomic"]\n\n1. e4 *')
    await N.annotateGame()
    expect(getState().toast?.text).toBe("Annotation failed: Atomic games can't be annotated, only standard chess.")
    expect(getState().annotate.error).toMatch(/Atomic/)
    A.openPgnAt('[White "A"]\n\n*')
    await N.annotateGame()
    expect(getState().toast?.text).toMatch(/no moves to annotate/)
  })

  it('opens the annotated copy on its own when the game changed meanwhile, and can be stopped', async () => {
    engine()
    let release!: () => void
    S.review.evaluate.mockImplementation(() => new Promise((r) => { release = () => r({ scoreCp: 10, best: 'a2a3', depth: 9 }) }))
    A.openPgnAt('1. e4 e5 *')
    const t = focusGame()!
    const job = N.annotateGame(t.id)
    await tick()
    render(<AnnotateStrip tabId={t.id} />)
    expect(screen.getByText(/Annotating: position 1 of 3/)).toBeTruthy()
    await N.annotateGame()
    expect(getState().toast?.text).toBe('An annotation is already running.')
    A.setHeader('Event', 'Changed')
    for (let i = 0; i < 3; i++) { release(); await tick() }
    await job
    const tabs = getState().tabs.filter((x) => x.kind === 'game') as GameTab[]
    expect(tabs).toHaveLength(2)
    expect(tabs[1].model.headers.get('Annotator')).toBe('Stockfish, depth 15')

    A.activate(t.id)
    const again = N.annotateGame(t.id)
    await tick()
    fireEvent.click(screen.getByText('Stop'))
    release(); await again
    expect(S.review.stop).toHaveBeenCalled()
    expect(getState().annotate.running).toBe(false)
    expect((getState().tabs.filter((x) => x.kind === 'game'))).toHaveLength(2)
  })

  it('annotates your last Lichess games into a database', async () => {
    engine(); evaluate()
    setState({ bases: [base(1, { clipbase: true }), base(2, { readOnly: true }), base(3)] })
    S.scid.bases.mockResolvedValue(getState().bases)
    S.lichess.games.mockResolvedValue([MATE, '[Variant "Chess960"]\n\n1. e4 *'])
    N.openAnnotate()
    render(<AnnotateEditor />)
    fireEvent.change(screen.getByLabelText('Games'), { target: { value: 'lichess' } })
    expect((screen.getByText('Annotate 5 games') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Player'), { target: { value: 'Me' } })
    fireEvent.change(screen.getByLabelText('Number of games'), { target: { value: '2' } })
    expect((screen.getByLabelText('Save into') as HTMLSelectElement).value).toBe('3')
    fireEvent.change(screen.getByLabelText('Depth'), { target: { value: '20' } })
    await tick()
    fireEvent.click(screen.getByText('Annotate 2 games'))
    await tick(); await tick()
    expect(S.lichess.games).toHaveBeenCalledWith('Me', 2)
    expect(S.scid.save).toHaveBeenCalledWith(3, 0, expect.stringContaining('[Annotator "Stockfish, depth 20"]'))
    expect(screen.getByText('Me – You')).toBeTruthy()
    expect(screen.getByText(/Chess960 games can't be annotated/)).toBeTruthy()
    expect(getState().toast?.text).toBe('Annotated 1 game into db3')
    fireEvent.click(screen.getByText('Me – You'))
    expect(S.scid.game).toHaveBeenCalledWith(3, 7)
    fireEvent.click(screen.getByText(/Chess960 games/).closest('tr')!)
    expect(getState().tabs.filter((t) => t.kind === 'game').length).toBeGreaterThan(0)
  })

  it('checks the form before starting a batch', async () => {
    await N.annotateGames.call(null)
    setState((s) => ({ annotate: { ...s.annotate, source: 'lichess' } }))
    await N.annotateGames()
    expect(getState().annotate.error).toMatch(/Add an engine/)
    engine()
    await N.annotateGames()
    expect(getState().annotate.error).toMatch(/Type the Lichess player/)
    N.setAnnotateForm({ player: 'Me' })
    await N.annotateGames()
    expect(getState().annotate.error).toMatch(/Open or create a database/)
    setState({ bases: [base(3)] })
    S.lichess.games.mockResolvedValue([])
    await N.annotateGames()
    expect(getState().annotate.error).toBe('Lichess has no games for Me.')
    N.setAnnotateForm({ source: 3, player: '' })
    S.scid.filterText.mockResolvedValue(0)
    await N.annotateGames()
    expect(getState().annotate.error).toBe('No games matched in that database.')
  })

  it('annotates games from a database and can be stopped', async () => {
    engine()
    setState({ bases: [base(3)] })
    S.scid.filterText.mockResolvedValue(2)
    S.scid.list.mockResolvedValue({ filterCount: 2, text: '1\tx\n2\ty\n' })
    S.scid.game.mockResolvedValue({ number: 1, pgn: MATE })
    N.setAnnotateForm({ source: 3, count: 2, target: 3 })
    let release!: () => void
    S.review.evaluate.mockImplementation(() => new Promise((r) => { release = () => r({ scoreCp: 0, best: '' }) }))
    const go = N.annotateGames()
    await tick()
    expect(getState().annotate.progress).toMatchObject({ game: 1, games: 2 })
    expect(S.scid.list).toHaveBeenCalledWith(3, '', 1, 2)
    N.stopAnnotate()
    release()
    await go
    expect(getState().annotate.running).toBe(false)
    expect(S.scid.save).not.toHaveBeenCalled()
  })

  it('opens from the menu and commands, and the editor shows the open game', async () => {
    A.openPgnAt(MATE)
    runCommand('annotate.open')
    expect(getState().activeId).toBe('annotate')
    render(<AnnotateEditor />)
    expect(screen.getByText(/The open game: Me – You/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/Remove existing comments/))
    await tick()
    expect(getState().settings?.annotate?.clean).toBe(false)
    fireEvent.click(screen.getByLabelText(/still in the opening book/))
    fireEvent.change(screen.getByLabelText('Annotate'), { target: { value: 'white' } })
    await tick()
    expect(N.annotateSettings()).toMatchObject({ clean: false, skipBook: false, side: 'white' })
    fireEvent.click(screen.getByText('Annotate the game'))
    await tick()
    expect(getState().toast?.text).toMatch(/Add an engine/)
    runCommand('annotate.game')
    expect(N.summaryText({ white: null, black: null, notes: [] })).toBe('')
  })

  it('starts on Lichess when no game is open', () => {
    setState((s) => ({ settings: { ...s.settings!, lichessSync: { enabled: true, username: 'Kishen', base: '', since: 0 } } }))
    N.openAnnotate()
    expect(getState().annotate).toMatchObject({ source: 'lichess', player: 'Kishen' })
  })
})

describe('engine analysis follows the board on screen', () => {
  it('uses the puzzle, guess and repertoire boards', () => {
    expect(analysisFen()).toBeNull()
    A.openPgnAt('1. e4 *', 1)
    expect(analysisFen()).toEqual({ fen: focusGame()!.cursor.fen, game: true })
    setState((s) => ({ puzzle: { ...s.puzzle, fen: 'P' }, guess: { ...s.guess, node: { fen: 'G' } as any }, rep: { ...s.rep, fen: 'R' } }))
    A.singleTab('puzzle')
    expect(analysisFen()).toEqual({ fen: 'P', game: false })
    A.singleTab('guess')
    expect(analysisFen()).toEqual({ fen: 'G', game: false })
    A.singleTab('repertoire')
    expect(analysisFen()).toEqual({ fen: 'R', game: false })
    setState((s) => ({ rep: { ...s.rep, fen: '' } }))
    expect(analysisFen()?.game).toBe(true)
  })
})

vi.setConfig({ testTimeout: 10000 })

describe('batch analysis', () => {
  it('runs jobs side by side and keeps their order', async () => {
    const { runPool, backwards } = await import('../../src/renderer/src/lib/batch')
    const seen: number[] = []
    const out = await runPool(5, 2, async (i, w) => { seen.push(w); await new Promise((r) => setTimeout(r, (5 - i) * 2)); return i * 10 })
    expect(out).toEqual([0, 10, 20, 30, 40])
    expect(new Set(seen)).toEqual(new Set([0, 1]))
    await expect(runPool(3, 3, async (i) => { if (i === 1) throw new Error('boom'); return i })).rejects.toThrow('boom')
    expect(await runPool(0, 4, async () => 1)).toEqual([])
    expect(backwards(3)).toEqual([2, 1, 0])
  })

  it('prefers a native Stockfish over the built-in one for long work', () => {
    const builtin = { id: 'builtin', name: 'Stockfish 19 lite (built-in)', path: 'builtin:stockfish-lite' }
    const native = { id: 'auto-0', name: 'Stockfish', path: '/opt/homebrew/bin/stockfish' }
    const other = { id: 'lc0', name: 'Lc0', path: '/usr/local/bin/lc0' }
    setState((s) => ({ settings: { ...s.settings!, engines: [builtin, other, native] as any }, activeEngine: 'builtin' }))
    expect(A.batchEngine()?.id).toBe('auto-0')
    setState({ activeEngine: 'lc0' })
    expect(A.batchEngine()?.id).toBe('lc0')
    setState((s) => ({ settings: { ...s.settings!, engines: [builtin] as any }, activeEngine: 'builtin' }))
    expect(A.batchEngine()?.id).toBe('builtin')
    setState((s) => ({ settings: { ...s.settings!, engines: [] } }))
    expect(A.batchEngine()).toBeUndefined()
  })

  it('analyses each game from its last move back, two games at a time, saving in order', async () => {
    engine()
    S.review.workers.mockResolvedValue(2)
    setState({ bases: [base(3)] })
    const games = [MATE, MATE.replace('"Me"', '"Other"')]
    S.lichess.games.mockResolvedValue(games)
    const fens: string[] = []
    const workers = new Set<number>()
    S.review.evaluate.mockImplementation(async (_c: any, fen: string, _ms: number, _d: number, worker: number) => {
      fens.push(fen); workers.add(worker)
      await new Promise((r) => setTimeout(r, worker ? 1 : 5))
      return { scoreCp: 0, best: '', depth: 15 }
    })
    let saved = 0
    S.scid.save.mockImplementation(async () => ({ number: ++saved, numGames: saved, warnings: '' }))
    N.setAnnotateForm({ source: 'lichess', player: 'Me', count: 2, target: 3 })
    await N.annotateGames()
    const last = mainline(GameModel.fromPgn(MATE)).at(-2)!.fen // the last position that needs a search
    expect(fens[0]).toBe(last)
    expect(workers).toEqual(new Set([0, 1]))
    expect(S.scid.save.mock.calls.map((c: any[]) => c[2].includes('[White "Other"]'))).toEqual([false, true])
    expect(getState().annotate.results.map((r) => r.number)).toEqual([1, 2])
    S.review.workers.mockRejectedValue(new Error('old app'))
    expect(await A.batchWorkers()).toBe(1)
  })
})
