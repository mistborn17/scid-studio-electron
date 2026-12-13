import { spawn, ChildProcessWithoutNullStreams } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'
import { EventEmitter } from 'events'
import { resourcesDir, tcscidPath } from './paths'

type Pending = { resolve: (v: string) => void; reject: (e: Error) => void; started: number; label: string }

/**
 * Talks to Scid's headless engine (tcscid) running bridge.tcl.
 * Requests are queued and answered in order; each is a Tcl script, usually an api::* call.
 */
export class ScidBridge extends EventEmitter {
  private proc?: ChildProcessWithoutNullStreams
  private buf = ''
  private nextId = 1
  private pending = new Map<number, Pending>()
  private readyPromise?: Promise<string>
  version = ''
  error = ''

  start(): Promise<string> {
    if (this.readyPromise) return this.readyPromise
    this.readyPromise = new Promise((resolve, reject) => {
      const exe = tcscidPath()
      const res = resourcesDir()
      if (!existsSync(exe)) {
        this.error = `Scid engine not found at ${exe}. Run "npm run engine" to build it.`
        reject(new Error(this.error))
        return
      }
      const env: NodeJS.ProcessEnv = { ...process.env, TCL_LIBRARY: join(res, 'tcl8.6'), SCID_ECO: join(res, 'scid.eco') }
      const proc = spawn(exe, [join(res, 'scripts', 'bridge.tcl')], { env, stdio: 'pipe' })
      this.proc = proc
      proc.stdout.setEncoding('latin1')
      proc.stdout.on('data', (chunk: string) => this.onData(chunk, resolve))
      proc.stderr.on('data', (d) => this.emit('log', d.toString()))
      proc.on('error', (e) => { this.error = e.message; reject(e) })
      proc.on('exit', (code) => {
        this.error = `Scid engine stopped (code ${code}).`
        for (const p of this.pending.values()) p.reject(new Error(this.error))
        this.pending.clear()
        this.proc = undefined
        this.readyPromise = undefined
        this.emit('exit', code)
      })
    })
    return this.readyPromise
  }

  private onData(chunk: string, ready: (v: string) => void) {
    this.buf += chunk
    let nl: number
    while ((nl = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, nl)
      this.buf = this.buf.slice(nl + 1)
      const [idStr, status, data = ''] = line.split('\t')
      const text = Buffer.from(data, 'base64').toString('utf8')
      if (idStr === 'ready') { this.version = text; ready(text); continue }
      const id = Number(idStr)
      const p = this.pending.get(id)
      if (!p) continue
      this.pending.delete(id)
      this.emit('timing', p.label, Date.now() - p.started)
      if (status === 'ok') p.resolve(text)
      else p.reject(new Error(text))
    }
  }

  async eval(script: string, label = script.slice(0, 40)): Promise<string> {
    await this.start()
    if (!this.proc) throw new Error(this.error || 'Scid engine is not running')
    const id = this.nextId++
    const payload = Buffer.from(script, 'utf8').toString('base64')
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, started: Date.now(), label })
      this.proc!.stdin.write(`${id}\t${payload}\n`)
    })
  }

  async json<T>(script: string): Promise<T> {
    const out = await this.eval(script)
    return JSON.parse(out) as T
  }

  stop() { this.proc?.kill() }
}

/** Quote any string as a single Tcl word. */
export function tq(s: string | number): string {
  const str = String(s)
  return '"' + str.replace(/[\\"$\[\]]/g, (c) => '\\' + c).replace(/\n/g, '\\n').replace(/\r/g, '\\r') + '"'
}
