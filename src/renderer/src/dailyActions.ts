import { studio } from './api'
import { getState, setState, toast, DailyState } from './store'
import { errText, singleTab, openLesson } from './actions'
import { isCorrect, playOn } from './lib/puzzle'
import { gameEnd } from './lib/play'
import { whenText } from './lib/repertoire'
import { OPENINGS, ENDGAMES } from './lib/learn'
import {
  DailyData, Drill, readDaily, today, drill, gradeDrill, newCard, turnOf, dayKey, sanOf, makePlan
} from './lib/daily'

/** How long the other side waits before its move in a line, so you can follow it. */
export const REPLY_DELAY = 450
/** How long the engine thinks in an endgame. It defends well even at this speed. */
const ENGINE_MS = 250

const patch = (p: Partial<DailyState>) => setState((s) => ({ daily: { ...s.daily, ...p } }))
const D = () => getState().daily

let timer: ReturnType<typeof setTimeout> | undefined
/** Bumped whenever a drill starts or stops, so a late engine reply or timer does nothing. */
let run = 0
let fresh = true

async function save(data: DailyData) {
  patch({ data })
  try { await studio.daily.save(data) } catch (e) { toast(`Couldn't save your training: ${errText(e)}`, 'error') }
}

/** Reads your training, planning today if it hasn't been yet. */
export async function loadDaily(): Promise<DailyData> {
  let data = D().data
  if (!data) {
    let raw: unknown = null
    try { raw = await studio.daily.load() } catch (e) { toast(`Couldn't read your training: ${errText(e)}`, 'error') }
    data = readDaily(raw)
  }
  const t = today(data, Date.now())
  if (t.data !== data || !D().data) await save(t.data)
  return t.data
}

export async function openDaily() {
  singleTab('daily')
  await loadDaily()
}

/** Today's log; plans the day if midnight has passed since the tab opened. */
function log(data = D().data!) { return today(data, Date.now()) }

/** The next drill in today's plan that you haven't done yet. */
export function nextInPlan(): string | null {
  const data = D().data
  if (!data) return null
  const { log: l } = log(data)
  return l.plan.find((id) => !l.done.includes(id)) ?? null
}

/** Starts the next drill of the day, or says the day is done. */
export async function startNext() {
  const data = await loadDaily()
  const id = nextInPlan()
  if (!id) {
    stop()
    const { log: l } = log(data)
    patch({ mode: 'idle', drillId: null, fen: '', result: null, message: l.plan.length ? 'That was today\'s plan. Come back tomorrow for the next one.' : 'Nothing is planned today. Pick openings to learn, or train more below.' })
    return
  }
  startDrill(id)
}

function stop() { run++; clearTimeout(timer); void studio.play.stop().catch(() => undefined) }

/** Starts one drill. A new line is shown with arrows first; anything else is from memory. */
export function startDrill(id: string) {
  const d = drill(id)
  const data = D().data
  if (!d || !data) return
  stop()
  const known = data.cards.some((c) => c.id === id)
  const base: Partial<DailyState> = { drillId: id, fen: d.start, lastMove: undefined, ply: 0, fens: [d.start], myMoves: 0, mistakes: 0, result: null, note: '', error: '', choosing: false, rev: D().rev + 1 }
  if (d.kind === 'mate') {
    fresh = true
    patch({ ...base, mode: 'mate', hint: null, status: 'you', message: `Mate in ${d.limit} moves or fewer. The computer defends as well as it can.`, note: d.intro })
    if (turnOf(d.start) !== d.color) void engineReply()
    return
  }
  const mode: DailyState['mode'] = known ? 'review' : 'learn'
  patch({ ...base, mode, hint: null, status: 'you', note: d.notes[0] ?? '', message: mode === 'learn' ? `New: ${d.title} as ${cap(d.color)}. Play the moves the arrows show.` : `${d.title} as ${cap(d.color)}. Play it from memory.` })
  continueLine()
}

const cap = (c: string) => c[0].toUpperCase() + c.slice(1)

/** After a move in a line: the other side's reply, the end of the line, or your turn. */
function continueLine() {
  const s = D(); const d = drill(s.drillId ?? '')
  if (!d || d.kind !== 'line') return
  if (s.ply >= d.moves.length) { lineDone(); return }
  if (turnOf(s.fen) !== d.color) {
    patch({ status: 'them', hint: null })
    const me = run
    timer = setTimeout(() => {
      if (me !== run) return
      const q = D()
      const uci = d.moves[q.ply]
      patch({ fen: playOn(q.fen, uci) ?? q.fen, lastMove: uci, ply: q.ply + 1, note: d.notes[q.ply + 1] || q.note, status: 'you' })
      continueLine()
    }, REPLY_DELAY)
    return
  }
  patch({ status: 'you', hint: s.mode === 'learn' ? d.moves[s.ply] : null })
}

