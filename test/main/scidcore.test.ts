import { describe, it, expect, vi, beforeAll } from 'vitest'
import { mkdtempSync, writeFileSync, copyFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'

vi.mock('../../src/main/paths', () => ({ resourcesDir: () => resolve('resources') }))
import { ScidCore, nativePath, CLIPBASE } from '../../src/main/scidcore'

const dir = mkdtempSync(join(tmpdir(), 'scid-'))
const PGN = resolve('test/fixtures/sample.pgn')
const scid = new ScidCore()

beforeAll(async () => { await scid.start() })

describe('ScidCore', () => {
  it('says how to build itself when the module is missing', async () => {
    process.env.SCID_NATIVE = '/nowhere/scidcore.node'
    expect(nativePath()).toBe('/nowhere/scidcore.node')
    const s = new ScidCore()
    await expect(s.start()).rejects.toThrow('npm run native')
    expect(() => s.m).toThrow('npm run native')
    delete process.env.SCID_NATIVE
    expect(() => new ScidCore().m).toThrow('has not started')
  })

  it('starts once, with a clipbase that stays open', async () => {
    await scid.start()
    expect(scid.version).toBe('5.0')
    const [clip] = await scid.bases()
    expect(clip).toMatchObject({ name: 'Clipbase', file: CLIPBASE, clipbase: true, readOnly: false, numGames: 0 })
    expect(await scid.close(clip.slot)).toBe(true)
    expect((await scid.bases())[0].slot).toBe(clip.slot)
  })

  it('opens a PGN file as a database, once', async () => {
    const b = await scid.open(PGN)
    expect(b).toMatchObject({ numGames: 2, clipbase: false, memoryOnly: true })
    expect((await scid.open(PGN)).slot).toBe(b.slot)
    const list = await scid.list(b.slot, '', 1, 10)
    expect(list.filterCount).toBe(2)
    expect(list.text.split('\n')[0]).toContain('Morphy, Paul')
    expect(await scid.filterText(b.slot, 'anderssen')).toBe(1)
    const g = await scid.game(b.slot, 2)
    expect(g.pgn).toContain('Be7#')
    expect(await scid.close(b.slot)).toBe(true)
  })

  it('creates, saves, imports and builds a tree', async () => {
    const b = await scid.create(join(dir, 'mine'))
    expect(b).toMatchObject({ numGames: 0, clipbase: false, readOnly: false })
    const r = await scid.importFile(b.slot, PGN)
    expect(r.added).toBe(2)
    const t = await scid.importText(b.slot, '[White "A"]\n[Black "B"]\n[Result "*"]\n\n1.e4 c5 *\n')
    expect(t.numGames).toBe(3)
    const saved = await scid.save(b.slot, 0, '[White "C"]\n[Black "D"]\n[Result "0-1"]\n\n1.d4 d5 0-1\n')
    expect(saved.number).toBe(4)
    const tree = await scid.tree(b.slot, '', ['e2e4'])
    expect(tree.map((x) => x.san).sort()).toEqual(['c5', 'e5'])
    await scid.close(b.slot)
    const again = await scid.open(join(dir, 'mine.si4'), true)
    expect(again).toMatchObject({ numGames: 4, readOnly: true })
    await scid.close(again.slot)
  })

  it('opens a real Scid database from disk', async () => {
    const b = await scid.open(resolve('resources/bases/matein1.si4'))
    expect(b.numGames).toBeGreaterThan(100)
    await scid.close(b.slot)
  })

  it('searches by name, rating, date, result, opening, length and position', async () => {
    const b = await scid.open(resolve('test/fixtures/search.pgn'))
    const nums = async (q: string) => (await scid.list(b.slot, q, 1, 10)).text.split('\n').filter(Boolean).map((l) => Number(l.split('\t')[0]))
    const SICILIAN = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
    expect(await nums('')).toEqual([1, 2, 3, 4])
    expect(await nums('carlsen')).toEqual([1, 2, 3])
    expect(await nums('"Carlsen, M"')).toEqual([1, 2, 3])
    expect(await nums('white:carlsen')).toEqual([1])
    expect(await nums('player:carlsen')).toEqual([1, 2, 3])
    expect(await nums('player:carlsen player:anand')).toEqual([1, 2])
    expect(await nums('event:norway black:carlsen')).toEqual([2])
    expect(await nums('site:"Wijk aan"')).toEqual([1])
    expect(await nums('elo:2700')).toEqual([1, 2])
    expect(await nums('elo:2000-2800')).toEqual([])
    expect(await nums('welo:2100 belo:2800-')).toEqual([2, 3])
    expect(await nums('date:2019')).toEqual([1, 2])
    expect(await nums('date:2019.03-2019.12')).toEqual([2])
    expect(await nums('year:-2016')).toEqual([3])
    expect(await nums('result:draw,0-1')).toEqual([2, 3])
    expect(await nums('result:white')).toEqual([1])
    expect(await nums('result:*')).toEqual([4])
    expect(await nums('eco:B')).toEqual([1, 4])
    expect(await nums('eco:c-d')).toEqual([2, 3])
    expect(await nums('eco:B20')).toEqual([4])
    expect(await nums('moves:8-')).toEqual([1])
    expect(await nums('moves:-3')).toEqual([4])
    expect(await nums(`fen:"${SICILIAN}"`)).toEqual([1, 4])
    expect(await nums(`fen:"${SICILIAN}" pos:pawns`)).toEqual([1, 4])
    expect(await nums('fen:"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" pos:material')).toEqual([1, 2, 3, 4])
    expect(await nums('fen:"rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1"')).toEqual([3])
    expect(await nums('foo:bar')).toEqual([])
    expect(await nums('white: carlsen')).toEqual([1, 2, 3])
    for (const [q, msg] of [['elo:abc', 'Use a number'], ['result:x', 'Use 1-0'], ['eco:Z', 'opening code'], ['eco:B200', 'opening code'], ['date:abc', 'the date'], ['pos:foo', 'exact, pawns'], ['fen:"bad"', 'could not be read']]) {
      await expect(scid.list(b.slot, q, 1, 10)).rejects.toThrow(msg)
    }
    // A bad term leaves the last search in place.
    expect(await scid.filterText(b.slot, 'white:carlsen')).toBe(1)
    await expect(scid.filterText(b.slot, 'elo:x')).rejects.toThrow()
    expect((await scid.list(b.slot, 'white:carlsen', 1, 10)).filterCount).toBe(1)
  })

  it('sorts the game list by any column, with missing values last', async () => {
    const b = await scid.open(resolve('test/fixtures/search.pgn'))
    const nums = async (sort: string, q = '', start = 1, count = 10) => (await scid.list(b.slot, q, start, count, sort)).text.split('\n').filter(Boolean).map((l) => Number(l.split('\t')[0]))
    expect(await nums('date-')).toEqual([4, 2, 1, 3])
    expect(await nums('date+')).toEqual([3, 1, 2, 4])
    expect(await nums('date-', '', 2, 2)).toEqual([2, 1])
    expect(await nums('date-', '', 9, 2)).toEqual([])
    expect(await nums('white+')).toEqual([2, 1, 3, 4])
    expect(await nums('black-')).toEqual([4, 2, 3, 1])
    expect(await nums('elo-')).toEqual([2, 1, 3, 4])
    expect(await nums('elo+')).toEqual([3, 1, 2, 4])
    expect(await nums('welo+')).toEqual([3, 2, 1, 4])
    expect(await nums('belo-')).toEqual([2, 3, 1, 4])
    expect(await nums('result+')).toEqual([1, 2, 3, 4])
    expect(await nums('result-')).toEqual([3, 2, 1, 4])
    expect(await nums('eco+')).toEqual([4, 1, 2, 3])
    expect((await nums('moves-'))[0]).toBe(1)
    expect(await nums('event+')).toEqual([3, 2, 4, 1])
    expect((await nums('site+')).length).toBe(4)
    expect((await nums('round+')).length).toBe(4)
    expect(await nums('n-')).toEqual([4, 3, 2, 1])
    expect(await nums('black+,date-')).toEqual([1, 2, 3, 4])
    expect(await nums('date-', 'player:carlsen')).toEqual([2, 1, 3])
    expect(await nums('')).toEqual([1, 2, 3, 4])
    await expect(scid.list(b.slot, '', 1, 10, 'colour+')).rejects.toThrow('Unknown sort: colour')
    await scid.close(b.slot)
  })
})

describe('ScidCore cleanup', () => {
  const G = (w: string, b: string, moves: string, res = '1-0', extra = '') =>
    `[Event "E"]\n[Date "2024.01.01"]\n[White "${w}"]\n[Black "${b}"]\n[Result "${res}"]\n${extra}\n${moves} ${res}\n\n`

  it('marks, finds duplicates, renames players, classifies openings, compacts and exports', async () => {
    const b = await scid.create(join(dir, 'tidy'))
    await scid.importText(b.slot,
      G('Carlsen, M', 'Nakamura, H', '1. e4 c5 2. Nf3 d6 3. d4 cxd4') +
      G('Carlsen, M', 'Nakamura, H', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 { a note }') +   // the same game, annotated
      G('Carlsen, M', 'Nakamura, H', '1. e4 c5 2. Nf3 d6 3. d4 cxd4') +
      G('Carlsen, M', 'Nakamura, H', '1. e4 c5 2. Nf3 e6 3. d4 cxd4') +              // same length, other moves
      G('carlsen, magnus', 'So, W', '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4') +
      G('Caruana, F', 'So, W', '1. e4 e5', '0-1'))
    expect(await scid.cleanupInfo(b.slot)).toEqual({ numGames: 6, deleted: 0, noEco: 6 })

    // The annotated copy is kept, the plain copies go.
    expect(await scid.duplicates(b.slot)).toEqual([[2, 1, 3]])
    expect(await scid.setDeleted(b.slot, [1, 3, 99], true)).toBe(2)
    expect(await scid.setDeleted(b.slot, [1], true)).toBe(0)
    expect((await scid.list(b.slot, '', 1, 1)).text.trim().endsWith('D')).toBe(true)
    expect(await scid.duplicates(b.slot)).toEqual([])
    expect((await scid.cleanupInfo(b.slot)).deleted).toBe(2)

    const players = await scid.players(b.slot)
    expect(players.find((p) => p.name === 'Carlsen, M')).toEqual({ name: 'Carlsen, M', games: 4 })
    expect(await scid.renamePlayer(b.slot, 'carlsen, magnus', 'Carlsen, M')).toBe(1)
    expect((await scid.players(b.slot)).find((p) => p.name === 'Carlsen, M')!.games).toBe(5)
    expect((await scid.players(b.slot)).find((p) => p.name === 'carlsen, magnus')).toBeUndefined()
    expect(await scid.renamePlayer(b.slot, 'So, W', 'So, W')).toBe(0)
    await expect(scid.renamePlayer(b.slot, 'Nobody', 'X')).rejects.toThrow('No player is called Nobody.')
    await expect(scid.renamePlayer(b.slot, 'So, W', '')).rejects.toThrow('Type the new name.')

    expect(await scid.classify(b.slot, false)).toBe(6)
    expect((await scid.cleanupInfo(b.slot)).noEco).toBe(0)
    expect(await scid.classify(b.slot, true)).toBe(0)
    expect(await scid.ecoLookup(['rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', '8/8/8/8/8/8/8/K6k w - - 0 1', 'not a fen'])).toEqual([{ eco: 'B20', name: 'Sicilian Defence' }, null, null])
    expect((await scid.list(b.slot, '', 5, 1)).text.split('\t')[9]).toMatch(/^E2/)

    const out = join(dir, 'tidy.pgn')
    expect(await scid.exportPgn(b.slot, out, '', false)).toBe(4)
    expect(await scid.exportPgn(b.slot, join(dir, 'so.pgn'), 'So', true)).toBe(2)
    await expect(scid.exportPgn(b.slot, '/nonexistent/dir/x.pgn', '', false)).rejects.toThrow('Could not write')

    expect(await scid.compact(b.slot)).toEqual({ removed: 2, numGames: 4 })
    expect(await scid.compact(b.slot)).toEqual({ removed: 0, numGames: 4 })
    expect((await scid.game(b.slot, 1)).pgn).toContain('a note')
    await scid.close(b.slot)
    const again = await scid.open(join(dir, 'tidy.si4'))
    expect(again.numGames).toBe(4)
    expect((await scid.players(again.slot)).find((p) => p.name === 'Carlsen, M')!.games).toBe(3)
    await scid.close(again.slot)

    const pgnBase = await scid.open(PGN)
    await expect(scid.setFlag(pgnBase.slot, [1], 'W', true)).rejects.toThrow('only in memory')
    await expect(scid.setDeleted(pgnBase.slot, [1], true)).rejects.toThrow('only in memory')
    await scid.close(pgnBase.slot)
    const ro = await scid.open(join(dir, 'tidy.si4'), true)
    await expect(scid.compact(ro.slot)).rejects.toThrow('read-only')
    await scid.close(ro.slot)
  })

  it('sets, searches, lists and keeps game flags', async () => {
    const b = await scid.create(join(dir, 'flags'))
    await scid.importText(b.slot, G('A', 'B', '1. e4 e5') + G('C', 'D', '1. d4 d5') + G('E', 'F', '1. c4 e5'))
    expect(await scid.gameFlags(b.slot, 1)).toBe('')
    expect(await scid.setFlag(b.slot, [1, 2, 99], 'W', true)).toBe(2)
    expect(await scid.setFlag(b.slot, [1], 'W', true)).toBe(0)
    expect(await scid.setFlag(b.slot, [1], 't', true)).toBe(1)
    expect(await scid.setFlag(b.slot, [2], '3', true)).toBe(1)        // a custom flag, kept in the high bits
    expect(await scid.setFlag(b.slot, [3], '!', true)).toBe(1)
    expect(await scid.gameFlags(b.slot, 1)).toBe('WT')
    expect(await scid.gameFlags(b.slot, 2)).toBe('W3')
    expect((await scid.list(b.slot, '', 1, 3)).text.split('\n').map((l) => l.split('\t')[13])).toEqual(['WT', 'W3', '!', undefined])
    expect(await scid.filterText(b.slot, 'flag:W')).toBe(2)
    expect(await scid.filterText(b.slot, 'flag:wt')).toBe(1)
    expect(await scid.filterText(b.slot, 'flag:3')).toBe(1)
    expect(await scid.filterText(b.slot, 'noflag:W')).toBe(1)
    expect(await scid.filterText(b.slot, 'flag:!')).toBe(1)
    await expect(scid.filterText(b.slot, 'flag:Z')).rejects.toThrow('no game flag called Z')
    await expect(scid.setFlag(b.slot, [1], 'WT', true)).rejects.toThrow('one flag letter')
    await expect(scid.setFlag(b.slot, [1], 'x', true)).rejects.toThrow('no game flag called x')
    await expect(scid.gameFlags(b.slot, 9)).rejects.toThrow('There is no game 9.')

    // Saving an edited game keeps its flags.
    const g = await scid.game(b.slot, 1)
    await scid.save(b.slot, 1, g.pgn.replace('1. e4 e5', '1. e4 e5 2. Nf3'))
    expect(await scid.gameFlags(b.slot, 1)).toBe('WT')
    expect(await scid.setFlag(b.slot, [1], 'T', false)).toBe(1)

    expect(await scid.customFlags(b.slot)).toEqual(['', '', '', '', '', ''])
    await scid.setCustomFlag(b.slot, 3, 'Repertoire')
    await expect(scid.setCustomFlag(b.slot, 7, 'X')).rejects.toThrow('numbered 1 to 6')
    await scid.close(b.slot)
    const again = await scid.open(join(dir, 'flags.si4'))
    expect(await scid.gameFlags(again.slot, 1)).toBe('W')
    expect(await scid.gameFlags(again.slot, 2)).toBe('W3')
    expect((await scid.customFlags(again.slot))[2]).toBe('Repertoi')   // Scid keeps 8 letters
    await scid.close(again.slot)
  })

  it('finds the first position of a line that no game reaches', async () => {
    const D = (w: string, moves: string, date: string) => `[Event "E"]\n[Date "${date}"]\n[White "${w}"]\n[Black "X"]\n[Result "*"]\n\n${moves} *\n\n`
    const b = await scid.create(join(dir, 'novel'))
    await scid.importText(b.slot,
      D('Old', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6', '2000.01.01') +
      D('Transposer', '1. Nf3 Nc6 2. e4 e5 3. Bc4', '2001.01.01') +          // reaches 1.e4 e5 2.Nf3 Nc6 by another order
      D('New', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3', '2020.01.01'))
    const italian = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6']
    // In all games, 3...Bc5 4.c3 is known from game 3; 4...Nf6 is the novelty.
    expect(await scid.novelty(b.slot, '', italian, '', 0)).toEqual({ first: 8, games: 1, example: 3, searched: 3 })
    // Before 2020 only the first two count: 3.Bc4 is known by transposition, 3...Bc5 is new.
    expect(await scid.novelty(b.slot, '', italian, '2020.01.01', 0)).toEqual({ first: 6, games: 1, example: 2, searched: 2 })
    // Leaving game 3 out (it is the game being checked) gives the same.
    expect((await scid.novelty(b.slot, '', italian, '', 3)).first).toBe(6)
    // A line every game passes through has no novelty.
    expect(await scid.novelty(b.slot, '', ['e2e4', 'e7e5'], '', 0)).toEqual({ first: -1, games: 2, example: 3, searched: 3 })
    // A start no game has is new at once.
    expect(await scid.novelty(b.slot, '8/8/8/8/8/8/8/K6k w - - 0 1', [], '', 0)).toMatchObject({ first: 0, games: 0, example: 0 })
    await expect(scid.novelty(b.slot, '', ['e2e5'], '', 0)).rejects.toThrow('Invalid move e2e5.')
    // Castling may come king-onto-rook (e1h1), as the app's chess library writes it, or the usual way.
    const castled = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1h1', 'g8f6', 'd2d3', 'e8h8']
    expect((await scid.novelty(b.slot, '', castled, '', 0)).first).toBe(7)
    expect(Array.isArray(await scid.tree(b.slot, '', castled))).toBe(true)
    expect(Array.isArray(await scid.tree(b.slot, '', ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1']))).toBe(true)
    // A king onto its rook is only castling when castling is legal.
    await expect(scid.novelty(b.slot, '', ['e2e4', 'e7e5', 'e1h1'], '', 0)).rejects.toThrow('Invalid move e1h1.')
    // Games per opening code; unclassified games are counted apart.
    expect(await scid.ecoStats(b.slot)).toEqual({ codes: {}, none: 3 })
    await scid.classify(b.slot, true)
    await scid.setDeleted(b.slot, [1], true)
    const st = await scid.ecoStats(b.slot)
    expect(st.none).toBe(0)
    expect(Object.values(st.codes).reduce((a, c) => a + c[0], 0)).toBe(2)
    expect(Object.values(st.codes).every((c) => c[4] === c[0])).toBe(true)     // all unfinished
    await scid.close(b.slot)
  })
  it('opens and saves into a database that Scid vs. PC 5.0 made', async () => {
    // test/fixtures/scid5 was written by 5.0's own pgnscid; the file format is still Scid 4.0's.
    const d = mkdtempSync(join(tmpdir(), 'scid5-'))
    for (const x of ['si4', 'sn4', 'sg4']) copyFileSync(resolve(`test/fixtures/scid5/made5.${x}`), join(d, `made5.${x}`))
    const b = await scid.open(join(d, 'made5.si4'))
    expect(b).toMatchObject({ numGames: 3, readOnly: false, memoryOnly: false })
    const rows = (await scid.list(b.slot, '', 1, 10)).text.split('\n').filter(Boolean).map((l) => l.split('\t').slice(1, 3))
    expect(rows).toEqual([['Morphy, Paul', 'Duke Karl / Count Isouard'], ['Anderssen, Adolf', 'Kieseritzky, Lionel'], ['A', 'B']])
    const g = await scid.game(b.slot, 3)
    expect(g.pgn).toContain('1.g3 {A comment on this move to make the list longer.} 1...a5')
    expect(await scid.save(b.slot, 3, g.pgn.replace('[Event "Long"]', '[Event "Edited"]'))).toMatchObject({ number: 3, numGames: 3 })
    await scid.close(b.slot)
    const again = await scid.open(join(d, 'made5.si4'))
    expect((await scid.game(again.slot, 3)).pgn).toContain('[Event "Edited"]')
    await scid.close(again.slot)
  })
})
