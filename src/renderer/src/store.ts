import { useSyncExternalStore, useRef } from 'react'
import type { BaseInfo, EngineUpdate, Settings, TreeMask } from './api'
import type { ReviewReport } from './lib/review'
import type { PuzzleRun } from './lib/puzzle'
import type { PrepReport } from './lib/prep'
import type { StatsReport } from './lib/stats'
import type { OpeningReport } from './lib/report'
import type { CcServer, CcGame } from './lib/corr'
import type { GuessResult } from './lib/guess'
import type { AnnotateSummary } from './lib/annotate'
import type { RepCard, Deviation } from './lib/repertoire'
import type { DailyData } from './lib/daily'
import { startSetup, SetupPos } from './lib/setup'
import { GameModel, MoveNode } from './lib/game'

export interface GameEvalState { tabId: string; done: number; total: number; error: string }

export interface GameTab {
  kind: 'game'
  id: string
  model: GameModel
  cursor: MoveNode
  slot?: number
  gameNumber?: number
  dirty: boolean
  preview: boolean
  rev: number
}
export interface ListTab { kind: 'list'; id: string; slot: number; filter: string; rev: number; preview: false; searchOpen?: boolean; sort?: string }
export interface WelcomeTab { kind: 'welcome'; id: string; preview: false }
export interface ReviewTab { kind: 'review'; id: string; preview: false }
export interface SupportTab { kind: 'support'; id: string; preview: false }
export interface PuzzleTab { kind: 'puzzle'; id: string; preview: false }
export interface PrepTab { kind: 'prep'; id: string; preview: false }
export interface StatsTab { kind: 'stats'; id: string; preview: false }
export interface RepTab { kind: 'repertoire'; id: string; preview: false }
export interface PlayTab { kind: 'play'; id: string; preview: false }
export interface SetupTab { kind: 'setup'; id: string; preview: false }
export interface GuessTab { kind: 'guess'; id: string; preview: false }
export interface AnnotateTab { kind: 'annotate'; id: string; preview: false }
export interface AppearanceTab { kind: 'appearance'; id: string; preview: false }
export interface NoveltyState {
  tabId: string
  /** The database the game is checked against. */
  slot: number | null
  /** Only games played before this one count, as in Scid. */
  olderOnly: boolean
  running: boolean
  error?: string
  result?: {
    /** The move that leaves the database, or none when every position is known. */
    nodeId: number | null
    /** "9.f4", or '' when there is no novelty. */
    move: string
    text: string
    /** The newest game that reaches the position before the novelty. */
    example: number
    slot: number
  }
}
/** The ECO browser: which database it counts and where in the A00 to E99 tree it is. */
export interface EcoState {
  slot: number | null
  /** '', 'B', 'B2' or 'B20'. */
  code: string
  /** Games per three-letter code: [total, White wins, draws, Black wins, unfinished]. */
  stats: Record<string, [number, number, number, number, number]> | null
  /** Games with no opening code. */
  none: number
  loading: boolean
  error: string
}
export interface CrosstableTab { kind: 'crosstable'; id: string; preview: false }
export interface TournamentTab { kind: 'tournament'; id: string; preview: false }
export interface TourGame {
  round: number
  white: number
  black: number
  /** The Chess960 start position's number, in a Chess960 tournament. */
  start?: number
  result?: '1-0' | '0-1' | '1/2-1/2'
  reason?: string
  pgn?: string
  /** The game's number in the database it was saved to. */
  saved?: number
}
/** An engine tournament: its players and settings, and the games as they are played. */
export interface TournamentState {
  entrants: { engineId: string; name: string; elo?: number }[]
  /** How many times each pair meets; colours swap each time. */
  cycles: number
  ms: number
  maxMoves: number
  /** Each pairing starts from a random Chess960 position, the same one with colours swapped. */
  chess960: boolean
  /** The database the games go into, or null to keep them only here. */
  slot: number | null
  status: 'setup' | 'running' | 'done' | 'stopped'
  games: TourGame[]
  current: number
  fen: string
  lastMove?: string
  plies: number
  error: string
}
export const initialCorr = (): CorrState => ({ servers: [], xfcc: [], serverErrors: {}, selected: null, model: null, node: null, draft: null, note: '', offerDraw: false, acceptDraw: false, resign: false, loading: false, sending: false, error: '', info: '', view: 'games', rev: 0 })
export const initialTournament = (): TournamentState => ({ entrants: [], cycles: 2, ms: 250, maxMoves: 150, chess960: false, slot: null, status: 'setup', games: [], current: -1, fen: '', plies: 0, error: '' })
export interface BookmarksTab { kind: 'bookmarks'; id: string; preview: false }
export interface ReportTab { kind: 'report'; id: string; preview: false }
export interface CorrTab { kind: 'correspondence'; id: string; preview: false }
export interface DailyTab { kind: 'daily'; id: string; preview: false }
/** The correspondence window: games from Xfcc servers and by email, and the move being got ready. */
export interface CorrState {
  servers: CcServer[]
  xfcc: CcGame[]
  /** Each server's error from the last time games were fetched. */
  serverErrors: Record<string, string>
  selected: string | null
  model: GameModel | null
  /** The position shown: the game's last move, or the move you are about to send. */
  node: MoveNode | null
  /** The move you made on the board, not sent yet. */
  draft: MoveNode | null
  note: string
  offerDraw: boolean
  acceptDraw: boolean
  resign: boolean
  loading: boolean
  sending: boolean
  error: string
  info: string
  view: 'games' | 'servers' | 'email'
  rev: number
}
/** The opening report: a position, the database it is read from, and what was found. */
export interface OpeningReportState {
  slot: number | null
  startFen: string
  ucis: string[]
  sans: string[]
  startPly: number
  fen: string
  loading: boolean
  error: string
  data: OpeningReport | null
}
export interface EcoTab { kind: 'eco'; id: string; preview: false }
export interface CleanupTab { kind: 'cleanup'; id: string; slot: number; preview: false }
export type Tab = GameTab | ListTab | WelcomeTab | ReviewTab | SupportTab | PuzzleTab | PrepTab | RepTab | PlayTab | SetupTab | StatsTab | CleanupTab | GuessTab | AnnotateTab | AppearanceTab | CrosstableTab | EcoTab | BookmarksTab | TournamentTab | ReportTab | CorrTab | DailyTab

