import { studio } from './api'
import { getState, setState, toast, PuzzleState, PuzzleSource } from './store'
import { fromStored, fromOnline, isCorrect, playOn, rate, ratingWindow, NEW_STATS, PuzzleRun } from './lib/puzzle'
import { errText, newGame, playUciLine, singleTab } from './actions'
import { positionFromFen } from './lib/game'

/** How long the opponent's reply waits after a right move, in milliseconds. */
export const REPLY_DELAY = 450

const patch = (p: Partial<PuzzleState>) => setState((s) => ({ puzzle: { ...s.puzzle, ...p } }))
const puzzle = () => getState().puzzle
const stats = () => getState().settings?.puzzleStats ?? NEW_STATS

let seq = 0
let timer: ReturnType<typeof setTimeout> | undefined

export async function refreshPuzzleStatus() {
  try {
    const st = await studio.puzzles.status()
    const p = puzzle()
    // Start on the best source we have, unless the user already chose one.
    const source: PuzzleSource = p.run || p.status !== 'idle' ? p.source : st.pack ? 'lichess' : p.source
    patch({ pack: st.pack, mine: st.mine, source })
  } catch { /* the counts are only shown, nothing depends on them */ }
}

/** Opens the puzzle tab and loads a puzzle, optionally from a given source. */
export async function openPuzzles(source?: PuzzleSource) {
  singleTab('puzzle')
  await refreshPuzzleStatus()
  if (source && source !== puzzle().source) { patch({ source }); return nextPuzzle() }
  if (!puzzle().run) return nextPuzzle()
}

export function setPuzzleOptions(p: Partial<Pick<PuzzleState, 'source' | 'theme' | 'level'>>) {
  patch(p)
  return nextPuzzle()
}

function start(run: PuzzleRun, id: number) {
  if (id !== seq) return
  const solver = run.color === 'white' ? 'White' : 'Black'
  patch({ run, step: 0, fen: run.startFen, lastMove: run.lastMove, status: 'play', failed: false, recorded: false, hint: 0, tries: 0, message: `Your turn. Find the best move for ${solver}.` })
}

/** Loads the next puzzle from the chosen source. */
export async function nextPuzzle() {
  clearTimeout(timer)
  const id = ++seq
  const p = puzzle()
  patch({ status: 'loading', message: 'Finding a puzzle…', hint: 0 })
  try {
    if (p.source === 'online') {
      const run = fromOnline(await studio.puzzles.online(p.theme || 'mix', p.level))
      if (!run) throw new Error('Lichess sent a puzzle this app could not read. Try another.')
      return start(run, id)
    }
    const win = ratingWindow(stats().rating, p.level)
    const stored = await studio.puzzles.pick({ source: p.source, theme: p.source === 'mine' ? undefined : p.theme || undefined, ...win, exclude: stats().recent })
    if (id !== seq) return
    if (!stored) {
      patch({
        run: null, status: 'empty',
        message: p.source === 'mine'
          ? 'No saved mistakes yet. Review some of your games and the positions where you went wrong are saved here.'
          : 'The Lichess puzzle set isn’t downloaded yet. Download it below, or switch to puzzles from Lichess online.'
      })
      return
    }
    const run = fromStored(stored)
    if (!run) throw new Error('That puzzle could not be read. Try another.')
    start(run, id)
  } catch (e) {
    if (id === seq) patch({ run: null, status: 'empty', message: errText(e) })
  }
}

async function record(solved: boolean) {
  const p = puzzle()
  if (!p.run || p.recorded) return
  patch({ recorded: true })
  const before = stats()
  const after = rate(before, p.run.rating, solved, p.run.id)
  setState({ settings: await studio.settings.set({ puzzleStats: after }) })
}

/** A move made on the puzzle board. */
export function puzzleMove(orig: string, dest: string, promotion?: string) {
  const p = puzzle()
  if (!p.run || (p.status !== 'play' && p.status !== 'wrong')) return
  const uci = orig + dest + (promotion ?? '')
  const expected = p.run.solution[p.step]
  if (!isCorrect(p.fen, expected, uci)) {
    patch({ status: 'wrong', failed: true, tries: p.tries + 1, message: 'Not that one. Try again, or ask for a hint.' })
    void record(false)
    return
  }
  const fen = playOn(p.fen, uci) ?? p.fen
  const step = p.step + 1
  // The last move, or another move that mates, ends the puzzle.
  if (step >= p.run.solution.length || positionFromFen(fen).isCheckmate()) return finish(fen, uci, p.run.solution.length)
  patch({ fen, lastMove: uci, step, status: 'good', hint: 0, message: 'Good move. Keep going.' })
  const id = seq
  const reply = p.run.solution[step]
  timer = setTimeout(() => {
    if (id !== seq) return
    const q = puzzle()
    const f2 = playOn(q.fen, reply) ?? q.fen
    const s2 = q.step + 1
    if (s2 >= (q.run?.solution.length ?? 0)) return finish(f2, reply, s2)
    patch({ fen: f2, lastMove: reply, step: s2, status: 'play', message: 'Your move again.' })
  }, REPLY_DELAY)
}

function finish(fen: string, lastMove: string, step: number) {
  const failed = puzzle().failed
  patch({ fen, lastMove, step, status: 'solved', hint: 0, message: failed ? 'Solved, though it took more than one try.' : 'Solved! Well done.' })
  void record(!failed)
}

/** First press shows which piece to move; the second shows the move. */
export function puzzleHint() {
  const p = puzzle()
  if (!p.run || (p.status !== 'play' && p.status !== 'wrong')) return
  if (p.hint === 0) void record(false)
  patch({ hint: p.hint === 0 ? 1 : 2, failed: true })
}

/** Plays out the rest of the solution, one move at a time. */
export function showSolution() {
  const p = puzzle()
  if (!p.run || p.status === 'solved' || p.status === 'shown' || p.status === 'loading') return
  clearTimeout(timer)
  void record(false)
  const id = seq
  patch({ status: 'shown', failed: true, hint: 0, message: 'Here is the solution.' })
  const run = p.run
  let step = p.step
  let fen = p.fen
  const tick = () => {
    if (id !== seq || step >= run.solution.length) return
    const m = run.solution[step]
    fen = playOn(fen, m) ?? fen
    step++
    patch({ fen, lastMove: m, step })
    timer = setTimeout(tick, REPLY_DELAY)
  }
  tick()
}

/** Opens the puzzle in a game tab, with the solution as moves, to analyse it. */
export function puzzleAsGame() {
  const run = puzzle().run
  if (!run) return
  newGame(run.startFen)
  playUciLine(run.solution)
}

export async function removeMyPuzzle() {
  const run = puzzle().run
  if (!run || run.source !== 'mine') return
  const left = await studio.puzzles.removeMine(run.id)
  patch({ mine: left })
  toast('Removed from my puzzles')
  return nextPuzzle()
}

export async function downloadPuzzleSet() {
  if (puzzle().downloading != null) return
  patch({ downloading: 0 })
  try {
    const n = await studio.puzzles.download()
    patch({ pack: n, source: 'lichess', downloading: null })
    toast(`Saved ${n.toLocaleString()} Lichess puzzles`)
    await nextPuzzle()
  } catch (e) {
    patch({ downloading: null })
    const msg = errText(e)
    if (msg !== 'CANCELLED') toast(msg, 'error')
  }
}

export function cancelPuzzleDownload() { void studio.puzzles.cancel() }

export function onPuzzleProgress(kept: number) {
  if (puzzle().downloading != null) patch({ downloading: kept })
}
