import { studio } from './api'
import { getState, setState, focusGame, toast, OpeningReportState } from './store'
import { errText, singleTab, openGame, searchBase } from './actions'
import { positionQuery } from './lib/search'
import { ecoBook } from './ecoActions'
import { buildOpeningReport, parseListRows, openingName, moveLine, openingReportHtml, playerReportHtml, OpeningReport } from './lib/report'

/** Most games read for one report; a position near the start can have hundreds of thousands. */
export const REPORT_MAX = 20000

const rep = () => getState().openingReport
const patch = (p: Partial<OpeningReportState>) => setState((s) => ({ openingReport: { ...s.openingReport, ...p } }))
let seq = 0

/** The database the report reads by default: the tree's, else the first with games that isn't the Clipbase. */
function defaultSlot(): number | null {
  const s = getState()
  if (s.treeSlot != null && s.bases.some((b) => b.slot === s.treeSlot)) return s.treeSlot
  return (s.bases.find((b) => !b.clipbase && b.numGames > 0) ?? s.bases.find((b) => b.numGames > 0))?.slot ?? null
}

/** Opens the opening report on the position of the game in front, and builds it. */
export async function openOpeningReport() {
  const g = focusGame()
  const path = g ? g.model.path(g.cursor) : []
  const startFen = g && !g.model.isStandardStart ? g.model.startFen : ''
  const slot = rep().slot != null && getState().bases.some((b) => b.slot === rep().slot) ? rep().slot : defaultSlot()
  patch({
    slot, startFen, ucis: path.map((n) => n.uci), sans: path.map((n) => n.san),
    startPly: g ? g.model.root.ply : 0, fen: g ? g.cursor.fen : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    data: null, error: ''
  })
  singleTab('report')
  await loadOpeningReport()
}

export async function setReportSlot(slot: number) {
  patch({ slot })
  await loadOpeningReport()
}

/** Reads the position's games and moves from the database and builds the report. */
export async function loadOpeningReport() {
  const r = rep()
  const base = getState().bases.find((b) => b.slot === r.slot)
  if (!base) { patch({ error: 'Open a database with games to build a report from.', data: null }); return }
  const run = ++seq
  patch({ loading: true, error: '' })
  try {
    const [tree, list, book] = await Promise.all([
      studio.scid.tree(base.slot, r.startFen, r.ucis),
      studio.scid.list(base.slot, positionQuery(r.fen), 1, REPORT_MAX, ''),
      ecoBook().catch(() => [])
    ])
    if (run !== seq) return
    const games = parseListRows(list.text)
    const named = r.startFen ? null : openingName(book, r.sans)
    const line = moveLine(r.sans, r.startPly)
    const data = buildOpeningReport({
      title: named?.name || (r.sans.length ? line : 'Start position'),
      eco: named?.code.slice(0, 3) ?? '', line, fen: r.fen, base: base.name, baseGames: base.numGames,
      games, tree, capped: list.filterCount > games.length && list.filterCount > REPORT_MAX
    })
    patch({ data })
  } catch (e) {
    if (run === seq) patch({ error: errText(e), data: null })
  } finally {
    if (run === seq) patch({ loading: false })
  }
}

/** Shows every game that reaches the report's position in the database's list. */
export function showReportGames() {
  const r = rep()
  if (r.slot != null) searchBase(r.slot, positionQuery(r.fen))
}

export function openReportGame(n: number) {
  const r = rep()
  if (r.slot != null) void openGame(r.slot, n, false, r.fen)
}

async function save(html: string, name: string, kind: 'html' | 'pdf') {
  try {
    const path = await studio.dialog.saveReport(html, name, kind)
    if (path) toast(`Saved ${path.split(/[\\/]/).pop()}`)
  } catch (e) { toast(`Couldn't save the report: ${errText(e)}`, 'error') }
}

export async function saveOpeningReport(kind: 'html' | 'pdf', data: OpeningReport | null = rep().data) {
  if (!data) return
  await save(openingReportHtml(data), `${data.title} report`, kind)
}

/** Saves the player stats on screen as a report page. */
export async function savePlayerReport(kind: 'html' | 'pdf') {
  const st = getState().stats
  if (!st.report) return
  const source = st.source === 'lichess' ? 'Lichess' : getState().bases.find((b) => b.slot === st.slot)?.name ?? 'a database'
  await save(playerReportHtml(st.report, source), `${st.report.player} report`, kind)
}