export interface RepCheck { title: string; pgn: string; color: 'white' | 'black'; dev: Deviation }
export interface RepState {
  cards: RepCard[]
  loaded: boolean
  /** Train only this side, or both. */
  side: 'both' | 'white' | 'black'
  card: RepCard | null
  fen: string
  lastMove?: string
  /** play: your move; wrong: try again; right: going to the next card; done: nothing due. */
  status: 'idle' | 'play' | 'wrong' | 'right' | 'done'
  message: string
  tries: number
  /** The arrow for your move, after a miss or when you asked. */
  shown: boolean
  session: { right: number; wrong: number }
  checks: RepCheck[] | null
  checked: number
  checking: boolean
  checkError: string
}
export interface DailyState {
  data: DailyData | null
  drillId: string | null
  /**
   * learn: a new line, played with arrows; recall: the same line from memory; review: a due
   * line from memory; mate: playing an endgame out against the engine; result: one drill is over.
   */
  mode: 'idle' | 'learn' | 'recall' | 'review' | 'mate' | 'result'
  /** you: your move; them: the other side is about to move; wrong: try again. */
  status: 'you' | 'them' | 'wrong' | 'over'
  fen: string
  lastMove?: string
  /** Moves played so far in a line, or every position so far in a mate drill. */
  ply: number
  fens: string[]
  myMoves: number
  mistakes: number
  /** The arrow for your next move: always when learning, after a miss otherwise. */
  hint: string | null
  message: string
  note: string
  result: { ok: boolean; text: string } | null
  /** The course picker is open. */
  choosing: boolean
  error: string
  rev: number
}
export const initialDaily = (): DailyState => ({ data: null, drillId: null, mode: 'idle', status: 'over', fen: '', ply: 0, fens: [], myMoves: 0, mistakes: 0, hint: null, message: '', note: '', result: null, choosing: false, error: '', rev: 0 })

