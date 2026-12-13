import { describe, it, expect, vi } from 'vitest'
import { cg } from './cg-mock'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'
import { EvalGraph, graphPoints } from '../../src/renderer/src/components/EvalGraph'
import * as A from '../../src/renderer/src/actions'
import { getState, setState, focusGame, useStore, GameTab } from '../../src/renderer/src/store'
import { GameModel } from '../../src/renderer/src/lib/game'
import {
  parseAnnot, makeComment, visibleText, withText, withShapes, withEval, winChance, evalText, evalTag, nodeEval
} from '../../src/renderer/src/lib/annot'
import { studio } from '../../src/renderer/src/api'

const S = studio as any
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })

function LiveEditor() {
  const tab = useStore((s) => focusGame(s)) as GameTab | undefined
  return tab ? <GameEditor tab={tab} /> : null
}

async function withEngine() {
  await S.settings.set({ engines: [{ id: 'e', name: 'E', path: '/e' }] })
  setState({ settings: await S.settings.get() })
}

describe('PGN annotations', () => {
  it('reads arrows, squares and scores, and keeps other tags', () => {
    const a = parseAnnot('Strong move [%cal Ge2e4,Rd7d5,Xa1a2,Ba1] [%csl Yd4,Bh1h2] [%eval -0.35] [%clk 0:01:00] [%eval what]')
    expect(a.text).toBe('Strong move')
    expect(a.shapes).toEqual([
      { orig: 'e2', dest: 'e4', brush: 'green' },
      { orig: 'd7', dest: 'd5', brush: 'red' },
      { orig: 'd4', brush: 'yellow' }
    ])
    expect(a.eval).toEqual({ cp: -35 })
    expect(a.others).toEqual(['[%clk 0:01:00]', '[%eval what]'])
    expect(parseAnnot('[%eval #-3,24]').eval).toEqual({ mate: -3 })
    expect(parseAnnot('').text).toBe('')
  })

  it('writes them back in the order Lichess uses', () => {
    const c = makeComment({ text: 'Hi', others: ['[%clk 0:00:09]'], eval: { cp: 30 }, shapes: [{ orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'd4', brush: 'red' }, { orig: 'a1', brush: 'paleBlue' }] })
    expect(c).toBe('Hi [%clk 0:00:09] [%eval 0.30] [%csl Rd4] [%cal Ge2e4]')
    expect(evalTag({ mate: -2 })).toBe('[%eval #-2]')
    expect(evalTag({})).toBe('[%eval 0.00]')
  })

  it('changes one part of a comment and leaves the rest', () => {
    const c = 'Old words [%cal Ge2e4] [%clk 0:01:00]'
    expect(withText(c, '  New   words ')).toBe('New words [%clk 0:01:00] [%cal Ge2e4]')
    expect(withShapes(c, [])).toBe('Old words [%clk 0:01:00]')
    expect(withShapes('', [{ orig: 'a1', dest: 'h8', brush: 'blue', modifiers: { lineWidth: 3 } } as any])).toBe('[%cal Ba1h8]')
    expect(withEval('', { mate: 2 })).toBe('[%eval #2]')
    expect(visibleText(c)).toBe('Old words')
    expect(visibleText('')).toBe('')
  })

  it('turns scores into winning chances and short text', () => {
    expect(winChance({ cp: 0 })).toBe(0)
    expect(winChance({ cp: 5000 })).toBeCloseTo(winChance({ cp: 1000 }))
    expect(winChance({ cp: 300 })).toBeGreaterThan(0.4)
    expect(winChance({ mate: 3 })).toBe(1)
    expect(winChance({ mate: -1 })).toBe(-1)
    expect(winChance({ mate: 0 })).toBe(0)
    expect(winChance({})).toBe(0)
    expect(evalText({ cp: 150 })).toBe('+1.5')
    expect(evalText({ cp: -40 })).toBe('-0.4')
    expect(evalText({})).toBe('0.0')
    expect(evalText({ mate: -4 })).toBe('#-4')
    const m = GameModel.fromPgn('1. e4 { [%eval 0.2] } e5 { nothing }')
    expect(nodeEval(m.root.children[0])).toEqual({ cp: 20 })
    expect(nodeEval(m.root.children[0].children[0])).toBeUndefined()
    expect(nodeEval(m.root)).toBeUndefined()
  })
})

