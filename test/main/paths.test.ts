import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mkdtempSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { makeElectron } from './electron-mock'

beforeEach(() => vi.resetModules())

describe('resourcesDir', () => {
  it('uses the app folder while developing', async () => {
    const env = makeElectron()
    vi.doMock('electron', () => env.electron)
    const { resourcesDir } = await import('../../src/main/paths')
    expect(resourcesDir()).toBe(join(process.cwd(), 'resources'))
  })

  it('uses the packaged resources folder in a built app', async () => {
    const env = makeElectron()
    const rp = mkdtempSync(join(tmpdir(), 'rp-'))
    mkdirSync(join(rp, 'resources'))
    ;(env.electron.app as any).isPackaged = true
    const old = process.resourcesPath
    Object.defineProperty(process, 'resourcesPath', { value: rp, configurable: true })
    vi.doMock('electron', () => env.electron)
    const { resourcesDir } = await import('../../src/main/paths')
    expect(resourcesDir()).toBe(join(rp, 'resources'))
    Object.defineProperty(process, 'resourcesPath', { value: old, configurable: true })
  })
})
