import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { makeElectron } from './electron-mock'

let env: ReturnType<typeof makeElectron>
beforeEach(() => {
  vi.resetModules()
  env = makeElectron()
  vi.doMock('electron', () => env.electron)
})

describe('settings', () => {
  it('starts from defaults and saves changes to disk', async () => {
    const { loadSettings, saveSettings } = await import('../../src/main/settings')
    const s = loadSettings()
    expect(s.theme).toBe('dark')
    expect(s.multiPv).toBe(3)
    expect(loadSettings()).toBe(s)
    saveSettings({ theme: 'light', books: ['a.bin'] })
    const disk = JSON.parse(readFileSync(join(env.userData, 'settings.json'), 'utf8'))
    expect(disk.theme).toBe('light')
    expect(disk.books).toEqual(['a.bin'])
  })

  it('reads saved settings over the defaults', async () => {
    writeFileSync(join(env.userData, 'settings.json'), JSON.stringify({ multiPv: 5 }))
    const { loadSettings } = await import('../../src/main/settings')
    expect(loadSettings().multiPv).toBe(5)
    expect(loadSettings().theme).toBe('dark')
  })

  it('falls back to defaults when the file is damaged', async () => {
    writeFileSync(join(env.userData, 'settings.json'), '{not json')
    const { loadSettings } = await import('../../src/main/settings')
    expect(loadSettings().engines).toEqual([])
  })
})
