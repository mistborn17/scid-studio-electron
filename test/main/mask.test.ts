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

describe('tree mask file', () => {
  it('starts empty, saves and loads', async () => {
    const M = await import('../../src/main/mask')
    const f = M.defaultMaskFile()
    expect(f).toBe(join(env.userData, 'tree-mask.json'))
    expect(M.loadMask()).toEqual({ file: f, mask: { positions: {} } })
    const mask = { positions: { a: { comment: 'Main line', moves: { e4: { mine: true, nag: '!' } } } } }
    expect(M.saveMask(join(env.userData, 'sub', 'm.json'), mask)).toBe(1)
    expect(existsSync(join(env.userData, 'sub', 'm.json.part'))).toBe(false)
    expect(M.loadMask(join(env.userData, 'sub', 'm.json')).mask).toEqual(mask)
  })

  it('refuses files that are not masks and drops broken positions', async () => {
    const M = await import('../../src/main/mask')
    const f = join(env.userData, 'x.json')
    writeFileSync(f, '{oops')
    expect(() => M.loadMask(f)).toThrow("isn't a tree mask file")
    writeFileSync(f, JSON.stringify({ positions: [] }))
    expect(() => M.loadMask(f)).toThrow("isn't a tree mask file")
    writeFileSync(f, JSON.stringify({ positions: { a: null, b: { moves: 1 }, c: { comment: 3, moves: { d4: {} } } } }))
    expect(M.loadMask(f).mask).toEqual({ positions: { c: { moves: { d4: {} } } } })
  })
})
