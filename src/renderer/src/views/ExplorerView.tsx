import { useEffect, useState } from 'react'
import { studio, ExplorerResult } from '../api'
import { useStore, focusGame, setState, getState } from '../store'
import * as A from '../actions'
import * as R from '../prepActions'
import { Section } from '../components/Section'
import { baseName } from '../lib/format'

const TOKEN_URL = 'https://lichess.org/account/oauth/token/create?description=Scid+Studio'

/** Lichess: connect an account, the opening explorer, and pulling your games. */
export function ExplorerView() {
  const [hasToken, setHasToken] = useState<boolean | null>(null)
  useEffect(() => { studio.lichess.hasToken().then(setHasToken) }, [])
  if (hasToken === false) return <Connect onDone={setHasToken} />
  return (
    <div className="view">
      <Section title="Opening explorer"><Explorer onNoToken={() => setHasToken(false)} /></Section>
      <Section title="Your games"><YourGames ready={hasToken === true} onForget={() => setHasToken(false)} /></Section>
    </div>
  )
}

function Connect({ onDone }: { onDone: (ok: boolean) => void }) {
  const [token, setToken] = useState('')
  const saveToken = async () => { const ok = await studio.lichess.setToken(token); setToken(''); onDone(ok) }
  return (
    <div className="view pad-view">
      <p className="dim">Connect your Lichess account to use the opening explorer, pull your new games automatically and review them. Lichess asks apps to use a personal access token. The token needs no permissions ticked.</p>
      <p><button onClick={() => studio.app.openExternal(TOKEN_URL)}>Create a token on lichess.org</button></p>
      <div className="token-row">
        <input type="password" placeholder="Paste the token here" value={token} onChange={(e) => setToken(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveToken() }} />
        <button className="primary" disabled={!token.trim()} onClick={saveToken}>Connect</button>
      </div>
      <p className="dim small">The token is stored encrypted on this computer.</p>
    </div>
  )
}

function YourGames({ ready, onForget }: { ready: boolean; onForget: () => void }) {
  const sync = useStore((s) => s.settings?.lichessSync)
  const syncing = useStore((s) => s.syncing)
  const [account, setAccount] = useState('')
  const [err, setErr] = useState('')
  const [base, setBase] = useState('')
  const user = sync?.username || account

  useEffect(() => {
    if (!ready) return
    studio.lichess.account().then((a) => {
      setAccount(a.username)
      if (!getState().settings?.lichessSync?.username && a.username) A.setSync({ username: a.username })
    }, (e) => setErr(A.errText(e)))
  }, [ready])
  useEffect(() => {
    if (sync?.base) setBase(sync.base)
    else if (user) studio.lichess.defaultSyncBase(user).then(setBase)
  }, [sync?.base, user])

  const chooseBase = async () => { const p = await studio.dialog.createBase(); if (p) A.setSync({ base: p }) }
  const forget = async () => { await studio.lichess.setToken(''); await A.setSync({ enabled: false }); onForget() }

  return (
    <div className="pad-view small-form">
      {err && <div className="error">{err}</div>}
      {account && <div className="dim">Connected as <span className="strong">{account}</span></div>}
      <label className="form-row">Player
        <input value={sync?.username ?? account} placeholder="Lichess username" onChange={(e) => A.setSync({ username: e.target.value.trim(), since: 0 })} />
      </label>
      <label className="form-row">Database
        <span className="base-pick" title={base}>{base ? baseName(base) : '…'}</span>
        <button onClick={chooseBase}>Change…</button>
      </label>
      <label className="check-row">
        <input type="checkbox" checked={!!sync?.enabled} disabled={!user} onChange={(e) => A.setSync({ enabled: e.target.checked })} />
        Pull new games automatically (on start and every 15 minutes)
      </label>
      <div className="form-actions">
        <button className="primary" disabled={!user || syncing} onClick={() => A.syncNow()}>{syncing ? 'Pulling…' : 'Pull new games now'}</button>
        <button onClick={() => A.openReviewTab()}>Review my games…</button>
        <button onClick={() => R.openPrep()}>Prepare for an opponent…</button>
      </div>
      {sync?.lastRun ? <div className="dim small">Last pull {new Date(sync.lastRun).toLocaleString()}: {sync.lastAdded ?? 0} new games.</div> : null}
      <div className="form-actions"><button className="link-btn" onClick={forget}>Disconnect Lichess</button></div>
    </div>
  )
}

/** Moves from the Lichess opening explorer: masters games or rated Lichess games. */
function Explorer({ onNoToken }: { onNoToken: () => void }) {
  const db = useStore((s) => s.settings?.explorerDb ?? 'masters')
  const g = useStore((s) => { const t = focusGame(s); return t ? { id: t.id, cursor: t.cursor, model: t.model } : null })
  const [data, setData] = useState<ExplorerResult | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!g) { setData(null); return }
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
        if (msg === 'NO_TOKEN') onNoToken()
        else setErr(msg.includes('net::') || msg.includes('fetch') ? 'Could not reach Lichess. Check your internet connection.' : msg)
      } finally { if (live) setLoading(false) }
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [db, g?.cursor, g?.model])

  const setDb = async (v: 'masters' | 'lichess') => setState({ settings: await studio.settings.set({ explorerDb: v }) })
  const total = data ? data.white + data.draws + data.black : 0
  return (
    <div>
      <div className="view-tools">
        <div className="seg">
          <button className={db === 'masters' ? 'on' : ''} onClick={() => setDb('masters')}>Masters</button>
          <button className={db === 'lichess' ? 'on' : ''} onClick={() => setDb('lichess')}>Lichess</button>
        </div>
        {loading && <span className="spinner" />}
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
