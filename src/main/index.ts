import { app, BrowserWindow, dialog, ipcMain, Menu, shell, nativeTheme } from 'electron'
import { join, basename } from 'path'
import { existsSync, readdirSync } from 'fs'
import { ScidBridge, tq } from './scid'
import { bookLookup } from './polyglot'
import { explorer, setLichessToken, hasLichessToken } from './lichess'
import { UciEngine, detectEngines, EngineUpdate } from './uci'
import { loadSettings, saveSettings, EngineConfig } from './settings'
import { resourcesDir } from './paths'

const scid = new ScidBridge()
let win: BrowserWindow | null = null
let engine: UciEngine | null = null
const pendingOpen: string[] = []

function send(channel: string, ...args: unknown[]) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
}

function createWindow() {
  const isMac = process.platform === 'darwin'
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#1e1e1e',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    titleBarOverlay: isMac ? false : { color: '#1f1f1f', symbolColor: '#cccccc', height: 34 },
    trafficLightPosition: { x: 12, y: 10 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
  win.on('closed', () => { win = null })
  if (process.env.STUDIO_SHOT) devScreenshots(win)
}

/** Development aid: STUDIO_SHOT=out.png [STUDIO_SCRIPT=steps.js] runs renderer steps and saves screenshots. */
function devScreenshots(w: BrowserWindow) {
  const { readFileSync, writeFileSync } = require('fs') as typeof import('fs')
  w.webContents.once('did-finish-load', async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    await wait(2500)
    const steps: string[] = process.env.STUDIO_SCRIPT ? readFileSync(process.env.STUDIO_SCRIPT, 'utf8').split('\n// ---\n') : ['']
    for (let i = 0; i < steps.length; i++) {
      try { if (steps[i].trim()) { const r = await w.webContents.executeJavaScript(steps[i]); if (typeof r === 'string') console.log('result', i, r) } } catch (e) { console.error('step', i, e) }
      await wait(Number(process.env.STUDIO_WAIT ?? 1200))
      const img = await w.webContents.capturePage()
      const out = process.env.STUDIO_SHOT!.replace(/\.png$/, `-${i}.png`)
      writeFileSync(out, img.toPNG())
      console.log('shot', out)
    }
    app.quit()
  })
}

