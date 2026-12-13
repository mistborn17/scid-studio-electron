import { describe, it, expect, vi } from 'vitest'
import { cg } from './cg-mock'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { App } from '../../src/renderer/src/App'
import { Panel } from '../../src/renderer/src/components/Panel'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'
import * as A from '../../src/renderer/src/actions'
import { runCommand } from '../../src/renderer/src/commands'
import { getState, setState, useStore, focusGame, GameTab } from '../../src/renderer/src/store'
import { studio } from '../../src/renderer/src/api'

const S = studio as any
const SF = { id: 'sf', name: 'Stockfish', path: '/sf' }
const LC = { id: 'lc', name: 'Leela', path: '/lc' }
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

describe('second engine actions', () => {
  it('picks another engine than the main one, or the one chosen', async () => {
    expect(A.secondEngineConfig()).toBeUndefined()
    setState({ settings: { ...(await S.settings.get()), engines: [SF] } })
    expect(A.secondEngineConfig()).toEqual(SF)
    setState({ settings: { ...getState().settings!, engines: [SF, LC] } })
    expect(A.secondEngineConfig()).toEqual(LC)
    setState({ activeEngine: 'lc' })
    expect(A.secondEngineConfig()).toEqual(SF)
    A.setSecondEngine('lc')
    expect(A.secondEngineConfig()).toEqual(LC)
    expect(getState().engine2Update).toBeNull()
  })

  it('starts and stops the second engine, and asks for an engine when there is none', async () => {
    setState({ settings: { ...(await S.settings.get()), engines: [] }, panelOpen: false })
    A.toggleEngine2()
    expect(getState().engine2On).toBe(false)
    expect(getState().sidebar).toBe('engines')
    setState({ settings: { ...getState().settings!, engines: [SF] } })
    runCommand('engine.toggle2')
    expect(getState()).toMatchObject({ engine2On: true, panelOpen: true, panelTab: 'engine' })
    A.toggleEngine2()
    await tick()
    expect(getState().engine2On).toBe(false)
    expect(S.engine.stop).toHaveBeenLastCalledWith(1)
    A.startEngine(); await A.stopEngine()
    expect(S.engine.stop).toHaveBeenLastCalledWith(0)
  })
})

describe('second engine in the app', () => {
  it('follows the board with both engines and routes their updates', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await S.settings.set({ engines: [SF, LC] })
    render(<App />)
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    act(() => { A.newGame(); A.startEngine(); A.startEngine2() })
    expect(screen.getByText('⚡ Engine starting + Second engine starting')).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    expect(S.engine.analyse).toHaveBeenCalledWith(SF, expect.stringContaining('rnbqkbnr'), [], 3)
    expect(S.engine.analyse).toHaveBeenCalledWith(LC, expect.stringContaining('rnbqkbnr'), [], 3, 1)
    act(() => S.emit('engine:update', { fen: 'x', lines: [], engineName: 'SF 17', running: true, which: 0 }))
    act(() => S.emit('engine:update', { fen: 'x', lines: [], engineName: 'Lc0', running: true, which: 1 }))
    expect(screen.getByText('⚡ SF 17 + Lc0')).toBeTruthy()
    expect(getState().engineUpdate?.engineName).toBe('SF 17')
    S.engine.analyse.mockImplementation(async (_c: any, _f: string, _m: string[], _p: number, which?: number) => { if (which === 1) throw new Error('no leela'); return 'x' })
    act(() => A.playSan('e4'))
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    expect(getState()).toMatchObject({ engine2On: false, engine2Error: 'no leela', engineOn: true })
    act(() => { A.startEngine2(); setState({ settings: { ...getState().settings!, engines: [] } }) })
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    act(() => S.emit('engine:stopped', 1))
    expect(getState()).toMatchObject({ engine2On: false, engineOn: true })
    act(() => S.emit('engine:stopped', 0))
    expect(getState().engineOn).toBe(false)
    vi.useRealTimers()
  })
})

describe('second engine panel and board', () => {
  it('shows the second engine\'s lines, whether it agrees, and lets you switch or stop it', async () => {
    await S.settings.set({ engines: [SF, LC] })
    setState({ settings: await S.settings.get() })
    act(() => A.loadPgnText('1. e4 *'))
    render(<Panel />)
    fireEvent.click(screen.getByText('＋ Second engine'))
    expect(screen.getByLabelText('Second engine')).toBeTruthy()
    expect(screen.getAllByText('Thinking…').length).toBe(1)
    const fen = focusGame()!.cursor.fen
    act(() => setState({
      engineOn: true,
      engineUpdate: { fen, engineName: 'SF', running: true, lines: [{ multipv: 1, depth: 20, scoreCp: -20, pv: ['e7e5'] }] },
      engine2Update: { fen, engineName: 'Lc0', running: true, which: 1, lines: [{ multipv: 1, depth: 9, seldepth: 14, nps: 3000, scoreCp: -10, pv: ['e7e5', 'g1f3'] }] }
    }))
    expect(screen.getByText('Same best move')).toBeTruthy()
    expect(screen.getByText('depth 9/14 · 3k n/s')).toBeTruthy()
    fireEvent.click(screen.getAllByText('Nf3')[0])
    expect(focusGame()!.cursor.san).toBe('Nf3')
    act(() => { A.nav('prev'); A.nav('prev') })
    act(() => setState({ engine2Update: { ...getState().engine2Update!, lines: [{ multipv: 1, depth: 9, pv: ['c7c5'] }] } }))
    expect(screen.getByText('Different best move')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Second engine'), { target: { value: 'sf' } })
    expect(getState().secondEngine).toBe('sf')
    act(() => setState({ engine2Error: 'gone' }))
    expect(screen.getByText('gone')).toBeTruthy()
    fireEvent.click(screen.getByText('Hide second engine'))
    expect(getState().engine2On).toBe(false)
    act(() => A.startEngine2())
    fireEvent.click(screen.getByTitle('Stop the second engine'))
    expect(screen.queryByLabelText('Second engine')).toBeNull()
  })

  it('draws the second engine\'s best move in green when it differs', () => {
    act(() => A.loadPgnText('1. e4 *'))
    function Live() { const t = useStore((s) => focusGame(s)) as GameTab; return <GameEditor tab={t} /> }
    render(<Live />)
    const fen = focusGame()!.cursor.fen
    act(() => setState({
      engineOn: true, engine2On: true,
      engineUpdate: { fen, engineName: 'SF', running: true, lines: [{ multipv: 1, depth: 20, pv: ['e7e5'] }] },
      engine2Update: { fen, engineName: 'Lc0', running: true, which: 1, lines: [{ multipv: 1, depth: 9, pv: ['c7c5'] }] }
    }))
    expect(cg.shapes.at(-1)).toContainEqual(expect.objectContaining({ orig: 'c7', dest: 'c5', brush: 'paleGreen' }))
    act(() => setState({ engine2Update: { ...getState().engine2Update!, lines: [{ multipv: 1, depth: 9, pv: ['e7e5'] }] } }))
    expect(cg.shapes.at(-1).some((s: any) => s.brush === 'paleGreen')).toBe(false)
  })
})
