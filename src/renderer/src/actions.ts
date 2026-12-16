import { runPool, backwards } from './lib/batch'
import { applyAppearance } from './lib/appearance'
import * as H from './history'
import { studio, EngineConfig } from './api'
import { getState, setState, updateTab, toast, log, activeTab, focusGame, GameTab, Tab, SideView } from './store'
import { leavePlay } from './playActions'
import type { LichessSync, SyncResult } from './api'
import type { Lesson } from './lib/learn'
import { withText, withShapes, withEval, parseAnnot } from './lib/annot'
import type { DrawShape } from 'chessground/draw'
import { reviewGame, summarize, mainline, playerColor, terminalScore, mistakePuzzles, GameReview, Score } from './lib/review'
import { GameModel, MoveNode } from './lib/game'
import { chess960Fen, randomChess960 } from './lib/chess960'
import { baseName } from './lib/format'
import { findPosition, positionQuery } from './lib/search'

let tabSeq = 1
const newId = (p: string) => `${p}-${tabSeq++}`

// ---------- startup ----------
export async function init() {
  const settings = await studio.settings.get()
  setState({ settings })
  document.documentElement.dataset.theme = settings.theme
  applyAppearance(settings.boardTheme, settings.pieceSet)
  try {
    const v = await studio.scid.version()
    setState({ scidVersion: v, ready: true })
    log(`Scid engine ${v} ready`)
  } catch (e) {
    const msg = (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    setState({ scidError: msg, ready: true })
    log(msg)
  }
  // Engines: add detected ones the first time.
  if (!settings.engines.length) {
    const found = await studio.engine.detect()
    if (found.length) setState({ settings: await studio.settings.set({ engines: found }) })
  }
  // Books: offer Scid's bundled books the first time.
  const samples = await studio.app.samples()
  const s2 = getState().settings!
  if (!s2.books.length && samples.books.length) setState({ settings: await studio.settings.set({ books: samples.books }) })
  // Scid vs. PC / Scid vs. Mac: bring over its engines, databases and books once.
  if (!getState().settings!.scidvspcImported) await importScidvspc(true)
  const st = getState().settings!
  setState({ activeEngine: st.engines[0]?.id ?? null, activeBook: st.books[0] ?? null })
  // Reopen what was open last time.
  if (!getState().scidError) {
    for (const p of st.openBases) await openBase(p, { quiet: true, openList: false })
    for (const p of await studio.app.pendingOpen()) await openBase(p)
  }
}

/**
 * Brings over engines, recent databases and opening books from Scid vs. PC / Scid vs. Mac's
 * ~/.scidvspc folder. Only adds what isn't there yet, so running it again is safe.
 * At startup (`auto`) it says something only when it found anything.
 */
export async function importScidvspc(auto = false) {
  try {
    const r = await studio.settings.importScidvspc()
    setState({ settings: r.settings })
    const { engines, bases, books, playerNames } = r.added
    const parts = [
      engines.length && `${engines.length} engine${engines.length === 1 ? '' : 's'}`,
      bases.length && `${bases.length} database${bases.length === 1 ? '' : 's'}`,
      books.length && `${books.length} opening book${books.length === 1 ? '' : 's'}`,
      playerNames.length && `your player name${playerNames.length === 1 ? '' : 's'}`
    ].filter(Boolean) as string[]
    for (const e of engines) log(`Scid vs. Mac: added engine ${e}`)
    for (const b of bases) log(`Scid vs. Mac: added recent database ${b}`)
    for (const b of books) log(`Scid vs. Mac: added book ${b}`)
    for (const e of r.skippedEngines) log(`Scid vs. Mac: left out engine ${e.name}, because ${e.why}`)
    // What Scid used is what's in use here too.
    const firstEngine = r.settings.engines.find((e) => e.name === engines[0])
    if (firstEngine && !getState().engineOn) setState({ activeEngine: firstEngine.id })
    else if (!getState().activeEngine && r.settings.engines[0]) setState({ activeEngine: r.settings.engines[0].id })
    if (books.length) setState({ activeBook: books[0] })
    if (parts.length) toast(`Brought over from Scid vs. Mac: ${joinAnd(parts)}.`)
    else if (!auto) toast(!r.dir ? 'No Scid vs. Mac settings found in ~/.scidvspc.' : r.skippedEngines.length ? `Nothing new to bring over. ${r.skippedEngines.length} engine${r.skippedEngines.length === 1 ? ' was' : 's were'} left out; the Output panel says why.` : 'Everything from Scid vs. Mac is already here.')
    return r
  } catch (e) {
    if (!auto) toast(errText(e), 'error')
    else log(`Scid vs. Mac settings: ${errText(e)}`)
    return null
  }
}

const joinAnd = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

function errText(e: unknown) {
  return String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

// ---------- databases ----------
export async function refreshBases() {
  try { setState({ bases: await studio.scid.bases() }) } catch (e) { log(errText(e)) }
}

export async function openBase(path: string, opts: { quiet?: boolean; openList?: boolean } = {}) {
  const norm = (p: string) => p.replace(/\.si4$/i, '')
  const existing = getState().bases.find((b) => norm(b.file) === norm(path))
  if (existing) { if (opts.openList !== false) openList(existing.slot); return existing }
  setState({ busy: `Opening ${baseName(path)}…` })
  try {
    const info = await studio.scid.open(path)
    await refreshBases()
    if (getState().treeSlot == null) setState({ treeSlot: info.slot })
    log(`Opened ${info.name} (${info.numGames.toLocaleString()} games)`)
    if (opts.openList !== false) openList(info.slot)
    return info
  } catch (e) {
    if (!opts.quiet) toast(`Couldn't open ${baseName(path)}: ${errText(e)}`, 'error')
    log(`Open failed for ${path}: ${errText(e)}`)
  } finally {
    setState({ busy: null })
  }
}

export async function openBaseDialog() {
  for (const p of await studio.dialog.openBase()) await openBase(p)
}

export async function createBaseDialog() {
  const p = await studio.dialog.createBase()
  if (!p) return
  try {
    const info = await studio.scid.create(p)
    await refreshBases()
    openList(info.slot)
    toast(`Created ${info.name}`)
  } catch (e) { toast(errText(e), 'error') }
}

export async function closeBase(slot: number) {
  const b = getState().bases.find((x) => x.slot === slot)
  await studio.scid.close(slot, b?.file)
  setState((s) => ({
    tabs: s.tabs.filter((t) => !((t.kind === 'list' || t.kind === 'cleanup') && t.slot === slot)),
    treeSlot: s.treeSlot === slot ? null : s.treeSlot
  }))
  fixActive()
  await refreshBases()
  const first = getState().bases.find((x) => !x.clipbase)
  if (getState().treeSlot == null && first) setState({ treeSlot: first.slot })
}

export async function importPgnInto(slot?: number) {
  const target = slot ?? (activeTab()?.kind === 'list' ? (activeTab() as any).slot : getState().bases.find((b) => !b.clipbase && !b.readOnly)?.slot)
  if (!target) { toast('Open or create a database first.', 'error'); return }
  const p = await studio.dialog.openPgn()
  if (!p) return
  setState({ busy: `Importing ${baseName(p)}…` })
  try {
    const r = await studio.scid.importFile(target, p)
    toast(`Imported ${r.added.toLocaleString()} games`)
    await refreshBases()
    bumpLists(target)
  } catch (e) { toast(errText(e), 'error') } finally { setState({ busy: null }) }
}

export function bumpLists(slot: number) {
  setState((s) => ({ tabs: s.tabs.map((t) => (t.kind === 'list' && t.slot === slot ? { ...t, rev: t.rev + 1 } : t)) }))
}

// ---------- tabs ----------
export function activate(id: string) {
  const t = getState().tabs.find((x) => x.id === id)
  setState({ activeId: id, ...(t?.kind === 'game' ? { lastGameId: id } : {}) })
}

function fixActive() {
  const s = getState()
  if (!s.tabs.find((t) => t.id === s.activeId)) setState({ activeId: s.tabs[s.tabs.length - 1]?.id ?? null })
}

export function closeTab(id?: string) {
  const s = getState()
  const tid = id ?? s.activeId
  const t = s.tabs.find((x) => x.id === tid)
  if (!t) return
  if (t.kind === 'game' && t.dirty && !confirm(`"${t.model.title()}" has unsaved changes. Close it anyway?`)) return
  if (t.kind === 'play') {
    const st = s.play.status
    if ((st === 'you' || st === 'thinking') && !confirm('Close the game? It counts as resigning.')) return
    leavePlay()
  }
  const idx = s.tabs.indexOf(t)
  const tabs = s.tabs.filter((x) => x.id !== tid)
  H.forget(t.id)
  const next = s.activeId === tid ? tabs[Math.min(idx, tabs.length - 1)]?.id ?? null : s.activeId
  setState({ tabs, activeId: next, lastGameId: s.lastGameId === tid ? null : s.lastGameId })
  if (next) activate(next)
}

/** Shows the games of a database that match a query, in its game list. */
export function searchBase(slot: number, query: string, searchOpen?: boolean) {
  openList(slot)
  const t = getState().tabs.find((x) => x.kind === 'list' && x.slot === slot)!
  updateTab(t.id, { filter: query, ...(searchOpen == null ? {} : { searchOpen }) })
}

/** The database a search goes to: the list in view, the last list opened, the game's own, or the first with games. */
export function searchSlot(): number | undefined {
  const s = getState()
  const a = activeTab(s)
  if (a?.kind === 'list') return a.slot
  const lists = s.tabs.filter((t) => t.kind === 'list')
  if (lists.length) return (lists[lists.length - 1] as { slot: number }).slot
  const g = focusGame(s)
  if (g?.slot != null) return g.slot
  return s.bases.find((b) => b.numGames > 0)?.slot
}

/** Opens the search form on a database's game list. */
export function openSearch() {
  const slot = searchSlot()
  if (slot == null) { toast('Open a database to search first.', 'error'); return }
  openList(slot)
  const t = getState().tabs.find((x) => x.kind === 'list' && x.slot === slot)!
  updateTab(t.id, { searchOpen: true })
}

/** Finds the games that reach the board position of the current game. */
export function searchPosition() {
  const g = focusGame()
  if (!g) { toast('Open a game first: the search looks for its board position.', 'error'); return }
  const slot = searchSlot()
  if (slot == null) { toast('Open a database to search first.', 'error'); return }
  searchBase(slot, positionQuery(g.cursor.fen))
}

export function openList(slot: number) {
  const s = getState()
  const ex = s.tabs.find((t) => t.kind === 'list' && t.slot === slot)
  if (ex) { activate(ex.id); return }
  const file = s.bases.find((b) => b.slot === slot)?.file ?? ''
  const sort = s.settings?.listSorts?.[file] || undefined
  const tab: Tab = { kind: 'list', id: newId('list'), slot, filter: '', rev: 0, preview: false, ...(sort ? { sort } : {}) }
  setState({ tabs: [...s.tabs.filter((t) => t.kind !== 'welcome'), tab] })
  activate(tab.id)
}

/** The ways the game list can be sorted, for the Sort menu. "" is database order. */
export const LIST_SORTS: { v: string; label: string }[] = [
  { v: '', label: 'Database order' },
  { v: 'date-', label: 'Newest first' },
  { v: 'date+', label: 'Oldest first' },
  { v: 'elo-', label: 'Highest rated (average)' },
  { v: 'welo-', label: 'White rating' },
  { v: 'belo-', label: 'Black rating' },
  { v: 'white+', label: 'White, A to Z' },
  { v: 'black+', label: 'Black, A to Z' },
  { v: 'result+', label: 'Result (1-0, ½-½, 0-1)' },
  { v: 'eco+', label: 'Opening (ECO)' },
  { v: 'moves-', label: 'Longest games' },
  { v: 'moves+', label: 'Shortest games' },
  { v: 'event+', label: 'Event, A to Z' },
  { v: 'site+', label: 'Site, A to Z' },
  { v: 'round+', label: 'Round' },
  { v: 'n-', label: 'Last added first' }
]

/** Columns whose first click sorts highest or newest first. */
const DESC_FIRST = new Set(['date', 'welo', 'belo', 'elo', 'moves'])

/**
 * The sort after a click on a column heading: the first click picks the natural direction
 * (newest, highest or longest first for dates, ratings and length, A to Z otherwise), the
 * second reverses it and the third goes back to database order.
 */
export function nextSort(current: string | undefined, key: string): string {
  const first = `${key}${DESC_FIRST.has(key) ? '-' : '+'}`
  const second = `${key}${DESC_FIRST.has(key) ? '+' : '-'}`
  if (key === 'n') return current === 'n-' ? '' : 'n-'
  return current === first ? second : current === second ? '' : first
}

/** Sorts a game list and remembers the sort for that database. */
export function setListSort(tabId: string, sort: string) {
  const s = getState()
  const tab = s.tabs.find((t) => t.id === tabId)
  if (!tab || tab.kind !== 'list') return
  setState({ tabs: s.tabs.map((t) => (t.id === tabId ? { ...tab, sort: sort || undefined } : t)) })
  const file = s.bases.find((b) => b.slot === tab.slot)?.file
  if (!file) return
  const listSorts = { ...(s.settings?.listSorts ?? {}) }
  if (sort) listSorts[file] = sort
  else delete listSorts[file]
  studio.settings.set({ listSorts }).then((settings) => setState({ settings })).catch(() => { /* only a preference */ })
}

function addGameTab(tab: GameTab) {
  const s = getState()
  // VS Code style preview: a single click replaces the current preview tab.
  const tabs = s.tabs.filter((t) => t.kind !== 'welcome' && !(tab.preview && t.kind === 'game' && t.preview && !t.dirty))
  for (const t of s.tabs) if (!tabs.includes(t)) H.forget(t.id)
  const at = s.activeId ? tabs.findIndex((t) => t.id === s.activeId) : -1
  tabs.splice(at >= 0 ? at + 1 : tabs.length, 0, tab)
  H.track(tab.id, tab.model, tab.cursor, tab.dirty)
  setState({ tabs })
  activate(tab.id)
}

export function newGame(fen?: string) {
  const model = new GameModel(fen)
  addGameTab({ kind: 'game', id: newId('game'), model, cursor: model.root, dirty: false, preview: false, rev: 0 })
}

/** A new game from a Chess960 start position, random unless `n` is given. */
export function newChess960Game(n: number = randomChess960()) {
  const model = new GameModel(chess960Fen(n))
  model.headers.set('Variant', 'Chess960')
  model.headers.set('Event', `Chess960 position ${n}`)
  addGameTab({ kind: 'game', id: newId('game'), model, cursor: model.root, dirty: false, preview: false, rev: 0 })
  toast(`Chess960 position ${n}. Castle by moving the king onto its rook.`)
}

/** Opens game `n` of a database; with `fen`, at the first move that reaches that position. */
export async function openGame(slot: number, n: number, preview = false, fen?: string) {
  const s = getState()
  const ex = s.tabs.find((t) => t.kind === 'game' && t.slot === slot && t.gameNumber === n) as GameTab | undefined
  if (ex) {
    if (!preview && ex.preview) updateTab(ex.id, { preview: false })
    const at = fen ? findPosition(ex.model, fen) : undefined
    if (at) updateTab(ex.id, { cursor: at })
    activate(ex.id); return
  }
  try {
    const g = await studio.scid.game(slot, n)
    const model = GameModel.fromPgn(g.pgn)
    const cursor = (fen && findPosition(model, fen)) || model.root
    addGameTab({ kind: 'game', id: newId('game'), model, cursor, slot, gameNumber: n, dirty: false, preview, rev: 0 })
  } catch (e) { toast(`Couldn't load game ${n}: ${errText(e)}`, 'error') }
}

export function pinTab(id: string) { updateTab(id, { preview: false }) }

export function loadPgnText(text: string) {
  const model = GameModel.fromPgn(text)
  addGameTab({ kind: 'game', id: newId('game'), model, cursor: model.mainlineEnd(), dirty: true, preview: false, rev: 0 })
}

// ---------- game editing ----------
function gameTab(): GameTab | undefined { return focusGame() }

export function setCursor(node: MoveNode, tabId?: string) {
  const t = tabId ? (getState().tabs.find((x) => x.id === tabId) as GameTab) : gameTab()
  if (!t || t.cursor === node) return
  updateTab(t.id, { cursor: node })
}

/** Records an edit made to a game in place: undo step, unsaved mark and a redraw. */
export function gameEdited(t: GameTab, cursor: MoveNode) { changed(t, cursor) }

function changed(t: GameTab, cursor: MoveNode) {
  H.record(t.id, t.model, cursor)
  updateTab(t.id, { cursor, dirty: true, preview: false, rev: t.rev + 1 })
}

/** True when the keyboard is in a text box, where undo belongs to the text. */
function typing() {
  const el = document.activeElement as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

function stepHistory(back: boolean) {
  if (typing()) { document.execCommand(back ? 'undo' : 'redo'); return }
  const t = gameTab(); if (!t) return
  const r = H.step(t.id, back)
  if (!r) return
  updateTab(t.id, { model: r.model, cursor: r.cursor, dirty: r.dirty, preview: false, rev: t.rev + 1 })
}

/** Takes back the last change to the game: a move, comment, symbol, header or engine annotation. */
export function undo() { stepHistory(true) }
export function redo() { stepHistory(false) }

export function playUci(uci: string) {
  const t = gameTab(); if (!t) return
  const before = t.cursor.children.length
  const n = t.model.playUci(t.cursor, uci)
  if (!n) return
  if (t.cursor.children.length === before) setCursor(n, t.id)
  else changed(t, n)
}

export function playSan(san: string) {
  const t = gameTab(); if (!t) return
  const before = t.cursor.children.length
  const n = t.model.playSan(t.cursor, san)
  if (!n) return
  if (t.cursor.children.length === before) setCursor(n, t.id)
  else changed(t, n)
}

/** Plays a line of UCI moves from the current position (used for engine lines). */
export function playUciLine(ucis: string[]) {
  const t = gameTab(); if (!t) return
  let cur = t.cursor
  let grew = false
  for (const u of ucis) {
    const before = cur.children.length
    const n = t.model.playUci(cur, u)
    if (!n) break
    if (cur.children.length !== before) grew = true
    cur = n
  }
  if (grew) changed(t, cur)
  else setCursor(cur, t.id)
}

export function boardMove(orig: string, dest: string, promotion?: string) {
  const t = gameTab(); if (!t) return
  const before = t.cursor.children.length
  const n = t.model.playUci(t.cursor, orig + dest + (promotion ?? ''))
  if (!n) return
  if (t.cursor.children.length === before) setCursor(n, t.id)
  else changed(t, n)
}

export function nav(dir: 'prev' | 'next' | 'start' | 'end' | 'up' | 'down') {
  const t = gameTab(); if (!t) return
  const c = t.cursor
  let n: MoveNode | null = c
  switch (dir) {
    case 'prev': n = c.parent; break
    case 'next': n = c.children[0] ?? null; break
    case 'start': n = t.model.root; break
    case 'end': n = t.model.mainlineEnd(c); break
    case 'up': case 'down': {
      // switch to the previous/next sibling variation at this move
      const p = c.parent; if (!p) return
      const i = p.children.indexOf(c)
      n = p.children[(i + (dir === 'down' ? 1 : -1) + p.children.length) % p.children.length]
      break
    }
  }
  if (n) setCursor(n, t.id)
}

export function deleteFromCursor() {
  const t = gameTab(); if (!t || !t.cursor.parent) return
  changed(t, t.model.deleteFrom(t.cursor))
}

export function promoteCursor() {
  const t = gameTab(); if (!t) return
  t.model.promote(t.cursor)
  changed(t, t.cursor)
}

/** Sets the words of the comment at the cursor. Arrows, squares and scores in it stay. */
export function setComment(text: string) {
  const t = gameTab(); if (!t) return
  if (t.cursor === t.model.root) t.model.gameComment = withText(t.model.gameComment, text)
  else t.cursor.comment = withText(t.cursor.comment, text)
  changed(t, t.cursor)
}

export type CommentSpot = 'after' | 'before' | 'game'

/** Sets the words of a comment anywhere in a game: after a move, before it, or on the whole game. Arrows and scores stay. */
export function setCommentAt(tabId: string, nodeId: number, where: CommentSpot, text: string) {
  const t = getState().tabs.find((x) => x.id === tabId) as GameTab | undefined
  if (!t || t.kind !== 'game') return
  const n = t.model.byId.get(nodeId) ?? t.model.root
  const clean = text.trim()
  if (where === 'game' || n === t.model.root) {
    const after = withText(t.model.gameComment, clean)
    if (after === t.model.gameComment) return
    t.model.gameComment = after
  } else if (where === 'before') {
    const after = withText(n.startComment, clean)
    if (after === n.startComment) return
    n.startComment = after
  } else {
    const after = withText(n.comment, clean)
    if (after === n.comment) return
    n.comment = after
  }
  changed(t, t.cursor)
}

/** Saves the arrows and squares drawn on the board into the comment at the cursor. */
export function setShapes(shapes: DrawShape[], tabId?: string) {
  const t = tabId ? (getState().tabs.find((x) => x.id === tabId) as GameTab | undefined) : gameTab()
  if (!t || t.kind !== 'game') return
  const c = t.cursor
  const before = c === t.model.root ? t.model.gameComment : c.comment
  const after = withShapes(before, shapes)
  if (after === before) return
  if (c === t.model.root) t.model.gameComment = after
  else c.comment = after
  changed(t, c)
}

// ---------- the eval graph ----------
const GAME_EVAL_MS = 400
let gameEvalRun = 0

/** Scores every main-line move that has no [%eval] yet, for the graph under the game. */
export async function evaluateGame() {
  const s = getState()
  const t = focusGame(s); if (!t) return
  const cfg = batchEngine()
  if (!cfg) { setState({ gameEval: { tabId: t.id, done: 0, total: 0, error: 'Add an engine first, such as the built-in Stockfish.' } }); return }
  const todo = mainline(t.model).slice(1).filter((n) => !parseAnnot(n.comment).eval && !terminalScore(n.fen))
  if (!todo.length) return
  const run = ++gameEvalRun
  const tabId = t.id
  setState({ gameEval: { tabId, done: 0, total: todo.length, error: '' } })
  try {
    let i = 0
    for (const k of backwards(todo.length)) {
      const n = todo[k]
      const e = await studio.review.evaluate(cfg, n.fen, GAME_EVAL_MS)
      if (run !== gameEvalRun) return
      const tab = getState().tabs.find((x) => x.id === tabId) as GameTab | undefined
      if (!tab) { setState({ gameEval: null }); return }
      const sign = n.fen.split(' ')[1] === 'w' ? 1 : -1
      n.comment = withEval(n.comment, e.mate != null ? { mate: e.mate * sign } : { cp: (e.scoreCp ?? 0) * sign })
      H.record(tabId, tab.model, tab.cursor, i > 0) // one undo step for the whole graph
      updateTab(tabId, { dirty: true, preview: false, rev: tab.rev + 1 })
      setState({ gameEval: { tabId, done: ++i, total: todo.length, error: '' } })
    }
    setState({ gameEval: null })
  } catch (e) {
    if (run === gameEvalRun) setState({ gameEval: { tabId, done: 0, total: 0, error: errText(e) } })
  }
}

export function stopGameEval() {
  gameEvalRun++
  setState({ gameEval: null })
  studio.review.stop()
}

export function toggleNag(nag: number) {
  const t = gameTab(); if (!t || !t.cursor.parent) return
  const c = t.cursor
  const moveNags = [1, 2, 3, 4, 5, 6]
  const diagram = [201, 220, 221]
  if (diagram.includes(nag) && c.nags.some((x) => diagram.includes(x))) c.nags = c.nags.filter((x) => !diagram.includes(x))
  else if (c.nags.includes(nag)) c.nags = c.nags.filter((x) => x !== nag)
  else c.nags = [...c.nags.filter((x) => !(moveNags.includes(nag) && moveNags.includes(x))), nag]
  changed(t, c)
}

export function setHeader(key: string, value: string) {
  const t = gameTab(); if (!t) return
  t.model.headers.set(key, value)
  changed(t, t.cursor)
}

export const NO_960_SAVE = 'Scid databases can’t store Chess960 castling yet. Use Save Game as PGN File instead.'

/** Writes the current game to a PGN file of its own. */
export async function saveGamePgn() {
  const t = gameTab()
  if (!t) return
  try {
    const path = await studio.dialog.savePgn(t.model.toPgn(), t.model.title())
    if (path) toast(`Saved ${path.split(/[\\/]/).pop()}`)
  } catch (e) { toast(`Save failed: ${errText(e)}`, 'error') }
}

/** Writes the game in front, with its diagrams, as a web page, a PDF or a LaTeX document. */
export async function exportGame(kind: 'html' | 'pdf' | 'tex') {
  const t = gameTab()
  if (!t) return
  try {
    const path = await studio.dialog.exportGame(t.model.toPgn(), t.model.title(), kind)
    if (path) toast(`Exported ${path.split(/[\\/]/).pop()}`)
  } catch (e) { toast(`Export failed: ${errText(e)}`, 'error') }
}

export async function saveGame(asNew = false) {
  const t = gameTab()
  if (!t) return
  let slot = t.slot
  let n = asNew ? 0 : t.gameNumber ?? 0
  const writable = getState().bases.filter((b) => !b.readOnly)
  if (slot == null || getState().bases.find((b) => b.slot === slot)?.readOnly) {
    const target = writable.find((b) => !b.clipbase) ?? writable[0]
    if (!target) { toast('Open or create a database to save into.', 'error'); return }
    slot = target.slot
    n = 0
  }
  if (t.model.has960Castling()) { toast(NO_960_SAVE, 'error'); return }
  try {
    const r = await studio.scid.save(slot, n, t.model.toPgn())
    H.markSaved(t.id)
    updateTab(t.id, { slot, gameNumber: r.number, dirty: false, preview: false })
    const b = getState().bases.find((x) => x.slot === slot)
    toast(`Saved as game ${r.number} in ${b?.name ?? 'database'}`)
    await refreshBases()
    bumpLists(slot)
  } catch (e) { toast(`Save failed: ${errText(e)}`, 'error') }
}

// ---------- layout ----------
export function showView(v: SideView) {
  const s = getState()
  setState({ sidebar: s.sidebar === v ? null : v })
}
export function openView(v: SideView) { setState({ sidebar: v }) }

/** Changes the board colours or the piece set, and keeps the choice. */
export async function setAppearance(patch: { boardTheme?: string; pieceSet?: string }) {
  const s = getState().settings
  if (!s) return
  applyAppearance(patch.boardTheme ?? s.boardTheme, patch.pieceSet ?? s.pieceSet)
  setState({ settings: { ...s, ...patch } })
  setState({ settings: await studio.settings.set(patch) })
}

export async function setTheme(theme: 'dark' | 'light') {
  document.documentElement.dataset.theme = theme
  setState({ settings: await studio.settings.set({ theme }) })
}

export async function saveLayout(patch: Partial<NonNullable<ReturnType<typeof getState>['settings']>['layout']>) {
  const s = getState().settings
  if (!s) return
  const layout = { ...s.layout, ...patch }
  setState({ settings: { ...s, layout } })
  clearTimeout(layoutTimer)
  layoutTimer = setTimeout(() => studio.settings.set({ layout }), 400)
}
let layoutTimer: ReturnType<typeof setTimeout> | undefined

// ---------- engines ----------
export async function addEngineDialog() {
  const p = await studio.dialog.chooseEngine()
  if (!p) return
  const s = getState().settings!
  const name = p.split(/[\\/]/).pop()!.replace(/\.exe$/i, '')
  const cfg = { id: `e${Date.now()}`, name, path: p }
  setState({ settings: await studio.settings.set({ engines: [...s.engines, cfg] }), activeEngine: cfg.id })
  openView('engines')
}

export async function removeEngine(id: string) {
  const s = getState().settings!
  const engines = s.engines.filter((e) => e.id !== id)
  if (getState().activeEngine === id) { await stopEngine(); setState({ activeEngine: engines[0]?.id ?? null }) }
  setState({ settings: await studio.settings.set({ engines }) })
}

export async function setMultiPv(n: number) {
  const v = Math.max(1, Math.min(8, n))
  setState({ settings: await studio.settings.set({ multiPv: v }) })
}

export function toggleEngine() {
  if (getState().engineOn) stopEngine()
  else startEngine()
}

export function startEngine() {
  const s = getState()
  if (!s.settings?.engines.length) { toast('Add a UCI engine such as Stockfish first.', 'error'); openView('engines'); return }
  setState({ engineOn: true, panelOpen: true, panelTab: 'engine', engineError: '' })
}

export async function stopEngine() {
  setState({ engineOn: false })
  await studio.engine.stop(0)
}

/** The engine the second analysis uses: the one picked, or another than the main engine, or the same one. */
export function secondEngineConfig(s = getState()) {
  const list = s.settings?.engines ?? []
  const main = list.find((e) => e.id === s.activeEngine) ?? list[0]
  return list.find((e) => e.id === s.secondEngine) ?? list.find((e) => e !== main) ?? main
}

/** Runs a second engine on the same position, so two engines can be compared move by move. */
export function toggleEngine2() {
  if (getState().engine2On) stopEngine2()
  else startEngine2()
}

export function startEngine2() {
  const s = getState()
  if (!s.settings?.engines.length) { toast('Add a UCI engine such as Stockfish first.', 'error'); openView('engines'); return }
  setState({ engine2On: true, panelOpen: true, panelTab: 'engine', engine2Error: '' })
}

export async function stopEngine2() {
  setState({ engine2On: false })
  await studio.engine.stop(1)
}

export function setSecondEngine(id: string) {
  setState({ secondEngine: id, engine2Update: null })
}

// ---------- books ----------
export async function addBooksDialog() {
  const ps = await studio.dialog.chooseBook()
  if (!ps.length) return
  const s = getState().settings!
  const books = [...s.books, ...ps.filter((p) => !s.books.includes(p))]
  setState({ settings: await studio.settings.set({ books }), activeBook: ps[0] })
}

export async function removeBook(p: string) {
  const s = getState().settings!
  const books = s.books.filter((b) => b !== p)
  setState({ settings: await studio.settings.set({ books }), activeBook: getState().activeBook === p ? books[0] ?? null : getState().activeBook })
}

export { errText }

/**
 * Flips the board in front. A game's board keeps its own side; boards that show your side
 * (puzzles, Play, the trainers, a tournament) turn round together; the position editor has its own.
 */
export function getFlip() {
  const kind = activeTab()?.kind
  if (kind === 'setup') { setState((s) => ({ setup: { ...s.setup, orientation: s.setup.orientation === 'white' ? 'black' : 'white' } })); return }
  if (kind && kind !== 'game' && kind !== 'list' && kind !== 'welcome') { setState((s) => ({ viewFlip: !s.viewFlip })); return }
  setState((s) => ({ flipped: !s.flipped }))
}

export function resizeLayout(key: 'sidebar' | 'panel' | 'notation', delta: number, min: number, max: number) {
  const s = getState().settings
  if (!s) return
  saveLayout({ [key]: Math.max(min, Math.min(max, s.layout[key] + delta)) })
}

export function toastInfo(t: string) { toast(t) }
export function toastError(t: string) { toast(t, 'error') }

// ---------- learning ----------
/** Opens a lesson as a new game at its first position. */
export function openLesson(l: Lesson) {
  const model = GameModel.fromPgn(l.pgn)
  model.headers.set('Event', `Lesson: ${l.title}`)
  addGameTab({ kind: 'game', id: newId('game'), model, cursor: model.root, dirty: false, preview: false, rev: 0 })
}

/** Starts a practice game from a lesson's position, with the computer playing the other side. */
export function practiseLesson(l: Lesson) {
  const model = GameModel.fromPgn(l.pgn)
  newGame(model.startFen)
  const g = focusGame()!
  g.model.headers.set('Event', `Practice: ${l.title}`)
  startPractice(l.practice)
}

export function sideToMove(fen: string): 'white' | 'black' { return fen.split(' ')[1] === 'b' ? 'black' : 'white' }

export function pieceCount(fen: string): number { return fen.split(' ')[0].replace(/[^a-z]/gi, '').length }

/** The computer answers your moves in the current game with perfect tablebase moves. */
export function startPractice(color?: 'white' | 'black') {
  const g = focusGame()
  if (!g) return
  if (pieceCount(g.cursor.fen) > 7) { toast('Practice works with up to 7 pieces on the board.', 'error'); return }
  setState({ practice: { tabId: g.id, color: color ?? sideToMove(g.cursor.fen) } })
}
export function stopPractice() { setState({ practice: null }) }

// ---------- Lichess games ----------
const NO_SYNC: LichessSync = { enabled: false, username: '', base: '', since: 0 }

export async function setSync(patch: Partial<LichessSync>) {
  const cur = getState().settings?.lichessSync ?? NO_SYNC
  setState({ settings: await studio.settings.set({ lichessSync: { ...cur, ...patch } }) })
}

/** After a pull: show the new games and say how many arrived. */
export async function onSynced(r: SyncResult, manual = false) {
  await refreshBases()
  bumpLists(r.slot)
  setState({ settings: await studio.settings.get() })
  if (r.added) { toast(`Pulled ${r.added} new Lichess game${r.added === 1 ? '' : 's'} into ${baseName(r.base)}`); log(`Lichess: ${r.added} new games for ${r.username}`) }
  else if (manual) toast('No new games on Lichess since the last pull')
}

export async function syncNow() {
  if (getState().syncing) return
  setState({ syncing: true })
  try { await onSynced(await studio.lichess.sync(), true) } catch (e) { toast(errText(e), 'error') } finally { setState({ syncing: false }) }
}

// ---------- game review ----------
export function singleTab(kind: 'review' | 'support' | 'puzzle' | 'prep' | 'repertoire' | 'play' | 'setup' | 'stats' | 'guess' | 'annotate' | 'appearance' | 'crosstable' | 'eco' | 'bookmarks' | 'tournament' | 'report' | 'correspondence' | 'daily') {
  const s = getState()
  if (!s.tabs.some((t) => t.id === kind)) setState({ tabs: [...s.tabs.filter((t) => t.kind !== 'welcome'), { kind, id: kind, preview: false }] })
  activate(kind)
}
export function openReviewTab() { singleTab('review') }
export function openSupportTab() { singleTab('support') }

export interface ReviewOptions { source: 'lichess' | 'base'; player: string; count: number; slot?: number; seconds: number }
let reviewRun = 0

/** A player's last games as PGN, from Lichess or from an open database. */
export async function playerGames(o: { source: 'lichess' | 'base'; player: string; count: number; slot?: number; perfType?: string; evals?: boolean }): Promise<string[]> {
  if (o.source === 'lichess') return o.perfType || o.evals ? studio.lichess.games(o.player, o.count, { perfType: o.perfType, evals: o.evals }) : studio.lichess.games(o.player, o.count)
  const slot = o.slot ?? 0
  const found = await studio.scid.filterText(slot, o.player)
  if (!found) return []
  const r = await studio.scid.list(slot, o.player, Math.max(1, found - o.count + 1), o.count)
  const nums = r.text.split('\n').filter(Boolean).map((l) => Number(l.split('\t')[0])).reverse()
  const out: string[] = []
  for (const n of nums) out.push((await studio.scid.game(slot, n)).pgn)
  return out
}

const isBuiltin = (e: EngineConfig) => e.path.startsWith('builtin:')

/**
 * The engine for long batch work such as review and annotation: the one you picked, unless
 * that is the built-in WebAssembly Stockfish and a native Stockfish is set up, which is
 * several times faster.
 */
export function batchEngine(): EngineConfig | undefined {
  const s = getState()
  const all = s.settings?.engines ?? []
  const active = all.find((e) => e.id === s.activeEngine) ?? all[0]
  if (!active || !isBuiltin(active)) return active
  return all.find((e) => !isBuiltin(e) && /stockfish/i.test(`${e.name} ${e.path}`)) ?? active
}

/** How many games to analyse side by side. */
export async function batchWorkers(): Promise<number> {
  try { return Math.max(1, Math.round(await studio.review.workers())) } catch { return 1 }
}

/** Reviews the player's last games with the engine: every move they made, a few games at a time. */
export async function runReview(o: ReviewOptions) {
  const s = getState()
  const cfg = batchEngine()
  if (!cfg) { setState({ review: { ...s.review, error: 'Add an engine first, such as the built-in Stockfish.' } }); return }
  if (!o.player.trim()) { setState({ review: { ...s.review, error: 'Type the player whose games to review.' } }); return }
  const run = ++reviewRun
  setState({ review: { running: true, progress: null, report: null, error: '', saved: 0 } })
  studio.settings.set({ reviewTime: o.seconds })
  try {
    const pgns = await playerGames(o)
    if (!pgns.length) throw new Error(o.source === 'lichess' ? `Lichess has no games for ${o.player}.` : `This database has no games by ${o.player}.`)
    const done: (GameReview | null)[] = []
    let skipped = 0, finished = 0
    const workers = Math.min(await batchWorkers(), pgns.length)
    const reviewed = () => done.filter((g): g is GameReview => !!g)
    await runPool(pgns.length, workers, async (i, worker) => {
      const model = GameModel.fromPgn(pgns[i])
      const variant = model.headers.get('Variant')
      const color = playerColor(model, o.player)
      if (!color || (variant && variant !== 'Standard')) { skipped++; finished++; done[i] = null; return }
      const nodes = mainline(model)
      const scores: (Score & { best?: string })[] = new Array(nodes.length)
      let searched = 0
      for (const j of backwards(nodes.length)) {
        if (run !== reviewRun) return
        setState((st) => ({ review: { ...st.review, progress: { game: Math.min(pgns.length, finished + 1), games: pgns.length, ply: searched++, plies: nodes.length } } }))
        scores[j] = terminalScore(nodes[j].fen) ?? await studio.review.evaluate(cfg, nodes[j].fen, o.seconds * 1000, undefined, worker, workers)
      }
      if (run !== reviewRun) return
      const game = reviewGame(model, color, scores)
      done[i] = game
      finished++
      try {
        const n = await studio.puzzles.addMine(mistakePuzzles(game))
        if (n) setState((st) => ({ review: { ...st.review, saved: (st.review.saved ?? 0) + n }, puzzle: { ...st.puzzle, mine: st.puzzle.mine + n } }))
      } catch { /* saving puzzles is a bonus; the review goes on */ }
      setState((st) => ({ review: { ...st.review, report: summarize(o.player, reviewed(), skipped) } }))
    })
    if (run !== reviewRun) return
    const games = reviewed()
    setState((st) => ({ review: { ...st.review, report: summarize(o.player, games, skipped) } }))
    if (!games.length) throw new Error(`None of these games had ${o.player} as White or Black.`)
  } catch (e) {
    if (run === reviewRun) setState((st) => ({ review: { ...st.review, error: errText(e) } }))
  } finally {
    if (run === reviewRun) setState((st) => ({ review: { ...st.review, running: false, progress: null } }))
  }
}

export function cancelReview() {
  reviewRun++
  setState((st) => ({ review: { ...st.review, running: false, progress: null } }))
  studio.review.stop()
}

/** Opens a reviewed game with its judgements as comments, at a given move. */
export function openReviewedGame(g: GameReview, ply?: number) { openPgnAt(g.pgn, ply) }

/** Opens a game you built in code, at a given move. */
export function openModel(model: GameModel, cursor: MoveNode = model.root) {
  addGameTab({ kind: 'game', id: newId('game'), model, cursor, dirty: false, preview: false, rev: 0 })
}

/** Opens a game from its PGN, at a given move of the main line. */
export function openPgnAt(pgn: string, ply?: number) {
  const model = GameModel.fromPgn(pgn)
  const cursor = ply == null ? model.root : mainline(model).find((n) => n.ply === ply) ?? model.root
  addGameTab({ kind: 'game', id: newId('game'), model, cursor, dirty: false, preview: false, rev: 0 })
}
