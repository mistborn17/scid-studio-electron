import { useMemo } from 'react'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { useStore } from '../store'
import { Board } from './Board'
import { positionFromFen } from '../lib/game'
import { OPENINGS } from '../lib/learn'
import { drill, today, streak, bestStreak, calendar, progress, arrowOf, DailyData, DayLog } from '../lib/daily'
import { repStats } from '../lib/repertoire'
import * as Dy from '../dailyActions'
import * as Rep from '../repActions'

/** A short plan each day of opening lines and endgames, repeated on a growing schedule. */
export function DailyEditor() {
  const s = useStore((x) => x.daily)
  const data = s.data
  const d = s.drillId ? drill(s.drillId) : undefined
  const check = useMemo(() => (s.fen ? positionFromFen(s.fen).isCheck() : false), [s.fen])
  if (!data) return <div className="puzzle"><div className="puzzle-empty dim">Loading your training…</div></div>
  const shapes: DrawShape[] = s.hint ? [{ orig: arrowOf(s.fen, s.hint)[0] as Key, dest: arrowOf(s.fen, s.hint)[1] as Key, brush: s.mode === 'learn' ? 'blue' : 'green' }] : []
  const movable = d && (s.status === 'you' || s.status === 'wrong') && s.mode !== 'result' ? d.color : 'none'
  const tone = s.result ? (s.result.ok ? 'good' : 'bad') : s.status === 'wrong' ? 'bad' : ''
  return (
    <div className="puzzle daily">
      <div className="board-col"><div className="board-square">
        {d
          ? <Board fen={s.fen} lastMove={s.lastMove} check={check} orientation={d.color} shapes={shapes} resetKey={s.rev} movableColor={movable} onMove={Dy.dailyMove} />
          : <Today data={data} />}
      </div></div>
      <div className="puzzle-side">
        <h2>Daily training</h2>
        {d
          ? (
            <>
              <div className="daily-drill">
                <span className={'daily-tag ' + d.group}>{d.group === 'opening' ? 'Opening' : 'Endgame'}</span>
                <strong>{d.title}</strong> <span className="dim">as {d.color === 'white' ? 'White' : 'Black'}</span>
              </div>
              {s.result
                ? <div className={'puzzle-msg ' + tone} role="status">{s.result.text}</div>
                : <div className={'puzzle-msg ' + tone} role="status"><span className={'turn-dot ' + d.color} />{s.message}</div>}
              {s.error && <div className="error">{s.error}</div>}
              {s.note && <p className="daily-note">{s.note}</p>}
              <div className="form-actions">
                {s.mode === 'learn' && s.status === 'over' && <button className="primary" onClick={() => Dy.recall()}>Play it from memory</button>}
                {s.mode === 'result' && <button className="primary" onClick={() => void Dy.startNext()}>{Dy.nextInPlan() ? 'Next' : 'Finish'}</button>}
                {d.kind === 'line' && s.status === 'you' && !s.hint && s.mode !== 'result' && <button onClick={() => Dy.showMove()}>Show my move</button>}
                {d.kind === 'mate' && s.mode === 'mate' && s.status !== 'over' && <button onClick={() => void Dy.giveUp()}>Give up</button>}
                <a className="link-btn" onClick={() => Dy.openDrillLesson(d.id)}>Open the lesson</a>
                <a className="link-btn" onClick={() => Dy.leaveDrill()}>Back to today</a>
              </div>
              {d.kind === 'mate' && s.mode === 'mate' && <div className="dim small">Your moves: {s.myMoves} of {d.limit}.</div>}
            </>
          )
          : <Overview data={data} message={s.message} />}
        <Plan data={data} current={s.drillId} />
        <Stats data={data} />
        <Courses data={data} open={s.choosing} />
      </div>
    </div>
  )
}

/** What shows on the board's place before a drill starts. */
function Today({ data }: { data: DailyData }) {
  const { log } = today(data, Date.now())
  const left = log.plan.filter((id) => !log.done.includes(id)).length
  const n = streak(data, Date.now())
  return (
    <div className="daily-today">
      <div className="daily-big">{left ? `${left} to go today` : log.plan.length ? 'Done for today' : 'Nothing planned today'}</div>
      <div className="dim">{n ? `${n}-day streak` : 'Finish today\'s plan to start a streak.'}</div>
      <div className="form-actions">
        {left > 0 && <button className="primary" onClick={() => void Dy.startNext()}>{log.done.length ? 'Carry on' : 'Start today\'s training'}</button>}
        {left === 0 && <button onClick={() => void Dy.trainMore()}>Train more</button>}
      </div>
    </div>
  )
}

