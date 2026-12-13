import { useEffect, useState } from 'react'
import { normalizeMove } from 'chessops/chess'
import { makeSan } from 'chessops/san'
import { parseUci } from 'chessops/util'
import { studio } from '../api'
import { useStore, focusGame, setState } from '../store'
import { positionFromFen } from '../lib/game'
import { polyglotKey, polyglotMoveToUci } from '../lib/polyglot'
import { baseName } from '../lib/format'
import * as A from '../actions'

interface BookMove { uci: string; san: string; weight: number; pct: number }

/** Polyglot (.bin) opening book moves for the position on the board. */
export function BooksView() {
  const books = useStore((s) => s.settings?.books ?? [])
  const active = useStore((s) => s.activeBook)
  const fen = useStore((s) => focusGame(s)?.cursor.fen ?? null)
  const [moves, setMoves] = useState<BookMove[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!active || !fen) { setMoves(null); return }
    let live = true
    ;(async () => {
      try {
        const pos = positionFromFen(fen)
        const raw = await studio.book.lookup(active, polyglotKey(pos))
        const total = raw.reduce((a, r) => a + r.weight, 0) || 1
        const seen = new Set<string>()
        const out: BookMove[] = []
        for (const r of raw.sort((a, b) => b.weight - a.weight)) {
          const uci = polyglotMoveToUci(r.move)
          const m = parseUci(uci)
          if (!m) continue
          const nm = normalizeMove(pos, m)
          if (!pos.isLegal(nm)) continue
          const san = makeSan(pos, nm)
          if (seen.has(san)) continue
          seen.add(san)
          out.push({ uci, san, weight: r.weight, pct: (100 * r.weight) / total })
        }
        if (live) { setMoves(out); setErr('') }
      } catch (e) { if (live) setErr(A.errText(e)) }
    })()
    return () => { live = false }
  }, [active, fen])

  return (
    <div className="view">
      <div className="view-tools">
        <select value={active ?? ''} onChange={(e) => setState({ activeBook: e.target.value })}>
          {books.map((b) => <option key={b} value={b}>{baseName(b).replace(/\.bin$/i, '')}</option>)}
          {!books.length && <option value="">No books yet</option>}
        </select>
        <button className="icon" title="Add opening books" onClick={() => A.addBooksDialog()}>＋</button>
        {active && <button className="icon" title="Remove this book from the list" onClick={() => A.removeBook(active)}>－</button>}
      </div>
      {err && <div className="error pad">{err}</div>}
      {!fen && <div className="empty-hint pad">Open or start a game to see book moves.</div>}
      {fen && moves && moves.length === 0 && <div className="empty-hint pad">Out of book.</div>}
      {fen && moves && moves.length > 0 && (
        <table className="stat-table">
          <thead><tr><th>Move</th><th className="bar-col">Weight</th><th className="r">%</th></tr></thead>
          <tbody>
            {moves.map((m) => (
              <tr key={m.uci} onClick={() => A.playUci(m.uci)}>
                <td className="mono strong">{m.san}</td>
                <td className="bar-col"><div className="weight"><i style={{ width: `${m.pct}%` }} /></div></td>
                <td className="r">{m.pct.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="view-foot dim">Polyglot .bin books. Scid's own books are added on first run.</div>
    </div>
  )
}
