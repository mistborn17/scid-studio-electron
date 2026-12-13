import { winChance, formatScore } from '../lib/format'
import type { EngineLine } from '../api'

export function EvalBar({ line, whiteToMove, flipped }: { line?: EngineLine; whiteToMove: boolean; flipped: boolean }) {
  const w = line ? winChance(line.scoreCp, line.mate, whiteToMove) : 0.5
  const pct = Math.round(w * 1000) / 10
  return (
    <div className={'evalbar' + (flipped ? ' flipped' : '')} title={line ? formatScore(line.scoreCp, line.mate, whiteToMove) : 'No analysis'}>
      <div className="evalbar-white" style={{ height: `${pct}%` }} />
      {line && <span className="evalbar-label">{formatScore(line.scoreCp, line.mate, whiteToMove).replace('+', '')}</span>}
    </div>
  )
}
