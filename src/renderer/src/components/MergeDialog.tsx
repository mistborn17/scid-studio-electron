import { useState } from 'react'
import { useStore, focusGame, GameTab } from '../store'
import * as M from '../mergeActions'

/** Game > Merge Game: adds another game's moves to the one in view as a variation. */
export function MergeDialog() {
  const open = useStore((s) => s.mergeOpen)
  if (!open) return null
  return <MergeForm />
}

function MergeForm() {
  const tabs = useStore((s) => s.tabs)
  const bases = useStore((s) => s.bases.filter((b) => b.numGames > 0))
  const here = focusGame()
  const others = tabs.filter((t): t is GameTab => t.kind === 'game' && t.id !== here?.id)
  const [kind, setKind] = useState<'tab' | 'base' | 'pgn'>(others.length ? 'tab' : bases.length ? 'base' : 'pgn')
  const [tabId, setTabId] = useState(others[0]?.id ?? '')
  const [slot, setSlot] = useState(here?.slot != null && bases.some((b) => b.slot === here.slot) ? here.slot : bases[0]?.slot ?? 0)
  const [n, setN] = useState('')
  const [text, setText] = useState('')
  const [all, setAll] = useState(true)
  const [limit, setLimit] = useState('10')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    const src: M.MergeSource = kind === 'tab' ? { kind, tabId } : kind === 'base' ? { kind, slot, n: Number(n) } : { kind, text }
    const lim = all ? Infinity : Math.max(1, Math.floor(Number(limit)) || 1)
    setBusy(true)
    setError(await M.mergeInto(src, lim))
    setBusy(false)
  }
  return (
    <>
      <div className="menu-shade dim-shade" onClick={M.closeMerge} />
      <div className="dialog merge-dialog" role="dialog" aria-label="Merge game" onKeyDown={(e) => { if (e.key === 'Escape') M.closeMerge() }}>
        <div className="dialog-head">
          <b>Merge a game into this one</b>
          <button className="x" aria-label="Close" onClick={M.closeMerge}>×</button>
        </div>
        <p className="dim">Its moves are added as a variation from the last position both games reach, even by another move order.</p>
        <fieldset>
          <label className="check"><input type="radio" name="merge-src" checked={kind === 'tab'} disabled={!others.length} onChange={() => setKind('tab')} /> Another open game</label>
          {kind === 'tab' && (
            <select aria-label="Open game" value={tabId} onChange={(e) => setTabId(e.target.value)}>
              {others.map((t) => <option key={t.id} value={t.id}>{t.model.title()}</option>)}
            </select>
          )}
          <label className="check"><input type="radio" name="merge-src" checked={kind === 'base'} disabled={!bases.length} onChange={() => setKind('base')} /> A game from a database</label>
          {kind === 'base' && (
            <span className="row">
              <select aria-label="Database to merge from" value={slot} onChange={(e) => setSlot(Number(e.target.value))}>
                {bases.map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
              </select>
              <input aria-label="Game number" placeholder="Game number" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} />
            </span>
          )}
          <label className="check"><input type="radio" name="merge-src" checked={kind === 'pgn'} onChange={() => setKind('pgn')} /> PGN text</label>
          {kind === 'pgn' && <textarea aria-label="PGN to merge" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="1. e4 e5 2. Nf3 …" />}
        </fieldset>
        <div className="row">
          <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> All the moves</label>
          {!all && <label className="check">Up to <input aria-label="Moves to add" className="num" value={limit} onChange={(e) => setLimit(e.target.value)} /> moves</label>}
        </div>
        {error && <div className="error">{error}</div>}
        <div className="dialog-foot">
          <button onClick={M.closeMerge}>Cancel</button>
          <button className="primary" disabled={busy} onClick={() => void go()}>Merge</button>
        </div>
      </div>
    </>
  )
}
