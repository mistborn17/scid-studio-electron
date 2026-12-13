import { studio } from './api'
import { getState, setState, toast, focusGame } from './store'
import { errText, gameEdited } from './actions'
import { GameModel } from './lib/game'
import { mergeGame } from './lib/merge'
import { gameTitle, moveName } from './lib/bookmarks'

export type MergeSource = { kind: 'tab'; tabId: string } | { kind: 'base'; slot: number; n: number } | { kind: 'pgn'; text: string }

export function openMerge() {
  if (!focusGame()) { toast('Open the game to merge into first.'); return }
  setState({ mergeOpen: true })
}
export function closeMerge() { setState({ mergeOpen: false }) }

async function sourceGame(src: MergeSource): Promise<GameModel> {
  if (src.kind === 'tab') {
    const t = getState().tabs.find((x) => x.id === src.tabId)
    if (t?.kind !== 'game') throw new Error('That game is no longer open.')
    return GameModel.fromPgn(t.model.toPgn())
  }
  if (src.kind === 'base') {
    const b = getState().bases.find((x) => x.slot === src.slot)
    if (!b || !Number.isInteger(src.n) || src.n < 1 || src.n > b.numGames) throw new Error(`Pick a game number from 1 to ${b?.numGames ?? 0}.`)
    return GameModel.fromPgn((await studio.scid.game(src.slot, src.n)).pgn)
  }
  if (!src.text.trim()) throw new Error('Paste the game to merge, as PGN.')
  const m = GameModel.fromPgn(src.text)
  if (!m.root.children.length) throw new Error("Couldn't read any moves in that PGN.")
  return m
}

/**
 * Adds another game to the game in view as a variation, from the last position they share.
 * Gives an error to show in the dialog, or '' once merged.
 */
export async function mergeInto(src: MergeSource, limit = Infinity): Promise<string> {
  const t = focusGame()
  if (!t) return 'Open the game to merge into first.'
  let other: GameModel
  try { other = await sourceGame(src) } catch (e) { return errText(e) }
  const cur = getState().tabs.find((x) => x.id === t.id)
  if (cur?.kind !== 'game') return 'The game to merge into was closed.'
  const title = gameTitle(other)
  const plain = title.startsWith('New game')
  const name = plain ? (src.kind === 'pgn' ? 'the pasted game' : 'that game') : title
  const r = mergeGame(cur.model, other, plain ? '' : title, limit)
  if (!r.at) return "The two games never reach the same position, so there's nowhere to add the moves."
  if (!r.first) return 'Every move of that game is already in this one.'
  gameEdited(cur, r.first)
  setState({ mergeOpen: false })
  toast(`Added ${r.added} move${r.added === 1 ? '' : 's'} from ${name} ${r.at.parent ? `after ${moveName(r.at)}` : 'from the start'}`)
  return ''
}
