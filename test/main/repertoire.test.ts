import { describe, it, expect, vi, beforeEach } from 'vitest'
import { join } from 'path'
import { writeFileSync, existsSync } from 'fs'
import { makeElectron } from './electron-mock'

let env: ReturnType<typeof makeElectron>
beforeEach(() => {
  vi.resetModules()
  env = makeElectron()
  vi.doMock('electron', () => env.electron)
})

describe('repertoire file', () => {
  it('starts empty, saves and loads cards', async () => {
    const M = await import('../../src/main/repertoire')
    expect(M.loadRepertoire()).toEqual([])
    const card = { key: 'k', fen: 'f', move: 'e2e4', san: 'e4', color: 'white' as const, line: [], due: 1, interval: 0, ease: 2.5, reps: 0, lapses: 0, added: 1 }
    expect(M.saveRepertoire([card])).toBe(1)
    expect(existsSync(join(env.userData, 'repertoire.json.part'))).toBe(false)
    expect(M.loadRepertoire()).toEqual([card])
  })

  it('ignores a broken or odd file', async () => {
    const M = await import('../../src/main/repertoire')
    const f = join(env.userData, 'repertoire.json')
    writeFileSync(f, '{oops')
    expect(M.loadRepertoire()).toEqual([])
    writeFileSync(f, JSON.stringify({ cards: 'no' }))
    expect(M.loadRepertoire()).toEqual([])
    writeFileSync(f, JSON.stringify({ cards: [null, { fen: 1 }, { fen: 'f', move: 'a' }] }))
    expect(M.loadRepertoire()).toEqual([{ fen: 'f', move: 'a' }])
  })
})
