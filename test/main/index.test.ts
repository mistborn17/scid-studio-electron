import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { EventEmitter } from 'events'
import { resolve, join } from 'path'
import { mkdtempSync, existsSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { makeElectron } from './electron-mock'

let env: ReturnType<typeof makeElectron>
let scid: any
let engines: any[]
let startFails = false
let evals: any[] = []
let syncFails = false
const sync = vi.fn(async () => { if (syncFails) throw new Error('offline'); return { added: 1 } })

class FakeEval {
  quit = vi.fn()
  evaluate = vi.fn(async (fen: string) => ({ best: fen, depth: 1 }))
  setStrength = vi.fn()
  newGame = vi.fn()
  constructor(public config: any, public cpu: any = {}) { evals.push(this) }
  async start() { if (this.config.path === '/bad') throw new Error('no eval') }
}

class FakeEngine extends EventEmitter {
  name = 'Fake'
  analyse = vi.fn()
  stop = vi.fn()
  quit = vi.fn()
  constructor(public config: any) { super(); engines.push(this) }
  async start() { if (startFails) throw new Error('nope') }
}

async function boot(opts: { platform?: string; argv?: string[]; rendererUrl?: string; shot?: string; script?: string; startError?: boolean } = {}) {
  vi.resetModules()
  env = makeElectron()
  engines = []
  scid = {
    version: '4.27', error: '',
    start: vi.fn(async () => { if (opts.startError) throw new Error('core missing') }),
    bases: vi.fn(async () => []), open: vi.fn(async (p: string) => ({ slot: 2, file: p })), create: vi.fn(async () => ({ slot: 3 })),
    close: vi.fn(async () => true), list: vi.fn(), filterText: vi.fn(), game: vi.fn(), save: vi.fn(),
    importFile: vi.fn(), importText: vi.fn(), tree: vi.fn(),
    setDeleted: vi.fn(async () => 1), setFlag: vi.fn(async () => 1), novelty: vi.fn(async () => ({ first: 1 })), ecoStats: vi.fn(async () => ({ codes: {}, none: 0 })), gameFlags: vi.fn(async () => 'W'), customFlags: vi.fn(async () => ['']), setCustomFlag: vi.fn(async () => undefined), cleanupInfo: vi.fn(async () => ({ numGames: 1 })), duplicates: vi.fn(async () => [[1, 2]]),
    players: vi.fn(async () => []), renamePlayer: vi.fn(async () => 3), classify: vi.fn(async () => 4), ecoLookup: vi.fn(async () => [null]), compact: vi.fn(async () => ({ removed: 1 })),
    exportPgn: vi.fn(async (_s: number, path: string) => { require('fs').writeFileSync(path, '[White "A"]\n1.e4 *\n\n[White "B"]\n1.d4 *'); return 2 })
  }
  vi.doMock('electron', () => env.electron)
  vi.doMock('../../src/main/scidcore', () => ({ ScidCore: vi.fn(function () { return scid }) }))
  evals = []
  vi.doMock('../../src/main/uci', () => ({ UciEngine: FakeEngine, EvalEngine: FakeEval, detectEngines: () => [{ id: 'd' }] }))
  vi.doMock('../../src/main/puzzles', () => ({
    puzzleStatus: () => ({ pack: 1, mine: 2 }), cancelPuzzleDownload: vi.fn(), pickPuzzle: (o: any) => ({ picked: o }),
    addMyPuzzles: (l: any[]) => l.length, removeMyPuzzle: () => 0,
    downloadPuzzles: async (cb: (n: number) => void) => { cb(5); return 5 }
  }))
  vi.doMock('../../src/main/lichessSync', () => ({ syncLichess: sync, defaultSyncBase: (u: string) => `/docs/${u}.si4` }))
  vi.doMock('../../src/main/polyglot', () => ({ bookLookup: vi.fn(async () => [{ move: 1 }]) }))
  vi.doMock('../../src/main/lichess', () => ({ explorer: vi.fn(async () => 'ex'), setLichessToken: vi.fn(() => true), hasLichessToken: () => false,
    lichessAccount: vi.fn(async () => ({ username: 'kish' })), userGames: vi.fn(async () => 'a\n\nb'), splitPgn: (t: string) => t.split('\n\n'),
    tablebase: vi.fn(async (f: string) => ({ tb: f })), lichessPuzzle: vi.fn(async (a: string, d: string) => ({ online: a + d })), wikibook: vi.fn(async (s: string[]) => ({ wiki: s })) }))
  const plat = Object.getOwnPropertyDescriptor(process, 'platform')!
  if (opts.platform) Object.defineProperty(process, 'platform', { value: opts.platform, configurable: true })
  const argv = process.argv
  if (opts.argv) process.argv = [argv[0], ...opts.argv]
  if (opts.rendererUrl) process.env.ELECTRON_RENDERER_URL = opts.rendererUrl
  if (opts.shot) process.env.STUDIO_SHOT = opts.shot
  if (opts.script) process.env.STUDIO_SCRIPT = opts.script
  await import('../../src/main/index')
  await new Promise((r) => setTimeout(r, 0))
  Object.defineProperty(process, 'platform', plat)
  process.argv = argv
  delete process.env.ELECTRON_RENDERER_URL
  delete process.env.STUDIO_SHOT
  delete process.env.STUDIO_SCRIPT
  return env
}

afterEach(() => { startFails = false; syncFails = false; sync.mockClear() })

describe('main process', () => {
  beforeEach(async () => { await boot({ platform: 'linux' }) })

  it('opens a window with the preload script and the built renderer', () => {
    const w = env.windows[0]
    expect(w.opts.webPreferences.contextIsolation).toBe(true)
    expect(w.opts.titleBarOverlay).toBeTruthy()
    expect(w.loaded).toMatch(/renderer[\\/]index\.html$/)
    w.events.get('ready-to-show')()
    expect(w.shown).toBe(true)
    expect(w.openHandler!({ url: 'https://x.org' })).toEqual({ action: 'deny' })
    expect(env.electron.shell.openExternal).toHaveBeenCalledWith('https://x.org')
    expect(env.electron.nativeTheme.themeSource).toBe('dark')
  })

  it('builds a menu whose items send commands to the window', () => {
    const tpl = env.electron.Menu.buildFromTemplate.mock.calls[0][0] as any[]
    expect(tpl[0].label).toBe('File')
    expect(tpl[0].submenu.at(-1).role).toBe('quit')
    tpl[0].submenu[0].click()
    expect(env.windows[0].sent).toContainEqual(['command', 'game.new'])
    tpl.at(-1).submenu[0].click()
    expect(env.electron.shell.openExternal).toHaveBeenCalledWith('https://scidvspc.sourceforge.net/')
  })

  it('wires the Scid core', async () => {
    const { call } = env
    expect(await call('scid:version')).toBe('4.27')
    expect(await call('scid:status')).toEqual({ version: '4.27', error: '' })
    await call('scid:bases'); await call('scid:create', '/n'); await call('scid:list', 1, '', 1, 5); await call('scid:filterText', 1, 'x')
    await call('scid:game', 1, 2); await call('scid:save', 1, 0, 'pgn'); await call('scid:importFile', 1, '/p.pgn'); await call('scid:importText', 1, 'pgn')
    await call('scid:tree', 1, '', ['e2e4'])
    expect(scid.tree).toHaveBeenCalledWith(1, '', ['e2e4'])
    expect(scid.importText).toHaveBeenCalledWith(1, 'pgn')
    const s = await import('../../src/main/settings')
    await call('scid:open', '/a/b.si4')
    await call('scid:open', '/a/c.si4', true)
    await call('scid:open', '/a/b.si4')
    expect(scid.open).toHaveBeenCalledWith('/a/c.si4', true)
    expect(s.loadSettings().recentBases).toEqual(['/a/b.si4', '/a/c.si4'])
    expect(s.loadSettings().openBases).toEqual(['/a/b.si4', '/a/c.si4'])
    await call('scid:close', 2, '/a/b.si4')
    await call('scid:close', 2)
    expect(s.loadSettings().openBases).toEqual(['/a/c.si4'])
  })

  it('shows file dialogs', async () => {
    const { call, electron } = env
    electron.dialog.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    electron.dialog.showSaveDialog.mockResolvedValue({ canceled: true })
    expect(await call('dialog:openBase')).toEqual([])
    expect(await call('dialog:openPgn')).toBeNull()
    expect(await call('dialog:createBase')).toBeNull()
    expect(await call('dialog:chooseEngine')).toBeNull()
    expect(await call('dialog:chooseBook')).toEqual([])
    expect(await call('dialog:openMask')).toBeNull()
    expect(await call('dialog:saveMask')).toBeNull()
    electron.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/x', '/y'] })
    electron.dialog.showSaveDialog.mockResolvedValue({ canceled: false, filePath: '/new.si4' })
    expect(await call('dialog:openBase')).toEqual(['/x', '/y'])
    expect(await call('dialog:openPgn')).toBe('/x')
    expect(await call('dialog:createBase')).toBe('/new.si4')
    expect(await call('dialog:chooseEngine')).toBe('/x')
    expect(await call('dialog:chooseBook')).toEqual(['/x', '/y'])
    expect(await call('dialog:openMask')).toBe('/x')
    expect(await call('dialog:saveMask')).toBe('/new.si4')
  })

  it('saves one game as a PGN file', async () => {
    const { call, electron } = env
    const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'pgn-'))
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    expect(await call('game:savePgn', '1. e4 *', 'A – B')).toBeNull()
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: dir + '/g.pgn' })
    expect(await call('game:savePgn', '1. e4 *', 'A/B: "x"')).toBe(dir + '/g.pgn')
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].defaultPath).toBe('A B x.pgn')
    expect(require('fs').readFileSync(dir + '/g.pgn', 'utf8')).toBe('1. e4 *\n')
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: dir + '/h.pgn' })
    await call('game:savePgn', '1. d4 *\n', '')
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].defaultPath).toBe('Game.pgn')
    expect(require('fs').readFileSync(dir + '/h.pgn', 'utf8')).toBe('1. d4 *\n')
  })

  it('saves a report as a web page or a PDF', async () => {
    const { call, electron } = env
    const { mkdtempSync, readFileSync } = require('fs')
    const dir = mkdtempSync(require('path').join(require('os').tmpdir(), 'rep-'))
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    expect(await call('report:save', '<p>x</p>', 'Sicilian: Najdorf report', 'html')).toBeNull()
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].defaultPath).toBe('Sicilian Najdorf report.html')
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: dir + '/r.html' })
    expect(await call('report:save', '<p>x</p>', '', 'html')).toBe(dir + '/r.html')
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].defaultPath).toBe('Report.html')
    expect(readFileSync(dir + '/r.html', 'utf8')).toBe('<p>x</p>')
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: dir + '/r.pdf' })
    expect(await call('report:save', '<p>x</p>', 'R', 'pdf')).toBe(dir + '/r.pdf')
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].filters[0].name).toBe('PDF')
    expect(readFileSync(dir + '/r.pdf', 'utf8')).toBe('%PDF')
  })

  it('passes clean-up requests to the core', async () => {
    const { call } = env
    expect(await call('scid:setDeleted', 2, [1], true)).toBe(1)
    expect(scid.setDeleted).toHaveBeenCalledWith(2, [1], true)
    expect(await call('scid:setFlag', 2, [1], 'W', true)).toBe(1)
    expect(scid.setFlag).toHaveBeenCalledWith(2, [1], 'W', true)
    expect(await call('scid:gameFlags', 2, 1)).toBe('W')
    expect(await call('scid:novelty', 2, '', ['e2e4'], '2020.01.01', 3)).toEqual({ first: 1 })
    expect(scid.novelty).toHaveBeenCalledWith(2, '', ['e2e4'], '2020.01.01', 3)
    expect(await call('scid:customFlags', 2)).toEqual([''])
    await call('scid:setCustomFlag', 2, 1, 'Prep')
    expect(scid.setCustomFlag).toHaveBeenCalledWith(2, 1, 'Prep')
    expect(await call('scid:cleanupInfo', 2)).toEqual({ numGames: 1 })
    expect(await call('scid:duplicates', 2)).toEqual([[1, 2]])
    expect(await call('scid:players', 2)).toEqual([])
    expect(await call('scid:renamePlayer', 2, 'a', 'b')).toBe(3)
    expect(await call('scid:classify', 2, false)).toBe(4)
    expect(await call('scid:eco', ['x'])).toEqual([null])
    expect(await call('scid:compact', 2)).toEqual({ removed: 1 })
  })

  it('exports games as PGN or PDF after asking where', async () => {
    const { call, electron } = env
    const { mkdtempSync, readFileSync } = require('fs')
    const dir = mkdtempSync(require('path').join(require('os').tmpdir(), 'exp-'))
    electron.dialog.showSaveDialog.mockResolvedValue({ canceled: true })
    expect(await call('scid:export', 2, 'pgn', 'My: db', '', false)).toBeNull()
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].defaultPath).toBe('My db.pgn')
    electron.dialog.showSaveDialog.mockResolvedValue({ canceled: false, filePath: dir + '/a.pgn' })
    expect(await call('scid:export', 2, 'pgn', '', 'f', true)).toEqual({ path: dir + '/a.pgn', count: 2 })
    expect(scid.exportPgn).toHaveBeenLastCalledWith(2, dir + '/a.pgn', 'f', true)
    electron.dialog.showSaveDialog.mockResolvedValue({ canceled: false, filePath: dir + '/a.pdf' })
    expect(await call('scid:export', 2, 'pdf', 'db', '', false)).toEqual({ path: dir + '/a.pdf', count: 2, capped: undefined })
    expect(readFileSync(dir + '/a.pdf', 'utf8')).toBe('%PDF')
    expect(electron.BrowserWindow.getAllWindows().some((w: any) => w.opts.webPreferences?.javascript === false)).toBe(false)
    electron.dialog.showSaveDialog.mockResolvedValue({ canceled: false, filePath: dir + '/a.html' })
    expect(await call('scid:export', 2, 'html', 'db', '', false)).toEqual({ path: dir + '/a.html', count: 2, capped: undefined })
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].filters[0].name).toBe('Web page')
    expect(readFileSync(dir + '/a.html', 'utf8')).toContain('<span class="mv main">1.d4</span>')
    electron.dialog.showSaveDialog.mockResolvedValue({ canceled: false, filePath: dir + '/a.tex' })
    await call('scid:export', 2, 'tex', 'db', '', false)
    expect(readFileSync(dir + '/a.tex', 'utf8')).toContain('\\section*{A -- ? \\hfill *}')
  })

  it('exports the game in front as a web page, PDF or LaTeX', async () => {
    const { call, electron } = env
    const { mkdtempSync, readFileSync } = require('fs')
    const dir = mkdtempSync(require('path').join(require('os').tmpdir(), 'gx-'))
    const pgn = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 $220 e5 1-0'
    electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    expect(await call('game:export', pgn, 'A – B', 'html')).toBeNull()
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].defaultPath).toBe('A – B.html')
    for (const kind of ['html', 'tex', 'pdf']) {
      electron.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: `${dir}/g.${kind}` })
      expect(await call('game:export', pgn, kind === 'tex' ? '' : 'A – B', kind)).toBe(`${dir}/g.${kind}`)
    }
    expect(electron.dialog.showSaveDialog.mock.calls.at(-1)[1].title).toBe('Export the game as PDF')
    expect(readFileSync(dir + '/g.html', 'utf8')).toContain('<figcaption>After 1.e4</figcaption>')
    expect(readFileSync(dir + '/g.tex', 'utf8')).toContain('\\title{Game}')
    expect(readFileSync(dir + '/g.pdf', 'utf8')).toBe('%PDF')
  })

  it('lists bundled files and handles small app requests', async () => {
    const { call, electron } = env
    const s = await call('app:samples')
    expect(s.bases.some((p: string) => p.endsWith('matein1.si4'))).toBe(true)
    expect(s.books.some((p: string) => p.endsWith('Elo2400.bin'))).toBe(true)
    await call('app:revealFile', '/f')
    expect(electron.shell.showItemInFolder).toHaveBeenCalledWith('/f')
    expect(await call('app:pathBase', '/a/b.si4')).toBe('b.si4')
    await call('app:openExternal', 'https://evil.example')
    expect(electron.shell.openExternal).not.toHaveBeenCalled()
    await call('app:openExternal', 'https://lichess.org/account/oauth/token/create?description=Scid+Studio')
    expect(electron.shell.openExternal).toHaveBeenCalledTimes(1)
  })

  it('keeps Xfcc passwords in the main process and opens mail for email games', async () => {
    const { call, electron } = env
    const [sv] = await call('cc:saveServer', { name: 'ICCF', uri: 'https://cc.example/x', user: 'me', password: 'pw' })
    expect(sv).toMatchObject({ name: 'ICCF', hasPassword: true })
    expect(await call('cc:servers')).toHaveLength(1)
    expect((await call('settings:get')).xfcc).toBeUndefined()
    await call('settings:set', { xfcc: [], multiPv: 2 })
    expect(await call('cc:servers')).toHaveLength(1)
    electron.net.fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => '<XfccGame><id>7</id><myTurn>true</myTurn></XfccGame>' })
    const [row] = await call('cc:games')
    expect(row.games[0]).toMatchObject({ id: '7', myTurn: true })
    electron.net.fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => '<MakeAMoveResult>Success</MakeAMoveResult>' })
    await call('cc:move', sv.id, { gameId: '7', moveCount: 1, move: 'e4' })
    expect(await call('cc:removeServer', sv.id)).toEqual([])
    await call('cc:mail', ' ana@example.com ', 'Game: 1.e4', 'My move & more')
    expect(electron.shell.openExternal).toHaveBeenLastCalledWith('mailto:ana@example.com?subject=Game%3A%201.e4&body=My%20move%20%26%20more')
    expect(() => call('cc:mail', 'ana@example.com?cc=x@y.z', 's', 'b')).toThrow('doesn’t look right')
  })

  it('never hands the Lichess token to the window', async () => {
    const { call } = env
    const out = await call('settings:set', { lichessToken: 'secret', multiPv: 4 })
    expect(out.lichessToken).toBeUndefined()
    expect(out.multiPv).toBe(4)
    expect((await call('settings:get')).lichessToken).toBeUndefined()
    expect(await call('lichess:explorer', 'masters', 'f', [])).toBe('ex')
    expect(await call('lichess:setToken', 't')).toBe(true)
    expect(await call('lichess:hasToken')).toBe(false)
    expect(await call('book:lookup', '/b.bin', 'ab')).toEqual([{ move: 1 }])
    expect(await call('scid:ecoStats', 2)).toEqual({ codes: {}, none: 0 })
    expect(Array.isArray(await call('eco:book'))).toBe(true)
  })

  it('passes Lichess, tablebase and Wikibooks requests on', async () => {
    const { call } = env
    expect(await call('lichess:account')).toEqual({ username: 'kish' })
    expect(await call('lichess:games', 'kish', 5)).toEqual(['a', 'b'])
    await call('lichess:games', 'kish', 5, { perfType: 'blitz', evals: true })
    await call('lichess:games', 'kish', 5, { perfType: '' })
    const lich = await import('../../src/main/lichess') as any
    expect(lich.userGames.mock.calls.slice(-3)).toEqual([['kish', { max: 5, perfType: undefined, evals: false }], ['kish', { max: 5, perfType: 'blitz', evals: true }], ['kish', { max: 5, perfType: undefined, evals: false }]])
    expect(await call('lichess:defaultSyncBase', 'kish')).toBe('/docs/kish.si4')
    expect(await call('lichess:tablebase', 'f')).toEqual({ tb: 'f' })
    expect(await call('lichess:wikibook', ['e4'])).toEqual({ wiki: ['e4'] })
  })

  it('passes puzzle requests on and reports download progress', async () => {
    const { call } = env
    expect(await call('puzzles:status')).toEqual({ pack: 1, mine: 2 })
    expect(await call('puzzles:download')).toBe(5)
    expect(env.windows[0].sent).toContainEqual(['puzzles:progress', 5])
    expect(await call('puzzles:cancel')).toBe(true)
    expect(await call('puzzles:pick', { source: 'mine' })).toEqual({ picked: { source: 'mine' } })
    expect(await call('puzzles:online', 'fork', 'normal')).toEqual({ online: 'forknormal' })
    expect(await call('puzzles:addMine', [1, 2])).toBe(2)
    expect(await call('puzzles:removeMine', 'x')).toBe(0)
    expect(await call('repertoire:load')).toEqual([])
    expect(await call('repertoire:save', [{ fen: 'f', move: 'e2e4' }])).toBe(1)
    expect(await call('repertoire:load')).toEqual([{ fen: 'f', move: 'e2e4' }])
    const m = await call('mask:load')
    expect(m.mask).toEqual({ positions: {} })
    expect(await call('mask:save', m.file, { positions: { k: { moves: { e4: { mine: true } } } } })).toBe(1)
    expect((await call('mask:load', m.file)).mask.positions.k.moves.e4).toEqual({ mine: true })
  })

  it('pulls Lichess games one pull at a time', async () => {
    const { call } = env
    const [a, b] = [call('lichess:sync'), call('lichess:sync')]
    expect(await a).toEqual({ added: 1 })
    expect(await b).toEqual({ added: 1 })
    expect(sync).toHaveBeenCalledTimes(1)
    await call('lichess:sync')
    expect(sync).toHaveBeenCalledTimes(2)
  })

  it('pulls on its own only when automatic pulling is on, and reports the result', async () => {
    const M = await import('../../src/main/index')
    const S = await import('../../src/main/settings')
    M.autoSync()
    expect(sync).not.toHaveBeenCalled()
    S.saveSettings({ lichessSync: { enabled: true, username: 'kish', base: '', since: 0 } })
    M.autoSync()
    await new Promise((r) => setTimeout(r, 0))
    expect(env.windows[0].sent).toContainEqual(['lichess:synced', { added: 1 }])
    syncFails = true
    M.autoSync()
    await new Promise((r) => setTimeout(r, 0))
    expect(env.windows[0].sent).toContainEqual(['log', 'Lichess: offline'])
  })

  it('opens only safe web pages', async () => {
    const M = await import('../../src/main/index')
    expect(M.externalAllowed('https://ko-fi.com/x')).toBe(true)
    expect(M.externalAllowed('http://lichess.org/')).toBe(false)
    expect(M.externalAllowed('https://lichess.org.evil.com/')).toBe(false)
    expect(M.externalAllowed('not a url')).toBe(false)
  })

  it('runs a separate engine for game review', async () => {
    const { call } = env
    expect(await call('review:eval', { path: '/a' }, 'f1', 100)).toEqual({ best: 'f1', depth: 1 })
    await call('review:eval', { path: '/a' }, 'f2', 100)
    expect(evals).toHaveLength(1)
    await call('review:eval', { path: '/b' }, 'f3', 100)
    expect(evals[0].quit).toHaveBeenCalled()
    expect(evals).toHaveLength(2)
    await expect(call('review:eval', { path: '/bad' }, 'f', 1)).rejects.toThrow('no eval')
    expect(await call('review:stop')).toBe(true)
    await call('review:eval', { path: '/a' }, 'f', 1, 12)
    expect(evals.at(-1).evaluate).toHaveBeenLastCalledWith('f', 1, 12)
    // Side by side: one engine per worker, each with its share of the machine.
    const M = await import('../../src/main/index')
    const n = await call('review:workers')
    expect(n).toBe(M.batchWorkers())
    const before = evals.length
    await call('review:eval', { path: '/a' }, 'g', 1, undefined, n - 1, n)
    await call('review:eval', { path: '/a' }, 'h', 1, undefined, 99, 99)
    expect(evals.length).toBe(before + (n > 1 ? 1 : 0))
    if (n > 1) expect(evals.at(-1).cpu).toMatchObject({ share: n })
    await call('review:eval', { path: '/c' }, 'i', 1)
    expect(evals.at(-1).cpu).toMatchObject({ share: 1, threads: expect.any(Number) })
    expect(M.batchWorkers(2)).toBe(1)
    expect(M.batchWorkers(4)).toBe(2)
    expect(M.batchWorkers(8)).toBe(4)
    expect(M.batchWorkers(64)).toBe(4)
    env.appEvents.get('before-quit')!()
    expect(evals.at(-1).quit).toHaveBeenCalled()
  })

  it('runs its own engine for playing games', async () => {
    const { call } = env
    expect(await call('play:move', { path: '/a' }, 'f1', 100, { skill: 3 }, true)).toBe('f1')
    expect(evals[0].newGame).toHaveBeenCalledTimes(1)
    expect(evals[0].setStrength).toHaveBeenCalledWith({ skill: 3 })
    await call('play:move', { path: '/a' }, 'f2', 100, {}, false)
    expect(evals).toHaveLength(1)
    expect(evals[0].newGame).toHaveBeenCalledTimes(1)
    await call('play:move', { path: '/b' }, 'f3', 100, {}, false)
    expect(evals[0].quit).toHaveBeenCalled()
    await expect(call('play:move', { path: '/bad' }, 'f', 1, {}, true)).rejects.toThrow('no eval')
    expect(await call('play:stop')).toBe(true)
    await call('play:move', { path: '/a' }, 'f', 1, {}, true)
    env.appEvents.get('before-quit')!()
    expect(evals.at(-1).quit).toHaveBeenCalled()
  })

  it('runs one engine per tournament player', async () => {
    const { call } = env
    expect(await call('match:move', 0, { path: '/a' }, 'f1', 50, { elo: 1500 }, true, 3)).toEqual({ best: 'f1', depth: 1 })
    expect(evals[0].cpu).toEqual({ threads: 1, share: 3 })
    expect(evals[0].setStrength).toHaveBeenCalledWith({ elo: 1500 })
    await call('match:move', 1, { path: '/a' }, 'f2', 50, {}, true)
    expect(evals).toHaveLength(2)
    expect(evals[1].cpu).toEqual({ threads: 1, share: 2 })
    await call('match:move', 0, { path: '/a' }, 'f3', 50, {}, false)
    expect(evals).toHaveLength(2)
    expect(evals[0].newGame).toHaveBeenCalledTimes(1)
    await call('match:move', 0, { path: '/b' }, 'f4', 50, {}, false)
    expect(evals[0].quit).toHaveBeenCalled()
    await expect(call('match:move', 2, { path: '/bad' }, 'f', 1, {}, true)).rejects.toThrow('no eval')
    env.appEvents.get('before-quit')!()
    expect(evals[1].quit).toHaveBeenCalled()
    expect(await call('match:stop')).toBe(true)
    expect(evals[2].quit).toHaveBeenCalled()
  })

  it('runs one engine at a time and forwards its updates', async () => {
    const { call } = env
    expect(await call('engine:detect')).toEqual([{ id: 'd' }])
    expect(await call('engine:stop')).toBe(true)
    expect(await call('engine:analyse', { path: '/a' }, 'fen', [], 2)).toBe('Fake')
    await call('engine:analyse', { path: '/a' }, 'fen2', [], 2)
    expect(engines.length).toBe(1)
    expect(engines[0].analyse).toHaveBeenLastCalledWith('fen2', [], 2)
    engines[0].emit('update', { u: 1 })
    expect(env.windows[0].sent).toContainEqual(['engine:update', { u: 1, which: 0 }])
    await call('engine:analyse', { path: '/b' }, 'fen', [], 1)
    expect(engines[0].quit).toHaveBeenCalled()
    engines[0].emit('exit')                       // the old engine going away changes nothing
    expect(env.windows[0].sent).toContainEqual(['engine:stopped', 0])
    await call('engine:stop')
    expect(engines[1].stop).toHaveBeenCalled()
    env.appEvents.get('before-quit')!()
    expect(engines[1].quit).toHaveBeenCalled()
    expect(await call('engine:quit')).toBe(true)
    env.appEvents.get('before-quit')!()
  })

  it('runs a second engine beside the first', async () => {
    const { call } = env
    await call('engine:analyse', { path: '/a' }, 'fen', [], 2)
    await call('engine:analyse', { path: '/b' }, 'fen', [], 1, 1)
    expect(engines).toHaveLength(2)
    expect(engines[1].analyse).toHaveBeenLastCalledWith('fen', [], 1)
    engines[1].emit('update', { u: 2 })
    expect(env.windows[0].sent).toContainEqual(['engine:update', { u: 2, which: 1 }])
    await call('engine:stop', 1)
    expect(engines[1].stop).toHaveBeenCalledTimes(1)
    expect(engines[0].stop).not.toHaveBeenCalled()
    await call('engine:quit', 1)
    expect(engines[1].quit).toHaveBeenCalled()
    expect(engines[0].quit).not.toHaveBeenCalled()
    engines[1].emit('exit')
    expect(env.windows[0].sent).toContainEqual(['engine:stopped', 1])
    await call('engine:analyse', { path: '/b' }, 'fen2', [], 1, 1)
    expect(engines).toHaveLength(3)
    engines[2].emit('exit')                       // a crash frees the slot, so the next call starts it again
    await call('engine:analyse', { path: '/b' }, 'fen3', [], 1, 1)
    expect(engines).toHaveLength(4)
  })

  it('reports an engine that fails to start', async () => {
    startFails = true
    await expect(env.call('engine:analyse', { path: '/c' }, 'f', [], 1)).rejects.toThrow('nope')
  })

  it('handles files opened from Finder and window lifecycle', async () => {
    const e = { preventDefault: vi.fn() }
    env.appEvents.get('open-file')!(e, '/x.si4')
    expect(env.windows[0].sent).toContainEqual(['open-path', '/x.si4'])
    env.windows[0].events.get('closed')()
    env.appEvents.get('open-file')!(e, '/y.si4')
    expect(await env.call('app:pendingOpen')).toEqual(['/y.si4'])
    expect(await env.call('app:pendingOpen')).toEqual([])
    env.windows[0].destroyed = true
    env.appEvents.get('activate')!()
    expect(env.windows.length).toBe(2)
    env.appEvents.get('activate')!()
    expect(env.windows.length).toBe(2)
    const plat = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true })
    env.appEvents.get('window-all-closed')!()
    Object.defineProperty(process, 'platform', plat)
    expect(env.electron.app.quit).toHaveBeenCalled()
  })
})

