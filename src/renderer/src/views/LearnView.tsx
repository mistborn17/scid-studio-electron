import { useEffect, useState } from 'react'
import { studio, TablebaseResult, WikiPage } from '../api'
import { useStore, focusGame } from '../store'
import { Section } from '../components/Section'
import { OPENINGS, ENDGAMES, FREE_BOOKS, WEB_COURSES, Lesson, FreeBook } from '../lib/learn'
import * as A from '../actions'
import * as P from '../puzzleActions'
import { NEW_STATS } from '../lib/puzzle'

function Puzzles() {
  const mine = useStore((s) => s.puzzle.mine)
  const rating = useStore((s) => (s.settings?.puzzleStats ?? NEW_STATS).rating)
  useEffect(() => { void P.refreshPuzzleStatus() }, [])
  return (
    <div className="pad">
      <p className="dim">Your puzzle rating is {rating}.</p>
      <div className="form-actions">
        <button className="primary" onClick={() => P.openPuzzles()}>Solve puzzles</button>
        <button onClick={() => P.openPuzzles('mine')} disabled={!mine} title={mine ? '' : 'Review your games first: the positions where you went wrong are saved here'}>My mistakes ({mine})</button>
      </div>
    </div>
  )
}

/** Opening theory and endgame help for the position on the board, plus lessons and free books. */
export function LearnView() {
  return (
    <div className="view learn">
      <Section title="Puzzles"><Puzzles /></Section>
      <Section title="Opening theory"><OpeningTheory /></Section>
      <Section title="Endgame tablebase"><Tablebase /></Section>
      <Section title="Opening lessons" collapsed><LessonList lessons={OPENINGS} /></Section>
      <Section title="Endgame lessons"><LessonList lessons={ENDGAMES} /></Section>
      <Section title="Free books" collapsed><BookList books={FREE_BOOKS} /></Section>
      <Section title="Free courses on the web" collapsed><BookList books={WEB_COURSES} /></Section>
    </div>
  )
}

function useDebounced<T>(fn: () => Promise<T>, deps: unknown[], skip: boolean) {
  const [data, setData] = useState<T | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (skip) { setData(null); setErr(''); setLoading(false); return }
    let live = true
    setLoading(true)
    const t = setTimeout(async () => {
      try { const r = await fn(); if (live) { setData(r); setErr('') } } catch (e) { if (live) { setData(null); setErr(A.errText(e)) } } finally { if (live) setLoading(false) }
    }, 300)
    return () => { live = false; clearTimeout(t) }
  }, deps)
  return { data, err, loading }
}

function OpeningTheory() {
  const g = useStore((s) => { const t = focusGame(s); return t ? { cursor: t.cursor, model: t.model } : null })
  const sans = g && g.model.isStandardStart ? g.model.path(g.cursor).map((n) => n.san) : null
  const key = sans?.join(' ') ?? null
  const { data, err, loading } = useDebounced<WikiPage | null>(() => studio.lichess.wikibook(sans!), [key], key == null)
  if (!g) return <div className="empty-hint pad">Open or start a game to read about its opening.</div>
  if (!sans) return <div className="empty-hint pad">This game doesn't start from the usual position.</div>
  return (
    <div className="pad wiki">
      {loading && <span className="spinner" />}
      {err && <div className="error">{err}</div>}
      {!loading && !err && !data && <div className="empty-hint">Wikibooks has no page for this exact move order.</div>}
      {data && (
        <>
          <div className="strong">{data.title.replace(/^Chess Opening Theory\/?/, '') || 'Chess Opening Theory'}</div>
          {data.blocks.slice(0, 14).map((b, i) => (b.kind === 'h' ? <h4 key={i}>{b.text}</h4> : <p key={i}>{b.text}</p>))}
          <p className="small dim">
            From Wikibooks' Chess Opening Theory, CC BY-SA 4.0. <a onClick={() => studio.app.openExternal(data.url)}>Read the full page</a>
          </p>
        </>
      )}
    </div>
  )
}

