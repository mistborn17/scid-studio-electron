import { existsSync } from 'fs'
import { join } from 'path'
import { resourcesDir } from './paths'

/** Scid's C++ database engine, loaded as a Node-API module (native/scidcore.cpp). */
export interface BaseInfo { slot: number; name: string; file: string; numGames: number; filterCount: number; readOnly: boolean; memoryOnly: boolean; clipbase: boolean }
/** The first position of a line (index into it, 0 the start) that no game reaches, or -1;
 * how many games reach the position before it, and the newest of them. */
export interface NoveltyResult { first: number; games: number; example: number; searched: number }
/** Games per ECO code: [total, White wins, draws, Black wins, unfinished]; `none` have no code. */
export interface EcoStats { codes: Record<string, [number, number, number, number, number]>; none: number }
export interface TreeRow { san: string; uci: string; total: number; pct: number; score: number; white: number; draws: number; black: number; elo: number | null; perf: number | null; year: number | null; eco: string }

interface Native {
  version(): string
  loadEco(path: string): Promise<number>
  open(path: string, readOnly: boolean): Promise<Omit<BaseInfo, 'clipbase'>>
  create(path: string, memoryOnly: boolean): Promise<Omit<BaseInfo, 'clipbase'>>
  close(slot: number): Promise<boolean>
  bases(): Promise<Omit<BaseInfo, 'clipbase'>[]>
  list(slot: number, filter: string, start: number, count: number, sort?: string): Promise<{ filterCount: number; text: string }>
  filterText(slot: number, text: string): Promise<number>
  game(slot: number, n: number): Promise<{ number: number; pgn: string }>
  save(slot: number, n: number, pgn: string): Promise<{ number: number; numGames: number; warnings: string }>
  importFile(slot: number, path: string): Promise<{ added: number; numGames: number; errors: string }>
  importText(slot: number, pgn: string): Promise<{ added: number; numGames: number; errors: string }>
  tree(slot: number, fen: string, uciMoves: string[]): Promise<TreeRow[]>
  setDeleted(slot: number, nums: number[], on: boolean): Promise<number>
  setFlag(slot: number, nums: number[], flag: string, on: boolean): Promise<number>
  novelty(slot: number, fen: string, moves: string[], before: string, skip: number): Promise<NoveltyResult>
  ecoStats(slot: number): Promise<EcoStats>
  gameFlags(slot: number, n: number): Promise<string>
  customFlags(slot: number): Promise<string[]>
  setCustomFlag(slot: number, c: number, name: string): Promise<void>
  cleanupInfo(slot: number): Promise<CleanupInfo>
  duplicates(slot: number): Promise<number[][]>
  players(slot: number): Promise<{ name: string; games: number }[]>
  renamePlayer(slot: number, from: string, to: string): Promise<number>
  classify(slot: number, all: boolean): Promise<number>
  compact(slot: number): Promise<{ removed: number; numGames: number }>
  exportPgn(slot: number, path: string, filter: string, filterOnly: boolean): Promise<number>
  ecoLookup(fens: string[]): Promise<string[]>
}

export interface CleanupInfo { numGames: number; deleted: number; noEco: number }

export const CLIPBASE = '[clipbase]'

export function nativePath(): string {
  if (process.env.SCID_NATIVE) return process.env.SCID_NATIVE
  return join(resourcesDir(), 'native', `${process.platform}-${process.arch}`, 'scidcore.node')
}

export class ScidCore {
  private mod?: Native
  private clip = 0
  error = ''
  version = ''

  /** Loads the module, the ECO file and an in-memory clipbase. Safe to call twice. */
  async start(): Promise<void> {
    if (this.mod) return
    const p = nativePath()
    if (!existsSync(p)) {
      this.error = `The Scid core is missing (${p}). Run "npm run native" to build it.`
      throw new Error(this.error)
    }
    const m = { exports: {} as Native }
    process.dlopen(m as unknown as NodeJS.Module, p)
    this.mod = m.exports
    this.version = this.mod.version()
    const eco = join(resourcesDir(), 'scid.eco')
    if (existsSync(eco)) await this.mod.loadEco(eco).catch(() => 0)
    this.clip = (await this.mod.create(CLIPBASE, true)).slot
  }

