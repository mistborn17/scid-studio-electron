import { memo, useMemo, useState, MouseEvent } from 'react'
import { useStore } from '../store'
import type { GameModel, MoveNode } from '../lib/game'
import { moveLabel } from '../lib/game'
import { mainline, terminalScore } from '../lib/review'
import { parseAnnot, winChance, evalText, WhiteEval } from '../lib/annot'
import * as A from '../actions'

const W = 1000
const H = 100

interface Point { node: MoveNode; ev?: WhiteEval; v?: number }

/** The score after each main-line move: from its [%eval], or from the result when the move ends the game. */
export function graphPoints(model: GameModel): Point[] {
  return mainline(model).slice(1).map((node) => {
    const ev = parseAnnot(node.comment).eval
    if (ev) return { node, ev, v: winChance(ev) }
    const end = terminalScore(node.fen)
    if (end) {
      const whiteToMove = node.fen.split(' ')[1] === 'w'
      const v = end.mate === 0 ? (whiteToMove ? -1 : 1) : 0
      return { node, v, ev: end.mate === 0 ? { mate: 0 } : { cp: 0 } }
    }
    return { node }
  })
}

const NAG_CLASS: Record<number, string> = { 4: 'blunder', 2: 'mistake', 6: 'inaccuracy' }

/**
 * A chart of who was better through the game, like the one under a Lichess analysis.
 * White's chances grow up from the bottom. Click anywhere to go to that move.
 */
export const EvalGraph = memo(function EvalGraph({ model, rev, cursorId, tabId }: { model: GameModel; rev: number; cursorId: number; tabId: string }) {
  const job = useStore((s) => (s.gameEval?.tabId === tabId ? s.gameEval : null))
  const [hover, setHover] = useState<number | null>(null)
  const points = useMemo(() => graphPoints(model), [model, rev])
  const scored = points.filter((p) => p.v != null).length
  if (points.length < 2) return null

  const x = (i: number) => (points.length === 1 ? 0 : (i / (points.length - 1)) * W)
  const y = (v: number) => H / 2 - (v * H) / 2
  const known = points.map((p, i) => [i, p.v] as const).filter((p): p is readonly [number, number] => p[1] != null)
  const line = known.map(([i, v]) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const area = known.length ? `${x(known[0][0]).toFixed(1)},${H} ${line} ${x(known[known.length - 1][0]).toFixed(1)},${H}` : ''
  const cursorIndex = points.findIndex((p) => p.node.id === cursorId)
  const missing = points.length - scored

  const indexAt = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (!r.width) return null
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    return Math.round(f * (points.length - 1))
  }
  const shown = hover ?? (cursorIndex >= 0 ? cursorIndex : null)
  const label = shown != null ? points[shown] : null

  return (
    <div className="eval-graph">
      {scored > 0 && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="Evaluation graph"
          onMouseMove={(e) => setHover(indexAt(e))}
          onMouseLeave={() => setHover(null)}
          onClick={(e) => { const i = indexAt(e); if (i != null) A.setCursor(points[i].node, tabId) }}
        >
          <rect className="eg-black" x="0" y="0" width={W} height={H} />
          {area && <polygon className="eg-white" points={area} />}
          <line className="eg-mid" x1="0" x2={W} y1={H / 2} y2={H / 2} />
          {line && <polyline className="eg-line" points={line} />}
          {points.map((p, i) => {
            const kind = p.node.nags.map((n) => NAG_CLASS[n]).find(Boolean)
            return kind && p.v != null ? <circle key={p.node.id} className={`eg-dot ${kind}`} cx={x(i)} cy={y(p.v)} r="3.5" /> : null
          })}
          {cursorIndex >= 0 && <line className="eg-cursor" x1={x(cursorIndex)} x2={x(cursorIndex)} y1="0" y2={H} />}
          {hover != null && hover !== cursorIndex && <line className="eg-hover" x1={x(hover)} x2={x(hover)} y1="0" y2={H} />}
        </svg>
      )}
      <div className="eg-bar">
        {label && <span className="eg-label">{moveLabel(label.node, true)}{label.node.san} <b>{label.ev ? evalText(label.ev) : '…'}</b></span>}
        <span className="grow" />
        {job?.error && <span className="eg-error">{job.error}</span>}
        {job && !job.error
          ? <>
              <span className="eg-progress">Evaluating {job.done}/{job.total}</span>
              <button onClick={() => A.stopGameEval()}>Stop</button>
            </>
          : missing > 0 && (
              <button onClick={() => A.evaluateGame()} title="Score every move with the engine and save the scores in the game as [%eval]">
                {scored ? `Evaluate ${missing} more moves` : 'Evaluate the game'}
              </button>
            )}
      </div>
    </div>
  )
}, (a, b) => a.rev === b.rev && a.model === b.model && a.cursorId === b.cursorId && a.tabId === b.tabId)
