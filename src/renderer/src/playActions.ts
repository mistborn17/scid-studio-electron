import { studio } from './api'
import { getState, setState, PlayState } from './store'
import { errText, openModel, singleTab } from './actions'
import { GameModel, MoveNode } from './lib/game'
import { chess960Fen, randomChess960 } from './lib/chess960'
import { gameEnd, playLevel, thinkTime, timeControl, GameEnd } from './lib/play'

const patch = (p: Partial<PlayState>) => setState((s) => ({ play: { ...s.play, ...p } }))
const play = () => getState().play

let flagTimer: ReturnType<typeof setTimeout> | undefined
/** The engine gets ucinewgame before the first move of each game. */
let fresh = true

export function openPlay() { singleTab('play') }

export function setPlayOptions(p: Partial<Pick<PlayState, 'pick' | 'level' | 'tc' | 'engineId' | 'variant'>>) { patch(p) }

function engineConfig() {
  const s = getState()
  const engines = s.settings?.engines ?? []
  return engines.find((e) => e.id === s.play.engineId) ?? engines.find((e) => e.id === s.activeEngine) ?? engines[0]
}

const turnOf = (node: MoveNode) => (node.fen.split(' ')[1] === 'w' ? 'white' : 'black') as 'white' | 'black'
const fensTo = (model: GameModel, node: MoveNode) => [model.root.fen, ...model.path(node).map((n) => n.fen)]

/** Starts a new game against the engine with the chosen colour, level and clock. */
export function newPlayGame() {
  const p = play()
  const cfg = engineConfig()
  if (!cfg) { patch({ error: 'Add an engine first, such as the built-in Stockfish.' }); return }
  clearTimeout(flagTimer)
  const color = p.pick === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : p.pick
  const level = playLevel(p.level)
  const tc = timeControl(p.tc)
  const n960 = p.variant === 'chess960' ? randomChess960() : null
  const model = n960 == null ? new GameModel() : new GameModel(chess960Fen(n960))
  if (n960 != null) model.headers.set('Variant', 'Chess960')
  const me = 'You'
  const engine = `${cfg.name}, level ${level.level}`
  model.headers.set('Event', `Game against ${cfg.name}${n960 == null ? '' : `, Chess960 position ${n960}`}`)
  model.headers.set('Site', 'Scid Studio')
  model.headers.set('White', color === 'white' ? me : engine)
  model.headers.set('Black', color === 'white' ? engine : me)
  if (tc.base) model.headers.set('TimeControl', `${tc.base}+${tc.inc}`)
  fresh = true
  patch({
    model, node: model.root, color, error: '', engineId: cfg.id,
    clocks: tc.base ? { white: tc.base * 1000, black: tc.base * 1000 } : null,
    turnStarted: Date.now(), status: color === 'white' ? 'you' : 'thinking',
    message: color === 'white' ? 'Your move.' : `${cfg.name} is thinking…`
  })
  if (color === 'white') armFlag()
  else void engineMove()
}

/** The clock of the side that just moved, after its move: the time it used comes off and the increment goes on. */
function clocksAfterMove(side: 'white' | 'black') {
  const p = play()
  if (!p.clocks) return { clocks: null, flagged: false }
  const inc = timeControl(p.tc).inc * 1000
  const left = p.clocks[side] - (Date.now() - p.turnStarted)
  if (left <= 0) return { clocks: { ...p.clocks, [side]: 0 }, flagged: true }
  return { clocks: { ...p.clocks, [side]: left + inc }, flagged: false }
}

function finish(model: GameModel, end: GameEnd, extra: Partial<PlayState> = {}) {
  clearTimeout(flagTimer)
  model.headers.set('Result', end.result)
  const p = play()
  const mine = end.result === '1/2-1/2' ? null : (end.result === '1-0') === (p.color === 'white')
  const tail = mine == null ? '' : mine ? ' Well played.' : ''
  patch({ ...extra, status: 'over', message: end.reason + tail })
}

/** When it is your move and there is a clock, you lose when it runs out. */
function armFlag() {
  clearTimeout(flagTimer)
  const p = play()
  if (!p.clocks || p.status !== 'you' || !p.model) return
  const model = p.model
  const left = p.clocks[p.color] - (Date.now() - p.turnStarted)
  flagTimer = setTimeout(() => {
    const q = play()
    if (q.model !== model || q.status !== 'you') return
    finish(model, { result: q.color === 'white' ? '0-1' : '1-0', reason: 'Your time ran out.' }, { clocks: { ...q.clocks!, [q.color]: 0 } })
  }, Math.max(0, left))
}

