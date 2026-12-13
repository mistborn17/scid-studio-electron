import { useEffect, useState } from 'react'
import { studio, ExplorerResult } from '../api'
import { useStore, focusGame, setState } from '../store'
import * as A from '../actions'

const TOKEN_URL = 'https://lichess.org/account/oauth/token/create?description=Scid+Studio'

/** Moves from the Lichess opening explorer: masters games or rated Lichess games. */
export function ExplorerView() {
  const db = useStore((s) => s.settings?.explorerDb ?? 'masters')
  const g = useStore((s) => { const t = focusGame(s); return t ? { id: t.id, cursor: t.cursor, model: t.model } : null })
  const [hasToken, setHasToken] = useState<boolean | null>(null)
  const [token, setToken] = useState('')
  const [data, setData] = useState<ExplorerResult | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => { studio.lichess.hasToken().then(setHasToken) }, [])

  useEffect(() => {
    if (!hasToken || !g) { setData(null); return }
    let live = true
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const play = g.model.path(g.cursor).map((n) => n.uci)
        const r = await studio.lichess.explorer(db, g.model.startFen, play)
        if (live) { setData(r); setErr('') }
      } catch (e) {
        const msg = A.errText(e)
        if (!live) return
        if (msg === 'NO_TOKEN') setHasToken(false)
        else setErr(msg.includes('net::') || msg.includes('fetch') ? 'Could not reach Lichess. Check your internet connection.' : msg)
      } finally { if (live) setLoading(false) }
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [db, hasToken, g?.cursor, g?.model])

  const setDb = async (v: 'masters' | 'lichess') => setState({ settings: await studio.settings.set({ explorerDb: v }) })
  const saveToken = async () => { const ok = await studio.lichess.setToken(token); setToken(''); setHasToken(ok) }
  const forget = async () => { await studio.lichess.setToken(''); setHasToken(false); setData(null) }

  if (hasToken === false) {
    return (
      <div className="view pad-view">
        <p className="dim">The Lichess opening explorer shows what masters and Lichess players chose in this position. Lichess asks apps to use a personal access token for it. The token needs no permissions ticked.</p>
        <p><button onClick={() => studio.app.openExternal(TOKEN_URL)}>Create a token on lichess.org</button></p>
        <div className="token-row">
          <input type="password" placeholder="Paste the token here" value={token} onChange={(e) => setToken(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveToken() }} />
          <button className="primary" disabled={!token.trim()} onClick={saveToken}>Save</button>
        </div>
        <p className="dim small">The token is stored encrypted on this computer.</p>
      </div>
    )
  }

  const total = data ? data.white + data.draws + data.black : 0
  return (
    <div className="view">
      <div className="view-tools">
        <div className="seg">
          <button className={db === 'masters' ? 'on' : ''} onClick={() => setDb('masters')}>Masters</button>
          <button className={db === 'lichess' ? 'on' : ''} onClick={() => setDb('lichess')}>Lichess</button>
        </div>
        {loading && <span className="spinner" />}
        <span className="grow" />
        <button className="icon" title="Forget the Lichess token" onClick={forget}>⎋</button>
      </div>
      {data?.opening && <div className="opening-name pad"><span className="mono">{data.opening.eco}</span> {data.opening.name}</div>}
      {!g && <div className="empty-hint pad">Open or start a game to see what was played here.</div>}
      {err && <div className="error pad">{err}</div>}
      {g && data && data.moves.length === 0 && !loading && !err && <div className="empty-hint pad">No {db === 'masters' ? 'master' : 'Lichess'} games reach this position.</div>}
      {g && data && data.moves.length > 0 && (
        <table className="stat-table">
          <thead><tr><th>Move</th><th className="r">Games</th><th className="bar-col">White / Draw / Black</th><th className="r">Elo</th></tr></thead>
          <tbody>
            {data.moves.map((m) => {
              const n = m.white + m.draws + m.black || 1
              const w = (m.white / n) * 100, d = (m.draws / n) * 100, b = 100 - w - d
              return (
                <tr key={m.uci} onClick={() => A.playUci(m.uci)}>
                  <td className="mono strong">{m.san}</td>
                  <td className="r">{n.toLocaleString()} <span className="dim">{total ? Math.round((n / total) * 100) : 0}%</span></td>
                  <td className="bar-col"><div className="wdl"><i className="w" style={{ width: `${w}%` }}>{w >= 18 ? Math.round(w) : ''}</i><i className="d" style={{ width: `${d}%` }}>{d >= 18 ? Math.round(d) : ''}</i><i className="b" style={{ width: `${b}%` }}>{b >= 18 ? Math.round(b) : ''}</i></div></td>
                  <td className="r dim">{m.averageRating ?? ''}</td>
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
