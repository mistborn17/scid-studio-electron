import { studio } from './api'
import { getState, setState, toast, focusGame, RepState, RepCheck } from './store'
import { cardsFromGame, mergeCards, grade, dueCards, lastUci, whenText, checkGame, RETRY, RepCard, Color } from './lib/repertoire'
import { isCorrect, playOn } from './lib/puzzle'
import { GameModel } from './lib/game'
import { playerColor } from './lib/review'
import { errText, singleTab, playerGames, openModel } from './actions'

const NEXT_DELAY = 700
let timer: ReturnType<typeof setTimeout> | undefined

function setRep(patch: Partial<RepState>) { setState((s) => ({ rep: { ...s.rep, ...patch } })) }

export async function loadRep(): Promise<RepCard[]> {
  const r = getState().rep
  if (r.loaded) return r.cards
  let cards: RepCard[] = []
  try { cards = await studio.repertoire.load() } catch (e) { toast(`Couldn't read your repertoire: ${errText(e)}`, 'error') }
  setRep({ cards, loaded: true })
  return cards
}

async function save(cards: RepCard[]): Promise<boolean> {
  setRep({ cards })
  try { await studio.repertoire.save(cards); return true } catch (e) { toast(`Couldn't save your repertoire: ${errText(e)}`, 'error'); return false }
}

export async function openRep() {
  singleTab('repertoire')
  await loadRep()
  const st = getState().rep.status
  if (st === 'idle' || st === 'done') nextRepCard()
}

const colorName = (c: Color) => (c === 'white' ? 'White' : 'Black')

/**
 * Adds the game on the board to your repertoire, for the side at the bottom of the board.
 * `whole` takes every variation; otherwise only the moves up to the current one.
 */
export async function addGameToRep(whole: boolean) {
  const t = focusGame()
  if (!t) { toast('Open a game first, then add its moves to your repertoire.', 'error'); return }
  const color: Color = getState().flipped ? 'black' : 'white'
  const now = Date.now()
  const add = cardsFromGame(t.model, color, now, whole ? undefined : t.cursor)
  if (!add.length) { toast(`There are no ${colorName(color)} moves here to add. Flip the board to add the other side.`, 'error'); return }
  const cur = await loadRep()
  const r = mergeCards(cur, add)
  if (!r.added && !r.changed) { toast(`Your ${colorName(color)} repertoire already has these moves.`); return }
  if (!(await save(r.cards))) return
  const parts = [r.added ? `${r.added} new position${r.added === 1 ? '' : 's'}` : '', r.changed ? `${r.changed} changed move${r.changed === 1 ? '' : 's'}` : ''].filter(Boolean)
  toast(`Added ${parts.join(' and ')} to your ${colorName(color)} repertoire`)
  const st = getState().rep.status
  if (st === 'done' || st === 'idle') setRep({ status: 'idle' })
}

export function setRepSide(side: RepState['side']) {
  setRep({ side })
  nextRepCard()
}

/** Shows the most overdue card, or says when the next one is due. */
export function nextRepCard() {
  clearTimeout(timer)
  const r = getState().rep
  const now = Date.now()
  const side = r.side === 'both' ? undefined : r.side
  const due = dueCards(r.cards, now, side)
  const card = due[0]
  if (!card) {
    const pool = r.cards.filter((c) => !side || c.color === side)
    const soon = pool.length ? Math.min(...pool.map((c) => c.due)) : 0
    setRep({ card: null, status: 'done', shown: false, tries: 0, message: pool.length ? `Nothing to repeat now. The next position is due ${whenText(soon, now)}.` : 'Your repertoire is empty. Open a game, put your side at the bottom of the board and add its moves.' })
    return
  }
  setRep({ card, fen: card.fen, lastMove: lastUci(card.line), status: 'play', tries: 0, shown: false, message: card.reps === 0 && card.lapses === 0 ? `New position. Your move as ${colorName(card.color)}: ${card.san}.` : `Your move as ${colorName(card.color)}.` })
  if (card.reps === 0 && card.lapses === 0) setRep({ shown: true })
}

