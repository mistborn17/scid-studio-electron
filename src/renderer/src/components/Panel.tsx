import { useEffect, useRef } from 'react'
import { useStore, setState, analysisFen } from '../store'
import { formatScore, formatNodes } from '../lib/format'
import { pvToSan } from '../lib/pv'
import * as A from '../actions'
import type { EngineLine } from '../api'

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
  const on2 = useStore((s) => s.engine2On)
  const u = useStore((s) => s.engineUpdate)
  const u2 = useStore((s) => s.engine2Update)
  const err = useStore((s) => s.engineError)
  const err2 = useStore((s) => s.engine2Error)
  const target = useStore((s) => analysisFen(s))
  const fen = target?.fen
  const multiPv = useStore((s) => s.settings?.multiPv ?? 3)
  const engines = useStore((s) => s.settings?.engines ?? [])
  const second = useStore((s) => (s.settings ? A.secondEngineConfig(s) : undefined))
  const hasEngine = engines.length > 0
  const lines = on && u && u.fen === fen ? u.lines : []
  const lines2 = on2 && u2 && u2.fen === fen ? u2.lines : []
  const top = lines[0]
  const top2 = lines2[0]
  const agree = top?.pv[0] && top2?.pv[0] ? top.pv[0] === top2.pv[0] : null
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
        {hasEngine && <button className={on2 ? 'on' : ''} onClick={() => A.toggleEngine2()} title="Run a second engine on the same position (⌘⌥E)">{on2 ? 'Hide second engine' : '＋ Second engine'}</button>}
        {!hasEngine && <button onClick={() => A.addEngineDialog()}>Add engine…</button>}
      </div>
      {err && <div className="error pad">{err}</div>}
      <div className={'engine-lines' + (on2 ? ' half' : '')}>
        <Lines fen={fen} lines={lines} game={!!target?.game} />
        {on && fen && !lines.length && <div className="dim pad">Thinking…</div>}
        {!on && <div className="dim pad">Press ⌘E or Analyse to run the engine on the board position.</div>}
      </div>
      {on2 && (
        <div className="engine-second" role="region" aria-label="Second engine analysis">
          <div className="engine-head">
            <span className="badge2">2</span>
            <select aria-label="Second engine" value={second?.id ?? ''} onChange={(e) => A.setSecondEngine(e.target.value)}>
              {engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            {top2 && <span className="dim">depth {top2.depth}{top2.seldepth ? `/${top2.seldepth}` : ''} · {formatNodes(top2.nps)} n/s</span>}
            {agree != null && <span className={'agree ' + (agree ? 'yes' : 'no')} title="Whether the two engines want the same move">{agree ? 'Same best move' : 'Different best move'}</span>}
            <span className="grow" />
            <button className="icon" title="Stop the second engine" onClick={() => A.stopEngine2()}>✕</button>
          </div>
          {err2 && <div className="error pad">{err2}</div>}
          <div className="engine-lines half">
            <Lines fen={fen} lines={lines2} game={!!target?.game} />
            {fen && !lines2.length && <div className="dim pad">Thinking…</div>}
          </div>
        </div>
      )}
    </div>
  )
}

function Lines({ fen, lines, game }: { fen?: string; lines: EngineLine[]; game: boolean }) {
  if (!fen) return null
  const wtm = fen.split(' ')[1] === 'w'
  return (
    <>
      {lines.map((l) => (
        <div key={l.multipv} className="pv">
          <span className={'score' + ((l.mate ?? l.scoreCp ?? 0) * (wtm ? 1 : -1) >= 0 ? ' pos' : ' neg')}>{formatScore(l.scoreCp, l.mate, wtm)}</span>
          <span className="moves">
            {pvToSan(fen, l.pv).map((m, i) => (
              <span key={i} className={'pvm' + (game ? '' : ' static')} onClick={() => { if (game) A.playUciLine(m.ucis) }}>{m.label && <span className="num">{m.label}</span>}{m.san}</span>
            ))}
          </span>
        </div>
      ))}
    </>
  )
}

function LogPanel() {
  const logs = useStore((s) => s.logs)
  const ref = useRef<HTMLPreElement>(null)
  const stick = useRef(true)
  useEffect(() => { if (stick.current) ref.current?.scrollTo(0, ref.current.scrollHeight) }, [logs])
  const onScroll = () => { const el = ref.current; if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24 }
  return <pre className="log" ref={ref} onScroll={onScroll}>{logs.join('\n')}</pre>
}
