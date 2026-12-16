import { getState, setState, activeTab, toast } from './store'
import * as A from './actions'
import * as Snd from './sounds'
import * as P from './puzzleActions'
import * as R from './prepActions'
import * as T from './statsActions'
import * as Rep from './repActions'
import * as Dy from './dailyActions'
import * as Pl from './playActions'
import * as Su from './setupActions'
import * as C from './cleanupActions'
import * as Gu from './guessActions'
import * as N from './annotateActions'
import * as X from './crosstableActions'
import * as Eco from './ecoActions'
import * as Bm from './bookmarkActions'
import * as Mg from './mergeActions'
import * as Mk from './maskActions'
import * as Tn from './tournamentActions'
import * as Rp from './reportActions'
import * as Nv from './noveltyActions'
import * as Cc from './corrActions'

const mac = navigator.platform.toLowerCase().includes('mac')
const mod = mac ? '⌘' : 'Ctrl+'
const alt = mac ? '⌥' : 'Alt+'

/** `also`: other words people search for, such as "rotate" for flipping the board. */
export interface Command { id: string; label: string; key?: string; also?: string; run: () => void }

export const COMMANDS: Command[] = [
  { id: 'game.new', label: 'Game: New Game', key: `${mod}N`, run: () => A.newGame() },
  { id: 'game.openingReport', label: 'Game: Opening Report for This Position', key: `${mod}${alt}P`, run: () => void Rp.openOpeningReport() },
  { id: 'game.new960', label: 'Game: New Chess960 Game', key: `${mod}${alt}R`, run: () => A.newChess960Game() },
  { id: 'game.novelty', label: 'Game: Find Novelty', key: `${mod}${alt}N`, run: () => Nv.findNovelty() },
  { id: 'view.eco', label: 'Database: Browse Openings by ECO Code', key: `${mod}${alt}O`, run: () => void Eco.openEcoBrowser() },
  { id: 'game.bookmark', label: 'Game: Bookmark This Position', key: `${mod}D`, run: () => void Bm.toggleBookmark() },
  { id: 'view.bookmarks', label: 'View: Bookmarks', key: `${mod}${alt}B`, run: () => Bm.openBookmarks() },
  { id: 'game.merge', label: 'Game: Merge Another Game into This One', key: `${mod}${alt}M`, run: () => Mg.openMerge() },
  { id: 'mask.addGame', label: "Tree Mask: Add This Game's Moves", run: () => void Mk.addGameMoves() },
  { id: 'mask.open', label: 'Tree Mask: Open…', run: () => void Mk.openMaskFile() },
  { id: 'mask.saveAs', label: 'Tree Mask: Save As…', run: () => void Mk.saveMaskAs() },
  { id: 'game.crosstable', label: 'Game: Tournament Crosstable', key: `${mod}⇧X`, run: () => X.openCrosstable() },
  { id: 'edit.undo', label: 'Edit: Undo', key: `${mod}Z`, run: () => A.undo() },
  { id: 'edit.redo', label: 'Edit: Redo', key: mod === '⌘' ? '⌘⇧Z' : 'Ctrl+Y', run: () => A.redo() },
  { id: 'game.save', label: 'Game: Save', key: `${mod}S`, run: () => A.saveGame() },
  { id: 'game.saveAsNew', label: 'Game: Save As New Game', key: `${mod}⇧S`, run: () => A.saveGame(true) },
  { id: 'game.savePgn', label: 'Game: Save as PGN File…', run: () => A.saveGamePgn() },
  { id: 'game.exportHtml', label: 'Game: Export as Web Page…', run: () => A.exportGame('html') },
  { id: 'game.exportPdf', label: 'Game: Export as PDF…', run: () => A.exportGame('pdf') },
  { id: 'game.exportTex', label: 'Game: Export as LaTeX…', run: () => A.exportGame('tex') },
  { id: 'base.open', label: 'Database: Open…', key: `${mod}O`, run: () => A.openBaseDialog() },
  { id: 'base.openPgn', label: 'Database: Open PGN File…', key: `${mod}⇧O`, run: () => A.openBaseDialog() },
  { id: 'base.create', label: 'Database: New…', run: () => A.createBaseDialog() },
  { id: 'base.importPgn', label: 'Database: Import PGN File…', run: () => A.importPgnInto() },
  { id: 'settings.importScidvspc', label: 'Settings: Import Scid vs. Mac Settings (Engines, Databases, Books)', run: () => void A.importScidvspc() },
  { id: 'base.cleanup', label: 'Database: Clean Up (Repeated Games, Names, Opening Codes)…', run: () => C.openCleanup() },
  { id: 'base.exportPgn', label: 'Database: Export as PGN…', run: () => { const s = C.cleanupSlot(); if (s != null) C.exportGames(s, 'pgn') } },
  { id: 'base.exportPdf', label: 'Database: Export as PDF…', run: () => { const s = C.cleanupSlot(); if (s != null) C.exportGames(s, 'pdf') } },
  { id: 'base.exportHtml', label: 'Database: Export as Web Page…', run: () => { const s = C.cleanupSlot(); if (s != null) C.exportGames(s, 'html') } },
  { id: 'base.exportTex', label: 'Database: Export as LaTeX…', run: () => { const s = C.cleanupSlot(); if (s != null) C.exportGames(s, 'tex') } },
  { id: 'quickOpen', label: 'Go to Game…', key: `${mod}P`, run: () => setState({ palette: 'games' }) },
  { id: 'board.flip', label: 'Board: Flip', key: `${mod}F`, also: 'flip screen rotate turn round other side view as black white orientation', run: () => A.getFlip() },
  { id: 'pos.copyFen', label: 'Position: Copy FEN', key: `${mod}⇧C`, run: () => copyFen() },
  { id: 'pos.copyPgn', label: 'Game: Copy PGN', run: () => copyPgn() },
  { id: 'pos.paste', label: 'Position: Paste FEN or PGN', key: `${mod}⇧V`, run: () => paste() },
  { id: 'engine.toggle', label: 'Engine: Start / Stop Analysis', key: `${mod}E`, run: () => A.toggleEngine() },
  { id: 'engine.tournament', label: 'Engine: Tournament Between Engines', key: `${mod}${alt}T`, run: () => Tn.openTournament() },
  { id: 'engine.toggle2', label: 'Engine: Start / Stop Second Engine', key: `${mod}${alt}E`, run: () => A.toggleEngine2() },
  { id: 'engine.add', label: 'Engine: Add Engine…', run: () => A.addEngineDialog() },
  { id: 'book.add', label: 'Books: Add Opening Book…', run: () => A.addBooksDialog() },
  { id: 'view.databases', label: 'View: Databases', key: `${mod}⇧D`, run: () => A.openView('databases') },
  { id: 'view.tree', label: 'View: Opening Tree', key: `${mod}⇧T`, run: () => A.openView('tree') },
  { id: 'view.explorer', label: 'View: Lichess', key: `${mod}⇧L`, run: () => A.openView('explorer') },
  { id: 'view.learn', label: 'View: Learn', key: `${mod}⇧K`, run: () => A.openView('learn') },
  { id: 'view.support', label: 'Help: Support Scid Studio', run: () => A.openSupportTab() },
  { id: 'puzzle.open', label: 'Puzzles: Solve Puzzles', key: `${mod}⇧J`, run: () => P.openPuzzles() },
  { id: 'puzzle.mine', label: 'Puzzles: Practise My Mistakes', run: () => P.openPuzzles('mine') },
  { id: 'stats.open', label: 'Player Stats: Rating, Openings and Form…', key: `${mod}⇧A`, run: () => T.openStats() },
  { id: 'prep.open', label: 'Opponent Prep: Prepare for an Opponent…', key: `${mod}⇧U`, run: () => R.openPrep() },
  { id: 'search.open', label: 'Search: Search Games…', key: `${mod}⇧F`, run: () => A.openSearch() },
  { id: 'search.position', label: 'Search: Find Games with This Position', run: () => A.searchPosition() },
  { id: 'setup.open', label: 'Board: Set Up a Position…', key: `${mod}⇧N`, run: () => Su.openSetup() },
  { id: 'guess.open', label: 'Guess the Move: Play Through a Master Game', key: `${mod}⇧M`, run: () => Gu.openGuess() },
  { id: 'play.open', label: 'Play: Play the Engine', key: `${mod}⇧G`, run: () => Pl.openPlay() },
  { id: 'cc.open', label: 'Play: Correspondence Chess', key: `${mod}${alt}C`, run: () => void Cc.openCorrespondence() },
  { id: 'daily.open', label: 'Train: Daily Training (openings and endgames)', key: `${mod}${alt}D`, run: () => void Dy.openDaily() },
  { id: 'rep.open', label: 'Repertoire: Train My Repertoire', key: `${mod}⇧Y`, run: () => Rep.openRep() },
  { id: 'rep.addLine', label: 'Repertoire: Add Moves Up to Here (side at the bottom)', run: () => Rep.addGameToRep(false) },
  { id: 'rep.addGame', label: 'Repertoire: Add Whole Game with Variations (side at the bottom)', run: () => Rep.addGameToRep(true) },
  { id: 'puzzle.next', label: 'Puzzles: Next Puzzle', run: () => P.nextPuzzle() },
  { id: 'annotate.game', label: 'Annotate: Annotate This Game with the Engine', key: `${mod}⇧H`, run: () => N.annotateGame() },
  { id: 'annotate.open', label: 'Annotate: Annotate Games (Lichess or a Database)…', run: () => N.openAnnotate() },
  { id: 'review.open', label: 'Review: My Recent Games…', key: `${mod}⇧R`, run: () => A.openReviewTab() },
  { id: 'lichess.sync', label: 'Lichess: Pull New Games Now', run: () => A.syncNow() },
  { id: 'practice.start', label: 'Endgame: Practise This Position Against the Tablebase', run: () => A.startPractice() },
  { id: 'practice.stop', label: 'Endgame: Stop Practice', run: () => A.stopPractice() },
  { id: 'view.books', label: 'View: Opening Books', key: `${mod}⇧B`, run: () => A.openView('books') },
  { id: 'view.engines', label: 'View: Engines', key: `${mod}⇧E`, run: () => A.openView('engines') },
  { id: 'toggle.sidebar', label: 'View: Toggle Side Bar', key: `${mod}B`, run: () => setState((s) => ({ sidebar: s.sidebar ? null : 'databases' })) },
  { id: 'toggle.panel', label: 'View: Toggle Panel', key: `${mod}J`, run: () => setState((s) => ({ panelOpen: !s.panelOpen })) },
  { id: 'view.appearance', label: 'Preferences: Board, Pieces and Sound', run: () => A.singleTab('appearance') },
  { id: 'sound.toggle', label: 'Preferences: Turn Move Sounds On or Off', key: `${mod}${alt}S`, run: () => { toast(Snd.toggleSound() ? 'Move sounds on' : 'Move sounds off') } },
  { id: 'theme.toggle', label: 'Preferences: Toggle Light / Dark Theme', run: () => A.setTheme(getState().settings?.theme === 'light' ? 'dark' : 'light') },
  { id: 'tab.close', label: 'View: Close Tab', key: `${mod}W`, run: () => A.closeTab() },
  { id: 'move.delete', label: 'Game: Delete Moves From Here', key: 'Delete', run: () => A.deleteFromCursor() },
  { id: 'move.promote', label: 'Game: Promote Variation', run: () => A.promoteCursor() }
]

export function runCommand(id: string) {
  if (id === 'palette') { setState({ palette: 'commands' }); return }
  COMMANDS.find((c) => c.id === id)?.run()
}

async function copyFen() {
  const t = activeTab()
  const g = t?.kind === 'game' ? t : undefined
  if (!g) return
  await navigator.clipboard.writeText(g.cursor.fen)
  A.toastInfo('FEN copied')
}

async function copyPgn() {
  const t = activeTab()
  if (t?.kind !== 'game') return
  await navigator.clipboard.writeText(t.model.toPgn())
  A.toastInfo('PGN copied')
}

async function paste() {
  const text = (await navigator.clipboard.readText()).trim()
  if (!text) return
  if (/^[1-8pnbrqkPNBRQK/]+ [wb] /.test(text)) A.newGame(text)
  else A.loadPgnText(text)
}
