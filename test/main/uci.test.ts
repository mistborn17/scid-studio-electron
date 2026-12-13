import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, copyFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'

const FAKE = resolve('test/fixtures/fake-engine.js')
const res = mkdtempSync(join(tmpdir(), 'res-'))
const missing = new Set<string>()

vi.mock('../../src/main/paths', () => ({ resourcesDir: () => res }))
vi.mock('fs', async (orig) => {
  const real = await orig<typeof import('fs')>()
  return { ...real, existsSync: (p: string) => (missing.has(p) ? false : p.startsWith('/opt/homebrew') ? true : real.existsSync(p)) }
})

import { UciEngine, detectEngines, builtinEngine, builtinStockfishPath, BUILTIN_STOCKFISH, EngineUpdate } from '../../src/main/uci'

const engines: UciEngine[] = []
function make(path = FAKE, options?: Record<string, string>) {
  const e = new UciEngine({ id: 'x', name: 'Test', path, options })
  engines.push(e)
  return e
}
const nextUpdate = (e: UciEngine, pred: (u: EngineUpdate) => boolean) =>
  new Promise<EngineUpdate>((ok) => { const f = (u: EngineUpdate) => { if (pred(u)) { e.off('update', f); ok(u) } }; e.on('update', f) })

beforeEach(() => missing.clear())
afterEach(() => { engines.splice(0).forEach((e) => e.quit()) })

describe('UciEngine', () => {
  it('starts, reads options and reports analysis lines', async () => {
    const e = make(FAKE, { Ponder: 'true' })
    await e.start()
    expect(e.name).toBe('FakeFish 1')
    expect(Object.keys(e.options)).toEqual(['Threads', 'Hash', 'MultiPV', 'Ponder'])
    const started = nextUpdate(e, (u) => u.running && u.lines.length === 0)
    const lines = nextUpdate(e, (u) => u.lines.length === 2)
    e.analyse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4'], 2)
    await started
    const u = await lines
    expect(u.lines[0]).toMatchObject({ multipv: 1, depth: 1, seldepth: 2, scoreCp: 25, nodes: 1200, nps: 5000, time: 3, pv: ['e2e4', 'e7e5'] })
    expect(u.lines[1]).toMatchObject({ multipv: 2, mate: 3, pv: ['d2d4'] })
  })

  it('stops the old search before starting a new one', async () => {
    const e = make()
    await e.start()
    e.analyse('8/8/8/8/8/8/8/K6k w - - 0 1', [], 1)
    await nextUpdate(e, (u) => u.lines.length > 0)
    e.analyse('8/8/8/8/8/8/8/K5k1 w - - 0 1', [], 1)
    e.analyse('8/8/8/8/8/8/8/K4k2 w - - 0 1', [], 1) // still waiting for bestmove
    const u = await nextUpdate(e, (x) => x.fen.startsWith('8/8/8/8/8/8/8/K4k2') && x.running)
    expect(u.lines).toEqual([])
    const idle = nextUpdate(e, (x) => !x.running)
    e.stop()
    e.stop()
    await idle
  })

  it('runs the built-in engine through Node', async () => {
    mkdirSync(join(res, 'stockfish'), { recursive: true })
    copyFileSync(FAKE, builtinStockfishPath())
    const e = make(BUILTIN_STOCKFISH)
    await e.start()
    expect(e.name).toBe('FakeFish 1')
    const gone = new Promise((ok) => e.on('exit', ok))
    e.quit()
    await gone
    e.quit() // no process: nothing to do
  })

  it('rejects a missing engine', async () => {
    await expect(make('/nowhere/engine').start()).rejects.toThrow('Engine not found')
  })

  it('rejects a program that is not an engine', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const p = make('/bin/cat').start()
    vi.advanceTimersByTime(10000)
    vi.useRealTimers()
    await expect(p).rejects.toThrow('did not answer')
  })

  it('reports a spawn error', async () => {
    await expect(make(resolve('test/fixtures/sample.pgn')).start()).rejects.toThrow()
  })
})

describe('detectEngines', () => {
  it('finds engines in common places and the built-in one', () => {
    const found = detectEngines()
    expect(found[0]).toEqual({ id: 'auto-0', name: 'Stockfish', path: '/opt/homebrew/bin/stockfish' })
    expect(found.at(-1)).toEqual(builtinEngine())
  })

  it('leaves out the built-in engine when it is missing', () => {
    missing.add(builtinStockfishPath())
    expect(detectEngines().some((e) => e.id === 'builtin')).toBe(false)
  })
})
