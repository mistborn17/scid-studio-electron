import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, mkdirSync } from 'fs'

export interface EngineConfig {
  id: string; name: string; path: string; options?: Record<string, string | number | boolean>
  /** Command-line arguments and the folder to start in, for engines brought over from Scid. */
  args?: string[]; dir?: string
}
export interface LichessSync {
  enabled: boolean
  username: string
  /** The Scid database the games go into. */
  base: string
  /** Pull games finished after this time (milliseconds). */
  since: number
  lastRun?: number
  lastAdded?: number
}
/** A correspondence server reached over Xfcc; `pass` is sealed with the OS keychain where there is one. */
export interface XfccServer { id: string; name: string; uri: string; user: string; pass: string }

export interface Settings {
  engines: EngineConfig[]
  books: string[]
  recentBases: string[]
  openBases: string[]
  theme: 'dark' | 'light'
  boardTheme: string
  pieceSet: string
  multiPv: number
  layout: { sidebar: number; panel: number; notation: number }
  lichessToken?: string
  explorerDb?: 'masters' | 'lichess'
  lichessSync?: LichessSync
  /** Seconds the engine spends on each position in a game review. */
  reviewTime?: number
  puzzleStats?: PuzzleStats
  /** Depth, side and clean-up choices for engine annotation. */
  /** The game list's sort for each database file, such as "date-". */
  listSorts?: Record<string, string>
  /** Saved games and positions, newest first. */
  bookmarks?: Bookmark[]
  /** The tree mask file in use, when it isn't the default one. */
  maskFile?: string
  annotate?: { depth: number; side: 'auto' | 'both' | 'white' | 'black'; clean: boolean; skipBook: boolean }
  /** Move sounds: on or off, and how loud (0 to 1). */
  sound?: { on: boolean; volume: number }
  xfcc?: XfccServer[]
  /** Correspondence games played by email. */
  ccEmail?: unknown[]
  /** When Scid vs. PC's settings were last brought over from ~/.scidvspc. */
  scidvspcImported?: number
  /** The names you play under, so your own games can be found. */
  myNames?: string[]
}
/** A game and a position in it, kept to come back to. */
export interface Bookmark {
  id: string
  title: string
  /** The database file the game is in, or none for a game kept as PGN. */
  file?: string
  n?: number
  /** The game itself, for a game that isn't in a database. */
  pgn?: string
  /** The moves from the start to the position, as UCI, through any variations. */
  path: string[]
  fen: string
  /** "12…Nf6", or "Start" at the first position. */
  move: string
  added: string
}
export interface PuzzleStats {
  rating: number
  solved: number
  failed: number
  streak: number
  bestStreak: number
  /** Recently seen puzzle ids, newest last, so they don't come back too soon. */
  recent: string[]
}

const defaults: Settings = {
  engines: [],
  books: [],
  recentBases: [],
  openBases: [],
  theme: 'dark',
  boardTheme: 'brown',
  pieceSet: 'cburnett',
  multiPv: 3,
  layout: { sidebar: 300, panel: 220, notation: 380 }
}

let cache: Settings | undefined
const file = () => join(app.getPath('userData'), 'settings.json')

export function loadSettings(): Settings {
  if (cache) return cache
  try {
    cache = { ...defaults, ...JSON.parse(readFileSync(file(), 'utf8')) }
  } catch {
    cache = { ...defaults }
  }
  return cache!
}

export function saveSettings(patch: Partial<Settings>): Settings {
  cache = { ...loadSettings(), ...patch }
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(file(), JSON.stringify(cache, null, 2))
  return cache
}
