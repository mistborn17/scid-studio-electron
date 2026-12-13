import { studio } from './api'
import { getState, setState, GuessState, focusGame } from './store'
import { errText, openModel, singleTab } from './actions'
import { GameModel, MoveNode } from './lib/game'
import { sanOf, sameMove, cpOf, pointsFor, moveLabel, fenAfter, winnerSide, summarize, FULL, Side } from './lib/guess'

const patch = (p: Partial<GuessState>) => setState((s) => ({ guess: { ...s.guess, ...p } }))
const g = () => getState().guess
/** Engine time for each of the two positions compared after a miss. */
export const CHECK_MS = 300
let run = 0

export function openGuess() { singleTab('guess') }
export function setGuessOptions(p: Partial<Pick<GuessState, 'source' | 'slot' | 'minElo' | 'pick'>>) { patch(p) }

const turnOf = (n: MoveNode): Side => (n.fen.split(' ')[1] === 'w' ? 'white' : 'black')

function engineConfig() {
  const s = getState()
  return s.settings?.engines.find((e) => e.id === s.activeEngine) ?? s.settings?.engines[0]
}

/** The database to draw games from: the chosen one, else the biggest one open. */
export function guessSlot(): number | undefined {
  const s = getState()
  const chosen = s.guess.slot != null ? s.bases.find((b) => b.slot === s.guess.slot && b.numGames > 0) : undefined
  if (chosen) return chosen.slot
  return [...s.bases].filter((b) => b.numGames > 0).sort((a, b) => b.numGames - a.numGames)[0]?.slot
}

/** A random game with strong players and enough moves to be worth guessing. */
async function randomGame(slot: number, minElo: number): Promise<GameModel> {
  const tries = [`elo:${minElo} moves:30-`, 'moves:30-', '']
  for (const filter of tries) {
    const count = await studio.scid.filterText(slot, filter)
    if (!count) continue
    const i = 1 + Math.floor(Math.random() * count)
    const r = await studio.scid.list(slot, filter, i, 1)
    const n = Number(r.text.split('\t')[0])
    const game = await studio.scid.game(slot, n)
    const model = GameModel.fromPgn(game.pgn)
    if (model.root.children.length) return model
  }
  throw new Error('This database has no games with moves.')
}

/** Plays the other side's moves until it is your turn. */
function toYourTurn(node: MoveNode, side: Side): MoveNode {
  let n = node
  while (n.children[0] && turnOf(n) !== side) n = n.children[0]
  return n
}

/** Puts the board at your next move, or ends the game when there is none. */
function settle(model: GameModel, from: MoveNode, extra: Partial<GuessState> = {}) {
  const node = toYourTurn(from, g().side)
  if (!node.children[0]) {
    const sum = summarize(g().results)
    const res = model.headers.get('Result')
    patch({ ...extra, node, status: 'done', message: [extra.message, `Game over${res && res !== '*' ? `, ${res.replace('1/2-1/2', '½-½')}` : ''}. ${sum.verdict}`].filter(Boolean).join(' '), rev: g().rev + 1 })
    return
  }
  patch({ message: '', tone: '', ...extra, node, status: 'guess', missed: null, rev: g().rev + 1 })
}

/** Loads a game and starts guessing from its first move. */
export async function startGuess() {
  const p = g()
  const id = ++run
  patch({ status: 'loading', error: '', message: '', tone: '', results: [], missed: null })
  try {
    let model: GameModel
    if (p.source === 'open') {
      const t = focusGame()
      if (!t || !t.model.root.children.length) throw new Error('Open a game with moves first.')
      model = GameModel.fromPgn(t.model.toPgn())
    } else {
      const slot = guessSlot()
      if (slot == null) throw new Error('Open a database of games first, such as the bundled master games.')
      model = await randomGame(slot, p.minElo)
    }
    if (id !== run) return
    const side = p.pick === 'winner' ? winnerSide(model.headers.get('Result')) : p.pick
    patch({ model, side })
    settle(model, model.root, { message: `You are ${side === 'white' ? 'White' : 'Black'}. Find the master's move.` })
  } catch (e) {
    if (id === run) patch({ status: 'idle', error: errText(e) })
  }
}

/** Your guess at the next move. */
export async function guessMove(orig: string, dest: string, promotion?: string) {
  const p = g()
  if (p.status !== 'guess' || !p.model || !p.node?.children[0]) return
  const node = p.node, master = node.children[0], model = p.model
  const uci = orig + dest + (promotion ?? '')
  const san = sanOf(node.fen, uci)
  if (!san) { patch({ rev: p.rev + 1 }); return }
  const label = moveLabel(master.ply)
  if (sameMove(san, master.san)) {
    const results = [...p.results, { ply: master.ply, label, master: master.san, guess: san, match: true, points: FULL, loss: 0 }]
    patch({ results })
    settle(model, master, { message: `Yes: ${label} ${master.san} is the master's move.`, tone: 'good' })
    return
  }
  const cfg = engineConfig()
  const id = ++run
  let loss: number | null = null
  if (cfg) {
    patch({ status: 'checking', message: `Checking ${san} against the master's move…`, tone: '' })
    try {
      const [yours, theirs] = [await studio.review.evaluate(cfg, fenAfter(node.fen, uci), CHECK_MS), await studio.review.evaluate(cfg, master.fen, CHECK_MS)]
      // Both scores are for the other side, who moves next; turn them around.
      loss = Math.max(0, -cpOf(theirs) - -cpOf(yours))
    } catch { loss = null }
    if (id !== run || g().model !== model) return
  }
  const points = pointsFor(loss)
  const results = [...g().results, { ply: master.ply, label, master: master.san, guess: san, match: false, points, loss }]
  const how = loss == null ? (cfg ? ' The engine could not check your move.' : '')
    : loss <= 30 ? ` Your ${san} is just as good.`
    : loss <= 100 ? ` Your ${san} is a little weaker, by ${(loss / 100).toFixed(1)} pawns.`
    : ` Your ${san} gives away ${loss >= 5000 ? 'the game' : `${(loss / 100).toFixed(1)} pawns`}.`
  patch({ results, node: master, missed: uci, status: 'reveal', tone: points >= 2 ? 'good' : points ? '' : 'bad', message: `The master played ${label} ${master.san}.${how}`, rev: g().rev + 1 })
}

/** Shows the master's move without guessing. It scores nothing. */
export function showMove() {
  const p = g()
  if (p.status !== 'guess' || !p.model || !p.node?.children[0]) return
  const master = p.node.children[0]
  const label = moveLabel(master.ply)
  patch({ results: [...p.results, { ply: master.ply, label, master: master.san, guess: '', match: false, points: 0, loss: null }], node: master, missed: null, status: 'reveal', tone: '', message: `The master played ${label} ${master.san}.`, rev: p.rev + 1 })
}

/** Goes on after the master's move was shown. */
export function nextGuess() {
  const p = g()
  if (p.status !== 'reveal' || !p.model || !p.node) return
  settle(p.model, p.node)
}

/** Opens the game in the editor, to look at it with the engine. */
export function openGuessGame() {
  const p = g()
  if (p.model) openModel(GameModel.fromPgn(p.model.toPgn()))
}

export function stopGuess() { run++; patch({ status: 'idle', model: null, node: null, results: [], message: '', missed: null }) }