export const initialRep = (): RepState => ({ cards: [], loaded: false, side: 'both', card: null, fen: '', status: 'idle', message: '', tries: 0, shown: false, session: { right: 0, wrong: 0 }, checks: null, checked: 0, checking: false, checkError: '' })

/** What a click on the board does in the position editor: move pieces, erase, or put down a piece like "wN". */
export type SetupTool = 'move' | 'erase' | string
export interface SetupState {
  pos: SetupPos
  tool: SetupTool
  orientation: 'white' | 'black'
  /** What is typed in the FEN box, and why it can't be read. */
  fenText: string
  fenError: string
}
export const initialSetup = (): SetupState => ({ pos: startSetup(), tool: 'move', orientation: 'white', fenText: '', fenError: '' })

export interface PlayState {
  /** The colour you choose for the next game. */
  pick: 'white' | 'black' | 'random'
  level: number
  tc: string
  engineId: string | null
  /** Play from the normal start, or a random Chess960 one. */
  variant: 'standard' | 'chess960'
  model: GameModel | null
  /** The last move played; the game's root before the first move. */
  node: MoveNode | null
  color: 'white' | 'black'
  /** you: your move; thinking: the engine's move; over: the game ended; idle: no game yet. */
  status: 'idle' | 'you' | 'thinking' | 'over'
  message: string
  /** Milliseconds left on each clock when the current turn began, or null with no clock. */
  clocks: { white: number; black: number } | null
  turnStarted: number
  /** Change to put the pieces back after a refused move. */
  rev: number
  error: string
}
export interface GuessState {
  /** Where the next game comes from: a random master game in a database, or the game you have open. */
  source: 'base' | 'open'
  slot?: number
  minElo: number
  pick: 'white' | 'black' | 'winner'
  model: GameModel | null
  /** The position on the board: the last move played. */
  node: MoveNode | null
  side: 'white' | 'black'
  /** guess: your move; checking: the engine is comparing; reveal: the master's move is shown after a miss; done: the game is over. */
  status: 'idle' | 'loading' | 'guess' | 'checking' | 'reveal' | 'done'
  message: string
  tone: '' | 'good' | 'bad'
  /** Your last wrong guess, drawn as an arrow while the master's move is shown. */
  missed: string | null
  results: GuessResult[]
  rev: number
  error: string
}
export const initialGuess = (): GuessState => ({ source: 'base', minElo: 2500, pick: 'winner', model: null, node: null, side: 'white', status: 'idle', message: '', tone: '', missed: null, results: [], rev: 0, error: '' })

export const initialPlay = (): PlayState => ({ pick: 'white', level: 3, tc: 'none', engineId: null, variant: 'standard', model: null, node: null, color: 'white', status: 'idle', message: '', clocks: null, turnStarted: 0, rev: 0, error: '' })

export interface PrepState {
  source: 'lichess' | 'base'
  player: string
  count: number
  /** Lichess speed: bullet, blitz, rapid, classical, correspondence, or '' for all. */
  speed: string
  slot?: number
  loading: boolean
  error: string
  report: PrepReport | null
  /** The tree shows the games where the player had this colour. */
  color: 'white' | 'black'
  /** Moves played so far in the tree, as UCI. */
  path: string[]
}
export const initialPrep = (): PrepState => ({ source: 'lichess', player: '', count: 300, speed: '', loading: false, error: '', report: null, color: 'white', path: [] })

export interface StatsState {
  source: 'lichess' | 'base'
  player: string
  count: number
  speed: string
  slot?: number
  loading: boolean
  error: string
  report: StatsReport | null
}
export const initialStats = (): StatsState => ({ source: 'lichess', player: '', count: 300, speed: '', loading: false, error: '', report: null })

