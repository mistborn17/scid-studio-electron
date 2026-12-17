import { cpus } from 'os'
import { app, BrowserWindow, dialog, ipcMain, Menu, shell, nativeTheme } from 'electron'
import { join, basename } from 'path'
import { existsSync, readdirSync, writeFileSync as writeFileNow } from 'fs'
import { ScidCore } from './scidcore'
import { bookLookup } from './polyglot'
import { explorer, setLichessToken, hasLichessToken, lichessAccount, userGames, splitPgn, tablebase, wikibook, lichessPuzzle } from './lichess'
import { puzzleStatus, downloadPuzzles, cancelPuzzleDownload, pickPuzzle, addMyPuzzles, removeMyPuzzle, PickOptions, Puzzle } from './puzzles'
import { syncLichess, defaultSyncBase } from './lichessSync'
import { loadRepertoire, saveRepertoire, RepCard } from './repertoire'
import { loadDaily, saveDaily } from './daily'
import { loadMask, saveMask, TreeMask } from './mask'
import { UciEngine, EvalEngine, detectEngines, EngineUpdate } from './uci'
import { loadSettings, saveSettings, EngineConfig } from './settings'
import { resourcesDir } from './paths'
import { gamesHtml } from './pdf'
import { readGames, gamesPage, gamesTex } from './gameExport'
import * as Xfcc from './xfcc'
import { ecoBook } from './ecobook'
import { readScidvspc, planImport } from './scidvspc'

const scid = new ScidCore()
/** The most games one PDF holds; past this the page gets too slow to lay out. */
export const PDF_MAX_GAMES = 2000
let win: BrowserWindow | null = null
/** Live analysis: the main engine (0) and an optional second one (1) on the same position. */
const engines: (UciEngine | null)[] = [null, null]
// Engines for batch work (review, annotation, the eval graph), one per parallel worker.
const evalPool: (EvalEngine | undefined)[] = []
let evalPoolKey = ''
/** How many games to analyse side by side: one engine per two cores, at most four. On a 4-core
 * machine two single-thread engines finish two games about 45% sooner than one 2-thread engine. */
export function batchWorkers(n = cpus().length) { return Math.max(1, Math.min(4, Math.floor(n / 2))) }
function stopEvalPool() { for (const e of evalPool.splice(0)) e?.quit(); evalPoolKey = '' }
const matchEngines: (EvalEngine | undefined)[] = []
let playEngine: EvalEngine | null = null
let syncing: Promise<unknown> | null = null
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
  if (process.env.STUDIO_SHOT) devScreenshots(win, process.env.STUDIO_SHOT, process.env.STUDIO_SCRIPT)
}

