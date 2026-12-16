import { useEffect } from 'react'
import { studio } from './api'
import { useStore, setState, getState, focusGame, analysisFen, activeTab, Tab, SideView, log } from './store'
import { GameEditor } from './components/GameEditor'
import { GameListEditor } from './components/GameListEditor'
import { Panel } from './components/Panel'
import { Splitter } from './components/Splitter'
import { Guard } from './components/Guard'
import { CommandPalette } from './components/CommandPalette'
import { DatabasesView } from './views/DatabasesView'
import { TreeView } from './views/TreeView'
import { BooksView } from './views/BooksView'
import { ExplorerView } from './views/ExplorerView'
import { EnginesView } from './views/EnginesView'
import { LearnView } from './views/LearnView'
import { ReviewEditor } from './components/ReviewEditor'
import { SupportEditor } from './components/SupportEditor'
import { AppearanceEditor } from './components/AppearanceEditor'
import { CrosstableEditor } from './components/CrosstableEditor'
import { EcoEditor } from './components/EcoEditor'
import { BookmarksEditor } from './components/BookmarksEditor'
import { MergeDialog } from './components/MergeDialog'
import { TournamentEditor } from './components/TournamentEditor'
import { ReportEditor } from './components/ReportEditor'
import { CorrEditor } from './components/CorrEditor'
import { DailyEditor } from './components/DailyEditor'
import * as Dy from './dailyActions'
import { PuzzleEditor } from './components/PuzzleEditor'
import * as P from './puzzleActions'
import * as R from './prepActions'
import * as T from './statsActions'
import { StatsEditor } from './components/StatsEditor'
import { CleanupEditor } from './components/CleanupEditor'
import { GuessEditor } from './components/GuessEditor'
import { AnnotateEditor } from './components/AnnotateEditor'
import * as N from './annotateActions'
import * as Gu from './guessActions'
import * as C from './cleanupActions'
import { PrepEditor } from './components/PrepEditor'
import { RepertoireEditor } from './components/RepertoireEditor'
import * as Rep from './repActions'
import * as Pl from './playActions'
import { PlayEditor } from './components/PlayEditor'
import { SetupEditor } from './components/SetupEditor'
import * as Su from './setupActions'
import { runCommand } from './commands'
import { baseName } from './lib/format'
import * as A from './actions'
import { Icon } from './components/Icons'

const VIEWS: { id: SideView; title: string }[] = [
  { id: 'databases', title: 'Databases (⌘⇧D)' },
  { id: 'tree', title: 'Opening Tree (⌘⇧T)' },
  { id: 'explorer', title: 'Lichess (⌘⇧L)' },
  { id: 'learn', title: 'Learn (⌘⇧K)' },
  { id: 'books', title: 'Opening Books (⌘⇧B)' },
  { id: 'engines', title: 'Engines (⌘⇧E)' }
]
const VIEW_TITLES: Record<SideView, string> = { databases: 'DATABASES', tree: 'OPENING TREE', explorer: 'LICHESS', learn: 'LEARN', books: 'OPENING BOOKS', engines: 'ENGINES' }