export type PuzzleSource = 'lichess' | 'online' | 'mine'
export interface PuzzleState {
  run: PuzzleRun | null
  /** Index of the next solution move. */
  step: number
  fen: string
  lastMove?: string
  /** play: your move; good: right, the reply is coming; wrong: try again; solved; shown: the solution was shown. */
  status: 'idle' | 'loading' | 'play' | 'good' | 'wrong' | 'solved' | 'shown' | 'empty'
  message: string
  /** You went wrong or asked for the solution, so this puzzle counts as failed. */
  failed: boolean
  recorded: boolean
  hint: 0 | 1 | 2
  /** Wrong tries on this puzzle; the board is reset after each. */
  tries: number
  source: PuzzleSource
  theme: string
  level: string
  pack: number
  mine: number
  downloading: number | null
}
export const initialPuzzle = (): PuzzleState => ({
  run: null, step: 0, fen: '', status: 'idle', message: '', failed: false, recorded: false, hint: 0, tries: 0,
  source: 'online', theme: '', level: 'normal', pack: 0, mine: 0, downloading: null
})

export type SideView = 'databases' | 'tree' | 'explorer' | 'learn' | 'books' | 'engines'

export interface ReviewState {
  running: boolean
  progress: { game: number; games: number; ply: number; plies: number } | null
  report: ReviewReport | null
  error: string
  /** Mistakes saved as puzzles by the last review. */
  saved?: number
}

export interface AnnotateResult {
  title: string
  /** Where the annotated game was saved. */
  slot?: number
  number?: number
  pgn: string
  summary: AnnotateSummary | null
  error?: string
}

/** The tournament shown in the Crosstable tab. */
export interface CrosstableState {
  slot: number
  event: string
  site: string
  loading: boolean
  error: string
  table: import('./lib/crosstable').Crosstable | null
}

export interface AnnotateState {
  running: boolean
  /** The open game being annotated in place, when that is the job. */
  tabId: string | null
  progress: { game: number; games: number; ply: number; plies: number } | null
  results: AnnotateResult[]
  error: string
  /** Where the games come from: the open game, Lichess or an open database. */
  source: 'game' | 'lichess' | number
  player: string
  count: number
  /** The database the annotated games are saved into. */
  target: number | null
}

export const initialAnnotate = (): AnnotateState => ({
  running: false, tabId: null, progress: null, results: [], error: '', source: 'game', player: '', count: 5, target: null
})

export interface State {
  ready: boolean
  scidVersion: string
  scidError: string
  bases: BaseInfo[]
  tabs: Tab[]
  activeId: string | null
  lastGameId: string | null
  sidebar: SideView | null
  panelOpen: boolean
  panelTab: 'engine' | 'log'
  settings: Settings | null
  flipped: boolean
  /** Turns the board round in trainers and other views that pick a side for you (puzzles, Play, daily training…). */
  viewFlip: boolean
  engineOn: boolean
  engineUpdate: EngineUpdate | null
  engineError: string
  activeEngine: string | null
  /** The second engine, analysing the same position beside the first. */
  engine2On: boolean
  engine2Update: EngineUpdate | null
  engine2Error: string
  secondEngine: string | null
  treeSlot: number | null
  activeBook: string | null
  logs: string[]
  toast: { text: string; kind: 'info' | 'error' } | null
  palette: null | 'commands' | 'games'
  /** The Merge Game dialog, open over the game it merges into. */
  mergeOpen: boolean
  /** The tree mask in use and its file, once loaded. */
  mask: { file: string; data: TreeMask } | null
  /** Show only the moves the mask marks, in the tree. */
  maskOnly: boolean
  tournament: TournamentState
  openingReport: OpeningReportState
  corr: CorrState
  busy: string | null
  /** Practising an endgame: the computer answers with tablebase moves in this game. */
  practice: { tabId: string; color: 'white' | 'black' } | null
  review: ReviewState
  syncing: boolean
  puzzle: PuzzleState
  prep: PrepState
  stats: StatsState
  guess: GuessState
  annotate: AnnotateState
  crosstable: CrosstableState | null
  /** The novelty finder's result for one game. */
  novelty: NoveltyState | null
  eco: EcoState
  rep: RepState
  daily: DailyState
  play: PlayState
  setup: SetupState
  /** Evaluating the moves of an open game for its eval graph. */
  gameEval: GameEvalState | null
}