/** Development aid: STUDIO_SHOT=out.png [STUDIO_SCRIPT=steps.js] runs renderer steps and saves screenshots. */
function devScreenshots(w: BrowserWindow, shot: string, script?: string) {
  const { readFileSync, writeFileSync } = require('fs') as typeof import('fs')
  // STUDIO_SAVE_DIR answers every save dialog with that folder, so scripts can save files.
  const saveDir = process.env.STUDIO_SAVE_DIR
  if (saveDir) Object.assign(dialog, { showSaveDialog: async (_w: unknown, o: Electron.SaveDialogOptions) => ({ canceled: false, filePath: join(saveDir, o.defaultPath ?? 'file') }) })
  w.webContents.once('did-finish-load', async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    await wait(Number(process.env.STUDIO_DELAY ?? 2500))
    const steps: string[] = script ? readFileSync(script, 'utf8').split('\n// ---\n') : ['']
    for (let i = 0; i < steps.length; i++) {
      try { if (steps[i].trim()) { const r = await w.webContents.executeJavaScript(steps[i]); if (typeof r === 'string') console.log('result', i, r)
            // A step can end with "WHEEL x y deltaY" to scroll there with a real mouse wheel.
            const m = typeof r === 'string' && /^WHEEL (\d+) (\d+) (-?\d+)/.exec(r)
            if (m) for (let k = 0; k < 5; k++) { w.webContents.sendInputEvent({ type: 'mouseWheel', x: +m[1], y: +m[2], deltaX: 0, deltaY: +m[3], canScroll: true } as Electron.MouseWheelInputEvent); await wait(60) } } } catch (e) { console.error('step', i, e) }
      await wait(Number(process.env.STUDIO_WAIT ?? 1200))
      const img = await w.webContents.capturePage()
      const out = shot.replace(/\.png$/, `-${i}.png`)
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
        { label: 'New Chess960 Game', accelerator: 'CmdOrCtrl+Alt+R', click: cmd('game.new960') },
        { label: 'Set Up a Position…', accelerator: 'CmdOrCtrl+Shift+N', click: cmd('setup.open') },
        { label: 'Open Database…', accelerator: 'CmdOrCtrl+O', click: cmd('base.open') },
        { label: 'Open PGN File…', accelerator: 'CmdOrCtrl+Shift+O', click: cmd('base.openPgn') },
        { label: 'New Database…', click: cmd('base.create') },
        { type: 'separator' },
        { label: 'Save Game', accelerator: 'CmdOrCtrl+S', click: cmd('game.save') },
        { label: 'Save Game As New', accelerator: 'CmdOrCtrl+Shift+S', click: cmd('game.saveAsNew') },
        { label: 'Save Game as PGN File…', click: cmd('game.savePgn') },
        { label: 'Export Game as Web Page…', click: cmd('game.exportHtml') },
        { label: 'Export Game as PDF…', click: cmd('game.exportPdf') },
        { label: 'Export Game as LaTeX…', click: cmd('game.exportTex') },
        { label: 'Import PGN into Database…', click: cmd('base.importPgn') },
        { label: 'Export Database as PGN…', click: cmd('base.exportPgn') },
        { label: 'Export Database as PDF…', click: cmd('base.exportPdf') },
        { label: 'Export Database as Web Page…', click: cmd('base.exportHtml') },
        { label: 'Export Database as LaTeX…', click: cmd('base.exportTex') },
        { label: 'Clean Up Database…', click: cmd('base.cleanup') },
        { type: 'separator' },
        { label: 'Import Scid vs. Mac Settings', click: cmd('settings.importScidvspc') },
        { type: 'separator' },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: cmd('tab.close') },
        ...(isMac ? [] : [{ role: 'quit' as const }])
      ]
    },
    {
      label: 'Edit',
      submenu: [
        // Undo and redo go to the game unless a text box has the keyboard (see actions.undo).
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: cmd('edit.undo') },
        { label: 'Redo', accelerator: isMac ? 'Cmd+Shift+Z' : 'Ctrl+Y', click: cmd('edit.redo') },
        { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Copy FEN', accelerator: 'CmdOrCtrl+Shift+C', click: cmd('pos.copyFen') },
        { label: 'Paste FEN / PGN', accelerator: 'CmdOrCtrl+Shift+V', click: cmd('pos.paste') },
        { type: 'separator' },
        { label: 'Search Games…', accelerator: 'CmdOrCtrl+Shift+F', click: cmd('search.open') },
        { label: 'Find Games with This Position', click: cmd('search.position') },
        { label: 'Find Novelty', accelerator: 'CmdOrCtrl+Alt+N', click: cmd('game.novelty') },
        { label: 'Opening Report', accelerator: 'CmdOrCtrl+Alt+P', click: cmd('game.openingReport') },
        { label: 'Merge Game…', accelerator: 'CmdOrCtrl+Alt+M', click: cmd('game.merge') },
        { label: 'Bookmark This Position', accelerator: 'CmdOrCtrl+D', click: cmd('game.bookmark') },
        { label: 'Bookmarks…', accelerator: 'CmdOrCtrl+Alt+B', click: cmd('view.bookmarks') },
        { label: 'Tournament Crosstable', accelerator: 'CmdOrCtrl+Shift+X', click: cmd('game.crosstable') },
        { label: 'Browse Openings by ECO Code', accelerator: 'CmdOrCtrl+Alt+O', click: cmd('view.eco') },
        {
          label: 'Tree Mask',
          submenu: [
            { label: "Add This Game's Moves", click: cmd('mask.addGame') },
            { label: 'Open…', click: cmd('mask.open') },
            { label: 'Save As…', click: cmd('mask.saveAs') }
          ]
        }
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
        { label: 'Lichess', accelerator: 'CmdOrCtrl+Shift+L', click: cmd('view.explorer') },
        { label: 'Learn', accelerator: 'CmdOrCtrl+Shift+K', click: cmd('view.learn') },
        { label: 'Puzzles', accelerator: 'CmdOrCtrl+Shift+J', click: cmd('puzzle.open') },
        { label: 'Support Scid Studio', click: cmd('view.support') },
        { type: 'separator' },
        { label: 'Toggle Side Bar', accelerator: 'CmdOrCtrl+B', click: cmd('toggle.sidebar') },
        { label: 'Toggle Panel', accelerator: 'CmdOrCtrl+J', click: cmd('toggle.panel') },
        { label: 'Flip Board', accelerator: 'CmdOrCtrl+F', click: cmd('board.flip') },
        { label: 'Toggle Theme', click: cmd('theme.toggle') },
        { label: 'Board, Pieces and Sound…', click: cmd('view.appearance') },
        { label: 'Move Sounds', accelerator: 'CmdOrCtrl+Alt+S', click: cmd('sound.toggle') },
        { type: 'separator' },
        { role: 'togglefullscreen' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' }, { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Engine',
      submenu: [
        { label: 'Start / Stop Analysis', accelerator: 'CmdOrCtrl+E', click: cmd('engine.toggle') },
        { label: 'Start / Stop Second Engine', accelerator: 'CmdOrCtrl+Alt+E', click: cmd('engine.toggle2') },
        { label: 'Engine Tournament…', accelerator: 'CmdOrCtrl+Alt+T', click: cmd('engine.tournament') },
        { label: 'Add Engine…', click: cmd('engine.add') },
        { type: 'separator' },
        { label: 'Annotate This Game', accelerator: 'CmdOrCtrl+Shift+H', click: cmd('annotate.game') },
        { label: 'Annotate Games…', click: cmd('annotate.open') },
        { label: 'Review My Recent Games…', accelerator: 'CmdOrCtrl+Shift+R', click: cmd('review.open') },
        { label: 'Prepare for an Opponent…', accelerator: 'CmdOrCtrl+Shift+U', click: cmd('prep.open') },
        { label: 'Daily Training', accelerator: 'CmdOrCtrl+Alt+D', click: cmd('daily.open') },
        { label: 'Train My Repertoire', accelerator: 'CmdOrCtrl+Shift+Y', click: cmd('rep.open') },
        { label: 'Play the Engine', accelerator: 'CmdOrCtrl+Shift+G', click: cmd('play.open') },
        { label: 'Correspondence Chess…', accelerator: 'CmdOrCtrl+Alt+C', click: cmd('cc.open') },
        { label: 'Guess the Move', accelerator: 'CmdOrCtrl+Shift+M', click: cmd('guess.open') },
        { label: 'Player Stats…', accelerator: 'CmdOrCtrl+Shift+A', click: cmd('stats.open') }
      ]
    },
    {
      label: 'Lichess',
      submenu: [
        { label: 'Pull New Games Now', click: cmd('lichess.sync') },
        { label: 'Lichess Settings…', click: cmd('view.explorer') }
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

/** Pages the app may open in the browser: Lichess, Wikibooks, Project Gutenberg and donation sites. */
export function externalAllowed(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && EXTERNAL_HOSTS.has(u.hostname)
  } catch { return false }
}
const EXTERNAL_HOSTS = new Set(['lichess.org', 'en.wikibooks.org', 'www.gutenberg.org', 'github.com', 'scidvspc.sourceforge.net', 'www.buymeacoffee.com', 'buymeacoffee.com', 'ko-fi.com', 'www.patreon.com', 'liberapay.com', 'opencollective.com', 'www.paypal.com', 'paypal.me'])

/** Pulls new Lichess games; one pull at a time. */
function runSync() {
  if (!syncing) {
    syncing = (async () => {
      await scid.start()
      return syncLichess(scid)
    })().finally(() => { syncing = null })
  }
  return syncing
}

const SYNC_EVERY = 15 * 60 * 1000
/** Pulls new games on startup and every 15 minutes while automatic pulling is on. */
export function autoSync() {
  if (!loadSettings().lichessSync?.enabled) return
  runSync().then((r) => send('lichess:synced', r), (e) => send('log', `Lichess: ${String((e as Error).message ?? e)}`))
}

function registerIpc() {
  const h = (ch: string, fn: (...a: any[]) => unknown) => ipcMain.handle(ch, (_e, ...a) => fn(...a))

  // Scid database engine
  h('scid:version', async () => { await scid.start(); return scid.version })
  h('scid:status', () => ({ version: scid.version, error: scid.error }))
  h('scid:bases', () => scid.bases())
  h('scid:open', async (path: string, readonly = false) => {
    const info = await scid.open(path, readonly)
    rememberBase(path)
    return info
  })
  h('scid:create', (path: string) => scid.create(path))
  h('scid:close', async (slot: number, path?: string) => {
    await scid.close(slot)
    if (path) { const s = loadSettings(); saveSettings({ openBases: s.openBases.filter((p) => p !== path && p !== path.replace(/\.si4$/, '')) }) }
    return true
  })
  h('scid:list', (slot: number, filter: string, start: number, count: number, sort?: string) => scid.list(slot, filter, start, count, sort))
  h('scid:filterText', (slot: number, text: string) => scid.filterText(slot, text))
  h('scid:game', (slot: number, n: number) => scid.game(slot, n))
  h('scid:save', (slot: number, n: number, pgn: string) => scid.save(slot, n, pgn))
  h('scid:importFile', (slot: number, path: string) => scid.importFile(slot, path))
  h('scid:importText', (slot: number, pgn: string) => scid.importText(slot, pgn))
  h('scid:tree', (slot: number, fen: string, uciMoves: string[]) => scid.tree(slot, fen, uciMoves))
  h('scid:setDeleted', (slot: number, nums: number[], on: boolean) => scid.setDeleted(slot, nums, on))
  h('scid:ecoStats', (slot: number) => scid.ecoStats(slot))
  h('eco:book', () => { const p = join(resourcesDir(), 'scid.eco'); return existsSync(p) ? ecoBook(p) : [] })
  h('scid:novelty', (slot: number, fen: string, moves: string[], before: string, skip: number) => scid.novelty(slot, fen, moves, before, skip))
  h('scid:setFlag', (slot: number, nums: number[], flag: string, on: boolean) => scid.setFlag(slot, nums, flag, on))
  h('scid:gameFlags', (slot: number, n: number) => scid.gameFlags(slot, n))
  h('scid:customFlags', (slot: number) => scid.customFlags(slot))
  h('scid:setCustomFlag', (slot: number, c: number, name: string) => scid.setCustomFlag(slot, c, name))
  h('scid:cleanupInfo', (slot: number) => scid.cleanupInfo(slot))
  h('scid:duplicates', (slot: number) => scid.duplicates(slot))
  h('scid:players', (slot: number) => scid.players(slot))
  h('scid:renamePlayer', (slot: number, from: string, to: string) => scid.renamePlayer(slot, from, to))
  h('scid:classify', (slot: number, all: boolean) => scid.classify(slot, all))
  h('scid:eco', (fens: string[]) => scid.ecoLookup(fens))
  h('scid:compact', (slot: number) => scid.compact(slot))
  h('scid:export', (slot: number, kind: ExportKind, name: string, filter: string, filterOnly: boolean) => exportGames(slot, kind, name, filter, filterOnly))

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
  h('dialog:openMask', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Open a tree mask', properties: ['openFile'], filters: [{ name: 'Tree mask', extensions: ['json'] }] })
    return r.canceled ? null : r.filePaths[0]
  })
  h('dialog:saveMask', async () => {
    const r = await dialog.showSaveDialog(win!, { title: 'Save the tree mask as', defaultPath: 'My tree mask.json', filters: [{ name: 'Tree mask', extensions: ['json'] }] })
    return r.canceled ? null : r.filePath
  })
  h('game:savePgn', async (text: string, name: string) => {
    const r = await dialog.showSaveDialog(win!, { title: 'Save the game as a PGN file', defaultPath: `${safeName(name, 'Game')}.pgn`, filters: [{ name: 'PGN', extensions: ['pgn'] }] })
    if (r.canceled || !r.filePath) return null
    writeFileNow(r.filePath, text.endsWith('\n') ? text : text + '\n')
    return r.filePath
  })
  h('report:save', async (html: string, name: string, kind: 'html' | 'pdf') => {
    const r = await dialog.showSaveDialog(win!, { title: `Save the report as ${KIND[kind].title}`, defaultPath: `${safeName(name, 'Report')}.${kind}`, filters: [KIND[kind].filter] })
    if (r.canceled || !r.filePath) return null
    if (kind === 'pdf') await printPdf(html, r.filePath)
    else writeFileNow(r.filePath, html)
    return r.filePath
  })
  h('game:export', async (pgn: string, name: string, kind: 'html' | 'pdf' | 'tex') => {
    const r = await dialog.showSaveDialog(win!, { title: `Export the game as ${KIND[kind].title}`, defaultPath: `${safeName(name, 'Game')}.${kind}`, filters: [KIND[kind].filter] })
    if (r.canceled || !r.filePath) return null
    const games = readGames(pgn)
    if (kind === 'tex') writeFileNow(r.filePath, gamesTex(games, name || 'Game'))
    else if (kind === 'html') writeFileNow(r.filePath, gamesPage(games, name || 'Game'))
    else await printPdf(gamesPage(games, name || 'Game'), r.filePath)
    return r.filePath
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
  const pub = (s: ReturnType<typeof loadSettings>) => ({ ...s, lichessToken: undefined, xfcc: undefined })
  h('settings:get', () => pub(loadSettings()))
  h('settings:set', (patch) => { delete patch.lichessToken; delete patch.xfcc; return pub(saveSettings(patch)) })
  h('settings:importScidvspc', () => {
    const plan = planImport(loadSettings(), readScidvspc())
    return { dir: plan.dir, added: plan.added, skippedEngines: plan.skippedEngines, settings: pub(saveSettings(plan.patch)) }
  })

  // Lichess opening explorer
  h('lichess:explorer', (db: 'masters' | 'lichess', fen: string, play: string[]) => explorer(db, fen, play))
  h('lichess:setToken', (t: string) => setLichessToken(t))
  h('lichess:hasToken', () => hasLichessToken())
  h('lichess:account', () => lichessAccount())
  h('lichess:games', async (username: string, max: number, o?: { perfType?: string; evals?: boolean }) => splitPgn(await userGames(username, { max, perfType: o?.perfType || undefined, evals: !!o?.evals })))
  h('lichess:sync', () => runSync())
  h('lichess:defaultSyncBase', (username: string) => defaultSyncBase(username))
  h('lichess:tablebase', (fen: string) => tablebase(fen))
  h('lichess:wikibook', (sans: string[]) => wikibook(sans))
  h('cc:servers', () => Xfcc.listServers())
  h('cc:saveServer', (s: { id?: string; name: string; uri: string; user: string; password?: string }) => Xfcc.saveServer(s))
  h('cc:removeServer', (id: string) => Xfcc.removeServer(id))
  h('cc:games', () => Xfcc.allGames())
  h('cc:move', (server: string, m: Xfcc.XfccMove) => Xfcc.sendMove(server, m))
  h('cc:mail', (to: string, subject: string, body: string) => {
    if (!/^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(to.trim())) throw new Error('That email address doesn’t look right.')
    return shell.openExternal(`mailto:${encodeURIComponent(to.trim()).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`)
  })
  h('app:openExternal', (url: string) => { if (externalAllowed(url)) shell.openExternal(url) })

  // Game review: a second engine process, so live analysis keeps running.
  // With several workers, each engine gets its share of the cores and the hash.
  h('review:eval', async (cfg: EngineConfig, fen: string, ms: number, depth?: number, worker = 0, workers = 1) => {
    const n = Math.max(1, Math.min(batchWorkers(), Math.round(workers)))
    const w = Math.max(0, Math.min(n - 1, Math.round(worker)))
    const key = `${cfg.path}|${n}`
    if (key !== evalPoolKey) { stopEvalPool(); evalPoolKey = key }
    let e = evalPool[w]
    if (!e) {
      e = new EvalEngine(cfg, { threads: Math.max(1, Math.floor(cpus().length / 2 / n)), share: n })
      evalPool[w] = e
      try { await e.start() } catch (err) { evalPool[w] = undefined; throw err }
    }
    return e.evaluate(fen, ms, depth)
  })
  h('review:workers', () => batchWorkers())
  h('puzzles:status', () => puzzleStatus())
  h('puzzles:download', () => downloadPuzzles((n) => send('puzzles:progress', n)))
  h('puzzles:cancel', () => { cancelPuzzleDownload(); return true })
  h('puzzles:pick', (o: PickOptions) => pickPuzzle(o))
  h('puzzles:online', (angle: string, difficulty: string) => lichessPuzzle(angle, difficulty))
  h('puzzles:addMine', (list: Puzzle[]) => addMyPuzzles(list))
  h('puzzles:removeMine', (id: string) => removeMyPuzzle(id))
  h('repertoire:load', () => loadRepertoire())
  h('repertoire:save', (cards: RepCard[]) => saveRepertoire(cards))
  h('daily:load', () => loadDaily())
  h('daily:save', (data: unknown) => saveDaily(data))
  h('mask:load', (file?: string) => loadMask(file || undefined))
  h('mask:save', (file: string, mask: TreeMask) => saveMask(file, mask))
  h('review:stop', () => { stopEvalPool(); return true })

  // Playing against the engine: a third process, so analysis and review keep their own.
  h('play:move', async (cfg: EngineConfig, fen: string, ms: number, strength: { elo?: number; skill?: number }, fresh: boolean) => {
    if (!playEngine || playEngine.config.path !== cfg.path) {
      playEngine?.quit()
      playEngine = new EvalEngine(cfg)
      try { await playEngine.start() } catch (e) { playEngine = null; throw e }
    }
    if (fresh) playEngine.newGame()
    playEngine.setStrength(strength)
    return (await playEngine.evaluate(fen, ms)).best
  })
  h('play:stop', () => { playEngine?.quit(); playEngine = null; return true })

  // Engine tournaments: one engine process per player, each with a share of the cores.
  h('match:move', async (player: number, cfg: EngineConfig, fen: string, ms: number, strength: { elo?: number; skill?: number }, fresh: boolean, players = 2) => {
    let e = matchEngines[player]
    if (!e || e.config.path !== cfg.path) {
      e?.quit()
      e = new EvalEngine(cfg, { threads: 1, share: Math.max(2, players) })
      matchEngines[player] = e
      try { await e.start() } catch (err) { matchEngines[player] = undefined; throw err }
    }
    if (fresh) e.newGame()
    e.setStrength(strength)
    return e.evaluate(fen, ms)
  })
  h('match:stop', () => { for (const e of matchEngines.splice(0)) e?.quit(); return true })

  // Opening books
  h('book:lookup', (path: string, keyHex: string) => bookLookup(path, keyHex))

  // UCI engines
  h('engine:detect', () => detectEngines())
  h('engine:analyse', async (cfg: EngineConfig, fen: string, moves: string[], multipv: number, which = 0) => {
    const i = which === 1 ? 1 : 0
    let e = engines[i]
    if (!e || e.config.path !== cfg.path) {
      e?.quit()
      e = new UciEngine(cfg)
      engines[i] = e
      e.on('update', (u: EngineUpdate) => send('engine:update', { ...u, which: i }))
      e.on('exit', () => { if (engines[i] === e) engines[i] = null; send('engine:stopped', i) })
      await e.start()
    }
    e.analyse(fen, moves, multipv)
    return e.name
  })
  /** Stops one engine, or both when `which` is left out. */
  h('engine:stop', (which?: number) => { for (const [i, e] of engines.entries()) if (which == null || which === i) e?.stop(); return true })
  h('engine:quit', (which?: number) => {
    for (const [i, e] of engines.entries()) if (which == null || which === i) { e?.quit(); engines[i] = null }
    return true
  })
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
  scid.start().catch((e) => send('log', String(e.message || e)))
  for (const a of process.argv.slice(1)) if (/\.(si4|pgn)$/i.test(a) && existsSync(a)) pendingOpen.push(a)
  createWindow()
  setTimeout(autoSync, 8000)
  setInterval(autoSync, SYNC_EVERY)
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => { for (const e of engines) e?.quit(); stopEvalPool(); playEngine?.quit(); for (const e of matchEngines) e?.quit() })

/** Asks where to save, then writes the games as PGN, or lays them out and prints a PDF. Deleted games are left out. */
export type ExportKind = 'pgn' | 'pdf' | 'html' | 'tex'

const KIND: Record<ExportKind, { title: string; filter: { name: string; extensions: string[] } }> = {
  pgn: { title: 'PGN', filter: { name: 'PGN', extensions: ['pgn'] } },
  pdf: { title: 'PDF', filter: { name: 'PDF', extensions: ['pdf'] } },
  html: { title: 'a web page', filter: { name: 'Web page', extensions: ['html'] } },
  tex: { title: 'LaTeX', filter: { name: 'LaTeX', extensions: ['tex'] } }
}

const safeName = (name: string, fallback: string) => name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || fallback

/** Prints a page to a PDF file in a hidden window that runs no scripts. */
async function printPdf(html: string, path: string, background = true) {
  const { mkdtempSync, rmSync } = require('fs') as typeof import('fs')
  const { tmpdir } = require('os') as typeof import('os')
  const dir = mkdtempSync(join(tmpdir(), 'scid-pdf-'))
  const page = new BrowserWindow({ show: false, webPreferences: { javascript: false } })
  try {
    writeFileNow(join(dir, 'page.html'), html)
    await page.loadFile(join(dir, 'page.html'))
    writeFileNow(path, await page.webContents.printToPDF({ pageSize: 'A4', printBackground: background }))
  } finally { page.destroy(); rmSync(dir, { recursive: true, force: true }) }
}

export async function exportGames(slot: number, kind: ExportKind, name: string, filter: string, filterOnly: boolean): Promise<{ path: string; count: number; capped?: boolean } | null> {
  const base = safeName(name, 'games')
  const r = await dialog.showSaveDialog(win!, { title: `Export games as ${KIND[kind].title}`, defaultPath: `${base}.${kind}`, filters: [KIND[kind].filter] })
  if (r.canceled || !r.filePath) return null
  if (kind === 'pgn') return { path: r.filePath, count: await scid.exportPgn(slot, r.filePath, filter, filterOnly) }
  const { mkdtempSync, readFileSync, rmSync } = require('fs') as typeof import('fs')
  const { tmpdir } = require('os') as typeof import('os')
  const dir = mkdtempSync(join(tmpdir(), 'scid-export-'))
  try {
    await scid.exportPgn(slot, join(dir, 'games.pgn'), filter, filterOnly)
    const all = splitPgn(readFileSync(join(dir, 'games.pgn'), 'utf8'))
    const games = all.slice(0, PDF_MAX_GAMES)
    if (kind === 'pdf') await printPdf(gamesHtml(games, base), r.filePath, false)
    else {
      const read = readGames(games.join('\n\n'))
      writeFileNow(r.filePath, kind === 'html' ? gamesPage(read, base) : gamesTex(read, base))
    }
    return { path: r.filePath, count: games.length, capped: all.length > games.length || undefined }
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
