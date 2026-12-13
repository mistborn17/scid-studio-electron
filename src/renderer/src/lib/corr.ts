import { GameModel, MoveNode } from './game'

/**
 * Correspondence games, from an Xfcc server or played by email, in one shape the
 * correspondence window can list and show.
 */

export interface CcServer { id: string; name: string; uri: string; user: string; hasPassword: boolean }
export interface CcTime { days: number; hours: number; minutes: number }
export interface XfccGame {
  id: string; white: string; black: string; whiteElo: string; blackElo: string; event: string; site: string; date: string; round: string
  timeControl: string; result: string; myTurn: boolean; hasWhite: boolean; drawOffered: boolean; fen: string; moves: string; message: string
  myTime: CcTime | null; opponentTime: CcTime | null; variant: string
}
export interface XfccMove { gameId: string; moveCount: number; move: string; offerDraw?: boolean; acceptDraw?: boolean; claimDraw?: boolean; resign?: boolean; message?: string }

/** A game played by email, kept in the settings. */
export interface EmailGame { id: string; opponent: string; email: string; color: 'white' | 'black'; event: string; pgn: string; started: number; updated: number }

export interface CcGame {
  key: string
  source: 'xfcc' | 'email'
  server?: string
  serverName?: string
  id: string
  white: string
  black: string
  event: string
  /** '1-0', '0-1', '1/2-1/2', or '*' while it goes on. */
  result: string
  /** Why it ended, when the result alone doesn't say, like "Cancelled". */
  ending: string
  myColor: 'white' | 'black'
  myTurn: boolean
  drawOffered: boolean
  message: string
  myTime: CcTime | null
  opponentTime: CcTime | null
  pgn: string
  /** Moves played so far. */
  plies: number
}

/** Xfcc's result words as a PGN result. */
export function xfccResult(r: string): { result: string; ending: string } {
  if (/^WhiteWin/i.test(r)) return { result: '1-0', ending: /Adjudicated/i.test(r) ? 'adjudicated' : '' }
  if (/^BlackWin/i.test(r)) return { result: '0-1', ending: /Adjudicated/i.test(r) ? 'adjudicated' : '' }
  if (/^Draw/i.test(r)) return { result: '1/2-1/2', ending: /Adjudicated/i.test(r) ? 'adjudicated' : '' }
  if (/^Ongoing$/i.test(r) || !r) return { result: '*', ending: '' }
  return { result: '*', ending: r.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() }
}

const pgnTag = (k: string, v: string) => `[${k} "${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`

/** The server's game as PGN: its details, start position and moves. */
export function xfccPgn(g: XfccGame, serverName: string): string {
  const { result } = xfccResult(g.result)
  const tags: [string, string][] = [
    ['Event', g.event || '?'], ['Site', g.site || serverName], ['Date', g.date ? g.date.slice(0, 10).replace(/-/g, '.') : '????.??.??'], ['Round', g.round || '-'],
    ['White', g.white || '?'], ['Black', g.black || '?'], ['Result', result]
  ]
  if (g.whiteElo && g.whiteElo !== '0') tags.push(['WhiteElo', g.whiteElo])
  if (g.blackElo && g.blackElo !== '0') tags.push(['BlackElo', g.blackElo])
  if (g.timeControl) tags.push(['TimeControl', g.timeControl])
  tags.push(['Mode', 'XFCC'], ['GameId', g.id])
  if (g.fen) tags.push(['SetUp', '1'], ['FEN', g.fen])
  if (g.variant && !/^chess$/i.test(g.variant)) tags.push(['Variant', g.variant])
  return `${tags.map(([k, v]) => pgnTag(k, v)).join('\n')}\n\n${g.moves.trim()} ${result}\n`
}

function lastPly(pgn: string): { plies: number; whiteToMove: boolean } {
  const m = GameModel.fromPgn(pgn)
  const end = m.mainlineEnd()
  return { plies: end.ply - m.root.ply, whiteToMove: end.fen.split(' ')[1] === 'w' }
}

export function fromXfcc(serverId: string, serverName: string, g: XfccGame): CcGame {
  const pgn = xfccPgn(g, serverName)
  const { result, ending } = xfccResult(g.result)
  return {
    key: `x:${serverId}:${g.id}`, source: 'xfcc', server: serverId, serverName, id: g.id, white: g.white, black: g.black, event: g.event,
    result, ending, myColor: g.hasWhite ? 'white' : 'black', myTurn: g.myTurn && result === '*' && !ending, drawOffered: g.drawOffered,
    message: g.message, myTime: g.myTime, opponentTime: g.opponentTime, pgn, plies: lastPly(pgn).plies
  }
}

export function fromEmail(e: EmailGame): CcGame {
  const m = GameModel.fromPgn(e.pgn)
  const result = m.headers.get('Result') ?? '*'
  const { plies, whiteToMove } = lastPly(e.pgn)
  return {
    key: `e:${e.id}`, source: 'email', id: e.id, white: m.headers.get('White') ?? '?', black: m.headers.get('Black') ?? '?', event: e.event,
    result, ending: '', myColor: e.color, myTurn: result === '*' && whiteToMove === (e.color === 'white'), drawOffered: false, message: '',
    myTime: null, opponentTime: null, pgn: e.pgn, plies
  }
}

