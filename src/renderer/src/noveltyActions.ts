import { studio } from './api'
import { getState, setState, focusGame, toast, GameTab } from './store'
import { errText, setCursor, openGame } from './actions'
import { INITIAL_FEN } from 'chessops/fen'
import { MoveNode, moveLabel } from './lib/game'

/** The database to look in: the one picked before, the opening tree's, the game's own, or the biggest open one. */
export function referenceBase(g?: GameTab): number | null {
  const s = getState()
  const ok = (slot: number | null | undefined) => slot != null && s.bases.some((b) => b.slot === slot && b.numGames > 0)
  if (ok(s.novelty?.slot)) return s.novelty!.slot
  if (ok(s.treeSlot)) return s.treeSlot
  if (ok(g?.slot)) return g!.slot!
  const big = [...s.bases].filter((b) => !b.clipbase && b.numGames > 0).sort((a, b) => b.numGames - a.numGames)[0]
  return big?.slot ?? null
}

/** "2019.03.01" from a PGN date, with unknown months and days read as the start of the year or month; '' without a year. */
export function dateLimit(date: string | undefined): string {
  const m = /^(\d{4})\.(\d{2}|\?\?)\.(\d{2}|\?\?)$/.exec(date ?? '')
  if (!m) return ''
  return `${m[1]}.${m[2] === '??' ? '01' : m[2]}.${m[3] === '??' ? '01' : m[3]}`
}

const mainLine = (root: MoveNode) => { const out: MoveNode[] = []; for (let n = root.children[0]; n; n = n.children[0]) out.push(n); return out }

/** Finds the first move of the game's main line that leads to a position no game in the reference database reaches. */
export async function findNovelty(opts: { slot?: number; olderOnly?: boolean } = {}) {
  const g = focusGame()
  if (!g) { toast('Open a game to look for its novelty.', 'error'); return }
  const prev = getState().novelty?.tabId === g.id ? getState().novelty : null
  const slot = opts.slot ?? referenceBase(g)
  const olderOnly = opts.olderOnly ?? prev?.olderOnly ?? true
  if (slot == null) {
    setState({ novelty: { tabId: g.id, slot: null, olderOnly, running: false, error: 'Open a database of games to compare the game with.' } })
    return
  }
  setState({ novelty: { tabId: g.id, slot, olderOnly, running: true } })
  const base = getState().bases.find((b) => b.slot === slot)!
  const nodes = mainLine(g.model.root)
  const fen = g.model.root.fen === INITIAL_FEN ? '' : g.model.root.fen
  const before = olderOnly ? dateLimit(g.model.headers.get('Date')) : ''
  try {
    const r = await studio.scid.novelty(slot, fen, nodes.map((n) => n.uci), before, g.slot === slot ? g.gameNumber ?? 0 : 0)
    if (getState().novelty?.tabId !== g.id) return
    const where = `${base.name}${before ? ` (before ${before.replace(/\.01\.01$/, '')})` : ''}`
    let result: NonNullable<NonNullable<ReturnType<typeof getState>['novelty']>['result']>
    if (r.searched === 0) {
      result = { nodeId: null, move: '', text: `No games to compare with in ${where}.`, example: 0, slot }
    } else if (r.first === -1) {
      result = { nodeId: null, move: '', text: `Every position of this game is in ${where}: it has no novelty. ${r.games.toLocaleString()} ${r.games === 1 ? 'game reaches' : 'games reach'} the final position.`, example: r.example, slot }
    } else if (r.first === 0) {
      result = { nodeId: null, move: '', text: `No game in ${where} starts from this position.`, example: 0, slot }
    } else {
      const node = nodes[r.first - 1]
      const move = `${moveLabel(node, true)}${node.san}`
      result = { nodeId: node.id, move, text: `${r.games.toLocaleString()} ${r.games === 1 ? 'game' : 'games'} in ${where} reached the position before it.`, example: r.example, slot }
      setCursor(node, g.id)
    }
    setState({ novelty: { tabId: g.id, slot, olderOnly, running: false, result } })
  } catch (e) {
    if (getState().novelty?.tabId === g.id) setState({ novelty: { tabId: g.id, slot, olderOnly, running: false, error: errText(e) } })
  }
}

export function closeNovelty() { setState({ novelty: null }) }

/** Opens the newest game that reached the position before the novelty. */
export function openNoveltyExample() {
  const r = getState().novelty?.result
  if (r?.example) openGame(r.slot, r.example, false)
}
