import { describe, it, expect, vi, beforeEach } from 'vitest'
import { join } from 'path'
import { writeFileSync, mkdirSync } from 'fs'
import { makeElectron } from './electron-mock'

let env: ReturnType<typeof makeElectron>
let userGames: any
beforeEach(() => {
  vi.resetModules()
  env = makeElectron()
  vi.doMock('electron', () => env.electron)
  userGames = vi.fn(async () => '')
  vi.doMock('../../src/main/lichess', async (orig) => ({ ...(await orig<any>()), userGames }))
})

const game = (n: number, day: number) => `[Event "g${n}"]\n[UTCDate "2026.12.${String(day).padStart(2, '0')}"]\n[UTCTime "10:00:00"]\n\n1. e4 *`
function fakeScid(bases: any[] = []) {
  return {
    bases: vi.fn(async () => bases),
    open: vi.fn(async (p: string) => ({ slot: 5, file: p, numGames: 9 })),
    create: vi.fn(async (p: string) => ({ slot: 6, file: p, numGames: 0 })),
    importText: vi.fn(async (_s: number, pgn: string) => ({ added: pgn.split('[Event').length - 1, numGames: 12 }))
  } as any
}

describe('Lichess game pulling', () => {
  it('puts the default database in Documents', async () => {
    const M = await import('../../src/main/lichessSync')
    expect(M.defaultSyncBase('kish')).toBe(join(env.userData, 'Scid Studio', 'Lichess kish.si4'))
  })

  it('needs a player', async () => {
    const M = await import('../../src/main/lichessSync')
    await expect(M.syncLichess(fakeScid())).rejects.toThrow('Choose the Lichess player')
  })

  it('creates the database, imports games oldest first and remembers where it stopped', async () => {
    const S = await import('../../src/main/settings')
    S.saveSettings({ lichessSync: { enabled: true, username: ' kish ', base: '', since: 0 } })
    userGames.mockResolvedValueOnce(game(2, 3) + '\n\n' + game(1, 2))
    const M = await import('../../src/main/lichessSync')
    const scid = fakeScid()
    const r = await M.syncLichess(scid, 50)
    expect(scid.create).toHaveBeenCalledWith(M.defaultSyncBase('kish'))
    expect(userGames).toHaveBeenCalledWith('kish', { max: 50, since: undefined })
    const pgn = scid.importText.mock.calls[0][1]
    expect(pgn.indexOf('g1')).toBeLessThan(pgn.indexOf('g2'))
    expect(r).toEqual({ added: 2, username: 'kish', slot: 6, base: M.defaultSyncBase('kish'), numGames: 12 })
    const saved = S.loadSettings().lichessSync!
    expect(saved.since).toBe(Date.UTC(2026, 11, 3, 10) + 1)
    expect(saved.lastAdded).toBe(2)
  })

  it('uses an open database or opens one on disk, and keeps its place when nothing is new', async () => {
    const S = await import('../../src/main/settings')
    const dir = join(env.userData, 'db')
    mkdirSync(dir)
    const file = join(dir, 'mine.si4')
    S.saveSettings({ lichessSync: { enabled: true, username: 'kish', base: file, since: 500 } })
    const M = await import('../../src/main/lichessSync')
    const open = fakeScid([{ slot: 3, file: join(dir, 'mine'), numGames: 4 }])
    expect(await M.syncLichess(open)).toEqual({ added: 0, username: 'kish', slot: 3, base: file, numGames: 4 })
    expect(userGames).toHaveBeenCalledWith('kish', { max: 300, since: 500 })
    expect(open.importText).not.toHaveBeenCalled()
    expect(S.loadSettings().lichessSync!.since).toBe(500)

    writeFileSync(file, '')
    const closed = fakeScid()
    const r = await M.syncLichess(closed)
    expect(closed.open).toHaveBeenCalledWith(file)
    expect(r.slot).toBe(5)

    S.saveSettings({ lichessSync: { enabled: true, username: 'kish', base: file, since: 0 } })
    userGames.mockResolvedValueOnce('[Event "x"]\n[Date "????.??.??"]\n\n1. e4 *')
    await M.syncLichess(fakeScid())
    expect(S.loadSettings().lichessSync!.since).toBe(0)
  })
})