  get m(): Native {
    if (!this.mod) throw new Error(this.error || 'The Scid core has not started.')
    return this.mod
  }

  private tag = (b: Omit<BaseInfo, 'clipbase'>): BaseInfo =>
    b.slot === this.clip ? { ...b, name: 'Clipbase', readOnly: false, clipbase: true } : { ...b, clipbase: false }

  async bases() { return (await this.m.bases()).map(this.tag) }
  async open(path: string, readOnly = false): Promise<BaseInfo> {
    if (/\.pgn$/i.test(path)) {
      // A PGN file opens as an in-memory database.
      const existing = (await this.m.bases()).find((b) => b.file === path)
      if (existing) return this.tag(existing)
      const b = await this.m.create(path, true)
      await this.m.importFile(b.slot, path)
      return this.tag((await this.m.bases()).find((x) => x.slot === b.slot)!)
    }
    return this.tag(await this.m.open(path, readOnly))
  }
  async create(path: string) { return this.tag(await this.m.create(path, false)) }
  async close(slot: number) {
    if (slot === this.clip) return true // the clipbase stays open
    return this.m.close(slot)
  }
  /** A page of the filtered games. `sort` orders them, such as "date-" or "white+,date-"; empty keeps database order. */
  list(slot: number, filter: string, start: number, count: number, sort = '') { return this.m.list(slot, filter, start, count, sort) }
  filterText(slot: number, text: string) { return this.m.filterText(slot, text) }
  game(slot: number, n: number) { return this.m.game(slot, n) }
  save(slot: number, n: number, pgn: string) { return this.m.save(slot, n, pgn) }
  importFile(slot: number, path: string) { return this.m.importFile(slot, path) }
  importText(slot: number, pgn: string) { return this.m.importText(slot, pgn) }
  tree(slot: number, fen: string, uciMoves: string[]) { return this.m.tree(slot, fen, uciMoves) }
  setDeleted(slot: number, nums: number[], on: boolean) { return this.m.setDeleted(slot, nums, on) }
  setFlag(slot: number, nums: number[], flag: string, on: boolean) { return this.m.setFlag(slot, nums, flag, on) }
  novelty(slot: number, fen: string, moves: string[], before = '', skip = 0) { return this.m.novelty(slot, fen, moves, before, skip) }
  ecoStats(slot: number) { return this.m.ecoStats(slot) }
  gameFlags(slot: number, n: number) { return this.m.gameFlags(slot, n) }
  customFlags(slot: number) { return this.m.customFlags(slot) }
  setCustomFlag(slot: number, c: number, name: string) { return this.m.setCustomFlag(slot, c, name) }
  cleanupInfo(slot: number) { return this.m.cleanupInfo(slot) }
  duplicates(slot: number) { return this.m.duplicates(slot) }
  players(slot: number) { return this.m.players(slot) }
  renamePlayer(slot: number, from: string, to: string) { return this.m.renamePlayer(slot, from, to) }
  classify(slot: number, all: boolean) { return this.m.classify(slot, all) }
  compact(slot: number) { return this.m.compact(slot) }
  exportPgn(slot: number, path: string, filter: string, filterOnly: boolean) { return this.m.exportPgn(slot, path, filter, filterOnly) }
  /** The ECO code and opening name of each position, or null where the ECO book has none. */
  async ecoLookup(fens: string[]): Promise<({ eco: string; name: string } | null)[]> {
    return (await this.m.ecoLookup(fens)).map((r) => {
      if (!r) return null
      const [eco, name = ''] = r.split('\t')
      return { eco, name }
    })
  }
}
