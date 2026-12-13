import { useEffect, useState } from 'react'
import { studio } from '../api'
import { useStore, setState } from '../store'
import { baseName } from '../lib/format'
import * as A from '../actions'

export function DatabasesView() {
  const bases = useStore((s) => s.bases)
  const recent = useStore((s) => s.settings?.recentBases ?? [])
  const activeSlot = useStore((s) => { const t = s.tabs.find((x) => x.id === s.activeId); return t?.kind === 'list' ? t.slot : null })
  const err = useStore((s) => s.scidError)
  const [samples, setSamples] = useState<string[]>([])
  useEffect(() => { studio.app.samples().then((s) => setSamples(s.bases)) }, [])
  const openFiles = new Set(bases.map((b) => b.file))
  const notOpen = (p: string) => !openFiles.has(p.replace(/\.si4$/i, '')) && !openFiles.has(p)

  return (
    <div className="view">
      <div className="view-tools">
        <button onClick={() => A.openBaseDialog()}>Open…</button>
        <button onClick={() => A.createBaseDialog()}>New…</button>
        <button onClick={() => A.importPgnInto()}>Import PGN…</button>
      </div>
      {err && <div className="error pad">{err}</div>}
      <Section title="Open">
        {bases.map((b) => (
          <div key={b.slot} className={'item' + (activeSlot === b.slot ? ' active' : '')} onClick={() => A.openList(b.slot)} title={b.file}>
            <span className="ico">{b.clipbase ? '📋' : '🗄'}</span>
            <span className="label">{b.name}</span>
            {b.readOnly && <span className="badge">read-only</span>}
            <span className="dim">{b.numGames.toLocaleString()}</span>
            {!b.clipbase && (
              <span className="actions">
                <button className="icon" title="Use for opening tree" onClick={(e) => { e.stopPropagation(); setState({ treeSlot: b.slot }); A.openView('tree') }}>🌳</button>
                <button className="icon" title="Close database" onClick={(e) => { e.stopPropagation(); A.closeBase(b.slot) }}>✕</button>
              </span>
            )}
          </div>
        ))}
      </Section>
      {recent.filter(notOpen).length > 0 && (
        <Section title="Recent">
          {recent.filter(notOpen).map((p) => (
            <div key={p} className="item" onClick={() => A.openBase(p)} title={p}>
              <span className="ico">🕘</span><span className="label">{baseName(p)}</span>
            </div>
          ))}
        </Section>
      )}
      {samples.filter(notOpen).length > 0 && (
        <Section title="Bundled with Scid" collapsed>
          {samples.filter(notOpen).map((p) => (
            <div key={p} className="item" onClick={() => A.openBase(p)} title={p}>
              <span className="ico">📦</span><span className="label">{baseName(p)}</span>
            </div>
          ))}
        </Section>
      )}
    </div>
  )
}

function Section({ title, children, collapsed }: { title: string; children: React.ReactNode; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed)
  return (
    <div className="section">
      <div className="section-head" onClick={() => setOpen(!open)}><span className={'chev' + (open ? ' open' : '')}>›</span>{title}</div>
      {open && <div className="section-body">{children}</div>}
    </div>
  )
}
