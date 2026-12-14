/**
 * Brings over what someone set up in Scid vs. PC / Scid vs. Mac: their analysis engines,
 * recently used databases and opening books, read from ~/.scidvspc.
 *
 * Scid keeps its settings as Tcl scripts it `source`s back in:
 *   config/engines.dat   engine { Name {..} Cmd {..} Args {..} Dir {..} ... UCI 1 UCIoptions {{Hash 256} ..} }
 *   config/recent.dat    set recentFiles(data) {/path/a.si4 /path/b.pgn ..}
 *   config/options.dat   set scidBooksDir /path ; set ::book::lastBook1 gm2600.bin ; set myPlayerNames {..}
 * Nothing here runs Tcl: the files are only read, with a small parser for Tcl words and lists.
 */
import { existsSync, readFileSync, readdirSync, statSync, accessSync, constants } from 'fs'
import { homedir } from 'os'
import { join, isAbsolute, resolve, extname } from 'path'
import type { EngineConfig, Settings } from './settings'

/** Splits Tcl source into commands, each a list of words, with braces, quotes and backslashes handled. */
export function tclCommands(src: string): string[][] {
  const cmds: string[][] = []
  let i = 0
  const n = src.length
  let words: string[] = []
  const end = () => { if (words.length) cmds.push(words); words = [] }
  while (i < n) {
    const c = src[i]
    if (c === '\n' || c === ';') { end(); i++; continue }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue }
    if (c === '\\' && src[i + 1] === '\n') { i += 2; continue }
    if (c === '#' && words.length === 0) { while (i < n && src[i] !== '\n') i++; continue }
    const [w, next] = readWord(src, i)
    words.push(w)
    i = next
  }
  end()
  return cmds
}

/** Splits a Tcl list into its elements. */
export function tclList(s: string): string[] {
  const out: string[] = []
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue }
    const [w, next] = readWord(s, i)
    out.push(w)
    i = next
  }
  return out
}

function readWord(s: string, i: number): [string, number] {
  const n = s.length
  if (s[i] === '{') {
    let depth = 1, j = i + 1
    while (j < n && depth) {
      if (s[j] === '\\') { j += 2; continue }
      if (s[j] === '{') depth++
      else if (s[j] === '}') depth--
      j++
    }
    return [s.slice(i + 1, j - 1), j]
  }
  if (s[i] === '"') {
    let out = '', j = i + 1
    while (j < n && s[j] !== '"') {
      if (s[j] === '\\' && j + 1 < n) { out += unescape(s[j + 1]); j += 2 } else out += s[j++]
    }
    return [out, j + 1]
  }
  let out = '', j = i
  while (j < n && !' \t\r\n;'.includes(s[j])) {
    if (s[j] === '\\' && j + 1 < n) { out += unescape(s[j + 1]); j += 2 } else out += s[j++]
  }
  return [out, j]
}

const unescape = (c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c)

/** The values of `set name value` commands, last one winning, as Tcl would leave them. */
export function tclSets(src: string): Map<string, string> {
  const m = new Map<string, string>()
  for (const w of tclCommands(src)) if (w[0] === 'set' && w.length >= 3) m.set(w[1].replace(/^::/, ''), w[2])
  return m
}

export interface ScidvspcEngine { name: string; cmd: string; args: string[]; dir: string; uci: boolean; options: Record<string, string | number | boolean> }

/** The engines in engines.dat, as Scid wrote them. */
export function parseEngines(src: string): ScidvspcEngine[] {
  const out: ScidvspcEngine[] = []
  for (const w of tclCommands(src)) {
    if (w[0] !== 'engine' || w.length < 2) continue
    const f = new Map<string, string>()
    const items = tclList(w[1])
    for (let i = 0; i + 1 < items.length; i += 2) f.set(items[i], items[i + 1])
    const name = f.get('Name')?.trim()
    const cmd = f.get('Cmd')?.trim()
    if (!name || !cmd) continue
    const options: Record<string, string | number | boolean> = {}
    for (const o of tclList(f.get('UCIoptions') ?? '')) {
      const [k, v] = tclList(o)
      if (!k || v === undefined) continue
      options[k] = /^-?\d+$/.test(v) ? Number(v) : v === 'true' || v === 'false' ? v === 'true' : v
    }
    out.push({ name, cmd, args: tclList(f.get('Args') ?? ''), dir: f.get('Dir')?.trim() || '.', uci: f.get('UCI') === '1', options })
  }
  return out
}

export interface ScidvspcFound {
  /** The ~/.scidvspc folder, when it exists. */
  dir: string | null
  engines: EngineConfig[]
  /** UCI engines whose program isn't there any more, and xboard engines, which Scid Studio can't run. */
  skippedEngines: { name: string; why: string }[]
  /** Databases and PGN files from the recent list that still exist, most recent first. */
  bases: string[]
  /** Polyglot books in Scid's books folder, the ones last chosen first. */
  books: string[]
  /** "Player names that are me", for marking your own games. */
  playerNames: string[]
}

/** Where Scid vs. PC keeps its settings, or the folder named by SCIDVSPC_DIR. */
export function scidvspcDir(home = homedir()): string {
  return process.env.SCIDVSPC_DIR || join(home, '.scidvspc')
}

/** Folders Scid vs. Mac / Scid vs. PC may be installed in, where engines given as "./..." live. */
const INSTALL_DIRS = [
  '/Applications/ScidvsMac.app/Contents/MacOS',
  '/Applications/Scid vs Mac.app/Contents/MacOS',
  '/Applications/ScidvsMac.app/Contents/Resources',
  '/usr/local/bin', '/usr/bin',
  '/usr/local/share/scidvspc', '/usr/share/scidvspc'
]

