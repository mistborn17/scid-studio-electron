import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import './cg-mock'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { moveSound, playSound, resetSound, SOUND_KINDS } from '../../src/renderer/src/lib/sound'
import { startSounds, setSound, toggleSound, soundSettings } from '../../src/renderer/src/sounds'
import * as A from '../../src/renderer/src/actions'
import { getState, setState } from '../../src/renderer/src/store'
import { runCommand } from '../../src/renderer/src/commands'
import { AppearanceEditor } from '../../src/renderer/src/components/AppearanceEditor'
import { GameModel } from '../../src/renderer/src/lib/game'
import { studio } from '../../src/renderer/src/api'

const S = studio as any
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** Counts the sounds made: each knock is one buffer source, each bell one oscillator. */
const made = { knocks: 0, bells: 0, resumed: 0 }
class FakeAudio {
  sampleRate = 8000
  currentTime = 1
  state = 'suspended'
  destination = {}
  resume() { made.resumed++; this.state = 'running'; return Promise.resolve() }
  createBuffer(_c: number, n: number) { const d = new Float32Array(n); return { getChannelData: () => d } }
  private node(extra: object = {}) {
    const n: any = { connect: (x: any) => x, start() {}, stop() {}, frequency: { value: 0 }, Q: { value: 0 }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, ...extra }
    return n
  }
  createBufferSource() { made.knocks++; return this.node() }
  createBiquadFilter() { return this.node() }
  createGain() { return this.node() }
  createOscillator() { made.bells++; return this.node() }
}

let clock = 1_000_000
const later = () => (clock += 100)

beforeEach(() => {
  made.knocks = 0; made.bells = 0; made.resumed = 0
  resetSound()
  ;(window as any).AudioContext = FakeAudio
})
afterEach(() => { delete (window as any).AudioContext })