describe('Saved arrows in the game editor', () => {
  it('shows the arrows of each move, hides the tags and saves what you draw', async () => {
    A.openModel(GameModel.fromPgn('{ Start [%csl Ge4] } 1. e4 { Centre [%cal Gd2d4] [%clk 0:05:00] } e5 *'))
    const t = focusGame()!
    A.setCursor(t.model.root.children[0])
    render(<LiveEditor />)
    expect(cg.drawn.at(-1)).toEqual([{ orig: 'd2', dest: 'd4', brush: 'green' }])
    expect([...document.querySelectorAll('.cmt')].map((e) => e.textContent)).toEqual(['Start', 'Centre'])
    expect(document.body.textContent).not.toContain('%cal')
    expect((screen.getByPlaceholderText('Comment after e4') as HTMLTextAreaElement).value).toBe('Centre')

    // Drawing calls chessground's onChange, which saves into the comment.
    const onChange = cg.configs.at(-1).drawable.onChange
    act(() => onChange([{ orig: 'd2', dest: 'd4', brush: 'green' }, { orig: 'f7', brush: 'red' }]))
    let node = focusGame()!.cursor
    expect(node.comment).toBe('Centre [%clk 0:05:00] [%csl Rf7] [%cal Gd2d4]')
    expect(focusGame()!.dirty).toBe(true)
    const rev = focusGame()!.rev
    act(() => onChange([{ orig: 'd2', dest: 'd4', brush: 'green' }, { orig: 'f7', brush: 'red' }]))
    expect(focusGame()!.rev).toBe(rev)

    // Editing the words keeps the arrows.
    const box = screen.getByPlaceholderText('Comment after e4')
    fireEvent.change(box, { target: { value: 'The centre' } })
    fireEvent.blur(box)
    node = focusGame()!.cursor
    expect(node.comment).toBe('The centre [%clk 0:05:00] [%csl Rf7] [%cal Gd2d4]')

    // At the start, arrows go in the game comment.
    act(() => A.setCursor(focusGame()!.model.root))
    expect(cg.drawn.at(-1)).toEqual([{ orig: 'e4', brush: 'green' }])
    act(() => onChange([]))
    expect(focusGame()!.model.gameComment).toBe('Start')
    expect(focusGame()!.model.toPgn()).toContain('[%cal Gd2d4]')
  })

  it('ignores drawing with no game open', () => {
    A.setShapes([{ orig: 'e4', brush: 'green' }])
    A.setShapes([{ orig: 'e4', brush: 'green' }], 'nope')
    expect(getState().tabs.filter((t) => t.kind === 'game')).toHaveLength(0)
  })
})

