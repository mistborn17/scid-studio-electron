import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeElectron } from './electron-mock'

let env: ReturnType<typeof makeElectron>
beforeEach(() => {
  vi.resetModules()
  env = makeElectron()
  vi.doMock('electron', () => env.electron)
})

const json = (status: number, body: unknown = {}) => ({ status, ok: status < 300, json: async () => body })

describe('Lichess token', () => {
  it('stores the token encrypted and reads it back', async () => {
    const L = await import('../../src/main/lichess')
    const S = await import('../../src/main/settings')
    expect(L.hasLichessToken()).toBe(false)
    expect(L.setLichessToken('  lip_abc ')).toBe(true)
    expect(S.loadSettings().lichessToken).toMatch(/^enc:/)
    expect(L.hasLichessToken()).toBe(true)
    expect(L.setLichessToken('   ')).toBe(false)
    expect(L.hasLichessToken()).toBe(false)
  })

  it('stores it plainly where the system has no keychain', async () => {
    env.electron.safeStorage.isEncryptionAvailable.mockReturnValue(false)
    const L = await import('../../src/main/lichess')
    const S = await import('../../src/main/settings')
    L.setLichessToken('lip_raw')
    expect(S.loadSettings().lichessToken).toBe('raw:lip_raw')
    expect(L.hasLichessToken()).toBe(true)
  })

  it('treats an unreadable or unknown token as missing', async () => {
    const L = await import('../../src/main/lichess')
    const S = await import('../../src/main/settings')
    S.saveSettings({ lichessToken: 'enc:' + Buffer.from('nope').toString('base64') })
    expect(L.hasLichessToken()).toBe(false)
    S.saveSettings({ lichessToken: 'other' })
    expect(L.hasLichessToken()).toBe(false)
  })
})

describe('explorer', () => {
  it('needs a token', async () => {
    const L = await import('../../src/main/lichess')
    await expect(L.explorer('masters', 'fen', [])).rejects.toThrow('NO_TOKEN')
  })

  it('asks Lichess with the token, tidies the answer and caches it', async () => {
    const L = await import('../../src/main/lichess')
    L.setLichessToken('lip_t')
    env.electron.net.fetch.mockResolvedValue(json(200, {
      white: 5, draws: 3, black: 2, opening: { eco: 'B20', name: 'Sicilian' },
      moves: [{ uci: 'g1f3', san: 'Nf3', white: 3, draws: 1, black: 1, averageRating: 2600, extra: 1 }]
    }))
    const r = await L.explorer('lichess', 'startfen', ['e2e4', 'c7c5'])
    expect(r).toEqual({ white: 5, draws: 3, black: 2, opening: { eco: 'B20', name: 'Sicilian' }, moves: [{ uci: 'g1f3', san: 'Nf3', white: 3, draws: 1, black: 1, averageRating: 2600 }] })
    const [url, opts] = env.electron.net.fetch.mock.calls[0]
    expect(url).toContain('https://explorer.lichess.ovh/lichess?')
    expect(url).toContain('play=e2e4%2Cc7c5')
    expect(url).toContain('speeds=')
    expect(opts.headers.Authorization).toBe('Bearer lip_t')
    await L.explorer('lichess', 'startfen', ['e2e4', 'c7c5'])
    expect(env.electron.net.fetch).toHaveBeenCalledTimes(1)
  })

  it('fills in missing fields', async () => {
    const L = await import('../../src/main/lichess')
    L.setLichessToken('lip_t')
    env.electron.net.fetch.mockResolvedValue(json(200, {}))
    expect(await L.explorer('masters', 'f', [])).toEqual({ white: 0, draws: 0, black: 0, opening: null, moves: [] })
    expect(env.electron.net.fetch.mock.calls[0][0]).not.toContain('speeds=')
  })

  it('explains errors from Lichess', async () => {
    const L = await import('../../src/main/lichess')
    L.setLichessToken('lip_t')
    env.electron.net.fetch.mockResolvedValueOnce(json(401))
    await expect(L.explorer('masters', 'a', [])).rejects.toThrow(/did not accept/)
    env.electron.net.fetch.mockResolvedValueOnce(json(403))
    await expect(L.explorer('masters', 'b', [])).rejects.toThrow(/did not accept/)
    env.electron.net.fetch.mockResolvedValueOnce(json(429))
    await expect(L.explorer('masters', 'c', [])).rejects.toThrow(/limiting/)
    env.electron.net.fetch.mockResolvedValueOnce(json(500))
    await expect(L.explorer('masters', 'd', [])).rejects.toThrow('answered 500')
  })

  it('empties the cache once it grows large', async () => {
    const L = await import('../../src/main/lichess')
    L.setLichessToken('lip_t')
    env.electron.net.fetch.mockResolvedValue(json(200, {}))
    for (let i = 0; i < 2003; i++) await L.explorer('masters', 'f' + i, [])
    await L.explorer('masters', 'f0', [])
    expect(env.electron.net.fetch).toHaveBeenCalledTimes(2004)
  })
})