export const initialState = (): State => ({
  ready: false,
  scidVersion: '',
  scidError: '',
  bases: [],
  tabs: [{ kind: 'welcome', id: 'welcome', preview: false }],
  activeId: 'welcome',
  lastGameId: null,
  sidebar: 'databases',
  panelOpen: true,
  panelTab: 'engine',
  settings: null,
  flipped: false,
  viewFlip: false,
  engineOn: false,
  engineUpdate: null,
  engineError: '',
  activeEngine: null,
  engine2On: false,
  engine2Update: null,
  engine2Error: '',
  secondEngine: null,
  treeSlot: null,
  activeBook: null,
  logs: [],
  toast: null,
  palette: null,
  mergeOpen: false,
  mask: null,
  maskOnly: false,
  tournament: initialTournament(),
  openingReport: { slot: null, startFen: '', ucis: [], sans: [], startPly: 0, fen: '', loading: false, error: '', data: null },
  corr: initialCorr(),
  busy: null,
  practice: null,
  review: { running: false, progress: null, report: null, error: '' },
  syncing: false,
  puzzle: initialPuzzle(),
  prep: initialPrep(),
  stats: initialStats(),
  guess: initialGuess(),
  annotate: initialAnnotate(),
  crosstable: null,
  novelty: null,
  eco: { slot: null, code: '', stats: null, none: 0, loading: false, error: '' },
  rep: initialRep(),
  daily: initialDaily(),
  play: initialPlay(),
  setup: initialSetup(),
  gameEval: null
})
let state: State = initialState()

const listeners = new Set<() => void>()
export const getState = () => state
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}
export function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }

/** Subscribe to a slice of state; re-renders only when the slice changes (shallow for arrays/objects of primitives). */
export function useStore<T>(sel: (s: State) => T): T {
  const last = useRef<{ v: T } | null>(null)
  return useSyncExternalStore(subscribe, () => {
    const v = sel(state)
    if (last.current && shallowEq(last.current.v, v)) return last.current.v
    last.current = { v }
    return v
  })
}

function shallowEq(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a), kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  for (const k of ka) if (!Object.is((a as any)[k], (b as any)[k])) return false
  return true
}

export function activeTab(s: State = state): Tab | undefined { return s.tabs.find((t) => t.id === s.activeId) }

/** The game the side panels follow: the active tab if it's a game, else the last game shown. */
export function focusGame(s: State = state): GameTab | undefined {
  const a = activeTab(s)
  if (a?.kind === 'game') return a
  const g = s.tabs.find((t) => t.id === s.lastGameId)
  return g?.kind === 'game' ? g : undefined
}

/**
 * The position the engine analyses: the board on the active tab when it is a puzzle, a
 * guess-the-move game or a repertoire card, else the game in focus. `game` is true when it
 * is a game's position, where clicking an engine move plays it into the game.
 */
export function analysisFen(s: State = state): { fen: string; game: boolean } | null {
  const a = activeTab(s)
  if (a?.kind === 'puzzle' && s.puzzle.fen) return { fen: s.puzzle.fen, game: false }
  if (a?.kind === 'guess' && s.guess.node) return { fen: s.guess.node.fen, game: false }
  if (a?.kind === 'repertoire' && s.rep.fen) return { fen: s.rep.fen, game: false }
  if (a?.kind === 'daily' && s.daily.fen) return { fen: s.daily.fen, game: false }
  const g = focusGame(s)
  return g ? { fen: g.cursor.fen, game: true } : null
}

export function updateTab(id: string, patch: Partial<GameTab> | Partial<ListTab>) {
  setState((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? ({ ...t, ...patch } as Tab) : t)) }))
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function toast(text: string, kind: 'info' | 'error' = 'info') {
  setState({ toast: { text, kind } })
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => setState({ toast: null }), kind === 'error' ? 6000 : 3000)
}

export function log(line: string) {
  setState((s) => ({ logs: [...s.logs.slice(-499), `${new Date().toLocaleTimeString()}  ${line}`] }))
}
