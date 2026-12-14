import type { CcServer, XfccGame, XfccMove, EmailGame } from './lib/corr'
import type { RepCard } from './lib/repertoire'
export interface BaseInfo { slot: number; name: string; file: string; numGames: number; filterCount: number; readOnly: boolean; memoryOnly?: boolean; clipbase: boolean }
export interface TreeRow { san: string; total: number; pct: number; score: number; draws: number; elo: number | null; perf: number | null; year: number | null; eco: string }
export interface EngineConfig { id: string; name: string; path: string; options?: Record<string, string | number | boolean>; args?: string[]; dir?: string }
/** What was brought over from Scid vs. PC / Scid vs. Mac. */
export interface ScidvspcImport { dir: string | null; added: { engines: string[]; bases: string[]; books: string[]; playerNames: string[] }; skippedEngines: { name: string; why: string }[]; settings: Settings }
export interface EngineLine { multipv: number; depth: number; seldepth?: number; scoreCp?: number; mate?: number; nodes?: number; nps?: number; time?: number; pv: string[] }
export interface EngineUpdate { fen: string; lines: EngineLine[]; engineName: string; running: boolean; /** 0 the main engine, 1 the second one. */ which?: number }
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
  reviewTime?: number
  puzzleStats?: PuzzleStats
  annotate?: AnnotateSettings
  /** The game list's sort for each database file, such as "date-". */
  listSorts?: Record<string, string>
  /** Saved games and positions, newest first. */
  bookmarks?: Bookmark[]
  /** The tree mask file in use, when it isn't the default one. */
  maskFile?: string
  /** Move sounds: on or off, and how loud (0 to 1). */
  sound?: { on: boolean; volume: number }
  /** Correspondence games played by email. */
  ccEmail?: EmailGame[]
  /** When Scid vs. PC's settings were last brought over. */
  scidvspcImported?: number
  /** The names you play under. */
  myNames?: string[]
}
/** How the engine annotates games: search depth, which side, and what to clear first. */
export interface AnnotateSettings { depth: number; side: 'auto' | 'both' | 'white' | 'black'; clean: boolean; skipBook: boolean }
export interface LichessSync { enabled: boolean; username: string; base: string; since: number; lastRun?: number; lastAdded?: number }
export interface SyncResult { added: number; username: string; slot: number; base: string; numGames: number }
export interface TablebaseMove { uci: string; san: string; category: string; dtz: number | null; dtm: number | null; zeroing: boolean; checkmate: boolean; stalemate: boolean }
export interface TablebaseResult { category: string; dtz: number | null; dtm: number | null; checkmate: boolean; stalemate: boolean; insufficientMaterial: boolean; moves: TablebaseMove[] }
export interface WikiPage { title: string; url: string; blocks: { kind: 'h' | 'p'; text: string }[] }
export interface Evaluation { scoreCp?: number; mate?: number; best: string; depth: number; pv?: string[] }

export interface ExplorerMove { uci: string; san: string; white: number; draws: number; black: number; averageRating?: number }
export interface ExplorerResult { white: number; draws: number; black: number; moves: ExplorerMove[]; opening: { eco: string; name: string } | null }

