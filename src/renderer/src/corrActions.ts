import { studio } from './api'
import { getState, setState, CorrState, toast } from './store'
import { errText, singleTab, loadPgnText } from './actions'
import { GameModel } from './lib/game'
import { CcGame, EmailGame, fromXfcc, fromEmail, newEmailGame, emailMessage, readReply, numbered, opponentOf } from './lib/corr'

const cc = () => getState().corr
const patch = (p: Partial<CorrState>) => setState((s) => ({ corr: { ...s.corr, ...p } }))
const emailGames = (): EmailGame[] => getState().settings?.ccEmail ?? []

/** Every game, those waiting for your move first, then the ones going on, then the finished ones. */
export function allGames(s = getState()): CcGame[] {
  const rank = (g: CcGame) => (g.result !== '*' || g.ending ? 2 : g.myTurn ? 0 : 1)
  return [...s.corr.xfcc, ...(s.settings?.ccEmail ?? []).map(fromEmail)].sort((a, b) => rank(a) - rank(b))
}
export const selectedGame = (s = getState()) => allGames(s).find((g) => g.key === s.corr.selected) ?? null

export async function openCorrespondence() {
  singleTab('correspondence')
  try {
    const servers = await studio.cc.servers()
    patch({ servers })
    if (servers.length && !cc().xfcc.length) await syncGames()
    else if (!cc().selected) { const first = allGames()[0]; if (first) selectGame(first.key) }
  } catch (e) { patch({ error: errText(e) }) }
}

/** Fetches your games from every Xfcc server. */
export async function syncGames() {
  patch({ loading: true, error: '', info: '' })
  try {
    const servers = cc().servers
    const rows = await studio.cc.games()
    const name = (id: string) => servers.find((x) => x.id === id)?.name ?? 'Server'
    const xfcc = rows.flatMap((r) => r.games.map((g) => fromXfcc(r.server, name(r.server), g)))
    const serverErrors = Object.fromEntries(rows.filter((r) => r.error).map((r) => [r.server, r.error!]))
    patch({ xfcc, serverErrors, loading: false })
    const all = allGames()
    const keep = all.find((g) => g.key === cc().selected)
    if (keep) selectGame(keep.key, true)
    else if (all[0]) selectGame(all[0].key)
    const waiting = all.filter((g) => g.myTurn).length
    patch({ info: `${xfcc.length} game${xfcc.length === 1 ? '' : 's'} from ${servers.length === 1 ? servers[0].name : `${servers.length} servers`}; ${waiting ? `${waiting} wait${waiting === 1 ? 's' : ''} for your move` : 'none waits for your move'}.` })
  } catch (e) { patch({ loading: false, error: errText(e) }) }
}

/** Shows a game at its last move. With `keep`, a move you got ready stays if the game hasn't changed. */
export function selectGame(key: string, keep = false) {
  const g = allGames().find((x) => x.key === key)
  if (!g) return
  const c = cc()
  // The game hasn't moved on, so the move you got ready still fits.
  if (keep && c.selected === key && c.draft && c.model && g.plies === c.draft.ply - c.model.root.ply - 1) return
  const model = GameModel.fromPgn(g.pgn)
  patch({ selected: key, model, node: model.mainlineEnd(), draft: null, note: '', offerDraw: false, acceptDraw: false, resign: false, error: '', info: '', view: 'games', rev: c.rev + 1 })
}

/** Your move on the board: kept here until you send it. */
export function ccMove(orig: string, dest: string, promotion?: string) {
  const c = cc()
  const g = selectedGame()
  if (!g || !g.myTurn || !c.model || !c.node || c.draft) return
  const n = c.model.playUci(c.node, orig + dest + (promotion ?? ''))
  if (n) patch({ node: n, draft: n, error: '' })
  else patch({ rev: c.rev + 1 })
}

export function takeBack() {
  const c = cc()
  if (!c.draft || !c.draft.parent) return
  const parent = c.draft.parent
  parent.children = parent.children.filter((x) => x !== c.draft)
  patch({ node: parent, draft: null, rev: c.rev + 1 })
}

export function setCorr(p: Partial<Pick<CorrState, 'note' | 'offerDraw' | 'acceptDraw' | 'resign' | 'view'>>) { patch(p) }

