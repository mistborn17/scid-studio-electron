import { getState, subscribe, activeTab, focusGame, setState, State } from './store'
import { studio } from './api'
import { moveSound, playSound } from './lib/sound'
import type { MoveNode } from './lib/game'

/** Whether move sounds are on, and how loud, from the settings. */
export const soundSettings = (s: State = getState()) => ({ on: s.settings?.sound?.on ?? true, volume: s.settings?.sound?.volume ?? 0.6 })

interface Seen { tab?: string; node?: MoveNode | null; fen?: string; move?: string; plies?: number }
let seen: Seen = {}

/** What the board in front shows, and whether it just went one move forward. */
function step(s: State): { before: string; after: string; uci?: string } | null {
  const t = activeTab(s)
  const prev = seen
  let next: Seen = { tab: t?.id }
  let out: { before: string; after: string; uci?: string } | null = null
  const fromNode = (n: MoveNode | null | undefined) => {
    next.node = n
    if (prev.tab === next.tab && n && prev.node && n.parent === prev.node) out = { before: prev.node.fen, after: n.fen, uci: n.uci }
  }
  if (t?.kind === 'game') fromNode(focusGame(s)?.cursor)
  else if (t?.kind === 'play') fromNode(s.play.node)
  else if (t?.kind === 'guess') fromNode(s.guess.node)
  else if (t?.kind === 'puzzle') {
    next = { ...next, fen: s.puzzle.fen, move: s.puzzle.lastMove }
    if (prev.tab === next.tab && prev.fen && s.puzzle.lastMove && s.puzzle.fen !== prev.fen && s.puzzle.lastMove !== prev.move) out = { before: prev.fen, after: s.puzzle.fen, uci: s.puzzle.lastMove }
  } else if (t?.kind === 'daily') {
    next = { ...next, fen: s.daily.fen, move: s.daily.lastMove }
    if (prev.tab === next.tab && prev.fen && s.daily.lastMove && s.daily.fen !== prev.fen) out = { before: prev.fen, after: s.daily.fen, uci: s.daily.lastMove }
  } else if (t?.kind === 'tournament') {
    next = { ...next, fen: s.tournament.fen, plies: s.tournament.plies }
    if (prev.tab === next.tab && prev.fen && s.tournament.plies === (prev.plies ?? -1) + 1 && s.tournament.fen !== prev.fen) out = { before: prev.fen, after: s.tournament.fen, uci: s.tournament.lastMove }
  }
  seen = next
  return out
}

/** Plays a sound each time the board in front goes one move forward, when sounds are on. */
export function startSounds(): () => void {
  seen = {}
  step(getState())
  return subscribe(() => {
    const s = getState()
    const m = step(s)
    const o = soundSettings(s)
    if (m && o.on) playSound(moveSound(m.before, m.after, m.uci), o.volume)
  })
}

export async function setSound(patch: { on?: boolean; volume?: number }) {
  const s = getState().settings
  if (!s) return
  const sound = { ...soundSettings(), ...patch }
  setState({ settings: { ...s, sound } })
  setState({ settings: await studio.settings.set({ sound }) })
}

export function toggleSound() {
  const on = !soundSettings().on
  void setSound({ on })
  if (on) playSound('move', soundSettings().volume)
  return on
}