/** Your move on the board. */
export function dailyMove(orig: string, dest: string, promo?: string) {
  const s = D()
  const d = drill(s.drillId ?? '')
  if (!d || (s.status !== 'you' && s.status !== 'wrong')) return
  const uci = orig + dest + (promo ?? '')
  if (s.mode === 'mate') { void mateMove(d, uci); return }
  if (s.mode !== 'learn' && s.mode !== 'recall' && s.mode !== 'review') return
  const want = d.moves[s.ply]
  if (isCorrect(s.fen, want, uci)) {
    patch({ fen: playOn(s.fen, want) ?? s.fen, lastMove: want, ply: s.ply + 1, note: d.notes[s.ply + 1] || s.note, status: 'you', hint: null, message: s.status === 'wrong' ? 'That\'s the move. Carry on.' : s.message })
    continueLine()
    return
  }
  const first = s.status !== 'wrong'
  patch({
    status: 'wrong', hint: want, rev: s.rev + 1,
    mistakes: s.mistakes + (first && s.mode !== 'learn' ? 1 : 0),
    message: `Not this line. The move here is ${sanOf(s.fen, want)}.`
  })
}

/** Shows your next move and counts it as a slip. */
export function showMove() {
  const s = D(); const d = drill(s.drillId ?? '')
  if (!d || d.kind !== 'line' || s.status !== 'you' || s.hint) return
  const want = d.moves[s.ply]
  patch({ status: 'wrong', hint: want, mistakes: s.mistakes + (s.mode === 'learn' ? 0 : 1), message: `The move here is ${sanOf(s.fen, want)}.` })
}

function lineDone() {
  const s = D(); const d = drill(s.drillId ?? '')!
  if (s.mode === 'learn') {
    patch({ status: 'over', hint: null, message: 'That\'s the whole line. Now play it once from memory.' })
    return
  }
  patch({ status: 'over', hint: null })
  void finish(d, s.mistakes === 0, s.mistakes === 0
    ? `Right, the whole line from memory.`
    : `${s.mistakes} slip${s.mistakes === 1 ? '' : 's'}. You'll play it again before today's plan is done.`)
}

/** After learning a new line: play it again with no arrows. */
export function recall() {
  const s = D(); const d = drill(s.drillId ?? '')
  if (!d || s.mode !== 'learn') return
  stop()
  patch({ mode: 'recall', fen: d.start, lastMove: undefined, ply: 0, mistakes: 0, hint: null, status: 'you', note: d.notes[0] ?? '', result: null, rev: s.rev + 1, message: `${d.title} as ${cap(d.color)}, from memory.` })
  continueLine()
}

async function mateMove(d: Drill, uci: string) {
  const s = D()
  const after = playOn(s.fen, uci)
  if (!after) { patch({ rev: s.rev + 1 }); return }
  const fens = [...s.fens, after]
  const myMoves = s.myMoves + 1
  patch({ fen: after, lastMove: uci, fens, myMoves, status: 'them', message: 'The computer is thinking…' })
  const end = gameEnd(fens)
  if (end) return mateEnd(d, end.result !== '1/2-1/2', end.reason, myMoves)
  if (myMoves >= (d.limit ?? 30)) return finish(d, false, `You used all ${myMoves} moves without mate. Try again tomorrow, or open the lesson to see the method.`)
  await engineReply()
}

async function engineReply() {
  const s = D(); const d = drill(s.drillId ?? '')
  if (!d) return
  const st = getState()
  const engines = st.settings?.engines ?? []
  const cfg = engines.find((e) => e.id === st.activeEngine) ?? engines[0]
  if (!cfg) { patch({ status: 'over', error: 'Endgame drills need an engine to defend. Add one, such as the built-in Stockfish.' }); return }
  const me = run
  try {
    const best = await studio.play.move(cfg, s.fen, ENGINE_MS, {}, fresh)
    fresh = false
    if (me !== run) return
    const after = best ? playOn(s.fen, best) : null
    if (!after) throw new Error(`${cfg.name} gave a move that isn't legal here (${best || 'none'}).`)
    const fens = [...D().fens, after]
    patch({ fen: after, lastMove: best!, fens, status: 'you', message: `Your move. ${(d.limit ?? 30) - D().myMoves} left to mate.` })
    const end = gameEnd(fens)
    if (end) return mateEnd(d, false, end.reason, D().myMoves)
  } catch (e) {
    if (me !== run) return
    patch({ status: 'over', error: errText(e) })
  }
}