export function App() {
  useEffect(() => {
    A.init()
    const offs = [
      studio.onCommand(runCommand),
      studio.onOpenPath((p) => A.openBase(p)),
      studio.onLog((s) => log(s.trim())),
      studio.engine.onUpdate((u) => setState(u.which === 1 ? { engine2Update: u } : { engineUpdate: u })),
      studio.engine.onStopped((which) => setState(which === 1 ? { engine2On: false } : { engineOn: false })),
      studio.lichess.onSynced((r) => A.onSynced(r)),
      studio.puzzles.onProgress((n) => P.onPuzzleProgress(n))
    ]
    window.addEventListener('keydown', onKey)
    return () => { offs.forEach((o) => o()); window.removeEventListener('keydown', onKey) }
  }, [])
  useEngineFollower()
  usePracticeFollower()

  const sidebar = useStore((s) => s.sidebar)
  const panelOpen = useStore((s) => s.panelOpen)
  const layout = useStore((s) => s.settings?.layout)
  const isMac = studio.platform === 'darwin'

  return (
    <div className={'workbench' + (isMac ? ' mac' : '')}>
      <TitleBar />
      <div className="wb-main">
        <ActivityBar />
        {sidebar && (
          <>
            <aside className="sidebar" style={{ width: layout?.sidebar ?? 300 }}>
              <div className="sidebar-title">{VIEW_TITLES[sidebar]}</div>
              <Guard name={VIEW_TITLES[sidebar].charAt(0) + VIEW_TITLES[sidebar].slice(1).toLowerCase()} resetKey={sidebar}>
                {sidebar === 'databases' && <DatabasesView />}
                {sidebar === 'tree' && <TreeView />}
                {sidebar === 'explorer' && <ExplorerView />}
                {sidebar === 'learn' && <LearnView />}
                {sidebar === 'books' && <BooksView />}
                {sidebar === 'engines' && <EnginesView />}
              </Guard>
            </aside>
            <Splitter dir="x" onResize={(d) => A.resizeLayout('sidebar', d, 200, 600)} />
          </>
        )}
        <div className="center">
          <EditorArea />
          {panelOpen && (
            <>
              <Splitter dir="y" reverse onResize={(d) => A.resizeLayout('panel', d, 90, 600)} />
              <div style={{ height: layout?.panel ?? 220 }} className="panel-host"><Guard name="The bottom panel"><Panel /></Guard></div>
            </>
          )}
        </div>
      </div>
      <StatusBar />
      <CommandPalette />
      <MergeDialog />
      <Toast />
      <Busy />
    </div>
  )
}

function TitleBar() {
  const title = useStore((s) => {
    const t = activeTab(s)
    if (!t) return 'Scid Studio'
    if (t.kind === 'game') return `${t.dirty ? '● ' : ''}${t.model.title()}`
    if (t.kind === 'list') return s.bases.find((b) => b.slot === t.slot)?.name ?? 'Games'
    if (t.kind === 'review') return 'Game review'
    if (t.kind === 'support') return 'Support Scid Studio'
    if (t.kind === 'puzzle') return 'Puzzles'
    if (t.kind === 'prep') return 'Opponent prep'
    if (t.kind === 'stats') return 'Player stats'
    if (t.kind === 'guess') return 'Guess the move'
    if (t.kind === 'annotate') return 'Annotate games'
    if (t.kind === 'appearance') return 'Board, pieces and sound'
    if (t.kind === 'crosstable') return 'Crosstable: ' + (s.crosstable?.event ?? '')
    if (t.kind === 'eco') return 'Openings by ECO code'
    if (t.kind === 'bookmarks') return 'Bookmarks'
    if (t.kind === 'tournament') return 'Engine tournament'
    if (t.kind === 'report') return 'Opening report'
    if (t.kind === 'correspondence') return 'Correspondence chess'
    if (t.kind === 'daily') return 'Daily training'
    if (t.kind === 'cleanup') return 'Clean up ' + (s.bases.find((b) => b.slot === t.slot)?.name ?? 'database')
    if (t.kind === 'repertoire') return 'My repertoire'
    if (t.kind === 'play') return 'Play the engine'
    if (t.kind === 'setup') return 'Set up a position'
    return 'Welcome'
  })
  useEffect(() => { document.title = `${title} — Scid Studio` }, [title])
  return (
    <div className="titlebar">
      <div className="title-search" onClick={() => setState({ palette: 'games' })}>{Icon.search()} Search games and commands… <span className="dim">⌘P</span></div>
      <div className="title-text">{title}</div>
    </div>
  )
}

function ActivityBar() {
  const sidebar = useStore((s) => s.sidebar)
  const engineOn = useStore((s) => s.engineOn)
  return (
    <nav className="activitybar">
      {VIEWS.map((v) => (
        <button key={v.id} className={sidebar === v.id ? 'on' : ''} title={v.title} onClick={() => A.showView(v.id)}>
          {Icon[v.id]()}
          {v.id === 'engines' && engineOn && <i className="live-dot" />}
        </button>
      ))}
      <span className="grow" />
      <button title="Support Scid Studio" onClick={() => A.openSupportTab()}>{Icon.heart()}</button>
      <button title="Command Palette (⌘⇧P)" onClick={() => setState({ palette: 'commands' })}>{Icon.command()}</button>
      <button title="Toggle theme" onClick={() => A.setTheme(getState().settings?.theme === 'light' ? 'dark' : 'light')}>{Icon.theme()}</button>
    </nav>
  )
}

