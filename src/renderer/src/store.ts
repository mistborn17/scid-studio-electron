import { useSyncExternalStore, useRef } from 'react'
import type { BaseInfo, EngineUpdate, Settings } from './api'
import type { ReviewReport } from './lib/review'
import type { PuzzleRun } from './lib/puzzle'
import type { PrepReport } from './lib/prep'
import type { StatsReport } from './lib/stats'
import type { GuessResult } from './lib/guess'
import type { RepCard, Deviation } from './lib/repertoire'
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
export interface ListTab { kind: 'list'; id: string; slot: number; filter: string; rev: number; preview: false; searchOpen?: boolean }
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
export interface CleanupTab { kind: 'cleanup'; id: string; slot: number; preview: false }
export type Tab = GameTab | ListTab | WelcomeTab | ReviewTab | SupportTab | PuzzleTab | PrepTab | RepTab | PlayTab | SetupTab | StatsTab | CleanupTab | GuessTab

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

export const initialPlay = (): PlayState => ({ pick: 'white', level: 3, tc: 'none', engineId: null, model: null, node: null, color: 'white', status: 'idle', message: '', clocks: null, turnStarted: 0, rev: 0, error: '' })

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
  engineOn: boolean
  engineUpdate: EngineUpdate | null
  engineError: string
  activeEngine: string | null
  treeSlot: number | null
  activeBook: string | null
  logs: string[]
  toast: { text: string; kind: 'info' | 'error' } | null
  palette: null | 'commands' | 'games'
  busy: string | null
  /** Practising an endgame: the computer answers with tablebase moves in this game. */
  practice: { tabId: string; color: 'white' | 'black' } | null
  review: ReviewState
  syncing: boolean
  puzzle: PuzzleState
  prep: PrepState
  stats: StatsState
  guess: GuessState
  rep: RepState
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
  engineOn: false,
  engineUpdate: null,
  engineError: '',
  activeEngine: null,
  treeSlot: null,
  activeBook: null,
  logs: [],
  toast: null,
  palette: null,
  busy: null,
  practice: null,
  review: { running: false, progress: null, report: null, error: '' },
  syncing: false,
  puzzle: initialPuzzle(),
  prep: initialPrep(),
  stats: initialStats(),
  guess: initialGuess(),
  rep: initialRep(),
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