function mateEnd(d: Drill, won: boolean, reason: string, moves: number) {
  if (won) return finish(d, true, `Mate in ${moves} moves.`)
  return finish(d, false, `${reason.replace(/ The game is a draw\.$/, '')} That's a draw here, so it counts as a miss. Try again tomorrow.`)
}

/** Grades the drill, marks it done for today (or puts a missed line back in the queue), and shows the result. */
async function finish(d: Drill, ok: boolean, text: string) {
  stop()
  const now = Date.now()
  const data = log().data
  const key = dayKey(now)
  const l = data.days[key]
  const old = data.cards.find((c) => c.id === d.id) ?? newCard(d.id, now)
  const graded = gradeDrill(old, ok, now)
  const cards = [...data.cards.filter((c) => c.id !== d.id), graded]
  // A missed line goes to the end of today's plan, to be played again; a missed endgame waits for tomorrow.
  const inPlan = l.plan.includes(d.id)
  const plan = inPlan ? (ok || d.kind === 'mate' ? l.plan : [...l.plan.filter((id) => id !== d.id), d.id]) : l.plan
  const done = ok || d.kind === 'mate' ? [...new Set([...l.done, d.id])] : l.done
  const next = ok ? ` Next time: ${whenText(graded.due, now)}.` : ''
  await save({ ...data, cards, days: { ...data.days, [key]: { plan, done, right: l.right + (ok ? 1 : 0), wrong: l.wrong + (ok ? 0 : 1) } } })
  patch({ mode: 'result', status: 'over', hint: null, result: { ok, text: text + next }, message: '' })
}

/** Gives up on the drill in front: shows a line's next move, or ends an endgame as a miss. */
export async function giveUp() {
  const s = D(); const d = drill(s.drillId ?? '')
  if (!d) return
  if (d.kind === 'mate') return finish(d, false, 'Stopped. It comes back tomorrow.')
  showMove()
}

/** Leaves the drill in front without grading it. */
export function leaveDrill() {
  stop()
  patch({ mode: 'idle', drillId: null, fen: '', result: null, hint: null, status: 'over', message: '', error: '' })
}

export function openDrillLesson(id: string) {
  const d = drill(id)
  const l = d && [...OPENINGS, ...ENDGAMES].find((x) => x.id === d.lesson)
  if (!l) return
  if (d!.color === 'black') setState({ flipped: true })
  openLesson(l)
}

export function setChoosing(choosing: boolean) { patch({ choosing }) }

/** Adds or removes an opening you're learning. Today's plan picks up a new one at once if it has room. */
export async function toggleCourse(id: string) {
  const data = await loadDaily()
  const courses = data.courses.includes(id) ? data.courses.filter((c) => c !== id) : [...data.courses, id]
  await replan({ ...data, courses })
}

export async function setLimits(p: { newPerDay?: number; reviewsPerDay?: number }) {
  const data = await loadDaily()
  await replan({ ...data, ...p })
}

/** Plans today again after a change of courses or limits, keeping what you've done. */
async function replan(data: DailyData) {
  const key = dayKey(Date.now())
  const l = data.days[key]
  if (!l) { await save(today(data, Date.now()).data); return }
  const fresh = makePlan(data, Date.now())
  const plan = [...l.done, ...fresh.filter((id) => !l.done.includes(id))]
  await save({ ...data, days: { ...data.days, [key]: { ...l, plan } } })
}

/** Extra drills once today's plan is done: what is due in the next two days first, then new ones. */
export async function trainMore() {
  const data = await loadDaily()
  const now = Date.now()
  const key = dayKey(now)
  const l = data.days[key]
  const soon = data.cards.map((c) => ({ ...c, due: Math.min(c.due, now + 2 * 86400000) }))
  const more = makePlan({ ...data, cards: soon, reviewsPerDay: 5, newPerDay: 2 }, now, new Set(l.plan))
  if (!more.length) { toast('There\'s nothing more to train today. Pick more openings to learn.'); return }
  await save({ ...data, days: { ...data.days, [key]: { ...l, plan: [...l.plan, ...more] } } })
  await startNext()
}