describe('main process on macOS', () => {
  it('uses the Mac menu and window style, loads the dev server and keeps running with no windows', async () => {
    const pgn = resolve('test/fixtures/sample.pgn')
    await boot({ platform: 'darwin', argv: [pgn, '/missing.pgn', 'readme.txt'], rendererUrl: 'http://localhost:5173', startError: true })
    const tpl = env.electron.Menu.buildFromTemplate.mock.calls[0][0] as any[]
    expect(tpl[0].role).toBe('appMenu')
    expect(env.windows[0].opts.titleBarOverlay).toBe(false)
    expect(env.windows[0].loaded).toBe('http://localhost:5173')
    expect(env.windows[0].sent).toContainEqual(['log', 'core missing'])
    expect(await env.call('app:pendingOpen')).toEqual([pgn])
    const plat = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true })
    env.appEvents.get('window-all-closed')!()
    Object.defineProperty(process, 'platform', plat)
    expect(env.electron.app.quit).not.toHaveBeenCalled()
  })
})

describe('screenshot helper', () => {
  it('runs each step and saves a picture of it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'shot-'))
    const script = join(dir, 'steps.js')
    require('fs').writeFileSync(script, '1\n// ---\nthrow 1\n// ---\n"str"\n// ---\n ')
    process.env.STUDIO_DELAY = '0'
    process.env.STUDIO_WAIT = '0'
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    await boot({ platform: 'linux', shot: join(dir, 's.png'), script })
    await env.windows[0].events.get('wc:did-finish-load')()
    expect(existsSync(join(dir, 's-3.png'))).toBe(true)
    expect(readFileSync(join(dir, 's-0.png'), 'utf8')).toBe('png')
    expect(log).toHaveBeenCalledWith('result', 2, 'done')
    expect(err).toHaveBeenCalled()
    expect(env.electron.app.quit).toHaveBeenCalled()
    await boot({ platform: 'linux', shot: join(dir, 't.png') })
    await env.windows[0].events.get('wc:did-finish-load')()
    expect(existsSync(join(dir, 't-0.png'))).toBe(true)
    log.mockRestore(); err.mockRestore()
    delete process.env.STUDIO_DELAY; delete process.env.STUDIO_WAIT
  })
})