async function gradeCard(card: RepCard, ok: boolean) {
  const cards = getState().rep.cards.map((c) => (c.color === card.color && c.key === card.key ? grade(c, ok, Date.now()) : c))
  await save(cards)
}

export async function repMove(orig: string, dest: string, promo?: string) {
  const r = getState().rep
  const card = r.card
  if (!card || (r.status !== 'play' && r.status !== 'wrong')) return
  const uci = orig + dest + (promo ?? '')
  const isNew = card.reps === 0 && card.lapses === 0
  if (isCorrect(card.fen, card.move, uci)) {
    const fresh = r.tries === 0
    setRep({ status: 'right', fen: playOn(card.fen, card.move) ?? card.fen, lastMove: card.move, shown: false, message: fresh ? `Right, ${card.san}.` : `${card.san}. You'll see this one again soon.`, session: { right: r.session.right + (fresh ? 1 : 0), wrong: r.session.wrong } })
    if (fresh) await gradeCard(card, true)
    // A new card you slipped on comes back in a few minutes, without counting as a miss.
    else if (isNew) await save(getState().rep.cards.map((c) => (c.color === card.color && c.key === card.key ? { ...c, due: Date.now() + RETRY } : c)))
    timer = setTimeout(nextRepCard, NEXT_DELAY)
    return
  }
  // A new card was shown with its move, so a slip there is not a lapse.
  if (r.tries === 0 && !isNew) {
    setRep({ session: { right: r.session.right, wrong: r.session.wrong + 1 } })
    await gradeCard(card, false)
  }
  setRep({ status: 'wrong', tries: r.tries + 1, shown: true, message: `Not in your repertoire. You play ${card.san} here.` })
}

/** Shows the move and counts the card as missed. */
export async function showRepMove() {
  const r = getState().rep
  if (!r.card || r.status !== 'play' || r.shown) return
  setRep({ shown: true, tries: r.tries + 1, status: 'wrong', message: `You play ${r.card.san} here.`, session: { right: r.session.right, wrong: r.session.wrong + 1 } })
  await gradeCard(r.card, false)
}

export async function removeRepCard(card: RepCard) {
  const cards = getState().rep.cards.filter((c) => !(c.color === card.color && c.key === card.key))
  await save(cards)
  if (getState().rep.card?.key === card.key) nextRepCard()
}

export async function clearRep(color: Color) {
  if (!window.confirm(`Delete your whole ${colorName(color)} repertoire?`)) return
  await save(getState().rep.cards.filter((c) => c.color !== color))
  nextRepCard()
}

/** Opens the line that leads to a card on a new board. */
export function openRepLine(card: RepCard) {
  const m = new GameModel()
  let n = m.root
  for (const s of card.line) n = m.playSan(n, s) ?? n
  n = m.playUci(n, card.move) ?? n
  setState({ flipped: card.color === 'black' })
  openModel(m, n)
}

/** Checks your recent games against the repertoire. */
export async function checkRepGames(o: { source: 'lichess' | 'base'; player: string; count: number; slot?: number }) {
  if (!o.player.trim()) { setRep({ checkError: 'Type your name in the games.' }); return }
  setRep({ checking: true, checkError: '', checks: null, checked: 0 })
  try {
    const cards = await loadRep()
    const pgns = await playerGames(o)
    const out: RepCheck[] = []
    let checked = 0
    for (const pgn of pgns) {
      const model = GameModel.fromPgn(pgn)
      const color = playerColor(model, o.player)
      if (!color) continue
      checked++
      const dev = checkGame(cards, model, color)
      const h = (k: string) => model.headers.get(k) ?? '?'
      if (dev) out.push({ title: `${h('White')} – ${h('Black')}`, pgn, color, dev })
    }
    if (!checked) throw new Error(`None of these games had ${o.player} as White or Black.`)
    setRep({ checks: out, checked })
  } catch (e) {
    setRep({ checkError: errText(e) })
  } finally {
    setRep({ checking: false })
  }
}