function buildMenu() {
  const cmd = (id: string) => () => send('command', id)
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Game', accelerator: 'CmdOrCtrl+N', click: cmd('game.new') },
        { label: 'Open Database…', accelerator: 'CmdOrCtrl+O', click: cmd('base.open') },
        { label: 'Open PGN File…', accelerator: 'CmdOrCtrl+Shift+O', click: cmd('base.openPgn') },
        { label: 'New Database…', click: cmd('base.create') },
        { type: 'separator' },
        { label: 'Save Game', accelerator: 'CmdOrCtrl+S', click: cmd('game.save') },
        { label: 'Save Game As New', accelerator: 'CmdOrCtrl+Shift+S', click: cmd('game.saveAsNew') },
        { label: 'Import PGN into Database…', click: cmd('base.importPgn') },
        { type: 'separator' },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: cmd('tab.close') },
        ...(isMac ? [] : [{ role: 'quit' as const }])
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Copy FEN', accelerator: 'CmdOrCtrl+Shift+C', click: cmd('pos.copyFen') },
        { label: 'Paste FEN / PGN', accelerator: 'CmdOrCtrl+Shift+V', click: cmd('pos.paste') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Command Palette…', accelerator: 'CmdOrCtrl+Shift+P', click: cmd('palette') },
        { label: 'Quick Open Game…', accelerator: 'CmdOrCtrl+P', click: cmd('quickOpen') },
        { type: 'separator' },
        { label: 'Databases', accelerator: 'CmdOrCtrl+Shift+D', click: cmd('view.databases') },
        { label: 'Opening Tree', accelerator: 'CmdOrCtrl+Shift+T', click: cmd('view.tree') },
        { label: 'Opening Books', accelerator: 'CmdOrCtrl+Shift+B', click: cmd('view.books') },
        { label: 'Engines', accelerator: 'CmdOrCtrl+Shift+E', click: cmd('view.engines') },
        { label: 'Lichess Explorer', accelerator: 'CmdOrCtrl+Shift+L', click: cmd('view.explorer') },
        { type: 'separator' },
        { label: 'Toggle Side Bar', accelerator: 'CmdOrCtrl+B', click: cmd('toggle.sidebar') },
        { label: 'Toggle Panel', accelerator: 'CmdOrCtrl+J', click: cmd('toggle.panel') },
        { label: 'Flip Board', accelerator: 'CmdOrCtrl+F', click: cmd('board.flip') },
        { label: 'Toggle Theme', click: cmd('theme.toggle') },
        { type: 'separator' },
        { role: 'togglefullscreen' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' }, { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Engine',
      submenu: [
        { label: 'Start / Stop Analysis', accelerator: 'CmdOrCtrl+E', click: cmd('engine.toggle') },
        { label: 'Add Engine…', click: cmd('engine.add') }
      ]
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [{ label: 'Scid vs. PC home page', click: () => shell.openExternal('https://scidvspc.sourceforge.net/') }]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function rememberBase(path: string) {
  const s = loadSettings()
  const recent = [path, ...s.recentBases.filter((p) => p !== path)].slice(0, 12)
  const open = s.openBases.includes(path) ? s.openBases : [...s.openBases, path]
  saveSettings({ recentBases: recent, openBases: open })
}

function registerIpc() {
  const h = (ch: string, fn: (...a: any[]) => unknown) => ipcMain.handle(ch, (_e, ...a) => fn(...a))

  // Scid database engine
  h('scid:version', async () => { await scid.start(); return scid.version })
  h('scid:status', () => ({ version: scid.version, error: scid.error }))
  h('scid:bases', () => scid.json('api::bases'))
  h('scid:open', async (path: string, readonly = false) => {
    const info = await scid.json(`api::open ${tq(path)} ${readonly ? 1 : 0}`)
    rememberBase(path)
    return info
  })
  h('scid:create', (path: string) => scid.json(`api::create ${tq(path)}`))
  h('scid:close', async (slot: number, path?: string) => {
    await scid.eval(`api::close ${slot}`)
    if (path) { const s = loadSettings(); saveSettings({ openBases: s.openBases.filter((p) => p !== path && p !== path.replace(/\.si4$/, '')) }) }
    return true
  })
  h('scid:list', (slot: number, filter: string, start: number, count: number) => scid.json(`api::list ${slot} ${tq(filter)} ${start} ${count}`))
  h('scid:filterText', async (slot: number, text: string) => Number(await scid.eval(`api::filterText ${slot} ${tq(text)}`)))
  h('scid:game', (slot: number, n: number) => scid.json(`api::game ${slot} ${n}`))
  h('scid:save', (slot: number, n: number, pgn: string) => scid.json(`api::save ${slot} ${n} ${tq(pgn)}`))
  h('scid:importFile', (slot: number, path: string) => scid.json(`api::importFile ${slot} ${tq(path)}`))
  h('scid:tree', (slot: number, fen: string, moves: string[]) =>
    scid.json(`api::tree ${slot} ${tq(fen)} [list ${moves.map(tq).join(' ')}]`))

  // Files and dialogs
  h('dialog:openBase', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Open Scid database or PGN file',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Chess databases', extensions: ['si4', 'pgn'] }, { name: 'All files', extensions: ['*'] }]
    })
    return r.canceled ? [] : r.filePaths
  })
  h('dialog:openPgn', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Choose PGN file', properties: ['openFile'], filters: [{ name: 'PGN', extensions: ['pgn'] }] })
    return r.canceled ? null : r.filePaths[0]
  })
  h('dialog:createBase', async () => {
    const r = await dialog.showSaveDialog(win!, { title: 'New Scid database', defaultPath: 'New database.si4', filters: [{ name: 'Scid database', extensions: ['si4'] }] })
    return r.canceled ? null : r.filePath
  })
  h('dialog:chooseEngine', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Choose a UCI engine (e.g. Stockfish)', properties: ['openFile'] })
    return r.canceled ? null : r.filePaths[0]
  })
  h('dialog:chooseBook', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Choose Polyglot opening books', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Polyglot book', extensions: ['bin'] }] })
    return r.canceled ? [] : r.filePaths
  })
  h('app:samples', () => {
    const dir = join(resourcesDir(), 'bases')
    const books = join(resourcesDir(), 'books')
    const list = (d: string, ext: string) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(ext)).map((f) => join(d, f)) : [])
    return { bases: list(dir, '.si4'), books: list(books, '.bin') }
  })
  h('app:revealFile', (p: string) => shell.showItemInFolder(p))
  h('app:pathBase', (p: string) => basename(p))
  h('app:pendingOpen', () => pendingOpen.splice(0))

  // Settings
  const pub = (s: ReturnType<typeof loadSettings>) => ({ ...s, lichessToken: undefined })
  h('settings:get', () => pub(loadSettings()))
  h('settings:set', (patch) => { delete patch.lichessToken; return pub(saveSettings(patch)) })

  // Lichess opening explorer
  h('lichess:explorer', (db: 'masters' | 'lichess', fen: string, play: string[]) => explorer(db, fen, play))
  h('lichess:setToken', (t: string) => setLichessToken(t))
  h('lichess:hasToken', () => hasLichessToken())
  // Only the Lichess token page opens in the browser.
  h('app:openExternal', (url: string) => { if (url === 'https://lichess.org/account/oauth/token/create?description=Scid+Studio') shell.openExternal(url) })

  // Opening books
  h('book:lookup', (path: string, keyHex: string) => bookLookup(path, keyHex))

  // UCI engines
  h('engine:detect', () => detectEngines())
  h('engine:analyse', async (cfg: EngineConfig, fen: string, moves: string[], multipv: number) => {
    if (!engine || engine.config.path !== cfg.path) {
      engine?.quit()
      engine = new UciEngine(cfg)
      engine.on('update', (u: EngineUpdate) => send('engine:update', u))
      engine.on('exit', () => send('engine:stopped'))
      await engine.start()
    }
    engine.analyse(fen, moves, multipv)
    return engine.name
  })
  h('engine:stop', () => { engine?.stop(); return true })
  h('engine:quit', () => { engine?.quit(); engine = null; return true })
}

// Double-click on a .si4/.pgn in Finder
app.on('open-file', (e, path) => {
  e.preventDefault()
  if (win) send('open-path', path)
  else pendingOpen.push(path)
})

app.whenReady().then(() => {
  nativeTheme.themeSource = loadSettings().theme
  registerIpc()
  buildMenu()
  scid.on('log', (s: string) => send('log', s))
  scid.start().catch((e) => send('log', String(e.message || e)))
  for (const a of process.argv.slice(1)) if (/\.(si4|pgn)$/i.test(a) && existsSync(a)) pendingOpen.push(a)
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => { engine?.quit(); scid.stop() })