/** Your move on the board. */
export function playerMove(orig: string, dest: string, promotion?: string) {
  const p = play()
  if (p.status !== 'you' || !p.model || !p.node) return
  const node = p.model.playUci(p.node, orig + dest + (promotion ?? ''))
  if (!node) { patch({ rev: p.rev + 1 }); return }
  const { clocks, flagged } = clocksAfterMove(p.color)
  if (flagged) return finish(p.model, { result: p.color === 'white' ? '0-1' : '1-0', reason: 'Your time ran out.' }, { node: p.node, clocks, rev: p.rev + 1 })
  const end = gameEnd(fensTo(p.model, node))
  if (end) return finish(p.model, end, { node, clocks })
  const cfg = engineConfig()
  patch({ node, clocks, turnStarted: Date.now(), status: 'thinking', message: `${cfg?.name ?? 'The engine'} is thinking…` })
  void engineMove()
}

/** Asks the engine for its move in the current position and plays it. */
export async function engineMove() {
  const p = play()
  const cfg = engineConfig()
  if (!p.model || !p.node || !cfg) return
  const model = p.model, from = p.node
  const level = playLevel(p.level)
  const side = turnOf(from)
  const ms = thinkTime(level, p.clocks ? p.clocks[side] - (Date.now() - p.turnStarted) : undefined)
  patch({ status: 'thinking', error: '', message: `${cfg.name} is thinking…` })
  try {
    const best = await studio.play.move(cfg, from.fen, ms, level.strength, fresh)
    fresh = false
    const q = play()
    if (q.model !== model || q.node !== from || q.status !== 'thinking') return
    const node = best ? model.playUci(from, best) : null
    if (!node) throw new Error(`${cfg.name} gave a move that isn't legal here (${best || 'none'}).`)
    const { clocks, flagged } = clocksAfterMove(side)
    if (flagged) return finish(model, { result: side === 'white' ? '0-1' : '1-0', reason: `${cfg.name} ran out of time. You win.` }, { clocks })
    const end = gameEnd(fensTo(model, node))
    if (end) return finish(model, end, { node, clocks })
    patch({ node, clocks, turnStarted: Date.now(), status: 'you', message: 'Your move.' })
    armFlag()
  } catch (e) {
    const q = play()
    if (q.model !== model || q.node !== from) return
    patch({ status: 'thinking', error: errText(e), message: `${cfg.name} could not move.` })
  }
}

/** Takes back your last move and the engine's reply. */
export function takeBack() {
  const p = play()
  if (!p.model || !p.node || (p.status !== 'you' && p.status !== 'over')) return
  let n: MoveNode | null = p.node
  // Step back to the last position where it was your move, before your last move.
  do { n = n.parent } while (n && turnOf(n) !== p.color)
  if (!n || (n === p.model.root && p.color === 'black')) return
  n.children = []
  p.model.headers.set('Result', '*')
  patch({ node: n, status: 'you', message: 'Took back. Your move.', turnStarted: Date.now(), rev: p.rev + 1 })
  armFlag()
}

export function canTakeBack(p: PlayState): boolean {
  if (!p.model || !p.node || (p.status !== 'you' && p.status !== 'over')) return false
  let n: MoveNode | null = p.node
  do { n = n.parent } while (n && turnOf(n) !== p.color)
  return !!n && !(n === p.model.root && p.color === 'black')
}

export function resignPlay() {
  const p = play()
  if (!p.model || (p.status !== 'you' && p.status !== 'thinking')) return
  const { clocks } = p.status === 'you' ? clocksAfterMove(p.color) : { clocks: p.clocks }
  finish(p.model, { result: p.color === 'white' ? '0-1' : '1-0', reason: 'You resigned.' }, { clocks })
}

/** Opens the game in a game tab, to analyse it or save it. */
export function openPlayedGame() {
  const p = play()
  if (!p.model) return
  const copy = GameModel.fromPgn(p.model.toPgn())
  const path = copy.path(lastOf(copy.root))
  openModel(copy, path[path.length - 1] ?? copy.root)
}
const lastOf = (n: MoveNode): MoveNode => (n.children.length ? lastOf(n.children[0]) : n)

/** Closing the tab during a game counts as resigning it. */
export function leavePlay() {
  const p = play()
  if (p.status === 'you' || p.status === 'thinking') resignPlay()
  clearTimeout(flagTimer)
  studio.play.stop()
}
