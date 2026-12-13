import { describe, it, expect, vi, beforeAll } from 'vitest'
import { mkdtempSync, writeFileSync } from 'fs'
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
    expect(scid.version).toBe('4.27')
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
})