const text = (status: number, body = '') => ({ status, ok: status < 300, text: async () => body, json: async () => JSON.parse(body || '{}') })
async function load(token = true) {
  const L = await import('../../src/main/lichess')
  if (token) L.setLichessToken('tok')
  return L
}

describe('Lichess account and games', () => {
  it('needs a token for the account and reads the name', async () => {
    const L = await load(false)
    await expect(L.lichessAccount()).rejects.toThrow('NO_TOKEN')
    L.setLichessToken('tok')
    env.electron.net.fetch.mockResolvedValueOnce(json(200, { username: 'Kishen' }))
    expect(await L.lichessAccount()).toEqual({ username: 'Kishen' })
    expect(env.electron.net.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    env.electron.net.fetch.mockResolvedValueOnce(json(200, { id: 'kish' }))
    expect(await L.lichessAccount()).toEqual({ username: 'kish' })
    env.electron.net.fetch.mockResolvedValueOnce(json(200, {}))
    expect(await L.lichessAccount()).toEqual({ username: '' })
  })

  it('explains each kind of failure', async () => {
    const L = await load()
    const f = env.electron.net.fetch
    f.mockResolvedValueOnce(json(401)); await expect(L.lichessAccount()).rejects.toThrow('Lichess did not accept the access token')
    f.mockResolvedValueOnce(json(429)); await expect(L.lichessAccount()).rejects.toThrow('limiting requests')
    f.mockResolvedValueOnce(json(500)); await expect(L.lichessAccount()).rejects.toThrow('Lichess answered 500.')
    f.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED')); await expect(L.lichessAccount()).rejects.toThrow('Could not reach Lichess. Check your internet connection.')
    f.mockRejectedValueOnce('odd'); await expect(L.lichessAccount()).rejects.toThrow('odd')
    f.mockResolvedValueOnce(json(404)); await expect(L.userGames('nobody', { max: 5 })).rejects.toThrow('Lichess has no player called nobody.')
    f.mockResolvedValueOnce(json(500)); await expect(L.userGames('x', { max: 5 })).rejects.toThrow('answered 500')
  })

  it('downloads games as PGN, with or without a start time', async () => {
    const L = await load(false)
    const f = env.electron.net.fetch
    f.mockResolvedValueOnce(text(200, 'pgn'))
    expect(await L.userGames('A B', { max: 10, since: 123 })).toBe('pgn')
    const url = new URL(f.mock.calls[0][0])
    expect(url.pathname).toBe('/api/games/user/A%20B')
    expect(url.searchParams.get('since')).toBe('123')
    expect(url.searchParams.get('max')).toBe('10')
    expect(f.mock.calls[0][1].headers.Authorization).toBeUndefined()
    f.mockResolvedValueOnce(text(200, ''))
    await L.userGames('a', { max: 1 })
    expect(new URL(f.mock.calls[1][0]).searchParams.has('since')).toBe(false)
    expect(new URL(f.mock.calls[1][0]).searchParams.get('evals')).toBe('false')
    f.mockResolvedValueOnce(text(200, ''))
    await L.userGames('a', { max: 1, perfType: 'blitz', evals: true })
    const u3 = new URL(f.mock.calls[2][0])
    expect([u3.searchParams.get('perfType'), u3.searchParams.get('evals')]).toEqual(['blitz', 'true'])
  })

  it('splits PGN and reads when a game was played', async () => {
    const L = await load(false)
    const two = '[Event "a"]\r\n[UTCDate "2026.12.01"]\r\n[UTCTime "10:20:30"]\r\n\r\n1. e4 *\r\n\r\n\r\n[Event "b"]\n[Date "2026.01.02"]\n\n1. d4 *\n'
    const games = L.splitPgn(two)
    expect(games).toHaveLength(2)
    expect(L.splitPgn('junk')).toEqual([])
    expect(L.gameTime(games[0])).toBe(Date.UTC(2026, 11, 1, 10, 20, 30))
    expect(L.gameTime(games[1])).toBe(Date.UTC(2026, 0, 2))
    expect(L.gameTime('[Date "????.??.??"]')).toBe(0)
    expect(L.gameTime('')).toBe(0)
    expect(L.gameTime('[UTCDate "2026.01.02"]\n[UTCTime "x"]')).toBe(Date.UTC(2026, 0, 2))
  })
})

describe('tablebase', () => {
  it('reads and caches the answer, filling in gaps', async () => {
    const L = await load(false)
    const f = env.electron.net.fetch
    f.mockResolvedValueOnce(json(200, { category: 'win', dtz: 3, dtm: 5, checkmate: false, insufficient_material: false, moves: [{ uci: 'a1a8', san: 'Ra8#', category: 'loss', dtz: 0, dtm: 0, zeroing: false, checkmate: true }, { uci: 'a1a2' }] }))
    const r = await L.tablebase('fen1')
    expect(r.category).toBe('win')
    expect(r.moves[0]).toMatchObject({ san: 'Ra8#', checkmate: true, stalemate: false })
    expect(r.moves[1]).toEqual({ uci: 'a1a2', san: undefined, category: 'unknown', dtz: null, dtm: null, zeroing: false, checkmate: false, stalemate: false })
    expect(await L.tablebase('fen1')).toBe(r)
    expect(f).toHaveBeenCalledTimes(1)
    f.mockResolvedValueOnce(json(200, {}))
    expect(await L.tablebase('fen2')).toEqual({ category: 'unknown', dtz: null, dtm: null, checkmate: false, stalemate: false, insufficientMaterial: false, moves: [] })
    f.mockResolvedValueOnce(json(400)); await expect(L.tablebase('fen3')).rejects.toThrow('the Lichess tablebase answered 400.')
  })

  it('empties its cache once it grows large', async () => {
    const L = await load(false)
    env.electron.net.fetch.mockImplementation(async () => json(200, {}))
    for (let i = 0; i < 5003; i++) await L.tablebase('f' + i)
    expect(env.electron.net.fetch).toHaveBeenCalledTimes(5003)
    await L.tablebase('f0')
    expect(env.electron.net.fetch).toHaveBeenCalledTimes(5004)
  })
})

describe('Wikibooks', () => {
  it('makes page titles from moves', async () => {
    const L = await load(false)
    expect(L.wikiTitle([])).toBe('Chess_Opening_Theory')
    expect(L.wikiTitle(['e4', 'e5', 'Nf3+', 'Nc6!?'])).toBe('Chess_Opening_Theory/1._e4/1...e5/2._Nf3/2...Nc6')
  })

  it('turns HTML into plain text blocks and stops at the reference sections', async () => {
    const L = await load(false)
    expect(L.htmlText('<b>a</b>&amp;&#65;&#x42;&nbsp;&bogus;  c')).toBe('a&AB &bogus; c')
    const html = '<h2>Intro</h2><p>One <i>two</i></p><p> </p><ul><li>item</li></ul><h3>Theory table</h3><p>after</p>'
    expect(L.wikiBlocks(html)).toEqual([{ kind: 'h', text: 'Intro' }, { kind: 'p', text: 'One two' }, { kind: 'p', text: 'item' }])
  })

  it('fetches a page, caches it and returns null when there is none', async () => {
    const L = await load(false)
    const f = env.electron.net.fetch
    f.mockResolvedValueOnce(json(200, { query: { pages: [{ title: 'Chess Opening Theory/1. e4', extract: '<p>King pawn</p>' }] } }))
    const page = await L.wikibook(['e4'])
    expect(page).toEqual({ title: 'Chess Opening Theory/1. e4', url: 'https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._e4', blocks: [{ kind: 'p', text: 'King pawn' }] })
    expect(await L.wikibook(['e4'])).toBe(page)
    expect(f).toHaveBeenCalledTimes(1)
    f.mockResolvedValueOnce(json(200, { query: { pages: [{ missing: true }] } }))
    expect(await L.wikibook(['d4'])).toBeNull()
    expect(await L.wikibook(['d4'])).toBeNull()
    f.mockResolvedValueOnce(json(200, {}))
    expect(await L.wikibook(['c4'])).toBeNull()
    f.mockResolvedValueOnce(json(200, { query: { pages: [{ extract: '<p>x</p>' }] } }))
    expect((await L.wikibook(['Nf3']))?.title).toBe('Chess Opening Theory/1. Nf3')
    expect(await L.wikibook(new Array(41).fill('e4'))).toBeNull()
  })
})

describe('Lichess puzzles online', () => {
  it('asks for a puzzle by theme and difficulty and reads it', async () => {
    const L = await load(false)
    const f = env.electron.net.fetch
    f.mockResolvedValueOnce(json(200, { game: { id: 'g1', pgn: 'e4 e5' }, puzzle: { id: 'p1', rating: 1720, themes: ['fork'], solution: ['g1f3'], initialPly: 1 } }))
    expect(await L.lichessPuzzle('fork', 'harder')).toEqual({ id: 'p1', rating: 1720, themes: ['fork'], solution: ['g1f3'], initialPly: 1, pgn: 'e4 e5', gameId: 'g1' })
    expect(f.mock.calls[0][0]).toBe('https://lichess.org/api/puzzle/next?angle=fork&difficulty=harder')
    f.mockResolvedValueOnce(json(200, { game: { pgn: 'e4' }, puzzle: { id: 7, solution: ['a2a3'] } }))
    expect(await L.lichessPuzzle('', '')).toMatchObject({ id: '7', rating: 1500, themes: [], initialPly: 0 })
    expect(f.mock.calls[1][0]).toContain('angle=mix&difficulty=normal')
    f.mockResolvedValueOnce(json(200, { puzzle: { solution: [] } }))
    await expect(L.lichessPuzzle('mix', 'normal')).rejects.toThrow('could not read')
  })
})
