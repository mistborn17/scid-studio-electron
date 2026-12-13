import { describe, it, expect, vi, beforeEach } from 'vitest'
import { join } from 'path'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { zstdCompressSync } from 'zlib'
import { makeElectron } from './electron-mock'

let env: ReturnType<typeof makeElectron>
beforeEach(() => {
  vi.resetModules()
  env = makeElectron()
  vi.doMock('electron', () => env.electron)
})

const HEAD = 'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags'
const row = (id: string, rating = 1500, pop = 90, plays = 1000, themes = 'mateIn1 short') =>
  `${id},r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3,g8f6 h5f7,${rating},75,${pop},${plays},${themes},https://lichess.org/x#6,Kings_Pawn_Game`
const csv = (rows: string[]) => [HEAD, ...rows].join('\n') + '\n'
const streamOf = (buf: Buffer, failAfter = false) => new ReadableStream({
  start(c) { c.enqueue(new Uint8Array(buf)); if (failAfter) c.error(new Error('reset')); else c.close() }
})
const response = (body: ReadableStream | null, status = 200) => ({ ok: status < 300, status, body })

describe('Lichess puzzle CSV', () => {
  it('reads a line and skips the header and bad lines', async () => {
    const M = await import('../../src/main/puzzles')
    expect(M.parseCsvLine(HEAD)).toBeNull()
    expect(M.parseCsvLine('a,b')).toBeNull()
    expect(M.parseCsvLine('x,nofen,e2e4 e7e5,1500,1,1,1,t,u')).toBeNull()
    expect(M.parseCsvLine('x,8/8/8/8/8/8/8/8 w - - 0 1,e2e4,1500,1,1,1,t,u')).toBeNull()
    expect(M.parseCsvLine('x,8/8/8/8/8/8/8/8 w - - 0 1,e2e4 e7e5,abc,1,1,1,t,u')).toBeNull()
    expect(M.parseCsvLine(row('a1'))).toMatchObject({ id: 'a1', moves: ['g8f6', 'h5f7'], rating: 1500, themes: ['mateIn1', 'short'], opening: 'Kings Pawn Game', popularity: 90, plays: 1000, source: 'lichess' })
    expect(M.parseCsvLine('x,8/8/8/8/8/8/8/8 w - - 0 1,e2e4 e7e5,1500,1,,,,')).toMatchObject({ gameUrl: undefined, opening: undefined, popularity: 0, plays: 0, themes: [] })
  })
})

