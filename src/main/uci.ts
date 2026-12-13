import { spawn, ChildProcessWithoutNullStreams } from 'child_process'
import { EventEmitter } from 'events'
import { existsSync } from 'fs'
import { cpus } from 'os'
import { join } from 'path'
import type { EngineConfig } from './settings'
import { resourcesDir } from './paths'

/** Stored engine path for the bundled WebAssembly Stockfish; resolved at start. */
export const BUILTIN_STOCKFISH = 'builtin:stockfish-lite'

export function builtinStockfishPath(): string {
  return join(resourcesDir(), 'stockfish', 'stockfish-19-lite.js')
}

export interface EngineLine {
  multipv: number
  depth: number
  seldepth?: number
  scoreCp?: number
  mate?: number
  bound?: 'lower' | 'upper'
  nodes?: number
  nps?: number
  time?: number
  pv: string[]
}

export interface EngineUpdate { fen: string; lines: EngineLine[]; engineName: string; running: boolean }

/**
 * A UCI engine used for live analysis. Position changes are debounced through
 * "stop" -> "bestmove" so stale lines never reach the screen.
 */
export class UciEngine extends EventEmitter {
  private proc?: ChildProcessWithoutNullStreams
  private buf = ''
  private ready = false
  private searching = false
  private waitingBestmove = false
  private target?: { fen: string; moves: string[]; multipv: number }
  private current?: { fen: string; moves: string[] }
  private lines = new Map<number, EngineLine>()
  private flushTimer?: NodeJS.Timeout
  private wasm = false
  name = ''
  options: Record<string, { type: string; default?: string }> = {}

