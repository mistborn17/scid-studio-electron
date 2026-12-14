import { GameModel, MoveNode } from './game'
import { OPENINGS, ENDGAMES, Lesson } from './learn'
import { DAY, RETRY } from './repertoire'

/**
 * Daily training: a short plan each day of opening lines to play from memory and endgames
 * to play out, repeated on a growing schedule (like the repertoire trainer) so what you
 * learnt comes back just before you would forget it. New lines are shown first with arrows,
 * then played once from memory.
 */

export type Color = 'white' | 'black'

export interface Drill {
  /** "italian:white", or an endgame lesson's id. */
  id: string
  group: 'opening' | 'endgame'
  /** line: play your moves of a fixed line; mate: mate the engine within `limit` of your moves. */
  kind: 'line' | 'mate'
  lesson: string
  title: string
  color: Color
  start: string
  /** The whole line from the start, as UCI. */
  moves: string[]
  /** The explanation after each move of `moves`, and before the first. */
  notes: string[]
  intro: string
  limit?: number
}

export interface DrillCard { id: string; due: number; interval: number; ease: number; reps: number; lapses: number; added: number }

export interface DayLog {
  /** The drills planned for the day, fixed when the day starts. */
  plan: string[]
  done: string[]
  right: number
  wrong: number
}

export interface DailyData {
  version: 1
  cards: DrillCard[]
  /** Opening drills you are learning, such as "italian:white". Endgames are always in. */
  courses: string[]
  newPerDay: number
  reviewsPerDay: number
  days: Record<string, DayLog>
}

export const DEFAULT_COURSES = ['italian:white', 'caro:black']

export const emptyDaily = (): DailyData => ({ version: 1, cards: [], courses: [...DEFAULT_COURSES], newPerDay: 2, reviewsPerDay: 12, days: {} })

/** How many of your own moves each basic mate may take: about what a good player needs, with room to spare. */
const MATE_LIMITS: Record<string, number> = { kqk: 10, krk: 16, kbbk: 20, kbnk: 33 }

function drillFromLesson(l: Lesson, group: Drill['group'], color: Color): Drill {
  const model = GameModel.fromPgn(l.pgn)
  const path: MoveNode[] = []
  for (let n = model.root.children[0]; n; n = n.children[0]) path.push(n)
  const mate = group === 'endgame' && !path.some((n, i) => (i === 0 ? turnOf(model.root.fen) : turnOf(path[i - 1].fen)) === color)
  return {
    id: group === 'opening' ? `${l.id}:${color}` : l.id,
    group, kind: mate ? 'mate' : 'line', lesson: l.id, title: l.title, color,
    start: model.root.fen,
    moves: mate ? [] : path.map((n) => n.uci),
    notes: mate ? [] : [model.gameComment || model.root.comment, ...path.map((n) => n.comment)],
    intro: mate ? (model.gameComment || model.root.comment || l.summary) : l.summary,
    ...(mate ? { limit: MATE_LIMITS[l.id] ?? 30 } : {})
  }
}

export const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

let cache: Map<string, Drill> | null = null

/** Every drill there is: each opening as White and as Black, and each endgame as the side its lesson practises. */
export function allDrills(): Map<string, Drill> {
  if (cache) return cache
  cache = new Map()
  for (const l of OPENINGS) for (const c of ['white', 'black'] as Color[]) { const d = drillFromLesson(l, 'opening', c); cache.set(d.id, d) }
  for (const l of ENDGAMES) { const d = drillFromLesson(l, 'endgame', l.practice ?? 'white'); cache.set(d.id, d) }
  return cache
}
export const drill = (id: string) => allDrills().get(id)

/** The drills you are learning: the openings you chose and every endgame. */
export function activeDrills(data: DailyData): Drill[] {
  const all = allDrills()
  const openings = data.courses.map((id) => all.get(id)).filter((d): d is Drill => !!d && d.group === 'opening')
  const endgames = [...all.values()].filter((d) => d.group === 'endgame')
  return [...openings, ...endgames]
}

