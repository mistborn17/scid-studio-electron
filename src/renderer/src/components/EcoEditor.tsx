import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { children, countOf, linesOf, nameOf, pathTo, rangeOf, whiteScore, EcoCount, EcoLine } from '../lib/eco'
import * as E from '../ecoActions'

/** White wins, draws and Black wins as one bar. */
function ResultBar({ c }: { c: EcoCount }) {
  const done = c[1] + c[2] + c[3]
  if (!done) return <span className="eco-bar empty" />
  const pct = (n: number) => `${(n / done) * 100}%`
  return (
    <span className="eco-bar" title={`White won ${c[1]}, drawn ${c[2]}, Black won ${c[3]}`}>
      <span className="w" style={{ width: pct(c[1]) }} />
      <span className="d" style={{ width: pct(c[2]) }} />
      <span className="b" style={{ width: pct(c[3]) }} />
    </span>
  )
}

/** Scid's opening codes from A to E99, with how often each was played in a database and how it scored. */
export function EcoEditor() {
  const eco = useStore((s) => s.eco)
  const bases = useStore((s) => s.bases)
  const [book, setBook] = useState<EcoLine[]>([])
  useEffect(() => { void E.ecoBook().then(setBook) }, [])
  const stats = eco.stats ?? {}
  const total = countOf(stats, '')[0]
  const code = eco.code
  const kids = children(code)
  const max = Math.max(1, ...kids.map((k) => countOf(stats, k)[0]))
  const here = countOf(stats, code)
  const score = whiteScore(here)
  return (
    <div className="eco-browser">
      <div className="eco-head">
        <h2>Openings by ECO code</h2>
        <label>
          Database{' '}
          <select aria-label="Database" value={eco.slot ?? ''} onChange={(e) => void E.loadEcoStats(e.target.value === '' ? null : Number(e.target.value))}>
            {eco.slot == null && <option value="">None</option>}
            {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
          </select>
        </label>
        {eco.stats && <span className="dim">{total.toLocaleString()} games{eco.none ? ` · ${eco.none.toLocaleString()} have no code` : ''}</span>}
        {eco.stats && eco.none > 0 && E.canClassify() && <button disabled={eco.loading} onClick={() => void E.classifyMissing()}>Add codes to those games</button>}
      </div>
      <nav className="eco-crumbs" aria-label="Where you are">
        {pathTo(code).map((p, i, all) => (
          <span key={p}>
            {i > 0 && <span className="sep"> › </span>}
            {i === all.length - 1 ? <b>{p || 'All'}</b> : <button className="link" onClick={() => E.setEcoCode(p)}>{p || 'All'}</button>}
          </span>
        ))}
        {code && <span className="dim"> {rangeOf(code)} · {nameOf(book, code)}</span>}
      </nav>
      {eco.loading && <span className="spinner" />}
      {eco.error && <div className="error pad">{eco.error}</div>}
      {eco.stats && (
        <div className="eco-summary">
          <span><b>{here[0].toLocaleString()}</b> games</span>
          {score != null && <span>White scores <b>{score}%</b></span>}
          <ResultBar c={here} />
          {here[0] > 0 && <button onClick={() => E.showEcoGames(code)}>Show games</button>}
        </div>
      )}
      {eco.stats && kids.length > 0 && (
        <table className="eco-table">
          <thead><tr><th>Code</th><th className="name">Opening</th><th>Games</th><th className="bar">Results</th><th>White</th></tr></thead>
          <tbody>
            {kids.map((k) => {
              const c = countOf(stats, k)
              const s = whiteScore(c)
              const name = nameOf(book, k)
              return (
                <tr key={k} className={c[0] ? 'go' : 'none'} onClick={() => E.setEcoCode(k)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') E.setEcoCode(k) }}>
                  <td className="code">{k.length < 3 ? rangeOf(k) : k}</td>
                  <td className="name">{name}</td>
                  <td className="num"><span className="eco-count" style={{ width: `${(c[0] / max) * 100}%` }} />{c[0].toLocaleString()}</td>
                  <td className="bar"><ResultBar c={c} /></td>
                  <td className="num">{s == null ? '' : `${s}%`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {code.length === 3 && (
        <div className="eco-lines">
          <h3>Lines under {code}</h3>
          {linesOf(book, code).length === 0 && <div className="empty-hint">The ECO file lists no lines for {code}.</div>}
          <ul>
            {linesOf(book, code).map((l) => (
              <li key={l.code + l.moves}>
                <span className="code">{l.code}</span>
                <span className="name">{l.name}</span>
                <span className="moves">{l.moves}</span>
                <button onClick={() => E.openEcoLine(l)}>Open</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