  constructor(public config: EngineConfig) { super() }

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const builtin = this.config.path === BUILTIN_STOCKFISH
      const path = builtin ? builtinStockfishPath() : this.config.path
      if (!existsSync(path)) return reject(new Error(`Engine not found: ${path}`))
      // The built-in engine is JavaScript + WebAssembly, run by Electron's own Node.
      const proc = builtin
        ? spawn(process.execPath, [path], { stdio: 'pipe', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
        : spawn(path, [], { stdio: 'pipe' })
      this.wasm = builtin
      this.proc = proc
      this.name = this.config.name
      proc.stdout.setEncoding('utf8')
      proc.stdout.on('data', (d: string) => {
        this.buf += d
        let nl: number
        while ((nl = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, nl).trim()
          this.buf = this.buf.slice(nl + 1)
          if (line) this.onLine(line, resolve)
        }
      })
      proc.on('error', reject)
      proc.on('exit', () => { this.proc = undefined; this.ready = false; this.emit('exit') })
      this.send('uci')
      setTimeout(() => { if (!this.ready) reject(new Error('Engine did not answer "uci" within 10 seconds')) }, 10000)
    })
  }

  private send(cmd: string) { this.proc?.stdin.write(cmd + '\n') }

  private onLine(line: string, onReady: () => void) {
    if (line.startsWith('id name ')) { this.name = line.slice(8); return }
    if (line.startsWith('option name ')) {
      const m = /^option name (.+?) type (\w+)(?: default (.*?))?(?: min| max| var|$)/.exec(line)
      if (m) this.options[m[1]] = { type: m[2], default: m[3] }
      return
    }
    if (line === 'uciok') {
      const threads = Math.max(1, Math.floor(cpus().length / 2))
      if (this.options['Threads']) this.send(`setoption name Threads value ${threads}`)
      if (this.options['Hash']) this.send(`setoption name Hash value ${this.wasm ? 64 : 256}`)
      for (const [k, v] of Object.entries(this.config.options ?? {})) this.send(`setoption name ${k} value ${v}`)
      this.send('isready')
      return
    }
    if (line === 'readyok' && !this.ready) { this.ready = true; onReady(); this.kick(); return }
    if (line.startsWith('bestmove')) {
      this.searching = false
      this.waitingBestmove = false
      this.kick()
      return
    }
    if (line.startsWith('info ') && this.searching && !this.waitingBestmove) this.onInfo(line)
  }

  private onInfo(line: string) {
    const t = line.split(' ')
    if (!t.includes('pv')) return
    const l: EngineLine = { multipv: 1, depth: 0, pv: [] }
    for (let i = 1; i < t.length; i++) {
      switch (t[i]) {
        case 'depth': l.depth = +t[++i]; break
        case 'seldepth': l.seldepth = +t[++i]; break
        case 'multipv': l.multipv = +t[++i]; break
        case 'nodes': l.nodes = +t[++i]; break
        case 'nps': l.nps = +t[++i]; break
        case 'time': l.time = +t[++i]; break
        case 'score':
          if (t[i + 1] === 'cp') l.scoreCp = +t[i + 2]
          else if (t[i + 1] === 'mate') l.mate = +t[i + 2]
          i += 2
          if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') { l.bound = t[i + 1] === 'lowerbound' ? 'lower' : 'upper'; i++ }
          break
        case 'pv': l.pv = t.slice(i + 1); i = t.length; break
      }
    }
    if (l.bound) return
    this.lines.set(l.multipv, l)
    if (!this.flushTimer) this.flushTimer = setTimeout(() => this.flush(), 80)
  }

  private flush() {
    this.flushTimer = undefined
    if (!this.current) return
    const lines = [...this.lines.values()].sort((a, b) => a.multipv - b.multipv)
    this.emit('update', { fen: this.current.fen, lines, engineName: this.name, running: this.searching } as EngineUpdate)
  }

  analyse(fen: string, moves: string[], multipv: number) {
    this.target = { fen, moves, multipv }
    this.kick()
  }

  stop() {
    this.target = undefined
    if (this.searching && !this.waitingBestmove) { this.waitingBestmove = true; this.send('stop') }
  }

  /** Moves the engine toward `target`: stop the old search first, then start the new one. */
  private kick() {
    if (!this.ready || !this.proc) return
    if (this.searching) {
      if (!this.waitingBestmove) { this.waitingBestmove = true; this.send('stop') }
      return
    }
    const t = this.target
    if (!t) { this.flush(); return }
    this.target = undefined
    this.lines.clear()
    this.current = { fen: t.fen, moves: t.moves }
    if (this.options['MultiPV']) this.send(`setoption name MultiPV value ${t.multipv}`)
    this.send(`position fen ${t.fen}${t.moves.length ? ' moves ' + t.moves.join(' ') : ''}`)
    this.send('go infinite')
    this.searching = true
    this.emit('update', { fen: t.fen, lines: [], engineName: this.name, running: true } as EngineUpdate)
  }

  quit() {
    if (!this.proc) return
    this.send('stop'); this.send('quit')
    const p = this.proc
    setTimeout(() => p.kill(), 500)
  }
}

/** Common places a UCI engine lives, including the ones Scid vs. Mac ships. */
export function detectEngines(): EngineConfig[] {
  const candidates = [
    '/opt/homebrew/bin/stockfish', '/usr/local/bin/stockfish', '/usr/games/stockfish', '/usr/bin/stockfish',
    '/Applications/ScidvsMac.app/Contents/MacOS/engines/stockfish/stockfish',
    '/Applications/Scid vs Mac.app/Contents/MacOS/engines/stockfish/stockfish',
    '/Applications/ScidvsMac.app/Contents/Resources/engines/stockfish',
    '/Applications/Stockfish.app/Contents/MacOS/Stockfish',
    'C:\\Program Files\\Stockfish\\stockfish.exe'
  ]
  const found: EngineConfig[] = []
  for (const p of candidates) {
    if (existsSync(p) && !found.some((f) => f.path === p)) found.push({ id: 'auto-' + found.length, name: 'Stockfish', path: p })
  }
  if (existsSync(builtinStockfishPath())) found.push(builtinEngine())
  return found
}

export function builtinEngine(): EngineConfig {
  return { id: 'builtin', name: 'Stockfish 19 lite (built-in)', path: BUILTIN_STOCKFISH }
}
