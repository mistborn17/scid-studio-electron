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

import { UciEngine, EvalEngine, detectEngines, builtinEngine, builtinStockfishPath, BUILTIN_STOCKFISH, EngineUpdate } from '../../src/main/uci'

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
    // A Chess960 position needs the engine's Chess960 mode, where it has one.
    e.options['UCI_Chess960'] = { type: 'check' }
    e.analyse('bqnb1rkr/pppppppp/8/8/8/8/PPPPPPPP/BQNB1RKR w KQkq - 0 1', [], 1)
    await nextUpdate(e, (x) => x.fen.startsWith('bqnb1rkr') && x.running)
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

describe('EvalEngine', () => {
  const evals: EvalEngine[] = []
  const makeEval = (path = FAKE, options?: Record<string, string>) => { const e = new EvalEngine({ id: 'e', name: 'Eval', path, options }); evals.push(e); return e }
  afterEach(() => { evals.splice(0).forEach((e) => e.quit()) })

  it('scores positions one after another', async () => {
    const e = makeEval(FAKE, { Skill: '5' })
    await e.start()
    expect(e.name).toBe('FakeFish 1')
    const [a, b, c] = await Promise.all([e.evaluate('start', 5), e.evaluate('mate', 100), e.evaluate('odd', 100)])
    expect(a).toEqual({ depth: 7, scoreCp: 42, best: 'g1f3', pv: ['g1f3'] })
    expect(b).toEqual({ depth: 3, mate: 2, best: '', pv: ['h5f7'] })
    expect(c).toEqual({ depth: 0, best: '' })
    // A depth search goes to that depth and gives the whole line.
    expect(await e.evaluate('start', 0, 14)).toEqual({ depth: 14, scoreCp: 15, best: 'e2e4', pv: ['e2e4', 'e7e5'] })
    expect((await e.evaluate('start', 0, 99)).depth).toBe(60)
  })

  it('sets how strongly the engine plays', async () => {
    process.env.FAKE_STRENGTH = '1'
    const e = makeEval()
    await e.start()
    delete process.env.FAKE_STRENGTH
    e.setStrength({ skill: 3 })
    expect((await e.evaluate('opts', 10)).best).toBe('3/false/-/-')
    e.setStrength({ skill: 3 }) // unchanged: nothing is sent again
    e.setStrength({ skill: 99 })
    expect((await e.evaluate('opts', 10)).best).toBe('20/false/-/-')
    e.setStrength({ elo: 1500.4 })
    e.newGame()
    expect((await e.evaluate('opts', 10)).best).toBe('20/true/1500/yes')
    e.setStrength()
    expect((await e.evaluate('opts', 10)).best).toBe('20/false/1500/yes')
    // An engine without these options plays at full strength and is sent nothing.
    const plain = makeEval()
    await plain.start()
    plain.setStrength({ elo: 1500 })
    expect((await plain.evaluate('opts', 10)).best).toBe('-/-/-/-')
  })

  it('switches Chess960 castling on and off to suit the position', async () => {
    process.env.FAKE_STRENGTH = '1'
    const e = makeEval()
    await e.start()
    delete process.env.FAKE_STRENGTH
    const std = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1 #960'
    const frc = 'bqnb1rkr/pppppppp/8/8/8/8/PPPPPPPP/BQNB1RKR w KQkq - 0 1 #960'
    expect((await e.evaluate(std, 10)).best).toBe('-')
    expect((await e.evaluate(frc, 10)).best).toBe('true')
    expect((await e.evaluate(frc, 10)).best).toBe('true')
    expect((await e.evaluate(std, 10)).best).toBe('false')
    // An engine without the option is sent nothing.
    const plain = makeEval()
    await plain.start()
    expect((await plain.evaluate(frc, 10)).best).toBe('-')
  })

  it('fails the search when the engine stops, and every later one', async () => {
    const e = makeEval()
    await e.start()
    await expect(e.evaluate('die', 50)).rejects.toThrow('The engine stopped.')
    await expect(e.evaluate('start', 50)).rejects.toThrow('The engine stopped.')
    e.quit() // already gone
  })

  it('reports engines that are missing, broken or silent', async () => {
    await expect(makeEval('/nowhere/engine').start()).rejects.toThrow('Engine not found')
    await expect(makeEval(resolve('test/fixtures/sample.pgn')).start()).rejects.toThrow()
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const p = makeEval('/bin/cat').start()
    vi.advanceTimersByTime(10000)
    vi.useRealTimers()
    await expect(p).rejects.toThrow('did not answer')
  })

  it('quits the engine', async () => {
    const e = makeEval()
    await e.start()
    e.quit()
    await new Promise((r) => setTimeout(r, 700))
    await expect(e.evaluate('start', 10)).rejects.toThrow('The engine stopped.')
  })
})
