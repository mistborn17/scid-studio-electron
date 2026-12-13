import { useEffect, useState } from 'react'
import { studio, TreeRow } from '../api'
import { useStore, focusGame, setState } from '../store'
import * as A from '../actions'

/** Opening tree from Scid's position search, for the position on the board. */
export function TreeView() {
  const bases = useStore((s) => s.bases)
  const treeSlot = useStore((s) => s.treeSlot)
  const g = useStore((s) => { const t = focusGame(s); return t ? { id: t.id, cursor: t.cursor, model: t.model } : null })
  const [rows, setRows] = useState<TreeRow[] | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const slot = treeSlot ?? bases.find((b) => !b.clipbase)?.slot ?? null

  useEffect(() => {
    if (slot == null || !g) { setRows(null); return }
    let live = true
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const fen = g.model.isStandardStart ? '' : g.model.startFen
        const r = await studio.scid.tree(slot, fen, g.model.path(g.cursor).map((n) => n.uci))
        if (live) { setRows(r.filter((x) => x.san && x.total != null)); setErr('') }
      } catch (e) { if (live) setErr(A.errText(e)) } finally { if (live) setLoading(false) }
    }, 120)
    return () => { live = false; clearTimeout(t) }
  }, [slot, g?.cursor, g?.model])

  const total = rows?.reduce((a, r) => a + r.total, 0) ?? 0

  return (
    <div className="view">
      <div className="view-tools">
        <select value={slot ?? ''} onChange={(e) => setState({ treeSlot: Number(e.target.value) })}>
          {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
          {!bases.some((b) => b.numGames > 0) && <option value="">No database with games</option>}
        </select>
        {loading && <span className="spinner" />}
      </div>
      {!g && <div className="empty-hint pad">Open or start a game to see which moves were played here.</div>}
      {err && <div className="error pad">{err}</div>}
      {g && rows && rows.length === 0 && !loading && <div className="empty-hint pad">No games in this database reach this position.</div>}
      {g && rows && rows.length > 0 && (
        <table className="stat-table">
          <thead><tr><th>Move</th><th className="r">Games</th><th className="bar-col">White / Draw / Black</th><th className="r">Elo</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const w = Math.max(0, r.score - r.draws / 2), d = r.draws, b = Math.max(0, 100 - w - d)
              return (
                <tr key={r.san} onClick={() => A.playSan(r.san)} title={`Score ${r.score}% · ${r.draws}% draws${r.year ? ' · avg year ' + r.year : ''}${r.eco ? ' · ' + r.eco : ''}`}>
                  <td className="mono strong">{r.san}</td>
                  <td className="r">{r.total.toLocaleString()} <span className="dim">{Math.round(r.pct)}%</span></td>
                  <td className="bar-col"><div className="wdl"><i className="w" style={{ width: `${w}%` }}>{w >= 18 ? Math.round(w) : ''}</i><i className="d" style={{ width: `${d}%` }}>{d >= 18 ? Math.round(d) : ''}</i><i className="b" style={{ width: `${b}%` }}>{b >= 18 ? Math.round(b) : ''}</i></div></td>
                  <td className="r dim">{r.elo ?? ''}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot><tr><td>Total</td><td className="r">{total.toLocaleString()}</td><td /><td /></tr></tfoot>
        </table>
      )}
    </div>
  )
}
