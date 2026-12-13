import { positionFromFen } from './game'

export interface PlayLevel { level: number; label: string; ms: number; strength: { elo?: number; skill?: number } }

/** Eight steps from beginner to full strength. The ratings are rough: engines limit themselves differently. */
export const PLAY_LEVELS: PlayLevel[] = [
  { level: 1, label: 'about 800', ms: 50, strength: { skill: 0 } },
  { level: 2, label: 'about 1000', ms: 100, strength: { skill: 3 } },
  { level: 3, label: 'about 1200', ms: 150, strength: { skill: 6 } },
  { level: 4, label: 'about 1400', ms: 200, strength: { skill: 9 } },
  { level: 5, label: 'about 1500', ms: 300, strength: { elo: 1500 } },
  { level: 6, label: 'about 1800', ms: 400, strength: { elo: 1800 } },
  { level: 7, label: 'about 2200', ms: 600, strength: { elo: 2200 } },
  { level: 8, label: 'full strength', ms: 1000, strength: {} }
]
export const playLevel = (n: number) => PLAY_LEVELS.find((l) => l.level === n) ?? PLAY_LEVELS[2]

export interface TimeControl { id: string; label: string; base: number; inc: number }
/** Base and increment in seconds. */
export const TIME_CONTROLS: TimeControl[] = [
  { id: 'none', label: 'No clock', base: 0, inc: 0 },
  { id: '3+2', label: '3 + 2', base: 180, inc: 2 },
  { id: '5+0', label: '5 + 0', base: 300, inc: 0 },
  { id: '10+0', label: '10 + 0', base: 600, inc: 0 },
  { id: '15+10', label: '15 + 10', base: 900, inc: 10 }
]
export const timeControl = (id: string) => TIME_CONTROLS.find((t) => t.id === id) ?? TIME_CONTROLS[0]

/** How long the engine thinks: its level's time, but never more than a thirtieth of its clock. */
export function thinkTime(level: PlayLevel, clockMs?: number): number {
  if (clockMs == null) return level.ms
  return Math.max(30, Math.min(level.ms, Math.floor(clockMs / 30)))
}

export interface GameEnd { result: '1-0' | '0-1' | '1/2-1/2'; reason: string }

const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

/** Whether the game is over after the last of `fens` (every position of the game, in order). */
export function gameEnd(fens: string[]): GameEnd | null {
  const fen = fens[fens.length - 1]
  const pos = positionFromFen(fen)
  if (pos.isCheckmate()) return { result: pos.turn === 'white' ? '0-1' : '1-0', reason: `Checkmate. ${pos.turn === 'white' ? 'Black' : 'White'} wins.` }
  if (pos.isStalemate()) return { result: '1/2-1/2', reason: 'Stalemate. The game is a draw.' }
  if (pos.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'Neither side can mate. The game is a draw.' }
  const key = posKey(fen)
  if (fens.filter((f) => posKey(f) === key).length >= 3) return { result: '1/2-1/2', reason: 'The same position came up three times. The game is a draw.' }
  if (pos.halfmoves >= 100) return { result: '1/2-1/2', reason: 'Fifty moves without a capture or a pawn move. The game is a draw.' }
  return null
}

/** A clock as m:ss, or s.d under ten seconds. */
export function clockText(ms: number): string {
  const t = Math.max(0, ms)
  if (t < 10000) return (Math.floor(t / 100) / 10).toFixed(1)
  const s = Math.ceil(t / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