export const opponentOf = (g: CcGame) => (g.myColor === 'white' ? g.black : g.white)

export function timeText(t: CcTime | null): string {
  if (!t) return ''
  const parts = [t.days ? `${t.days} day${t.days === 1 ? '' : 's'}` : '', t.hours ? `${t.hours} h` : '', !t.days && t.minutes ? `${t.minutes} min` : '']
  return parts.filter(Boolean).join(' ') || 'no time'
}

/** "12.Nf3" or "12...Nf6": a move with its number. */
export const numbered = (n: MoveNode) => `${Math.ceil(n.ply / 2)}${n.ply % 2 ? '.' : '...'}${n.san}`

/** Starts an email game: the details as PGN headers and no moves. */
export function newEmailGame(o: { me: string; opponent: string; email: string; color: 'white' | 'black'; event: string }, now = Date.now()): EmailGame {
  const m = new GameModel()
  m.headers.set('Event', o.event.trim() || 'Correspondence game')
  m.headers.set('Site', 'Email')
  m.headers.set('White', (o.color === 'white' ? o.me : o.opponent).trim() || '?')
  m.headers.set('Black', (o.color === 'white' ? o.opponent : o.me).trim() || '?')
  m.headers.set('Mode', 'EM')
  return { id: `e${now.toString(36)}`, opponent: o.opponent.trim() || 'Opponent', email: o.email.trim(), color: o.color, event: m.headers.get('Event')!, pgn: m.toPgn(), started: now, updated: now }
}

/** The email that carries a move: who moved what, then the whole game as PGN for the other side to paste. */
export function emailMessage(e: EmailGame, last: MoveNode | null, note: string): { subject: string; body: string } {
  const move = last ? numbered(last) : 'the game'
  return {
    subject: `${e.event}: ${move}`,
    body: `${note.trim() ? note.trim() + '\n\n' : ''}My move: ${move}\n\nThe whole game so far, as PGN. Paste it into your chess program (in Scid Studio: Correspondence > Paste their reply):\n\n${e.pgn}`
  }
}

/**
 * Reads the other side's reply: a whole PGN of this game, or just moves like "23...Rd8" or "Rd8".
 * Returns the game with the new moves, or an error to show. The reply has to carry on from where the game stands.
 */
export function readReply(pgn: string, text: string, myColor: 'white' | 'black'): { pgn: string; added: number } | { error: string } {
  const mine = GameModel.fromPgn(pgn)
  const mineEnd = mine.mainlineEnd()
  // Only the other side's moves count: a move of yours has to come from you.
  const theirTurn = (n: MoveNode) => (n.fen.split(' ')[1] === 'w' ? 'white' : 'black') !== myColor
  if (!theirTurn(mineEnd)) return { error: 'It’s your move in this game, so there’s nothing of theirs to add.' }
  const mineSans: string[] = []
  for (let n: MoveNode | null = mineEnd; n && n.parent; n = n.parent) mineSans.unshift(n.san)
  const reply = text.trim()
  if (!reply) return { error: 'Paste their email, or just their move.' }
  const pgnStart = reply.search(/^\s*\[\w+\s+"/m)
  const numStart = reply.search(/(^|\s)1\.\s*[a-hKQRBNO]/)
  const from = pgnStart >= 0 ? pgnStart : numStart
  if (from >= 0) {
    // A whole game: its moves have to start with ours.
    const theirs = GameModel.fromPgn(reply.slice(from))
    const sans: string[] = []
    for (let n = theirs.root.children[0]; n; n = n.children[0]) sans.push(n.san)
    if (sans.length >= mineSans.length && mineSans.every((x, i) => x === sans[i]) && theirs.startFen === mine.startFen) {
      if (sans.length === mineSans.length) return { error: 'Their game has no new move yet.' }
      let at = mineEnd
      let added = 0
      for (const x of sans.slice(mineSans.length)) { if (!theirTurn(at)) break; at = mine.playSan(at, x)!; added++ }
      const res = theirs.headers.get('Result')
      if (res && res !== '*') mine.headers.set('Result', res)
      return { pgn: mine.toPgn(), added }
    }
    if (pgnStart >= 0) return { error: 'Their game doesn’t match this one: the moves differ.' }
  }
  // Just moves: take the words that are legal moves from where the game stands.
  let at = mineEnd
  let added = 0
  for (const w of reply.replace(/\d+\.(\.\.)?/g, ' ').split(/[\s,;]+/)) {
    if (!w) continue
    if (!theirTurn(at)) break
    const next = /^[KQRBNa-hO0x=+#1-8-]+[!?]*$/.test(w) ? mine.playSan(at, w.replace(/0/g, 'O').replace(/[!?]+$/, '')) : null
    if (next) { at = next; added++ } else if (added) break
  }
  if (!added) return { error: 'I couldn’t find a legal move in their reply.' }
  return { pgn: mine.toPgn(), added }
}
