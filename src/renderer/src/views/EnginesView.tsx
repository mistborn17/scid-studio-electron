import { useStore, setState } from '../store'
import * as A from '../actions'

export function EnginesView() {
  const engines = useStore((s) => s.settings?.engines ?? [])
  const active = useStore((s) => s.activeEngine)
  const on = useStore((s) => s.engineOn)
  const multiPv = useStore((s) => s.settings?.multiPv ?? 3)
  return (
    <div className="view">
      <div className="view-tools">
        <button onClick={() => A.addEngineDialog()}>Add engine…</button>
        <button className={on ? 'primary on' : 'primary'} disabled={!engines.length} onClick={() => A.toggleEngine()}>{on ? 'Stop analysis' : 'Analyse'}</button>
      </div>
      {!engines.length && (
        <div className="empty-hint pad">
          No engine yet. Add any UCI engine. Stockfish is free from stockfishchess.org, or with Homebrew: <code>brew install stockfish</code>. Scid vs. Mac's bundled engines also work.
        </div>
      )}
      {engines.map((e) => (
        <div key={e.id} className={'item' + (active === e.id ? ' active' : '')} onClick={() => { setState({ activeEngine: e.id }); if (on) A.startEngine() }} title={e.path.startsWith('builtin:') ? 'Bundled with Scid Studio. It runs as WebAssembly, so a native Stockfish is faster.' : e.path}>
          <span className="ico">{active === e.id ? '◉' : '○'}</span>
          <span className="label">{e.name}</span>
          <span className="actions"><button className="icon" title="Remove" onClick={(ev) => { ev.stopPropagation(); A.removeEngine(e.id) }}>✕</button></span>
        </div>
      ))}
      {engines.length > 0 && (
        <div className="field-row">
          <span>Lines (MultiPV)</span>
          <button className="icon" onClick={() => A.setMultiPv(multiPv - 1)}>－</button>
          <span className="mono">{multiPv}</span>
          <button className="icon" onClick={() => A.setMultiPv(multiPv + 1)}>＋</button>
        </div>
      )}
    </div>
  )
}