function tabLabel(t: Tab, bases: ReturnType<typeof getState>['bases']): string {
  if (t.kind === 'welcome') return 'Welcome'
  if (t.kind === 'list') return bases.find((b) => b.slot === t.slot)?.name ?? 'Games'
  if (t.kind === 'review') return 'Game review'
  if (t.kind === 'support') return 'Support'
  if (t.kind === 'puzzle') return 'Puzzles'
  if (t.kind === 'repertoire') return 'Repertoire'
  if (t.kind === 'play') return 'Play'
  if (t.kind === 'setup') return 'Set up position'
  if (t.kind === 'prep') return 'Prep: ' + (getState().prep.player.trim() || 'opponent')
  if (t.kind === 'stats') return 'Stats: ' + (getState().stats.player.trim() || 'player')
  if (t.kind === 'guess') return 'Guess the move'
  if (t.kind === 'annotate') return 'Annotate'
  if (t.kind === 'appearance') return 'Board, pieces and sound'
  if (t.kind === 'crosstable') return 'Crosstable'
  if (t.kind === 'eco') return 'ECO'
  if (t.kind === 'bookmarks') return 'Bookmarks'
  if (t.kind === 'tournament') return 'Tournament'
  if (t.kind === 'report') return 'Opening report'
  if (t.kind === 'correspondence') return 'Correspondence'
  if (t.kind === 'daily') return 'Daily'
  if (t.kind === 'cleanup') return 'Clean up: ' + (bases.find((b) => b.slot === t.slot)?.name ?? 'database')
  const n = t.gameNumber ? ` #${t.gameNumber}` : ''
  return t.model.title() + n
}

function EditorArea() {
  const tabs = useStore((s) => s.tabs)
  const activeId = useStore((s) => s.activeId)
  const bases = useStore((s) => s.bases)
  const active = tabs.find((t) => t.id === activeId)
  return (
    <div className="editor-area">
      <div className="tabbar">
        {tabs.map((t) => (
          <div
            key={t.id}
            className={'tab' + (t.id === activeId ? ' on' : '') + (t.preview ? ' preview' : '')}
            onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); A.closeTab(t.id) } else A.activate(t.id) }}
            onDoubleClick={() => A.pinTab(t.id)}
            title={t.kind === 'game' && t.slot ? `${baseName(bases.find((b) => b.slot === t.slot)?.name ?? '')} · game ${t.gameNumber}` : undefined}
          >
            <span className="tab-ico">{t.kind === 'list' ? '☰' : t.kind === 'game' ? '♞' : t.kind === 'review' ? '✓' : t.kind === 'support' ? '♥' : t.kind === 'puzzle' ? '♛' : t.kind === 'prep' ? '⌖' : t.kind === 'repertoire' ? '♜' : t.kind === 'play' ? '♟' : t.kind === 'setup' ? '✎' : t.kind === 'stats' ? '∿' : t.kind === 'cleanup' ? '⌫' : t.kind === 'guess' ? '?' : t.kind === 'annotate' ? '✍' : t.kind === 'appearance' ? '◩' : t.kind === 'crosstable' ? '▦' : t.kind === 'eco' ? '❖' : t.kind === 'bookmarks' ? '☆' : t.kind === 'tournament' ? '⚔' : t.kind === 'report' ? '▤' : t.kind === 'correspondence' ? '✉' : t.kind === 'daily' ? '◷' : '★'}</span>
            <span className="tab-label">{tabLabel(t, bases)}</span>
            {t.kind === 'game' && t.dirty
              ? <span className="tab-dirty" onClick={(e) => { e.stopPropagation(); A.closeTab(t.id) }}>●</span>
              : <span className="tab-close" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); A.closeTab(t.id) }}>✕</span>}
          </div>
        ))}
      </div>
      <div className="editor">
        <Guard name="This tab" resetKey={active?.id}>
          {!active && <Welcome />}
          {active?.kind === 'welcome' && <Welcome />}
          {active?.kind === 'list' && <GameListEditor key={active.id} tab={active} />}
          {active?.kind === 'game' && <GameEditor key={active.id} tab={active} />}
          {active?.kind === 'review' && <ReviewEditor />}
          {active?.kind === 'support' && <SupportEditor />}
          {active?.kind === 'puzzle' && <PuzzleEditor />}
          {active?.kind === 'prep' && <PrepEditor />}
          {active?.kind === 'repertoire' && <RepertoireEditor />}
          {active?.kind === 'play' && <PlayEditor />}
          {active?.kind === 'setup' && <SetupEditor />}
          {active?.kind === 'stats' && <StatsEditor />}
          {active?.kind === 'guess' && <GuessEditor />}
          {active?.kind === 'annotate' && <AnnotateEditor />}
          {active?.kind === 'appearance' && <AppearanceEditor />}
          {active?.kind === 'crosstable' && <CrosstableEditor />}
          {active?.kind === 'eco' && <EcoEditor />}
          {active?.kind === 'bookmarks' && <BookmarksEditor />}
          {active?.kind === 'tournament' && <TournamentEditor />}
          {active?.kind === 'report' && <ReportEditor />}
          {active?.kind === 'correspondence' && <CorrEditor />}
          {active?.kind === 'daily' && <DailyEditor />}
          {active?.kind === 'cleanup' && <CleanupEditor key={active.id} tab={active} />}
        </Guard>
      </div>
    </div>
  )
}

