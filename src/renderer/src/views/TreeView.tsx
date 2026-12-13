import { useEffect, useState } from 'react'
import { studio, TreeRow } from '../api'
import { useStore, focusGame, setState } from '../store'
import * as A from '../actions'
import * as Mk from '../maskActions'
import { maskRows, maskPos, maskSize, MASK_COLORS, MASK_NAGS } from '../lib/mask'

/** Edits your marks on one move of the tree: in your repertoire, colour, symbol and note. */
function MaskMenu({ fen, san, at, onClose }: { fen: string; san: string; at: { x: number; y: number }; onClose: () => void }) {
  const mark = useStore((s) => s.mask?.data.positions[fen.split(' ').slice(0, 4).join(' ')]?.moves[san])
  const set = (p: Parameters<typeof Mk.markMove>[2]) => void Mk.markMove(fen, san, p)
  return (
    <>
      <div className="menu-shade" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose() }} />
      <div className="flag-menu mask-menu" role="dialog" aria-label={`Mask marks for ${san}`} style={{ left: Math.min(at.x, window.innerWidth - 300), top: Math.min(at.y, window.innerHeight - 260) }} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
        <div className="flag-menu-head"><span>{san} in your tree mask</span><button className="x" aria-label="Close" onClick={onClose}>×</button></div>
        <label className="check"><input type="checkbox" checked={!!mark?.mine} onChange={(e) => set({ mine: e.target.checked })} /> In my repertoire</label>
        <div className="mask-chips" aria-label="Colour">
          {MASK_COLORS.map((c) => <button key={c} className={`dot ${c}${mark?.color === c ? ' on' : ''}`} title={c} aria-label={`Colour ${c}`} onClick={() => set({ color: mark?.color === c ? undefined : c })} />)}
        </div>
        <div className="mask-chips" aria-label="Symbol">
          {MASK_NAGS.map((n) => <button key={n} className={mark?.nag === n ? 'on' : ''} onClick={() => set({ nag: mark?.nag === n ? undefined : n })}>{n}</button>)}
        </div>
        <input aria-label="Note on this move" placeholder="Note on this move" defaultValue={mark?.comment ?? ''} onBlur={(e) => { if (e.target.value.trim() !== (mark?.comment ?? '')) set({ comment: e.target.value }) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        {mark && <button onClick={() => { set(null); onClose() }}>Remove from the mask</button>}
      </div>
    </>
  )
}