/** The day a time falls on, in this computer's time zone, as 2026-12-14. */
export function dayKey(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The next schedule after you played a drill. Same rule as the repertoire: 1 day, 3 days, then growing. */
export function gradeDrill(c: DrillCard, ok: boolean, now: number): DrillCard {
  if (!ok) return { ...c, reps: 0, lapses: c.lapses + 1, interval: 0, ease: Math.max(1.3, c.ease - 0.2), due: now + RETRY }
  const reps = c.reps + 1
  const interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(c.interval * c.ease)
  return { ...c, reps, interval, ease: Math.min(3, c.ease + 0.05), due: now + interval * DAY }
}

export const newCard = (id: string, now: number): DrillCard => ({ id, due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0, added: now })

/**
 * Today's plan: the drills that are due (most overdue first, up to `reviewsPerDay`), then
 * up to `newPerDay` new ones, an opening first and then an endgame, so each day has both.
 */
export function makePlan(data: DailyData, now: number, skip: Set<string> = new Set()): string[] {
  const active = activeDrills(data).filter((d) => !skip.has(d.id))
  const ids = new Set(active.map((d) => d.id))
  const cards = new Map(data.cards.map((c) => [c.id, c]))
  // Due by the end of today counts as due today.
  const end = new Date(now); end.setHours(23, 59, 59, 999)
  const due = data.cards.filter((c) => ids.has(c.id) && c.due <= end.getTime()).sort((a, b) => a.due - b.due).slice(0, data.reviewsPerDay).map((c) => c.id)
  const unseen = active.filter((d) => !cards.has(d.id))
  const openings = unseen.filter((d) => d.group === 'opening')
  const endgames = unseen.filter((d) => d.group === 'endgame')
  const fresh: string[] = []
  while (fresh.length < data.newPerDay && (openings.length || endgames.length)) {
    const pickOpening = fresh.length % 2 === 0 ? openings.length > 0 : !endgames.length
    fresh.push((pickOpening ? openings : endgames).shift()!.id)
  }
  return [...due, ...fresh]
}

/** Today's log, planned now if the day has just started. */
export function today(data: DailyData, now: number): { data: DailyData; log: DayLog } {
  const key = dayKey(now)
  const have = data.days[key]
  if (have) return { data, log: have }
  const log: DayLog = { plan: makePlan(data, now), done: [], right: 0, wrong: 0 }
  return { data: { ...data, days: { ...data.days, [key]: log } }, log }
}

export const finished = (log: DayLog | undefined) => !!log && log.plan.length > 0 && log.plan.every((id) => log.done.includes(id))

/** Days in a row you finished your plan, counting today only once it is done. */
export function streak(data: DailyData, now: number): number {
  let n = 0
  const d = new Date(now)
  if (!finished(data.days[dayKey(d.getTime())])) d.setDate(d.getDate() - 1)
  while (finished(data.days[dayKey(d.getTime())])) { n++; d.setDate(d.getDate() - 1) }
  return n
}

export function bestStreak(data: DailyData): number {
  const keys = Object.keys(data.days).filter((k) => finished(data.days[k])).sort()
  let best = 0, run = 0, prev = ''
  for (const k of keys) {
    const d = new Date(`${k}T12:00:00`); d.setDate(d.getDate() - 1)
    run = prev === dayKey(d.getTime()) ? run + 1 : 1
    best = Math.max(best, run)
    prev = k
  }
  return best
}

/** The last `weeks` weeks, Monday first, for the calendar: how much of each day's plan you did, 0 to 1, or null for no plan. */
export function calendar(data: DailyData, now: number, weeks = 12): { key: string; part: number | null; future: boolean }[][] {
  const d = new Date(now); d.setHours(12, 0, 0, 0)
  const back = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - back - (weeks - 1) * 7)
  const out: { key: string; part: number | null; future: boolean }[][] = []
  for (let w = 0; w < weeks; w++) {
    const col: { key: string; part: number | null; future: boolean }[] = []
    for (let i = 0; i < 7; i++) {
      const key = dayKey(d.getTime())
      const log = data.days[key]
      col.push({ key, part: log && log.plan.length ? log.done.filter((id) => log.plan.includes(id)).length / log.plan.length : null, future: d.getTime() > now })
      d.setDate(d.getDate() + 1)
    }
    out.push(col)
  }
  return out
}

/** How much you know: drills seen, learnt (repeated at least once and not lapsed since) and new. */
export function progress(data: DailyData) {
  const active = activeDrills(data)
  const cards = new Map(data.cards.map((c) => [c.id, c]))
  const of = (g: Drill['group']) => {
    const ds = active.filter((d) => d.group === g)
    return { total: ds.length, learnt: ds.filter((d) => (cards.get(d.id)?.reps ?? 0) > 0).length, started: ds.filter((d) => cards.has(d.id)).length }
  }
  return { openings: of('opening'), endgames: of('endgame') }
}

/** Reads a saved file, keeping what makes sense and filling in the rest. */
export function readDaily(raw: unknown): DailyData {
  const base = emptyDaily()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Partial<DailyData>
  return {
    version: 1,
    cards: Array.isArray(r.cards) ? r.cards.filter((c) => c && typeof c.id === 'string' && typeof c.due === 'number') : [],
    courses: Array.isArray(r.courses) ? r.courses.filter((c) => typeof c === 'string') : base.courses,
    newPerDay: typeof r.newPerDay === 'number' ? Math.min(10, Math.max(0, r.newPerDay)) : base.newPerDay,
    reviewsPerDay: typeof r.reviewsPerDay === 'number' ? Math.min(50, Math.max(1, r.reviewsPerDay)) : base.reviewsPerDay,
    days: r.days && typeof r.days === 'object' ? r.days : {}
  }
}

/** Plays a UCI move list from a FEN and gives the position after each one. */
export function fensAlong(start: string, moves: string[]): string[] {
  const m = new GameModel(start)
  let n = m.root
  const out = [start]
  for (const u of moves) { const x = m.playUci(n, u); if (!x) break; n = x; out.push(n.fen) }
  return out
}

/** The SAN of a UCI move in a position. */
export function sanOf(fen: string, uci: string): string {
  const m = new GameModel(fen)
  return m.playUci(m.root, uci)?.san ?? uci
}

/** The arrow for a move: castling is stored king-onto-rook, but the arrow shows where the king lands. */
export function arrowOf(fen: string, uci: string): [string, string] {
  const from = uci.slice(0, 2), to = uci.slice(2, 4)
  const rank = fen.split(' ')[0].split('/')
  const at = (sq: string) => {
    const row = rank[8 - Number(sq[1])]
    let file = 0
    for (const ch of row) {
      if (/\d/.test(ch)) { file += Number(ch); continue }
      if (String.fromCharCode(97 + file) === sq[0]) return ch
      file++
    }
    return ''
  }
  const k = at(from), r = at(to)
  if ((k === 'K' && r === 'R') || (k === 'k' && r === 'r')) return [from, (to[0] > from[0] ? 'g' : 'c') + from[1]]
  return [from, to]
}
