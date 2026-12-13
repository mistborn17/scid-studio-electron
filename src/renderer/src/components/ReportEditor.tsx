import { useStore } from '../store'
import { Wdl, Card } from './PrepEditor'
import { Board } from './Board'
import { resultText, gameLine, decisiveShare, sharePct, count, ReportGame, PlayerRow } from '../lib/report'
import * as Rp from '../reportActions'

/** Everything a database says about one position: results, moves, players, years and key games. */
export function ReportEditor() {
  const r = useStore((s) => s.openingReport)
  const bases = useStore((s) => s.bases)
  const d = r.data
  return (
    <div className="review stats opening-report">
      <div className="review-form">
        <h2>Opening report</h2>
        <div className="form-grid">
          <label>Database
            <select aria-label="Database" value={r.slot ?? ''} onChange={(e) => void Rp.setReportSlot(Number(e.target.value))}>
              {r.slot == null && <option value="">None open</option>}
              {bases.filter((b) => b.numGames > 0).map((b) => <option key={b.slot} value={b.slot}>{b.name}</option>)}
            </select>
          </label>
        </div>
        <div className="form-actions">
          {r.loading ? <><span className="spinner" /><span className="dim">Reading the games…</span></> : <button onClick={() => void Rp.loadOpeningReport()}>Rebuild</button>}
          {d && !r.loading && <>
            <button onClick={Rp.showReportGames}>Show the {count(d.games)} games</button>
            <button onClick={() => void Rp.saveOpeningReport('pdf')}>Save as PDF</button>
            <button onClick={() => void Rp.saveOpeningReport('html')}>Save as web page</button>
          </>}
        </div>
        {r.error && <div className="error">{r.error}</div>}
        <p className="dim small">Built from the position of the game in front. Open another position and press ⌘⌥P (Game &gt; Opening Report) to report on it.</p>
      </div>
      {d && (
        <div className="report">
          <div className="or-head">
            <div className="or-board"><Board fen={d.fen} check={false} orientation="white" movableColor="none" onMove={() => {}} /></div>
            <div>
              <h2 className="or-title">{d.title}</h2>
              <div className="dim">{[d.eco, d.line || 'Start position'].filter(Boolean).join(' · ')}</div>
              <div className="dim">{count(d.games)} game{d.games === 1 ? '' : 's'} in {d.base}{d.capped ? ' (the first ones read)' : ''}, out of {count(d.baseGames)}</div>
              <div className="cards">
                <Card label="White scores" value={d.score == null ? '–' : `${d.score}%`} hint={`${d.results.white} won, ${d.results.draws} drawn, ${d.results.black} lost`} />
                <Card label="Decisive" value={decisiveShare(d) == null ? '–' : `${decisiveShare(d)}%`} hint={d.results.unfinished ? `${d.results.unfinished} unfinished` : undefined} />
                <Card label="Average rating" value={d.avgElo == null ? '–' : String(d.avgElo)} />
                <Card label="Moves to win, White / Black" value={d.length.white == null && d.length.black == null ? '–' : `${d.length.white ?? '–'} / ${d.length.black ?? '–'}`} hint={`Moves in White's and Black's wins. Draws last ${d.length.draws ?? '–'} moves.`} />
              </div>
            </div>
          </div>
          {!d.games && <p className="dim">No game in {d.base} reaches this position.</p>}
          {d.moves.length > 0 && (
            <>
              <h3>Moves played here</h3>
              <table className="stat-table">
                <thead><tr><th>Move</th><th className="r">Games</th><th className="r">Share</th><th className="bar-col">White / Draw / Black</th><th className="r">Score</th><th className="r">Avg rating</th><th className="r">Perf.</th><th className="r">Year</th></tr></thead>
                <tbody>
                  {d.moves.map((m) => {
                    const w = Math.max(0, m.score - m.draws / 2)
                    return (
                      <tr key={m.san}>
                        <td className="strong">{m.san}</td><td className="r">{count(m.total)}</td><td className="r">{sharePct(m.pct)}</td>
                        <td className="bar-col"><Wdl w={w} d={m.draws} l={Math.max(0, 100 - w - m.draws)} /></td>
                        <td className="r">{Math.round(m.score)}%</td><td className="r">{m.elo ?? ''}</td><td className="r">{m.perf ?? ''}</td><td className="r">{m.year ?? ''}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </>
          )}
          {d.years.length > 1 && (
            <>
              <h3>Over the years</h3>
              <table className="stat-table">
                <thead><tr><th>Period</th><th className="r">Games</th><th className="bar-col">White / Draw / Black</th><th className="r">White scores</th></tr></thead>
                <tbody>{d.years.map((y) => <tr key={y.name}><td>{y.name}</td><td className="r">{y.games}</td><td className="bar-col"><Wdl w={y.white} d={y.draws} l={y.black} /></td><td className="r">{y.score}%</td></tr>)}</tbody>
              </table>
            </>
          )}
          {(d.whitePlayers.length > 0 || d.blackPlayers.length > 0) && (
            <div className="or-two">
              <div><h3>Who plays it as White</h3><Players rows={d.whitePlayers} /></div>
              <div><h3>Who plays it as Black</h3><Players rows={d.blackPlayers} /></div>
            </div>
          )}
          <Games title="Games between the strongest players" games={d.best} />
          <Games title="Quickest wins" games={[...d.fastWhite, ...d.fastBlack]} />
          <Games title="Most recent games" games={d.recent} />
        </div>
      )}
    </div>
  )
}

function Players({ rows }: { rows: PlayerRow[] }) {
  return (
    <table className="stat-table">
      <thead><tr><th>Player</th><th className="r">Games</th><th className="r">Score</th><th className="r">Rating</th></tr></thead>
      <tbody>{rows.map((p) => <tr key={p.name}><td>{p.name}</td><td className="r">{p.games}</td><td className="r">{p.score}%</td><td className="r">{p.elo ?? ''}</td></tr>)}</tbody>
    </table>
  )
}

function Games({ title, games }: { title: string; games: ReportGame[] }) {
  if (!games.length) return null
  return (
    <>
      <h3>{title}</h3>
      <table className="stat-table clickable">
        <tbody>
          {games.map((g) => (
            <tr key={g.n} onClick={() => Rp.openReportGame(g.n)} title="Open the game at this position">
              <td className="strong">{gameLine(g)}</td><td className="r">{resultText(g.result)}</td><td className="r">{g.moves ? `${g.moves} moves` : ''}</td>
              <td className="dim">{/^[?\s]*$/.test(g.event) ? '' : g.event}</td><td className="dim">{g.date.replace(/\.\?\?/g, '')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
