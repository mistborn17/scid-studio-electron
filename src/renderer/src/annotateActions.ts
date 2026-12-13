import { studio, AnnotateSettings, EngineConfig } from './api'
import * as H from './history'
import { getState, setState, updateTab, toast, focusGame, AnnotateState, AnnotateResult, GameTab } from './store'
import { errText, singleTab, playerGames, refreshBases, bumpLists, openGame, openPgnAt, openModel, batchEngine, batchWorkers } from './actions'
import { runPool, backwards } from './lib/batch'
import { GameModel } from './lib/game'
import { mainline, playerColor, terminalScore } from './lib/review'
import { annotateModel, cleanGame, bookExit, AnnotateSide, AnnotateSummary, PositionEval } from './lib/annotate'

export const DEFAULT_ANNOTATE: AnnotateSettings = { depth: 15, side: 'auto', clean: true, skipBook: true }
export const DEPTHS = [10, 12, 15, 18, 20, 24]

const patch = (p: Partial<AnnotateState>) => setState((s) => ({ annotate: { ...s.annotate, ...p } }))
let run = 0

export function annotateSettings(): AnnotateSettings {
  return { ...DEFAULT_ANNOTATE, ...(getState().settings?.annotate ?? {}) }
}

export async function setAnnotateSettings(p: Partial<AnnotateSettings>) {
  const annotate = { ...annotateSettings(), ...p }
  // Show the change at once, so quick changes in a row each build on the last.
  setState((s) => (s.settings ? { settings: { ...s.settings, annotate } } : {}))
  const settings = await studio.settings.set({ annotate })
  setState({ settings })
}

export function setAnnotateForm(p: Partial<Pick<AnnotateState, 'source' | 'player' | 'count' | 'target'>>) { patch(p) }

export function openAnnotate() {
  const s = getState()
  if (!s.annotate.player && s.settings?.lichessSync?.username) patch({ player: s.settings.lichessSync.username })
  if (!focusGame() && s.annotate.source === 'game') patch({ source: 'lichess' })
  singleTab('annotate')
}


/** Which side to annotate: "auto" picks your side when your Lichess name is in the game, else both. */
export function sideFor(model: GameModel, side: AnnotateSettings['side']): AnnotateSide {
  if (side !== 'auto') return side
  const me = getState().settings?.lichessSync?.username ?? ''
  return playerColor(model, me) ?? 'both'
}

/** The database annotated games go into: the one chosen, else the first you can write to. */
export function annotateTarget(): number | undefined {
  const s = getState()
  const writable = s.bases.filter((b) => !b.readOnly)
  const chosen = writable.find((b) => b.slot === s.annotate.target)
  return (chosen ?? writable.find((b) => !b.clipbase) ?? writable[0])?.slot
}

class Stopped extends Error {}

/**
 * Annotates one game with the engine: optionally clears old notes, finds where the opening
 * book ends, searches every main-line position to the chosen depth and writes the result.
 */
export async function annotateOne(model: GameModel, cfg: EngineConfig, st: AnnotateSettings, onPly: (ply: number, plies: number) => void, alive: () => boolean, worker = 0, workers = 1): Promise<AnnotateSummary> {
  const variant = model.headers.get('Variant')
  if (variant && !/^(standard|chess)$/i.test(variant)) throw new Error(`${variant} games can't be annotated, only standard chess.`)
  if (st.clean) cleanGame(model)
  const nodes = mainline(model)
  if (nodes.length < 2) throw new Error('This game has no moves to annotate.')
  let book: ReturnType<typeof bookExit> = { ply: -1, opening: null }
  if (model.isStandardStart) {
    try { book = bookExit(nodes, await studio.scid.eco(nodes.map((n) => n.fen))) } catch { /* no ECO book: annotate every move */ }
  }
  const evals: PositionEval[] = new Array(nodes.length)
  let searched = 0
  for (const i of backwards(nodes.length)) {
    if (!alive()) throw new Stopped()
    onPly(searched++, nodes.length)
    const end = terminalScore(nodes[i].fen)
    evals[i] = end ? { ...end, terminal: true } : await studio.review.evaluate(cfg, nodes[i].fen, 0, st.depth, worker, workers)
  }
  if (!alive()) throw new Stopped()
  return annotateModel(model, evals, {
    side: sideFor(model, st.side),
    engine: `${cfg.name}, depth ${st.depth}`,
    bookPly: st.skipBook && book.opening ? book.ply : undefined,
    opening: book.opening
  })
}

/** One line on what the annotation found, for a toast. */
export function summaryText(s: AnnotateSummary): string {
  const part = (name: string, x: AnnotateSummary['white']) => x ? `${name} ${Math.round(x.acpl)} ACPL, ${x.blunder}?? ${x.mistake}? ${x.inaccuracy}?!` : ''
  return [part('White', s.white), part('Black', s.black)].filter(Boolean).join(' · ')
}