function Welcome() {
  const recent = useStore((s) => s.settings?.recentBases ?? [])
  const err = useStore((s) => s.scidError)
  return (
    <div className="welcome">
      <h1>Scid Studio</h1>
      <p className="dim">Scid vs. PC's chess database engine, with a fast modern interface.</p>
      {err && <div className="error">{err}</div>}
      <div className="welcome-cols">
        <div>
          <h3>Start</h3>
          <a onClick={() => A.newGame()}>New game</a>
          <a onClick={() => A.openBaseDialog()}>Open database or PGN…</a>
          <a onClick={() => A.createBaseDialog()}>New database…</a>
          <a onClick={() => Su.openSetup()}>Set up a position…</a>
          <a onClick={() => A.addEngineDialog()}>Add a UCI engine…</a>
          <a onClick={() => A.addBooksDialog()}>Add opening books…</a>
          <a onClick={() => C.openCleanup()}>Clean up a database…</a>
          <h3>Improve</h3>
          <a onClick={() => void Dy.openDaily()}>Daily training</a>
          <a onClick={() => Pl.openPlay()}>Play the engine</a>
          <a onClick={() => P.openPuzzles()}>Solve puzzles</a>
          <a onClick={() => A.openReviewTab()}>Review my recent games…</a>
          <a onClick={() => N.openAnnotate()}>Annotate games with the engine…</a>
          <a onClick={() => R.openPrep()}>Prepare for an opponent…</a>
          <a onClick={() => T.openStats()}>Player stats…</a>
          <a onClick={() => Rep.openRep()}>Train my repertoire</a>
          <a onClick={() => Gu.openGuess()}>Guess the move</a>
          <a onClick={() => A.openView('learn')}>Learn openings and endgames</a>
          <a onClick={() => A.openView('explorer')}>Connect Lichess</a>
        </div>
        <div>
          <h3>Recent</h3>
          {recent.length === 0 && <span className="dim">No recent databases</span>}
          {recent.slice(0, 8).map((p) => <a key={p} onClick={() => A.openBase(p)} title={p}>{baseName(p)}</a>)}
        </div>
      </div>
      <div className="keys dim">
        <div><kbd>⌘⇧P</kbd> commands</div><div><kbd>⌘P</kbd> find a game</div><div><kbd>← →</kbd> moves</div>
        <div><kbd>⌘E</kbd> engine</div><div><kbd>⌘F</kbd> flip board</div><div><kbd>⌘S</kbd> save game</div>
      </div>
    </div>
  )
}

function StatusBar() {
  const version = useStore((s) => s.scidVersion)
  const err = useStore((s) => s.scidError)
  const info = useStore((s) => {
    const t = activeTab(s)
    if (t?.kind === 'list') { const b = s.bases.find((x) => x.slot === t.slot); return b ? `${b.name} · ${b.numGames.toLocaleString()} games` : '' }
    if (t?.kind === 'game') {
      const b = s.bases.find((x) => x.slot === t.slot)
      const c = t.cursor
      const mv = c.parent ? `Move ${Math.ceil(c.ply / 2)}${c.ply % 2 ? '' : '…'} ${c.san}` : 'Start position'
      return [b ? `${b.name} #${t.gameNumber}` : 'Not saved', mv].join('  ·  ')
    }
    return ''
  })
  const side = useStore((s) => { const g = focusGame(s); return g ? (g.cursor.fen.split(' ')[1] === 'w' ? 'White to move' : 'Black to move') : '' })
  const engine = useStore((s) => [s.engineOn && (s.engineUpdate?.engineName ?? 'Engine starting'), s.engine2On && (s.engine2Update?.engineName ?? 'Second engine starting')].filter(Boolean).join(' + '))
  return (
    <footer className="statusbar">
      <span className={err ? 'err' : ''} title={err}>{err ? '⚠ Scid engine missing' : version ? `Scid ${version}` : 'Starting…'}</span>
      <span>{info}</span>
      <span className="grow" />
      {engine && <span>⚡ {engine}</span>}
      <span>{side}</span>
    </footer>
  )
}