describe('Eval graph', () => {
  const PGN = '1. e4 { [%eval 0.3] } e5 { [%eval 0.25] } 2. Qh5 { [%eval -0.5] } Nc6 3. Bc4 { [%eval #4] } Nf6 $4 4. Qxf7# 1-0'

  it('plots the scores in the game and jumps to a move on click', async () => {
    A.openModel(GameModel.fromPgn(PGN))
    render(<LiveEditor />)
    const svg = screen.getByRole('img', { name: 'Evaluation graph' })
    expect(svg.querySelectorAll('.eg-dot.blunder')).toHaveLength(0)
    expect(svg.querySelector('polyline')).toBeTruthy()
    expect(screen.getByText('Evaluate 2 more moves')).toBeTruthy()
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 100, top: 0, height: 60, right: 100, bottom: 60, x: 0, y: 0, toJSON() {} } as DOMRect)
    fireEvent.mouseMove(svg, { clientX: 100 })
    expect(screen.getByText('#0')).toBeTruthy()
    expect(svg.querySelector('.eg-hover')).toBeTruthy()
    fireEvent.mouseLeave(svg)
    fireEvent.click(svg, { clientX: 0 })
    expect(focusGame()!.cursor.san).toBe('e4')
    expect(svg.querySelector('.eg-cursor')).toBeTruthy()
    expect(screen.getByText('+0.3')).toBeTruthy()
    fireEvent.click(svg, { clientX: 50 })
    expect(focusGame()!.cursor.ply).toBe(4)
  })

  it('does nothing when the graph has no size yet', () => {
    A.openModel(GameModel.fromPgn(PGN))
    render(<LiveEditor />)
    const svg = screen.getByRole('img', { name: 'Evaluation graph' })
    fireEvent.click(svg, { clientX: 10 })
    expect(focusGame()!.cursor).toBe(focusGame()!.model.root)
  })

  it('marks blunders and counts stalemates and mates without the engine', () => {
    const m = GameModel.fromPgn('1. e4 { [%eval 0.3] } e5 { [%eval 0.3] } $4 2. Ke2 $2')
    expect(graphPoints(m).map((p) => p.v != null)).toEqual([true, true, false])
    const mate = graphPoints(GameModel.fromPgn('1. f3 e5 2. g4 Qh4#'))
    expect(mate.at(-1)).toMatchObject({ v: -1, ev: { mate: 0 } })
    const st = graphPoints(GameModel.fromPgn('[SetUp "1"]\n[FEN "k7/8/8/2Q5/8/8/8/7K w - - 0 1"]\n\n1. Qc7 *'))
    expect(st[0]).toMatchObject({ v: 0, ev: { cp: 0 } })
    A.openModel(GameModel.fromPgn('1. e4 { [%eval 0.3] } e5 { [%eval 0.3] } $4 2. Ke2 { [%eval -0.2] } $2 Nc6 { [%eval -0.2] } $6'))
    render(<LiveEditor />)
    expect(document.querySelectorAll('.eg-dot')).toHaveLength(3)
  })

  it('hides itself for a game with one move or none', () => {
    A.openModel(GameModel.fromPgn('1. e4 *'))
    render(<LiveEditor />)
    expect(document.querySelector('.eval-graph')).toBeNull()
  })

  it('evaluates the moves with the engine and saves the scores in the game', async () => {
    await withEngine()
    let n = 0
    S.review.evaluate = vi.fn(async (_c: any, fen: string) => (++n === 2 ? { mate: 3, best: '', depth: 9 } : { scoreCp: fen.includes(' w ') ? 40 : 30, best: '', depth: 9 }))
    A.openModel(GameModel.fromPgn('1. e4 e5 2. Nf3 { Hi } *'))
    render(<LiveEditor />)
    expect(document.querySelector('.eval-graph svg')).toBeNull()
    fireEvent.click(screen.getByText('Evaluate the game'))
    await waitFor(() => expect(getState().gameEval).toBeNull())
    const m = focusGame()!.model
    const [a, b, c] = [m.root.children[0], m.root.children[0].children[0], m.root.children[0].children[0].children[0]]
    expect(a.comment).toBe('[%eval -0.30]')
    expect(b.comment).toBe('[%eval #3]')
    expect(c.comment).toBe('Hi [%eval -0.30]')
    expect(focusGame()!.dirty).toBe(true)
    expect(screen.getByRole('img', { name: 'Evaluation graph' })).toBeTruthy()
    expect(screen.queryByText(/Evaluate/)).toBeNull()
    // Nothing left to score.
    await act(() => A.evaluateGame())
    expect(S.review.evaluate).toHaveBeenCalledTimes(3)
  })

  it('shows progress and can be stopped', async () => {
    await withEngine()
    let release!: () => void
    S.review.evaluate = vi.fn(() => new Promise((r) => { release = () => r({ scoreCp: 10, best: '', depth: 1 }) }))
    A.openModel(GameModel.fromPgn('1. e4 e5 2. Nf3 *'))
    render(<LiveEditor />)
    fireEvent.click(screen.getByText('Evaluate the game'))
    await tick()
    expect(screen.getByText('Evaluating 0/3')).toBeTruthy()
    fireEvent.click(screen.getByText('Stop'))
    expect(S.review.stop).toHaveBeenCalled()
    release()
    await tick()
    expect(getState().gameEval).toBeNull()
    expect(focusGame()!.model.root.children[0].comment).toBe('')
  })

  it('stops when the game is closed and says when there is no engine or it fails', async () => {
    A.openModel(GameModel.fromPgn('1. e4 e5 *'))
    render(<LiveEditor />)
    fireEvent.click(screen.getByText('Evaluate the game'))
    expect(screen.getByText(/Add an engine first/)).toBeTruthy()

    await withEngine()
    S.review.evaluate = vi.fn(async () => { throw new Error('Engine crashed') })
    await act(() => A.evaluateGame())
    expect(screen.getByText('Engine crashed')).toBeTruthy()

    let release!: () => void
    S.review.evaluate = vi.fn(() => new Promise((r) => { release = () => r({ scoreCp: 10, best: '', depth: 1 }) }))
    const p = A.evaluateGame()
    const id = focusGame()!.id
    act(() => setState({ tabs: getState().tabs.filter((t) => t.id !== id) }))
    release()
    await act(() => p)
    expect(getState().gameEval).toBeNull()
  })

  it('does nothing with no game open', async () => {
    await A.evaluateGame()
    expect(getState().gameEval).toBeNull()
    render(<EvalGraph model={new GameModel()} rev={0} cursorId={0} tabId="x" />)
    expect(document.querySelector('.eval-graph')).toBeNull()
  })
})