/** Opening tree from Scid's position search, for the position on the board, with your tree mask's marks. */
export function TreeView() {
  const bases = useStore((s) => s.bases)
  const treeSlot = useStore((s) => s.treeSlot)
  const mask = useStore((s) => s.mask)
  const maskOnly = useStore((s) => s.maskOnly)
  const g = useStore((s) => { const t = focusGame(s); return t ? { id: t.id, cursor: t.cursor, model: t.model } : null })
  const [rows, setRows] = useState<TreeRow[] | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [menu, setMenu] = useState<{ san: string; x: number; y: number } | null>(null)
  const [maskTools, setMaskTools] = useState(false)
  const [editNote, setEditNote] = useState(false)
  const slot = treeSlot ?? bases.find((b) => !b.clipbase)?.slot ?? null

  useEffect(() => { void Mk.ensureMask() }, [])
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

  const fen = g?.cursor.fen ?? ''
  const shown = g ? maskRows(rows ?? [], mask?.data, fen, maskOnly) : []
  const total = rows?.reduce((a, r) => a + r.total, 0) ?? 0
  const note = g ? maskPos(mask?.data, fen)?.comment ?? '' : ''
  const size = maskSize(mask?.data)

  return (
    <div className="view">
      <div className="view-tools">
        <select value={slot ?? ''} onChange={(e) => setState({ treeSlot: Number(e.target.value) })}>
          {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
          {!bases.some((b) => b.numGames > 0) && <option value="">No database with games</option>}
        </select>
        {loading && <span className="spinner" />}
        <label className="check" title="Show only the moves your tree mask marks"><input type="checkbox" checked={maskOnly} onChange={(e) => Mk.setMaskOnly(e.target.checked)} /> Mask only</label>
        <button aria-expanded={maskTools} onClick={() => setMaskTools(!maskTools)} title="Tree mask: your own marks and notes on moves">Mask ▾</button>
      </div>
      {maskTools && (
        <div className="mask-tools">
          <span className="dim">{size.moves.toLocaleString()} marked moves · {mask?.file.split(/[\\/]/).pop()}</span>
          <button disabled={!g} onClick={() => void Mk.addGameMoves()}>Add this game's moves</button>
          <button onClick={() => void Mk.openMaskFile()}>Open…</button>
          <button onClick={() => void Mk.saveMaskAs()}>Save as…</button>
          <button onClick={() => void Mk.clearMask()}>Clear</button>
        </div>
      )}
      {!g && <div className="empty-hint pad">Open or start a game to see which moves were played here.</div>}
      {g && (editNote ? (
        <textarea className="mask-note-edit" aria-label="Note on this position" autoFocus defaultValue={note} rows={2}
          onBlur={(e) => { setEditNote(false); if (e.target.value.trim() !== note) void Mk.notePosition(fen, e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Escape') setEditNote(false) }} />
      ) : note ? (
        <div className="mask-note" title="Your note on this position. Click to edit." onClick={() => setEditNote(true)}>{note}</div>
      ) : null)}
      {err && <div className="error pad">{err}</div>}
      {g && rows && shown.length === 0 && !loading && <div className="empty-hint pad">{maskOnly ? 'Your tree mask marks no moves here.' : 'No games in this database reach this position.'}</div>}
      {g && shown.length > 0 && (
        <table className="stat-table">
          <thead><tr><th>Move</th><th className="r">Games</th><th className="bar-col">White / Draw / Black</th><th className="r">Elo</th></tr></thead>
          <tbody>
            {shown.map(({ row: r, san, mark }) => {
              const w = r ? Math.max(0, r.score - r.draws / 2) : 0, d = r?.draws ?? 0, b = r ? Math.max(0, 100 - w - d) : 0
              return (
                <tr key={san} className={mark?.mine ? 'mine' : r ? '' : 'mask-only'} onClick={() => A.playSan(san)} onContextMenu={(e) => { e.preventDefault(); setMenu({ san, x: e.clientX, y: e.clientY }) }}
                  title={r ? `Score ${r.score}% · ${r.draws}% draws${r.year ? ' · avg year ' + r.year : ''}${r.eco ? ' · ' + r.eco : ''}${mark?.comment ? '\n' + mark.comment : ''}` : `Only in your tree mask${mark?.comment ? '\n' + mark.comment : ''}`}>
                  <td className="mono strong">
                    <span className={`mask-dot ${mark?.color ?? ''}`} />{san}{mark?.nag && <span className="mask-nag">{mark.nag}</span>}{mark?.mine && <span className="mask-mine" title="In your repertoire">★</span>}
                    {mark?.comment && <span className="mask-cmt">{mark.comment}</span>}
                  </td>
                  <td className="r">{r ? <>{r.total.toLocaleString()} <span className="dim">{Math.round(r.pct)}%</span></> : <span className="dim">–</span>}</td>
                  <td className="bar-col">{r && <div className="wdl"><i className="w" style={{ width: `${w}%` }}>{w >= 18 ? Math.round(w) : ''}</i><i className="d" style={{ width: `${d}%` }}>{d >= 18 ? Math.round(d) : ''}</i><i className="b" style={{ width: `${b}%` }}>{b >= 18 ? Math.round(b) : ''}</i></div>}</td>
                  <td className="r dim">{r?.elo ?? ''}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot><tr><td>Total</td><td className="r">{total.toLocaleString()}</td><td /><td /></tr></tfoot>
        </table>
      )}
      {g && !note && !editNote && <button className="link mask-add-note" onClick={() => setEditNote(true)}>Add a note on this position</button>}
      {g && <div className="dim mask-hint">Right-click a move to mark it in your tree mask.</div>}
      {menu && g && <MaskMenu fen={fen} san={menu.san} at={menu} onClose={() => setMenu(null)} />}
    </div>
  )
}