describe('move sounds', () => {
  it('tells moves, captures, castling, check and mate apart', () => {
    expect(moveSound(START, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'e2e4')).toBe('move')
    expect(moveSound('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', '4k3/8/8/3P4/8/8/8/4K3 b - - 0 1', 'e4d5')).toBe('capture')
    expect(moveSound('4k3/8/8/8/8/8/8/4K2R w K - 0 1', '4k3/8/8/8/8/8/8/5RK1 b - - 1 1', 'e1g1')).toBe('castle')
    // Chess960: the king moves onto its own rook.
    expect(moveSound('4k3/8/8/8/8/8/8/1R2K3 w Q - 0 1', '4k3/8/8/8/8/8/8/2KR4 b - - 1 1', 'e1b1')).toBe('castle')
    expect(moveSound('4k3/8/8/8/8/8/8/4K3 w - - 0 1', '4k3/8/8/8/8/8/4K3/8 b - - 1 1', 'e1e2')).toBe('move')
    expect(moveSound('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', '4k3/8/8/8/8/8/8/R4K2 b - - 1 1', 'e1f1')).toBe('move')
    expect(moveSound('4k3/8/8/8/8/8/8/4K2R w K - 0 1', '4k2R/8/8/8/8/8/8/4K3 b - - 1 1', 'h1h8')).toBe('check')
    expect(moveSound('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1', 'a1a8')).toBe('mate')
    expect(moveSound('8/8/8/8/8/8/8/8 w - - 0 1', 'not a fen', 'e2e4')).toBe('move')
    expect(moveSound(START, START)).toBe('move')
  })

  it('plays each sound, and skips sounds too close together', () => {
    const counts = SOUND_KINDS.map((k) => { const before = { ...made }; expect(playSound(k, 0.6, later())).toBe(true); return [made.knocks - before.knocks, made.bells - before.bells] })
    expect(counts).toEqual([[1, 0], [2, 0], [2, 0], [1, 1], [1, 2]])
    expect(made.resumed).toBe(1)
    expect(playSound('move', 0.6, clock + 10)).toBe(false)
    expect(playSound('move', 0, later())).toBe(false)
    expect(playSound('move', 5, later())).toBe(true)
    resetSound()
    delete (window as any).AudioContext
    expect(playSound('move', 0.6, later())).toBe(false)
  })

  it('sounds each step forward on the board in front, and stays quiet otherwise', async () => {
    setState({ settings: await S.settings.get() })
    const stop = startSounds()
    A.newGame()
    await new Promise((r) => setTimeout(r, 50))
    A.boardMove('e2', 'e4')
    expect(made.knocks).toBe(1)
    await new Promise((r) => setTimeout(r, 50))
    A.boardMove('d7', 'd5')
    await new Promise((r) => setTimeout(r, 50))
    A.boardMove('e4', 'd5')
    expect(made.knocks).toBe(4)
    // Going back is quiet.
    A.setCursor(getState().tabs.find((t) => t.id === getState().activeId && t.kind === 'game')!.cursor.parent!)
    expect(made.knocks).toBe(4)
    // Off: no sound.
    await act(async () => { await setSound({ on: false }) })
    await new Promise((r) => setTimeout(r, 50))
    A.boardMove('e4', 'd5')
    expect(made.knocks).toBe(4)
    await act(async () => { await setSound({ on: true, volume: 0.4 }) })
    expect(soundSettings()).toEqual({ on: true, volume: 0.4 })

    // Play, Guess the Move, puzzles and engine tournaments.
    const model = new GameModel()
    const e4 = model.playUci(model.root, 'e2e4')!
    for (const kind of ['play', 'guess'] as const) {
      setState({ tabs: [...getState().tabs, { kind, id: kind, preview: false }], activeId: kind, [kind]: { ...getState()[kind], node: model.root } } as any)
      await new Promise((r) => setTimeout(r, 50))
      const n = made.knocks
      setState({ [kind]: { ...getState()[kind], node: e4 } } as any)
      expect(made.knocks).toBe(n + 1)
    }
    setState({ tabs: [...getState().tabs, { kind: 'puzzle', id: 'pz', preview: false }], activeId: 'pz', puzzle: { ...getState().puzzle, fen: START, lastMove: undefined } })
    await new Promise((r) => setTimeout(r, 50))
    let n = made.knocks
    setState({ puzzle: { ...getState().puzzle, fen: e4.fen, lastMove: 'e2e4' } })
    expect(made.knocks).toBe(n + 1)
    setState({ tabs: [...getState().tabs, { kind: 'tournament', id: 'tn', preview: false }], activeId: 'tn', tournament: { ...getState().tournament, fen: START, plies: 0 } })
    await new Promise((r) => setTimeout(r, 50))
    n = made.knocks
    setState({ tournament: { ...getState().tournament, fen: e4.fen, plies: 1, lastMove: 'e2e4' } })
    expect(made.knocks).toBe(n + 1)
    // A new game in the tournament starts over, quietly.
    await new Promise((r) => setTimeout(r, 50))
    setState({ tournament: { ...getState().tournament, fen: START, plies: 0 } })
    expect(made.knocks).toBe(n + 1)
    setState({ activeId: 'welcome' })
    stop()
  })

  it('turns sounds on and off from the settings page and the command', async () => {
    setState({ settings: await S.settings.get() })
    render(<AppearanceEditor />)
    const box = screen.getByLabelText('Play a sound for each move') as HTMLInputElement
    await act(async () => { await setSound({ on: true, volume: 0.6 }) })
    expect(box.checked).toBe(true)
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '0.3' } })
    await act(async () => {})
    expect(S.settings.set).toHaveBeenLastCalledWith({ sound: { on: true, volume: 0.3 } })
    for (const b of ['Move', 'Capture', 'Castling', 'Check', 'Mate']) { later(); fireEvent.click(screen.getByText(b)) }
    expect(made.knocks).toBeGreaterThan(0)
    fireEvent.click(box)
    await act(async () => {})
    expect(getState().settings!.sound!.on).toBe(false)
    await act(async () => runCommand('sound.toggle'))
    expect(getState().toast!.text).toBe('Move sounds on')
    await act(async () => runCommand('sound.toggle'))
    expect(getState().toast!.text).toBe('Move sounds off')
    expect(toggleSound()).toBe(true)
    setState({ settings: null })
    await setSound({ on: false })
  })
})