const VERDICT: Record<string, string> = {
  win: 'Win', 'syzygy-win': 'Win', 'maybe-win': 'Win or draw', 'cursed-win': 'Win, but too slow for the 50-move rule',
  draw: 'Draw', 'blessed-loss': 'Loss, saved by the 50-move rule', 'maybe-loss': 'Loss or draw', 'syzygy-loss': 'Loss', loss: 'Loss', unknown: 'Unknown'
}
/** A move's category is from the opponent's side after it, so flip it to the mover's. */
const FLIP: Record<string, string> = { win: 'loss', loss: 'win', 'syzygy-win': 'syzygy-loss', 'syzygy-loss': 'syzygy-win', 'maybe-win': 'maybe-loss', 'maybe-loss': 'maybe-win', 'cursed-win': 'blessed-loss', 'blessed-loss': 'cursed-win', draw: 'draw', unknown: 'unknown' }
const tone = (c: string) => (/win/.test(c) ? 'good' : /loss/.test(c) ? 'bad' : 'even')

function Tablebase() {
  const fen = useStore((s) => focusGame(s)?.cursor.fen ?? null)
  const tabId = useStore((s) => focusGame(s)?.id ?? null)
  const practice = useStore((s) => s.practice)
  const pieces = fen ? A.pieceCount(fen) : 0
  const { data, err, loading } = useDebounced<TablebaseResult>(() => studio.lichess.tablebase(fen!), [fen], !fen || pieces > 7)
  if (!fen) return <div className="empty-hint pad">Open or start a game to look up an endgame.</div>
  if (pieces > 7) return <div className="empty-hint pad">The tablebase knows every position with up to 7 pieces. This one has {pieces}.</div>
  const side = A.sideToMove(fen) === 'white' ? 'White' : 'Black'
  const practising = practice && practice.tabId === tabId
  return (
    <div className="tb">
      <div className="pad-row">
        {loading && <span className="spinner" />}
        {data && (
          <span className={'tb-verdict ' + tone(data.category)}>
            {data.checkmate ? 'Checkmate' : data.stalemate ? 'Stalemate' : data.insufficientMaterial ? 'Draw: not enough material' : `${VERDICT[data.category] ?? data.category} for ${side}`}
            {data.dtm != null && !data.checkmate ? ` · mate in ${Math.ceil(Math.abs(data.dtm) / 2)}` : ''}
          </span>
        )}
        <span className="grow" />
        {practising
          ? <button onClick={() => A.stopPractice()}>Stop practice</button>
          : <button title="The computer answers your moves with perfect play" onClick={() => A.startPractice()}>Practise as {side}</button>}
      </div>
      {err && <div className="error pad">{err}</div>}
      {data && data.moves.length > 0 && (
        <table className="stat-table">
          <tbody>
            {data.moves.map((m) => {
              const c = FLIP[m.category] ?? m.category
              return (
                <tr key={m.uci} onClick={() => A.playUci(m.uci)}>
                  <td className="mono strong">{m.san}</td>
                  <td className={'tb-cat ' + tone(c)}>{m.checkmate ? 'Checkmate' : m.stalemate ? 'Stalemate' : VERDICT[c] ?? c}</td>
                  <td className="r dim">{m.dtm != null ? `mate ${Math.ceil(Math.abs(m.dtm) / 2)}` : m.dtz != null ? `DTZ ${Math.abs(m.dtz)}` : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

function LessonList({ lessons }: { lessons: Lesson[] }) {
  return (
    <div className="lessons">
      {lessons.map((l, i) => [
        l.group && l.group !== lessons[i - 1]?.group && <div key={`g-${l.group}`} className="lesson-group">{l.group}</div>,
        <div key={l.id} className="lesson" onClick={() => A.openLesson(l)} title="Open the lesson">
          <div className="lesson-title">
            <span className="strong">{l.title}</span>
            {l.practice && <button className="link-btn" title="Play it out against perfect defence" onClick={(e) => { e.stopPropagation(); A.practiseLesson(l) }}>Practise</button>}
          </div>
          <div className="dim small">{l.summary}</div>
        </div>
      ])}
    </div>
  )
}

function BookList({ books }: { books: FreeBook[] }) {
  return (
    <div className="lessons">
      {books.map((b) => (
        <div key={b.url} className="lesson" onClick={() => studio.app.openExternal(b.url)} title={b.url}>
          <div className="lesson-title"><span className="strong">{b.title}</span><span className="dim small">{b.author}{b.year ? `, ${b.year}` : ''}</span></div>
          <div className="dim small">{b.about}</div>
        </div>
      ))}
    </div>
  )
}