describe('puzzle download', () => {
  it('keeps well-liked puzzles, reports progress and stops once it has enough', async () => {
    const rows = [row('lo', 1500, 10), row('few', 1500, 90, 5)]
    for (let i = 0; i < 2100; i++) rows.push(row('p' + i, 1000 + (i % 1000)))
    env.electron.net.fetch.mockResolvedValueOnce(response(streamOf(zstdCompressSync(Buffer.from(csv(rows))))))
    const M = await import('../../src/main/puzzles')
    const seen: number[] = []
    expect(await M.downloadPuzzles((n) => seen.push(n), 2050)).toBe(2050)
    expect(seen).toEqual([2000, 2050])
    expect(M.puzzleStatus()).toEqual({ pack: 2050, mine: 0 })
    const p = M.pickPuzzle({ source: 'lichess', min: 1000, max: 1100, theme: 'mateIn1' })!
    expect(p.rating).toBeGreaterThanOrEqual(1000)
    expect(p.rating).toBeLessThanOrEqual(1100)
    expect(p).toMatchObject({ source: 'lichess', themes: ['mateIn1', 'short'], opening: 'Kings Pawn Game', gameUrl: 'https://lichess.org/x#6' })
  })

  it('reads a plain CSV too, and widens the rating range or gives up when nothing fits', async () => {
    env.electron.net.fetch.mockResolvedValueOnce(response(streamOf(Buffer.from(csv([row('only', 2900)])))))
    const M = await import('../../src/main/puzzles')
    expect(M.pickPuzzle({ source: 'lichess', min: 0, max: 1 })).toBeNull()
    expect(await M.downloadPuzzles(() => {}, 10, 'https://example.test/p.csv')).toBe(1)
    expect(M.pickPuzzle({ source: 'lichess', min: 1000, max: 1200 })?.id).toBe('only')
    expect(M.pickPuzzle({ source: 'lichess', min: 1000, max: 1200, theme: 'fork' })).toBeNull()
    expect(M.pickPuzzle({ source: 'lichess', min: 2800, max: 3000, exclude: ['only'] })).toBeNull()
  })

  it('explains failures and leaves no half-written file', async () => {
    const M = await import('../../src/main/puzzles')
    const f = env.electron.net.fetch
    const pack = join(env.userData, 'puzzles', 'lichess.tsv')
    f.mockRejectedValueOnce(new Error('net::ERR'))
    await expect(M.downloadPuzzles(() => {})).rejects.toThrow('Could not reach the Lichess puzzle database')
    f.mockResolvedValueOnce(response(null, 503))
    await expect(M.downloadPuzzles(() => {})).rejects.toThrow('answered 503')
    f.mockResolvedValueOnce(response(streamOf(Buffer.from(csv([]))), 200))
    await expect(M.downloadPuzzles(() => {}, 10, 'x.csv')).rejects.toThrow('had no puzzles')
    f.mockResolvedValueOnce(response(streamOf(Buffer.from(csv([row('a')])), true)))
    await expect(M.downloadPuzzles(() => {}, 10, 'x.csv')).rejects.toThrow('broke off')
    expect(existsSync(pack + '.part')).toBe(false)
    expect(existsSync(pack)).toBe(false)
  })

  it('can be cancelled, and runs one download at a time', async () => {
    const M = await import('../../src/main/puzzles')
    const f = env.electron.net.fetch
    f.mockImplementationOnce((_u: string, o: any) => new Promise((_ok, no) => o.signal.addEventListener('abort', () => no(new Error('aborted')))))
    const p = M.downloadPuzzles(() => {})
    await expect(M.downloadPuzzles(() => {})).rejects.toThrow('already running')
    M.cancelPuzzleDownload()
    await expect(p).rejects.toThrow('CANCELLED')

    let ctl!: ReadableStreamDefaultController
    f.mockImplementationOnce(async (_u: string, o: any) => {
      const body = new ReadableStream({ start(c) { ctl = c; c.enqueue(new TextEncoder().encode(HEAD + '\n' + row('a') + '\n')) } })
      o.signal.addEventListener('abort', () => ctl.error(new Error('aborted')))
      return response(body)
    })
    const q = M.downloadPuzzles(() => {}, 10, 'x.csv')
    await new Promise((r) => setTimeout(r, 20))
    M.cancelPuzzleDownload()
    await expect(q).rejects.toThrow('CANCELLED')

    f.mockImplementationOnce(async (_u: string, o: any) => {
      const body = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(csv([row('a')]))); setTimeout(() => c.close(), 30) } })
      setTimeout(() => o.signal.dispatchEvent(new Event('abort')), 5)
      return response(body)
    })
    M.cancelPuzzleDownload() // nothing running
  })
})

describe('my puzzles', () => {
  const mine = (id: string, fen: string) => ({ id, fen, moves: ['e2e4'], rating: 1400, themes: ['blunder'], source: 'mine' as const })
  it('adds each position once, picks them and removes them', async () => {
    const M = await import('../../src/main/puzzles')
    expect(M.pickPuzzle({ source: 'mine', min: 0, max: 3000 })).toBeNull()
    const a = mine('a', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    const b = { ...mine('b', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), source: 'lichess' as const }
    expect(M.addMyPuzzles([a, { ...a, id: 'a2', fen: a.fen.replace(' 0 1', ' 5 9') }, b, { ...mine('c', 'x y z w'), moves: [] }])).toBe(2)
    expect(M.addMyPuzzles([a])).toBe(0)
    expect(M.puzzleStatus().mine).toBe(2)
    expect(M.pickPuzzle({ source: 'mine', min: 0, max: 0, exclude: ['a'] })?.id).toBe('b')
    expect(M.pickPuzzle({ source: 'mine', min: 0, max: 0, exclude: ['a', 'b'] })).not.toBeNull()
    expect(M.removeMyPuzzle('a')).toBe(1)
    vi.resetModules()
    const again = await import('../../src/main/puzzles')
    expect(again.puzzleStatus().mine).toBe(1)
    expect(JSON.parse(readFileSync(join(env.userData, 'puzzles', 'mine.json'), 'utf8'))[0].source).toBe('mine')
  })

  it('treats a broken file as empty', async () => {
    mkdirSync(join(env.userData, 'puzzles'), { recursive: true })
    writeFileSync(join(env.userData, 'puzzles', 'mine.json'), '{"not":"a list"}')
    const M = await import('../../src/main/puzzles')
    expect(M.puzzleStatus().mine).toBe(0)
  })
})
