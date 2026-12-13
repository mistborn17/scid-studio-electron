import { useStore, focusGame } from '../store'
import * as N from '../annotateActions'

const SIDES: { v: 'auto' | 'both' | 'white' | 'black'; label: string }[] = [
  { v: 'auto', label: 'My moves (both sides if I didn’t play)' },
  { v: 'both', label: 'Both sides' },
  { v: 'white', label: 'White only' },
  { v: 'black', label: 'Black only' }
]

/** Annotate games with the engine: the open game, your last Lichess games or games from a database. */
export function AnnotateEditor() {
  const a = useStore((s) => s.annotate)
  const st = useStore((s) => ({ ...N.DEFAULT_ANNOTATE, ...(s.settings?.annotate ?? {}) }))
  const bases = useStore((s) => s.bases)
  const game = useStore((s) => focusGame(s))
  const target = useStore(() => N.annotateTarget())
  const writable = bases.filter((b) => !b.readOnly)
  const batch = a.source !== 'game'
  const p = a.progress
  const ready = a.source === 'game' ? !!game : a.source === 'lichess' ? !!a.player.trim() : true

  return (
    <div className="review annotate">
      <div className="review-form">
        <h2>Annotate games</h2>
        <p className="dim">The engine scores every move, marks inaccuracies (?!), mistakes (?) and blunders (??) by how much winning chance they lose, and adds its better line as a variation. Each side’s average centipawn loss goes in the game header.</p>
        <div className="form-grid">
          <label>Games
            <select aria-label="Games" value={String(a.source)} onChange={(e) => N.setAnnotateForm({ source: e.target.value === 'game' || e.target.value === 'lichess' ? e.target.value : Number(e.target.value) })}>
              <option value="game">{game ? `The open game: ${game.model.title()}` : 'The open game (none open)'}</option>
              <option value="lichess">My last Lichess games</option>
              {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>Games in {b.name}</option>)}
            </select>
          </label>
          {batch && <label>{a.source === 'lichess' ? 'Lichess player' : 'Player (optional)'}<input aria-label="Player" value={a.player} placeholder={a.source === 'lichess' ? 'Lichess username' : 'Any player'} onChange={(e) => N.setAnnotateForm({ player: e.target.value })} /></label>}
          {batch && <label>Last<input aria-label="Number of games" type="number" min={1} max={100} value={a.count} onChange={(e) => N.setAnnotateForm({ count: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} /> games</label>}
          {batch && (
            <label>Save into
              <select aria-label="Save into" value={target ?? ''} onChange={(e) => N.setAnnotateForm({ target: Number(e.target.value) })}>
                {writable.length === 0 && <option value="">No database open</option>}
                {writable.map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
              </select>
            </label>
          )}
          <label>Depth
            <select aria-label="Depth" value={st.depth} onChange={(e) => N.setAnnotateSettings({ depth: Number(e.target.value) })}>
              {N.DEPTHS.map((d) => <option key={d} value={d}>{d} plies{d === 15 ? ' (default)' : d <= 12 ? ' (quick)' : d >= 20 ? ' (deep, slow)' : ''}</option>)}
            </select>
          </label>
          <label>Annotate
            <select aria-label="Annotate" value={st.side} onChange={(e) => N.setAnnotateSettings({ side: e.target.value as typeof st.side })}>
              {SIDES.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
            </select>
          </label>
        </div>
        <label className="check"><input type="checkbox" checked={st.clean} onChange={(e) => N.setAnnotateSettings({ clean: e.target.checked })} /> Remove existing comments, symbols and variations first (clock times are kept)</label>
        <label className="check"><input type="checkbox" checked={st.skipBook} onChange={(e) => N.setAnnotateSettings({ skipBook: e.target.checked })} /> Don’t judge moves that are still in the opening book</label>
        <div className="form-actions">
          {a.running
            ? <button onClick={() => N.stopAnnotate()}>Stop</button>
            : <button className="primary" disabled={!ready} onClick={() => N.annotateGames()}>{batch ? `Annotate ${a.count} game${a.count === 1 ? '' : 's'}` : 'Annotate the game'}</button>}
          {p && <span className="dim">{p.games > 1 ? `Game ${p.game} of ${p.games}, ` : ''}position {p.ply + 1} of {p.plies || '…'}</span>}
        </div>
        {p && <div className="progress"><i style={{ width: `${((p.game - 1 + p.ply / Math.max(1, p.plies)) / p.games) * 100}%` }} /></div>}
        {a.error && <div className="error">{a.error}</div>}
      </div>
      {a.results.length > 0 && (
        <table className="stat-table clickable">
          <thead><tr><th>Game</th><th className="r">White ACPL</th><th className="r">Black ACPL</th><th className="r">?? / ? / ?!</th></tr></thead>
          <tbody>
            {a.results.map((r, i) => {
              const s = r.summary
              const count = (k: 'blunder' | 'mistake' | 'inaccuracy') => (s?.white?.[k] ?? 0) + (s?.black?.[k] ?? 0)
              return (
                <tr key={i} onClick={() => N.openAnnotated(r)} title={r.error ? r.error : 'Open the annotated game'}>
                  <td className="strong">{r.title}</td>
                  {r.error
                    ? <td colSpan={3} className="bad">{r.error}</td>
                    : <>
                        <td className="r">{s?.white ? Math.round(s.white.acpl) : '–'}</td>
                        <td className="r">{s?.black ? Math.round(s.black.acpl) : '–'}</td>
                        <td className="r">{count('blunder')} / {count('mistake')} / {count('inaccuracy')}</td>
                      </>}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

/** The strip over a game while the engine annotates it. */
export function AnnotateStrip({ tabId }: { tabId: string }) {
  const a = useStore((s) => (s.annotate.tabId === tabId ? s.annotate : null))
  if (!a?.progress) return null
  const p = a.progress
  return (
    <div className="save-bar annotate-strip">
      <span>Annotating: position {p.ply + 1} of {p.plies || '…'}</span>
      <div className="progress"><i style={{ width: `${(p.ply / Math.max(1, p.plies)) * 100}%` }} /></div>
      <button onClick={() => N.stopAnnotate()}>Stop</button>
    </div>
  )
}
