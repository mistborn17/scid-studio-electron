import { useEffect, useRef } from 'react'
import { useStore, setState, analysisFen } from '../store'
import { formatScore, formatNodes } from '../lib/format'
import { pvToSan } from '../lib/pv'
import * as A from '../actions'

export function Panel() {
  const tab = useStore((s) => s.panelTab)
  return (
    <div className="panel">
      <div className="panel-tabs">
        <button className={tab === 'engine' ? 'on' : ''} onClick={() => setState({ panelTab: 'engine' })}>ANALYSIS</button>
        <button className={tab === 'log' ? 'on' : ''} onClick={() => setState({ panelTab: 'log' })}>OUTPUT</button>
        <span className="grow" />
        <button className="icon" title="Close panel (⌘J)" onClick={() => setState({ panelOpen: false })}>✕</button>
      </div>
      {tab === 'engine' ? <EnginePanel /> : <LogPanel />}
    </div>
  )
}

function EnginePanel() {
  const on = useStore((s) => s.engineOn)
  const u = useStore((s) => s.engineUpdate)
  const err = useStore((s) => s.engineError)
  const target = useStore((s) => analysisFen(s))
  const fen = target?.fen
  const multiPv = useStore((s) => s.settings?.multiPv ?? 3)
  const hasEngine = useStore((s) => (s.settings?.engines.length ?? 0) > 0)
  const lines = on && u && u.fen === fen ? u.lines : []
  const top = lines[0]
  const wtm = fen?.split(' ')[1] === 'w'
  return (
    <div className="engine-panel">
      <div className="engine-head">
        <button className={'toggle' + (on ? ' on' : '')} onClick={() => A.toggleEngine()} disabled={!hasEngine} title="Start or stop analysis (⌘E)">{on ? '■ Stop' : '▶ Analyse'}</button>
        <span className="strong">{on && u ? u.engineName : hasEngine ? 'Engine idle' : 'No engine configured'}</span>
        {top && <span className="dim">depth {top.depth}{top.seldepth ? `/${top.seldepth}` : ''} · {formatNodes(top.nps)} n/s · {formatNodes(top.nodes)} nodes</span>}
        <span className="grow" />
        <span className="dim">lines</span>
        <button className="icon" onClick={() => A.setMultiPv(multiPv - 1)}>－</button>
        <span className="mono">{multiPv}</span>
        <button className="icon" onClick={() => A.setMultiPv(multiPv + 1)}>＋</button>
        {!hasEngine && <button onClick={() => A.addEngineDialog()}>Add engine…</button>}
      </div>
      {err && <div className="error pad">{err}</div>}
      <div className="engine-lines">
        {fen && lines.map((l) => (
          <div key={l.multipv} className="pv">
            <span className={'score' + ((l.mate ?? l.scoreCp ?? 0) * (wtm ? 1 : -1) >= 0 ? ' pos' : ' neg')}>{formatScore(l.scoreCp, l.mate, !!wtm)}</span>
            <span className="moves">
              {pvToSan(fen, l.pv).map((m, i) => (
                <span key={i} className={'pvm' + (target?.game ? '' : ' static')} onClick={() => { if (target?.game) A.playUciLine(m.ucis) }}>{m.label && <span className="num">{m.label}</span>}{m.san}</span>
              ))}
            </span>
          </div>
        ))}
        {on && fen && !lines.length && <div className="dim pad">Thinking…</div>}
        {!on && <div className="dim pad">Press ⌘E or Analyse to run the engine on the board position.</div>}
      </div>
    </div>
  )
}

function LogPanel() {
  const logs = useStore((s) => s.logs)
  const ref = useRef<HTMLPreElement>(null)
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight) }, [logs])
  return <pre className="log" ref={ref}>{logs.join('\n')}</pre>
}