function Toast() {
  const t = useStore((s) => s.toast)
  if (!t) return null
  return <div className={'toast ' + t.kind}>{t.text}</div>
}

function Busy() {
  const b = useStore((s) => s.busy)
  if (!b) return null
  return <div className="busy"><span className="spinner" />{b}</div>
}

/** Keeps the engine on the board position of the game in focus. */
function useEngineFollower() {
  const on = useStore((s) => s.engineOn)
  const on2 = useStore((s) => s.engine2On)
  const fen = useStore((s) => analysisFen(s)?.fen ?? null)
  const engineId = useStore((s) => s.activeEngine)
  const engine2Id = useStore((s) => s.secondEngine)
  const multiPv = useStore((s) => s.settings?.multiPv ?? 3)
  useEffect(() => {
    if (!on || !fen) return
    const cfg = getState().settings?.engines.find((e) => e.id === engineId) ?? getState().settings?.engines[0]
    if (!cfg) return
    const t = setTimeout(() => {
      studio.engine.analyse(cfg, fen, [], multiPv).catch((e) => {
        setState({ engineOn: false, engineError: A.errText(e) })
      })
    }, 40)
    return () => clearTimeout(t)
  }, [on, fen, engineId, multiPv])
  useEffect(() => {
    if (!on2 || !fen) return
    const cfg = A.secondEngineConfig()
    if (!cfg) return
    const t = setTimeout(() => {
      studio.engine.analyse(cfg, fen, [], multiPv, 1).catch((e) => {
        setState({ engine2On: false, engine2Error: A.errText(e) })
      })
    }, 40)
    return () => clearTimeout(t)
  }, [on2, fen, engine2Id, multiPv])
}

/** In practice mode the computer answers with the tablebase's best move. */
function usePracticeFollower() {
  const practice = useStore((s) => s.practice)
  const cursor = useStore((s) => { const g = focusGame(s); return practice && g?.id === practice.tabId ? g.cursor : null })
  useEffect(() => {
    if (!practice || !cursor) return
    const fen = cursor.fen
    if (A.sideToMove(fen) === practice.color || A.pieceCount(fen) > 7) return
    let live = true
    const t = setTimeout(async () => {
      try {
        const r = await studio.lichess.tablebase(fen)
        const best = r.moves[0]
        if (live && best && focusGame()?.cursor === cursor) A.playUci(best.uci)
      } catch (e) {
        if (live) { A.stopPractice(); A.toastError(`Practice stopped: ${A.errText(e)}`) }
      }
    }, 350)
    return () => { live = false; clearTimeout(t) }
  }, [practice, cursor])
}

function inField(e: KeyboardEvent) {
  const el = e.target as HTMLElement
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

function onKey(e: KeyboardEvent) {
  if (getState().palette) return
  const mod = e.metaKey || e.ctrlKey
  // Keyboard shortcuts that the native menu doesn't own (and fallbacks when there's no menu bar).
  if (mod && e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); setState({ palette: 'commands' }); return }
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); setState({ palette: 'games' }); return }
  if (inField(e)) return
  if (mod || e.altKey) return
  const g = focusGame()
  if (!g || activeTab()?.kind !== 'game') return
  const map: Record<string, Parameters<typeof A.nav>[0]> = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'start', End: 'end', ArrowUp: 'up', ArrowDown: 'down' }
  if (map[e.key]) { e.preventDefault(); A.nav(map[e.key]); return }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); A.deleteFromCursor(); return }
  if (e.key === 'f') { A.getFlip(); return }
  if (e.key === ' ') { e.preventDefault(); A.toggleEngine() }
}
