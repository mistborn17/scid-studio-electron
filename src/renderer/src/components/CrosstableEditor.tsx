import { useStore } from '../store'
import { Cell, Row, scoreText } from '../lib/crosstable'
import * as A from '../actions'

const mark = (s: number) => (s === 1 ? '1' : s === 0 ? '0' : '½')

/** The crosstable of one tournament: click a result to open that game. */
export function CrosstableEditor() {
  const ct = useStore((s) => s.crosstable)
  if (!ct) return <div className="empty-hint pad">Open a game from a database, then choose Game &gt; Tournament Crosstable.</div>
  const t = ct.table
  const where = [ct.event, ct.site && !/^\?*$/.test(ct.site) ? ct.site : ''].filter(Boolean).join(' · ')
  const open = (c: Cell) => A.openGame(ct.slot, c.n)
  return (
    <div className="crosstable">
      <div className="ct-head">
        <h2>{where}</h2>
        {t && <span className="dim">{t.rows.length} players · {t.games} games · {t.kind === 'allplay' ? 'all-play-all' : t.kind === 'swiss' ? `Swiss, ${t.rounds} rounds` : 'standings (too many rounds for a table)'}</span>}
      </div>
      {ct.loading && <span className="spinner" />}
      {ct.error && <div className="error pad">{ct.error}</div>}
      {t && !t.games && <div className="empty-hint pad">No finished games of this event are in the database.</div>}
      {t && t.games > 0 && (
        <div className="ct-scroll">
          <table className="ct">
            <thead>
              <tr>
                <th>#</th><th className="name">Player</th><th>Rating</th>
                {t.kind === 'allplay' ? t.rows.map((r) => <th key={r.rank} title={r.name}>{r.rank}</th>) : Array.from({ length: t.rounds }, (_, i) => <th key={i}>R{i + 1}</th>)}
                <th>Score</th><th title="Sonneborn-Berger">SB</th><th title="Performance rating">Perf</th>
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, i) => (
                <tr key={r.name}>
                  <td className="num">{r.rank}</td>
                  <td className="name">{r.name}</td>
                  <td className="num">{r.elo || ''}</td>
                  {r.cells.map((cs, j) => (t.kind === 'allplay' && i === j
                    ? <td key={j} className="self" />
                    : <td key={j} className="res">{cs.map((c) => <CellLink key={c.n} c={c} row={r} swiss={t.kind === 'swiss'} open={open} />)}</td>))}
                  <td className="num strong">{scoreText(r.score)}/{r.games}</td>
                  <td className="num">{r.sb.toFixed(2)}</td>
                  <td className="num">{r.perf || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function CellLink({ c, row, swiss, open }: { c: Cell; row: Row; swiss: boolean; open: (c: Cell) => void }) {
  const text = swiss ? `${c.opp + 1}${c.color}${mark(c.score)}` : mark(c.score)
  const cls = c.score === 1 ? 'win' : c.score === 0 ? 'loss' : 'draw'
  return (
    <button className={'link-btn ' + cls} title={`${row.name} with ${c.color === 'w' ? 'White' : 'Black'}: game ${c.n}`} onClick={() => open(c)}>{text}</button>
  )
}
