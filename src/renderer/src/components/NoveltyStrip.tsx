import { useStore } from '../store'
import * as Nv from '../noveltyActions'

/** The novelty finder's answer for the game, above its moves. */
export function NoveltyStrip({ tabId }: { tabId: string }) {
  const n = useStore((s) => (s.novelty?.tabId === tabId ? s.novelty : null))
  const bases = useStore((s) => s.bases.filter((b) => b.numGames > 0))
  if (!n) return null
  const r = n.result
  return (
    <div className="save-bar novelty-strip" role="status" aria-label="Novelty">
      <div className="novelty-text">
        {n.running && <span>Looking for the novelty…</span>}
        {n.error && <span className="error">{n.error}</span>}
        {!n.running && r && (
          <span>{r.move && <><strong>Novelty: {r.move}</strong>{' '}</>}{r.text}{' '}
            {r.example > 0 && <button className="link" onClick={() => Nv.openNoveltyExample()}>Open game {r.example.toLocaleString()}</button>}
          </span>
        )}
      </div>
      <div className="novelty-opts">
        <select aria-label="Database to compare with" value={n.slot ?? ''} disabled={n.running} onChange={(e) => Nv.findNovelty({ slot: Number(e.target.value) })}>
          {n.slot == null && <option value="">No database</option>}
          {bases.map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
        </select>
        <label className="check" title="Only games played before this one count, as in Scid">
          <input type="checkbox" checked={n.olderOnly} disabled={n.running} onChange={(e) => Nv.findNovelty({ olderOnly: e.target.checked })} /> Older games only
        </label>
        <button className="icon" aria-label="Close" onClick={() => Nv.closeNovelty()}>✕</button>
      </div>
    </div>
  )
}