type Unsub = () => void
interface StudioApi {
  platform: string
  cc: {
    servers(): Promise<CcServer[]>
    saveServer(s: { id?: string; name: string; uri: string; user: string; password?: string }): Promise<CcServer[]>
    removeServer(id: string): Promise<CcServer[]>
    games(): Promise<{ server: string; games: XfccGame[]; error?: string }[]>
    move(server: string, m: XfccMove): Promise<void>
    mail(to: string, subject: string, body: string): Promise<void>
  }
  scid: {
    version(): Promise<string>
    status(): Promise<{ version: string; error: string }>
    bases(): Promise<BaseInfo[]>
    open(path: string, readonly?: boolean): Promise<BaseInfo>
    create(path: string): Promise<BaseInfo>
    close(slot: number, path?: string): Promise<boolean>
    list(slot: number, filter: string, start: number, count: number, sort?: string): Promise<{ filterCount: number; text: string }>
    filterText(slot: number, text: string): Promise<number>
    game(slot: number, n: number): Promise<{ number: number; pgn: string }>
    save(slot: number, n: number, pgn: string): Promise<{ number: number; numGames: number }>
    importFile(slot: number, path: string): Promise<{ added: number; numGames: number; errors?: string }>
    importText(slot: number, pgn: string): Promise<{ added: number; numGames: number; errors?: string }>
    tree(slot: number, fen: string, uciMoves: string[]): Promise<TreeRow[]>
    setDeleted(slot: number, nums: number[], on: boolean): Promise<number>
    setFlag(slot: number, nums: number[], flag: string, on: boolean): Promise<number>
    ecoStats(slot: number): Promise<{ codes: Record<string, [number, number, number, number, number]>; none: number }>
    novelty(slot: number, fen: string, moves: string[], before: string, skip: number): Promise<{ first: number; games: number; example: number; searched: number }>
    gameFlags(slot: number, n: number): Promise<string>
    customFlags(slot: number): Promise<string[]>
    setCustomFlag(slot: number, c: number, name: string): Promise<void>
    cleanupInfo(slot: number): Promise<{ numGames: number; deleted: number; noEco: number }>
    duplicates(slot: number): Promise<number[][]>
    players(slot: number): Promise<{ name: string; games: number }[]>
    renamePlayer(slot: number, from: string, to: string): Promise<number>
    classify(slot: number, all: boolean): Promise<number>
    /** The ECO code and opening name of each position, or null where the ECO book has none. */
    eco(fens: string[]): Promise<({ eco: string; name: string } | null)[]>
    compact(slot: number): Promise<{ removed: number; numGames: number }>
    export(slot: number, kind: 'pgn' | 'pdf' | 'html' | 'tex', name: string, filter: string, filterOnly: boolean): Promise<{ path: string; count: number; capped?: boolean } | null>
  }
  dialog: {
    openBase(): Promise<string[]>
    openPgn(): Promise<string | null>
    createBase(): Promise<string | null>
    chooseEngine(): Promise<string | null>
    chooseBook(): Promise<string[]>
    openMask(): Promise<string | null>
    saveMask(): Promise<string | null>
    /** Asks where to save, writes the PGN there and returns the path, or null when cancelled. */
    savePgn(text: string, name: string): Promise<string | null>
    exportGame(pgn: string, name: string, kind: 'html' | 'pdf' | 'tex'): Promise<string | null>
    /** Saves a report page as HTML, or prints it to PDF; the path, or null when cancelled. */
    saveReport(html: string, name: string, kind: 'html' | 'pdf'): Promise<string | null>
  }
  app: { samples(): Promise<{ bases: string[]; books: string[] }>; revealFile(p: string): Promise<void>; pendingOpen(): Promise<string[]>; openExternal(url: string): Promise<void> }
  settings: { get(): Promise<Settings>; set(p: Partial<Settings>): Promise<Settings>; importScidvspc(): Promise<ScidvspcImport> }
  lichess: {
    explorer(db: 'masters' | 'lichess', fen: string, play: string[]): Promise<ExplorerResult>
    setToken(token: string): Promise<boolean>
    hasToken(): Promise<boolean>
    account(): Promise<{ username: string }>
    games(username: string, max: number, opts?: { perfType?: string; evals?: boolean }): Promise<string[]>
    sync(): Promise<SyncResult>
    defaultSyncBase(username: string): Promise<string>
    tablebase(fen: string): Promise<TablebaseResult>
    wikibook(sans: string[]): Promise<WikiPage | null>
    onSynced(cb: (r: SyncResult) => void): Unsub
  }
  review: {
    /** Searches one position. `worker` picks one of `workers` engines that analyse games side by side. */
    evaluate(cfg: EngineConfig, fen: string, ms: number, depth?: number, worker?: number, workers?: number): Promise<Evaluation>
    stop(): Promise<boolean>
    /** How many games the machine can analyse side by side. */
    workers(): Promise<number>
  }
  play: { move(cfg: EngineConfig, fen: string, ms: number, strength: { elo?: number; skill?: number }, fresh: boolean): Promise<string | null>; stop(): Promise<boolean> }
  match: { move(player: number, cfg: EngineConfig, fen: string, ms: number, strength: { elo?: number; skill?: number }, fresh: boolean, players?: number): Promise<{ best: string; scoreCp?: number; mate?: number; depth: number }>; stop(): Promise<boolean> }
  repertoire: { load(): Promise<RepCard[]>; save(cards: RepCard[]): Promise<number> }
  daily: { load(): Promise<unknown>; save(data: unknown): Promise<boolean> }
  mask: { load(file?: string): Promise<{ file: string; mask: TreeMask }>; save(file: string, mask: TreeMask): Promise<number> }
  puzzles: {
    status(): Promise<{ pack: number; mine: number }>
    download(): Promise<number>
    cancel(): Promise<boolean>
    pick(o: PickOptions): Promise<Puzzle | null>
    online(angle: string, difficulty: string): Promise<OnlinePuzzle>
    addMine(list: Puzzle[]): Promise<number>
    removeMine(id: string): Promise<number>
    onProgress(cb: (kept: number) => void): () => void
  }
  book: { lookup(path: string, keyHex: string): Promise<{ move: number; weight: number; learn: number }[]> }
  eco: { book(): Promise<{ code: string; name: string; moves: string }[]> }
  engine: {
    detect(): Promise<EngineConfig[]>
    analyse(cfg: EngineConfig, fen: string, moves: string[], multipv: number, which?: number): Promise<string>
    stop(which?: number): Promise<boolean>
    quit(which?: number): Promise<boolean>
    onUpdate(cb: (u: EngineUpdate) => void): Unsub
    onStopped(cb: (which?: number) => void): Unsub
  }
  onCommand(cb: (id: string) => void): Unsub
  onOpenPath(cb: (p: string) => void): Unsub
  onLog(cb: (s: string) => void): Unsub
}

declare global { interface Window { studio: StudioApi } }

export const studio: StudioApi = window.studio

/** A game and a position in it, kept to come back to. */
/** Your marks on a move in the opening tree. */
export interface MaskMove { mine?: boolean; color?: string; nag?: string; comment?: string }
export interface MaskPos { comment?: string; moves: Record<string, MaskMove> }
/** Scid's tree mask: marks and notes on moves and positions, keyed by position. */
export interface TreeMask { positions: Record<string, MaskPos> }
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
export interface PuzzleStats { rating: number; solved: number; failed: number; streak: number; bestStreak: number; recent: string[] }
export interface Puzzle {
  id: string
  fen: string
  moves: string[]
  rating: number
  themes: string[]
  opening?: string
  gameUrl?: string
  source: 'lichess' | 'mine'
  title?: string
  played?: string
}
export interface PickOptions { theme?: string; min: number; max: number; exclude?: string[]; source: 'lichess' | 'mine' }
export interface OnlinePuzzle { id: string; rating: number; themes: string[]; solution: string[]; initialPly: number; pgn: string; gameId?: string }