function Overview({ data, message }: { data: DailyData; message: string }) {
  const reps = useStore((x) => x.rep)
  const due = useMemo(() => (reps.loaded ? repStats(reps.cards, Date.now()).due : 0), [reps.loaded, reps.cards])
  return (
    <>
      <p className="dim small">Each day: the lines and endgames that are due, and a couple of new ones. New lines are shown with arrows first, then played once from memory. What you know comes back after 1 day, 3 days, then longer and longer.</p>
      {message && <div className="puzzle-msg" role="status">{message}</div>}
      {due > 0 && (
        <div className="puzzle-msg">
          {due} position{due === 1 ? ' is' : 's are'} due in your own repertoire. <a className="link-btn" onClick={() => Rep.openRep()}>Train them</a>
        </div>
      )}
      {data.courses.length === 0 && <div className="puzzle-msg">You aren't learning any openings yet. Pick some below.</div>}
    </>
  )
}

const label = (id: string) => { const d = drill(id); return d ? `${d.title}${d.group === 'opening' ? ` (${d.color === 'white' ? 'White' : 'Black'})` : ''}` : id }

function Plan({ data, current }: { data: DailyData; current: string | null }) {
  const { log } = today(data, Date.now())
  const known = new Set(data.cards.map((c) => c.id))
  if (!log.plan.length) return null
  const done = log.plan.filter((id) => log.done.includes(id)).length
  return (
    <div className="puzzle-download">
      <h3>Today · {done} of {log.plan.length}</h3>
      <div className="progress"><i style={{ width: `${(done / log.plan.length) * 100}%` }} /></div>
      <ul className="daily-plan">
        {log.plan.map((id) => {
          const isDone = log.done.includes(id)
          return (
            <li key={id} className={(isDone ? 'done ' : '') + (id === current ? 'on' : '')} onClick={() => Dy.startDrill(id)} title={isDone ? 'Play it again' : 'Start this one'}>
              <span className="daily-check">{isDone ? '✓' : '○'}</span>
              <span>{label(id)}</span>
              <span className="dim small">{drill(id)?.group === 'endgame' ? 'endgame' : ''}{!known.has(id) ? ' new' : ''}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Stats({ data }: { data: DailyData }) {
  const now = Date.now()
  const p = progress(data)
  const weeks = calendar(data, now, 12)
  return (
    <div className="puzzle-download">
      <h3>Progress</h3>
      <div className="cards puzzle-stats">
        <Card label="Day streak" value={String(streak(data, now))} hint={`Best: ${bestStreak(data)} days`} />
        <Card label="Openings learnt" value={`${p.openings.learnt}/${p.openings.total}`} />
        <Card label="Endgames learnt" value={`${p.endgames.learnt}/${p.endgames.total}`} />
      </div>
      <div className="daily-cal" aria-label="The last 12 weeks">
        {weeks.map((w, i) => (
          <div key={i} className="daily-week">
            {w.map((c) => <i key={c.key} title={title(c.key, data.days[c.key])} className={c.future ? 'future' : c.part == null ? '' : c.part >= 1 ? 'full' : c.part > 0 ? 'part' : 'none'} />)}
          </div>
        ))}
      </div>
      <div className="form-grid">
        <label>New each day
          <select value={data.newPerDay} onChange={(e) => void Dy.setLimits({ newPerDay: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label>Reviews at most
          <select value={data.reviewsPerDay} onChange={(e) => void Dy.setLimits({ reviewsPerDay: Number(e.target.value) })}>
            {[5, 8, 12, 20, 30, 50].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
    </div>
  )
}

function title(key: string, log?: DayLog) {
  if (!log || !log.plan.length) return key
  return `${key}: ${log.done.length} of ${log.plan.length} done, ${log.right} right, ${log.wrong} missed`
}

function Courses({ data, open }: { data: DailyData; open: boolean }) {
  const groups = useMemo(() => {
    const m = new Map<string, typeof OPENINGS>()
    for (const l of OPENINGS) m.set(l.group ?? '', [...(m.get(l.group ?? '') ?? []), l])
    return [...m.entries()]
  }, [])
  return (
    <div className="puzzle-download">
      <div className="view-tools">
        <h3>Openings I'm learning ({data.courses.length})</h3>
        <a className="link-btn" onClick={() => Dy.setChoosing(!open)}>{open ? 'Done' : 'Choose'}</a>
      </div>
      {!open && <p className="dim small">{data.courses.map(label).join(', ') || 'None yet.'} Every endgame lesson is in too.</p>}
      {open && groups.map(([g, ls]) => (
        <div key={g} className="daily-group">
          <div className="dim small">{g}</div>
          <table className="stat-table">
            <tbody>
              {ls.map((l) => (
                <tr key={l.id}>
                  <td title={l.summary}>{l.title}</td>
                  {(['white', 'black'] as const).map((c) => (
                    <td key={c} className="daily-pick">
                      <label><input type="checkbox" checked={data.courses.includes(`${l.id}:${c}`)} onChange={() => void Dy.toggleCourse(`${l.id}:${c}`)} /> {c === 'white' ? 'White' : 'Black'}</label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}

function Card({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="card" title={hint}><div className="card-value">{value}</div><div className="dim small">{label}</div></div>
}
