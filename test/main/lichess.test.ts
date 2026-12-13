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
