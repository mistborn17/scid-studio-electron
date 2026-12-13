import { describe, it, expect, vi } from 'vitest'
import { makeElectron } from './electron-mock'

const env = makeElectron()
vi.mock('electron', () => env.electron)

describe('preload', () => {
  it('exposes the studio API, which forwards calls and events', async () => {
    await import('../../src/preload/index')
    const [name, api] = env.electron.contextBridge.exposeInMainWorld.mock.calls[0] as [string, any]
    expect(name).toBe('studio')
    expect(api.platform).toBe(process.platform)
    expect(await api.scid.open('/a.si4', true)).toEqual(['scid:open', '/a.si4', true])
    expect(await api.lichess.hasToken()).toEqual(['lichess:hasToken'])
    const cb = vi.fn()
    const off = api.engine.onUpdate(cb)
    const [ch, fn] = env.electron.ipcRenderer.on.mock.calls[0]
    expect(ch).toBe('engine:update')
    fn({}, { fen: 'x' })
    expect(cb).toHaveBeenCalledWith({ fen: 'x' })
    off()
    expect(env.electron.ipcRenderer.removeListener).toHaveBeenCalledWith('engine:update', fn)
  })
})