/** Sends the move you got ready, with a draw offer, an answer to theirs, a resignation or a note. */
export async function sendMove() {
  const c = cc()
  const g = selectedGame()
  if (!g || !c.model || c.sending) return
  if (!c.draft && !c.resign && !c.acceptDraw) { patch({ error: 'Make your move on the board first.' }); return }
  patch({ sending: true, error: '' })
  try {
    if (g.source === 'xfcc') {
      const end = c.model.mainlineEnd()
      const moveCount = c.draft ? Math.ceil(c.draft.ply / 2) : Math.ceil((end.ply + 1) / 2)
      await studio.cc.move(g.server!, { gameId: g.id, moveCount, move: c.draft?.san ?? '', offerDraw: c.offerDraw && !!c.draft, acceptDraw: c.acceptDraw, resign: c.resign, message: c.note.trim() || undefined })
      const what = c.resign ? 'Resigned' : c.acceptDraw ? 'Accepted the draw' : `Sent ${numbered(c.draft!)}${c.offerDraw ? ' with a draw offer' : ''}`
      patch({ sending: false, draft: null })
      await syncGames()
      patch({ info: `${what} to ${g.serverName}.` })
    } else {
      const e = emailGames().find((x) => x.id === g.id)!
      if (c.resign) c.model.headers.set('Result', g.myColor === 'white' ? '0-1' : '1-0')
      const pgn = c.model.toPgn()
      const updated = { ...e, pgn, updated: Date.now() }
      await saveEmail(emailGames().map((x) => (x.id === e.id ? updated : x)))
      const note = [c.note, c.offerDraw ? 'I offer a draw.' : '', c.resign ? 'I resign.' : ''].filter(Boolean).join(' ')
      const m = emailMessage(updated, c.draft, note)
      patch({ sending: false, draft: null })
      selectGame(g.key)
      await studio.cc.mail(e.email, m.subject, m.body)
      patch({ info: `Your mail program has the move ready to send to ${e.opponent}. The game here is saved with it.` })
    }
  } catch (err) { patch({ sending: false, error: errText(err) }) }
}

async function saveEmail(list: EmailGame[]) {
  const s = getState().settings
  if (s) setState({ settings: { ...s, ccEmail: list } })
  setState({ settings: await studio.settings.set({ ccEmail: list }) })
}

/** Starts a game played by email, and shows it. */
export async function startEmailGame(o: { me: string; opponent: string; email: string; color: 'white' | 'black'; event: string }) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email.trim())) { patch({ error: 'Enter your opponent’s email address.' }); return false }
  const e = newEmailGame(o)
  await saveEmail([...emailGames(), e])
  selectGame(`e:${e.id}`)
  patch({ info: o.color === 'white' ? 'Make your first move, then send it.' : `Wait for ${e.opponent}’s first move, then paste their email here.` })
  return true
}

/** Adds the moves from the other side's email to the game. */
export async function pasteReply(text: string) {
  const g = selectedGame()
  if (!g || g.source !== 'email') return false
  const r = readReply(g.pgn, text, g.myColor)
  if ('error' in r) { patch({ error: r.error }); return false }
  await saveEmail(emailGames().map((x) => (x.id === g.id ? { ...x, pgn: r.pgn, updated: Date.now() } : x)))
  selectGame(g.key)
  patch({ info: `Added ${r.added} move${r.added === 1 ? '' : 's'} from ${opponentOf(g)}.` })
  return true
}

/** Records how an email game ended. */
export async function setEmailResult(result: '1-0' | '0-1' | '1/2-1/2' | '*') {
  const g = selectedGame()
  if (!g || g.source !== 'email') return
  const m = GameModel.fromPgn(g.pgn)
  m.headers.set('Result', result)
  await saveEmail(emailGames().map((x) => (x.id === g.id ? { ...x, pgn: m.toPgn(), updated: Date.now() } : x)))
  selectGame(g.key)
}

export async function removeEmailGame() {
  const g = selectedGame()
  if (!g || g.source !== 'email') return
  await saveEmail(emailGames().filter((x) => x.id !== g.id))
  patch({ selected: null, model: null, node: null, draft: null })
}

export async function saveServer(s: { id?: string; name: string; uri: string; user: string; password?: string }) {
  try {
    patch({ servers: await studio.cc.saveServer(s), error: '' })
    await syncGames()
    return true
  } catch (e) { patch({ error: errText(e) }); return false }
}

export async function removeServer(id: string) {
  patch({ servers: await studio.cc.removeServer(id), xfcc: cc().xfcc.filter((g) => g.server !== id) })
  if (!selectedGame()) patch({ selected: null, model: null, node: null, draft: null })
}

/** Opens the game in a game tab, to analyse it with the engine, tree and books. */
export function analyseGame() {
  const c = cc()
  if (!c.model) return
  loadPgnText(c.model.toPgn())
  toast('Opened the game for analysis. Moves you try there don’t reach your opponent.')
}