const isFile = (p: string) => { try { return statSync(p).isFile() } catch { return false } }
const canRun = (p: string) => {
  if (!isFile(p)) return false
  if (process.platform === 'win32') return true
  try { accessSync(p, constants.X_OK); return true } catch { return false }
}

/** The engine's program on this computer: Scid writes "./x" for paths inside its own install. */
function resolveCmd(cmd: string, dir: string, home: string): string | null {
  const expand = (p: string) => (p.startsWith('~/') ? join(home, p.slice(2)) : p)
  const c = expand(cmd)
  if (isAbsolute(c)) return canRun(c) ? c : null
  const tries: string[] = []
  if (dir && dir !== '.') tries.push(resolve(expand(dir), c))
  for (const d of INSTALL_DIRS) tries.push(join(d, c.replace(/^\.[\\/]/, '')))
  return tries.find(canRun) ?? null
}

/** Reads everything worth bringing over. Missing or unreadable files simply give nothing. */
export function readScidvspc(home = homedir()): ScidvspcFound {
  const root = scidvspcDir(home)
  const found: ScidvspcFound = { dir: null, engines: [], skippedEngines: [], bases: [], books: [], playerNames: [] }
  if (!existsSync(root)) return found
  found.dir = root
  const read = (f: string) => { try { return readFileSync(join(root, 'config', f), 'latin1') } catch { return '' } }

  // Engines
  for (const e of parseEngines(read('engines.dat'))) {
    if (!e.uci) { found.skippedEngines.push({ name: e.name, why: 'it is an xboard engine, and Scid Studio runs UCI engines' }); continue }
    const path = resolveCmd(e.cmd, e.dir, home)
    if (!path) { found.skippedEngines.push({ name: e.name, why: `its program isn't at ${e.cmd}` }); continue }
    const cfg: EngineConfig = { id: 'svp-' + slug(e.name), name: e.name, path }
    if (Object.keys(e.options).length) cfg.options = e.options
    if (e.args.length) cfg.args = e.args
    if (e.dir && e.dir !== '.') cfg.dir = resolve(e.dir.startsWith('~/') ? join(home, e.dir.slice(2)) : e.dir)
    if (!found.engines.some((x) => x.path === cfg.path && sameArgs(x.args, cfg.args))) found.engines.push(cfg)
  }

  // Recent databases
  const recent = tclSets(read('recent.dat')).get('recentFiles(data)')
  for (const f of tclList(recent ?? '')) {
    const p = f.startsWith('~/') ? join(home, f.slice(2)) : f
    const ext = extname(p).toLowerCase()
    const file = ext === '.si4' || ext === '.pgn' ? p : ext === '' ? p + '.si4' : null
    if (file && isFile(file) && !found.bases.includes(file)) found.bases.push(file)
  }

  // Books
  const opts = tclSets(read('options.dat'))
  const bookDirs = [opts.get('scidBooksDir'), join(root, 'books')].filter((d): d is string => !!d)
  const chosen = [opts.get('book::lastBook1'), opts.get('book::lastBook2')].filter((b): b is string => !!b).map((b) => (b.endsWith('.bin') ? b : b + '.bin'))
  const all: string[] = []
  for (const d0 of bookDirs) {
    const d = d0.startsWith('~/') ? join(home, d0.slice(2)) : d0
    let names: string[] = []
    try { names = readdirSync(d).filter((f) => f.toLowerCase().endsWith('.bin')) } catch { continue }
    for (const f of names) { const p = join(d, f); if (isFile(p) && !all.includes(p)) all.push(p) }
  }
  const rank = (p: string) => { const i = chosen.findIndex((c) => p.endsWith(c)); return i < 0 ? 9 : i }
  found.books = all.sort((a, b) => rank(a) - rank(b))

  found.playerNames = tclList(opts.get('myPlayerNames') ?? '').map((s) => s.trim()).filter(Boolean)
  return found
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'engine'
const sameArgs = (a?: string[], b?: string[]) => (a ?? []).join('\0') === (b ?? []).join('\0')

export interface ScidvspcImport {
  dir: string | null
  added: { engines: string[]; bases: string[]; books: string[]; playerNames: string[] }
  skippedEngines: { name: string; why: string }[]
  patch: Partial<Settings>
}

/**
 * What to add to the settings: only things not already there, so it is safe to run again.
 * Nothing already set up is removed; what comes over is put first, so it is what's in use.
 */
export function planImport(s: Settings, f: ScidvspcFound): ScidvspcImport {
  const engines = f.engines.filter((e) => !s.engines.some((x) => x.path === e.path && sameArgs(x.args, e.args)))
    .map((e) => (s.engines.some((x) => x.id === e.id) ? { ...e, id: e.id + '-' + Date.now().toString(36) } : e))
  const bases = f.bases.filter((b) => !s.recentBases.includes(b))
  const books = f.books.filter((b) => !s.books.includes(b))
  const names = f.playerNames.filter((n) => !(s.myNames ?? []).includes(n))
  const patch: Partial<Settings> = { scidvspcImported: Date.now() }
  // Scid's own engines and books go first, so they are the ones in use, as they were in Scid.
  if (engines.length) patch.engines = [...engines, ...s.engines]
  if (bases.length) patch.recentBases = [...s.recentBases, ...bases].slice(0, 20)
  if (books.length) patch.books = [...books, ...s.books]
  if (names.length) patch.myNames = [...(s.myNames ?? []), ...names]
  return { dir: f.dir, added: { engines: engines.map((e) => e.name), bases, books, playerNames: names }, skippedEngines: f.skippedEngines, patch }
}
