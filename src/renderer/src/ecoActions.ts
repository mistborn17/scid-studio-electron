import { studio } from './api'
import { getState, setState, toast } from './store'
import { errText, singleTab, searchBase, loadPgnText } from './actions'
import { referenceBase } from './noveltyActions'
import { canFlag } from './flagActions'
import { classify } from './cleanupActions'
import type { EcoLine } from './lib/eco'


let book: EcoLine[] | null = null
/** The ECO file, read once. */
export async function ecoBook(): Promise<EcoLine[]> {
  if (!book) book = await studio.eco.book()
  return book
}
export function forgetEcoBook() { book = null }

/** Opens the ECO browser, on the database picked before or the one most likely wanted. */
export async function openEcoBrowser(slot?: number) {
  singleTab('eco')
  const s = getState().eco
  const target = slot ?? (s.slot != null && getState().bases.some((b) => b.slot === s.slot) ? s.slot : referenceBase())
  if (target !== s.slot || !s.stats) await loadEcoStats(target)
}

export async function loadEcoStats(slot: number | null) {
  setState((st) => ({ eco: { ...st.eco, slot, stats: null, none: 0, loading: slot != null, error: slot == null ? 'Open a database to see how often each opening was played.' : '' } }))
  if (slot == null) return
  try {
    const [r] = await Promise.all([studio.scid.ecoStats(slot), ecoBook()])
    if (getState().eco.slot !== slot) return
    setState((st) => ({ eco: { ...st.eco, stats: r.codes, none: r.none, loading: false } }))
  } catch (e) {
    if (getState().eco.slot === slot) setState((st) => ({ eco: { ...st.eco, loading: false, error: errText(e) } }))
  }
}

export function setEcoCode(code: string) { setState((s) => ({ eco: { ...s.eco, code } })) }

/** Shows the database's games under a code or group in its game list. */
export function showEcoGames(prefix: string) {
  const slot = getState().eco.slot
  if (slot == null) return
  searchBase(slot, prefix ? `eco:${prefix}` : '')
}

/** Opens an ECO line as a new game, to play through or analyse. */
export function openEcoLine(l: EcoLine) {
  const pgn = `[Event "${l.code}: ${l.name.replace(/"/g, "'")}"]\n[ECO "${l.code.slice(0, 3)}"]\n[Opening "${l.name.replace(/"/g, "'")}"]\n\n${l.moves} *`
  try { loadPgnText(pgn) } catch (e) { toast(errText(e), 'error') }
}

/** Whether the browser can add opening codes to the picked database's games. */
export const canClassify = () => canFlag(getState().eco.slot ?? undefined)

/** Gives every game without an opening code one, from its moves, then counts again. */
export async function classifyMissing() {
  const slot = getState().eco.slot
  if (slot == null || !canClassify()) return
  setState((s) => ({ eco: { ...s.eco, loading: true } }))
  try {
    const n = await classify(slot, false)
    toast(`Added opening codes to ${n.toLocaleString()} game${n === 1 ? '' : 's'}`)
  } catch (e) {
    toast(errText(e), 'error')
  }
  await loadEcoStats(slot)
}