/** Annotates the open game in place. Nothing is saved until you press Save. */
export async function annotateGame(tabId?: string) {
  const s = getState()
  const t = (tabId ? s.tabs.find((x) => x.id === tabId) : focusGame()) as GameTab | undefined
  if (!t || t.kind !== 'game') { toast('Open a game to annotate.', 'error'); return }
  if (s.annotate.running) { toast('An annotation is already running.', 'error'); return }
  const cfg = batchEngine()
  if (!cfg) { toast('Add an engine first, such as the built-in Stockfish.', 'error'); return }
  const me = ++run
  const startRev = t.rev
  const model = GameModel.fromPgn(t.model.toPgn())
  patch({ running: true, tabId: t.id, progress: { game: 1, games: 1, ply: 0, plies: 0 }, error: '' })
  try {
    const summary = await annotateOne(model, cfg, annotateSettings(),
      (ply, plies) => patch({ progress: { game: 1, games: 1, ply, plies } }), () => me === run)
    const now = getState().tabs.find((x) => x.id === t.id) as GameTab | undefined
    if (now && now.rev === startRev) {
      const ply = now.cursor.ply
      const cursor = mainline(model).find((n) => n.ply === ply) ?? model.root
      H.record(now.id, model, cursor)
      updateTab(now.id, { model, cursor, dirty: true, preview: false, rev: now.rev + 1 })
    } else {
      // The game changed or closed while the engine worked, so the annotated copy opens on its own.
      openModel(model)
    }
    toast(`Annotated. ${summaryText(summary)}`)
  } catch (e) {
    if (!(e instanceof Stopped) && me === run) { patch({ error: errText(e) }); toast(`Annotation failed: ${errText(e)}`, 'error') }
  } finally {
    if (me === run) patch({ running: false, tabId: null, progress: null })
  }
}

/** Annotates a batch of games, from Lichess or a database, and saves them into a database. */
export async function annotateGames() {
  const s = getState()
  const a = s.annotate
  if (a.running) return
  if (a.source === 'game') { await annotateGame(); return }
  const cfg = batchEngine()
  if (!cfg) { patch({ error: 'Add an engine first, such as the built-in Stockfish.' }); return }
  if (a.source === 'lichess' && !a.player.trim()) { patch({ error: 'Type the Lichess player whose games to annotate.' }); return }
  const target = annotateTarget()
  if (target == null) { patch({ error: 'Open or create a database to save the annotated games into.' }); return }
  const me = ++run
  const st = annotateSettings()
  patch({ running: true, tabId: null, progress: null, results: [], error: '' })
  try {
    const pgns = await playerGames(a.source === 'lichess'
      ? { source: 'lichess', player: a.player.trim(), count: a.count }
      : { source: 'base', slot: a.source, player: a.player.trim(), count: a.count })
    if (me !== run) return
    if (!pgns.length) throw new Error(a.source === 'lichess' ? `Lichess has no games for ${a.player.trim()}.` : 'No games matched in that database.')
    // Games are analysed side by side and saved in their own order, each as soon as it and
    // the games before it are ready.
    const results: AnnotateResult[] = []
    const workers = Math.min(await batchWorkers(), pgns.length)
    let finished = 0
    const ready = pgns.map(() => {
      let resolve!: (r: AnnotateResult | null) => void
      return { p: new Promise<AnnotateResult | null>((r) => { resolve = r }), resolve: (r: AnnotateResult | null) => resolve(r) }
    })
    let saving: Promise<void> = Promise.resolve()
    for (const slot of ready) {
      saving = saving.then(async () => {
        const result = await slot.p
        if (!result || me !== run) return
        if (!result.error) Object.assign(result, { slot: target, number: (await studio.scid.save(target, 0, result.pgn)).number })
        results.push(result)
        patch({ results: [...results] })
      })
    }
    try {
      await runPool(pgns.length, workers, async (i, worker) => {
        const model = GameModel.fromPgn(pgns[i])
        const title = `${model.title()}${model.headers.get('Date') && model.headers.get('Date') !== '????.??.??' ? ', ' + model.headers.get('Date') : ''}`
        try {
          const summary = await annotateOne(model, cfg, st, (ply, plies) => patch({ progress: { game: Math.min(pgns.length, finished + 1), games: pgns.length, ply, plies } }), () => me === run, worker, workers)
          ready[i].resolve({ title, pgn: model.toPgn(), summary })
        } catch (e) {
          if (e instanceof Stopped) throw e
          ready[i].resolve({ title, pgn: pgns[i], summary: null, error: errText(e) })
        }
        finished++
      })
    } catch (e) {
      if (!(e instanceof Stopped)) throw e
    } finally {
      for (const r of ready) r.resolve(null) // a game that never finished is not saved
    }
    await saving
    if (me !== run) return
    await refreshBases()
    bumpLists(target)
    const ok = results.filter((r) => !r.error).length
    const base = getState().bases.find((b) => b.slot === target)?.name ?? 'the database'
    toast(`Annotated ${ok} game${ok === 1 ? '' : 's'} into ${base}`)
  } catch (e) {
    if (me === run) patch({ error: errText(e) })
  } finally {
    if (me === run) patch({ running: false, progress: null })
  }
}

export function stopAnnotate() {
  run++
  patch({ running: false, tabId: null, progress: null })
  studio.review.stop()
}

/** Opens an annotated game: from the database it was saved in, or from its PGN. */
export function openAnnotated(r: AnnotateResult) {
  if (r.slot != null && r.number) openGame(r.slot, r.number)
  else openPgnAt(r.pgn)
}
