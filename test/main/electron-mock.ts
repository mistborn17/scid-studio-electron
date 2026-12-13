import { vi } from 'vitest'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

/** A stand-in for the parts of Electron the main process uses. */
export function makeElectron() {
  const userData = mkdtempSync(join(tmpdir(), 'studio-user-'))
  const handlers = new Map<string, (...a: any[]) => any>()
  const appEvents = new Map<string, (...a: any[]) => any>()
  const windows: any[] = []
  class BrowserWindow {
    static getAllWindows = () => windows.filter((w) => !w.destroyed)
    opts: any
    destroyed = false
    events = new Map<string, (...a: any[]) => any>()
    sent: any[][] = []
    openHandler?: (d: { url: string }) => any
    loaded = ''
    shown = false
    webContents = {
      send: (...a: any[]) => this.sent.push(a),
      setWindowOpenHandler: (fn: any) => { this.openHandler = fn },
      once: (ev: string, fn: any) => { this.events.set('wc:' + ev, fn) },
      executeJavaScript: vi.fn(async (code: string) => (code.includes('throw') ? Promise.reject(new Error('boom')) : code.includes('str') ? 'done' : 1)),
      capturePage: vi.fn(async () => ({ toPNG: () => Buffer.from('png') })),
      printToPDF: vi.fn(async () => Buffer.from('%PDF'))
    }
    constructor(opts: any) { this.opts = opts; windows.push(this) }
    once(ev: string, fn: any) { this.events.set(ev, fn) }
    on(ev: string, fn: any) { this.events.set(ev, fn) }
    show() { this.shown = true }
    isDestroyed() { return this.destroyed }
    destroy() { this.destroyed = true }
    loadURL(u: string) { this.loaded = u }
    loadFile(f: string) { this.loaded = f }
  }
  const electron = {
    app: {
      isPackaged: false,
      getAppPath: () => process.cwd(),
      getPath: () => userData,
      on: (ev: string, fn: any) => { appEvents.set(ev, fn) },
      whenReady: () => Promise.resolve(),
      quit: vi.fn()
    },
    BrowserWindow,
    ipcMain: { handle: (ch: string, fn: any) => handlers.set(ch, fn) },
    Menu: { buildFromTemplate: vi.fn((t: any) => t), setApplicationMenu: vi.fn() },
    dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() },
    shell: { openExternal: vi.fn(), showItemInFolder: vi.fn() },
    nativeTheme: { themeSource: 'system' },
    safeStorage: {
      isEncryptionAvailable: vi.fn(() => true),
      encryptString: (s: string) => Buffer.from('X' + s),
      decryptString: (b: Buffer) => { const s = b.toString(); if (!s.startsWith('X')) throw new Error('bad'); return s.slice(1) }
    },
    net: { fetch: vi.fn() },
    contextBridge: { exposeInMainWorld: vi.fn() },
    ipcRenderer: { invoke: vi.fn(async (...a: any[]) => a), on: vi.fn(), removeListener: vi.fn() }
  }
  const call = (ch: string, ...a: any[]) => handlers.get(ch)!({}, ...a)
  return { electron, handlers, appEvents, windows, call, userData }
}
