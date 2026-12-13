import { net, safeStorage } from 'electron'
import { loadSettings, saveSettings, XfccServer } from './settings'

/**
 * Correspondence chess over Xfcc, the web service that ICCF and other correspondence
 * servers offer: GetMyGames lists your games, MakeAMove sends a move. Passwords stay in
 * the main process, encrypted with the OS keychain where Electron's safeStorage has one.
 */

const NS = 'http://www.bennedik.com/webservices/XfccBasic'

export interface XfccGame {
  id: string
  white: string
  black: string
  whiteElo: string
  blackElo: string
  event: string
  site: string
  date: string
  round: string
  timeControl: string
  /** Ongoing, WhiteWins, BlackWins, Draw, Cancelled, or an adjudicated result. */
  result: string
  myTurn: boolean
  hasWhite: boolean
  drawOffered: boolean
  /** The start position when the game didn't start from the usual one. */
  fen: string
  moves: string
  message: string
  /** Time left as days, hours and minutes, or null when the server doesn't say. */
  myTime: { days: number; hours: number; minutes: number } | null
  opponentTime: { days: number; hours: number; minutes: number } | null
  variant: string
}

export interface XfccMove { gameId: string; moveCount: number; move: string; offerDraw?: boolean; acceptDraw?: boolean; claimDraw?: boolean; resign?: boolean; message?: string }
export interface ServerInfo { id: string; name: string; uri: string; user: string; hasPassword: boolean }

export const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const unesc = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&')

export function envelope(op: string, fields: [string, string | number | boolean][]): string {
  const body = fields.map(([k, v]) => `<${k}>${xmlEsc(String(v))}</${k}>`).join('')
  return `<?xml version="1.0" encoding="utf-8"?>\n<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${op} xmlns="${NS}">${body}</${op}></soap:Body></soap:Envelope>`
}

/** A tag's text inside `xml`, matching the tag's name in any case; '' when it is missing. */
function tag(xml: string, name: string): string {
  const m = new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'i').exec(xml)
  return m ? unesc(m[1]).trim() : ''
}

const time = (xml: string, who: 'Player' | 'Opponent') => {
  const d = tag(xml, 'days' + who), h = tag(xml, 'hours' + who), m = tag(xml, 'minutes' + who)
  return d || h || m ? { days: Number(d) || 0, hours: Number(h) || 0, minutes: Number(m) || 0 } : null
}

/** The SOAP fault's message, or null when the answer isn't one. */
export function soapFault(xml: string): string | null {
  if (!/<(?:\w+:)?Fault\b/i.test(xml)) return null
  return tag(xml, 'faultstring') || 'The server answered with an error.'
}

export function parseGames(xml: string): XfccGame[] {
  const out: XfccGame[] = []
  for (const m of xml.matchAll(/<XfccGame\b[^>]*>([\s\S]*?)<\/XfccGame>/gi)) {
    const g = m[1]
    const yes = (k: string) => tag(g, k).toLowerCase() === 'true'
    out.push({
      id: tag(g, 'id'), white: tag(g, 'white'), black: tag(g, 'black'), whiteElo: tag(g, 'whiteElo'), blackElo: tag(g, 'blackElo'),
      event: tag(g, 'event'), site: tag(g, 'site'), date: tag(g, 'eventDate'), round: tag(g, 'round'), timeControl: tag(g, 'timeControl'),
      result: tag(g, 'result') || 'Ongoing', myTurn: yes('myTurn'), hasWhite: yes('hasWhite'), drawOffered: yes('drawOffered'),
      fen: yes('setup') ? tag(g, 'fen') : '', moves: tag(g, 'moves'), message: tag(g, 'message'),
      myTime: time(g, 'Player'), opponentTime: time(g, 'Opponent'), variant: tag(g, 'variant')
    })
  }
  return out
}

async function post(uri: string, op: string, fields: [string, string | number | boolean][]): Promise<string> {
  if (!/^https?:\/\//i.test(uri)) throw new Error('The server address has to start with https://')
  let res: Response
  try {
    res = await net.fetch(uri, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${NS}/${op}"` }, body: envelope(op, fields) })
  } catch (e) { throw new Error(`Couldn't reach ${new URL(uri).hostname}: ${(e as Error).message}`) }
  const text = await res.text()
  const fault = soapFault(text)
  if (fault) throw new Error(fault)
  if (!res.ok) throw new Error(`The server answered ${res.status}`)
  return text
}

export async function getMyGames(uri: string, user: string, pass: string): Promise<XfccGame[]> {
  return parseGames(await post(uri, 'GetMyGames', [['username', user], ['password', pass]]))
}

/** What MakeAMove's answers mean, in plain words. */
const ANSWERS: Record<string, string> = {
  ServiceUnavailable: 'The server is down for now. Try again later.',
  AuthenticationFailed: 'The server didn’t accept the user name or password.',
  InvalidGameID: 'The server doesn’t know this game.',
  NotYourGame: 'This game isn’t yours on the server.',
  NotYourTurn: 'It isn’t your move in this game. Get your games again to see the latest.',
  InvalidMoveNumber: 'The server expected another move number. Get your games again to see the latest.',
  InvalidMove: 'The server didn’t accept the move.',
  NoDrawWasOffered: 'No draw was offered in this game.',
  LostOnTime: 'The game was lost on time.',
  YouAreOnLeave: 'You are on leave on the server, so you can’t move.',
  MoveIsAmbigous: 'The move could be more than one move. Send it with its starting square.'
}

export async function makeAMove(uri: string, user: string, pass: string, m: XfccMove): Promise<void> {
  const xml = await post(uri, 'MakeAMove', [
    ['username', user], ['password', pass], ['gameId', m.gameId], ['resign', !!m.resign], ['acceptDraw', !!m.acceptDraw],
    ['movecount', m.moveCount], ['myMove', m.move], ['offerDraw', !!m.offerDraw], ['claimDraw', !!m.claimDraw], ['myMessage', m.message ?? '']
  ])
  const r = tag(xml, 'MakeAMoveResult')
  if (r !== 'Success') throw new Error(ANSWERS[r] ?? (r ? `The server answered ${r}.` : 'The server gave no answer.'))
}

// ---------------------------------------------------------------- accounts

const seal = (p: string) => (safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(p).toString('base64') : 'raw:' + p)
function unseal(s: string): string {
  if (s.startsWith('enc:')) { try { return safeStorage.decryptString(Buffer.from(s.slice(4), 'base64')) } catch { return '' } }
  return s.startsWith('raw:') ? s.slice(4) : ''
}

export function listServers(): ServerInfo[] {
  return (loadSettings().xfcc ?? []).map((s) => ({ id: s.id, name: s.name, uri: s.uri, user: s.user, hasPassword: !!unseal(s.pass) }))
}

/** Adds or changes a server. A blank password keeps the one saved before. */
export function saveServer(s: { id?: string; name: string; uri: string; user: string; password?: string }): ServerInfo[] {
  if (!/^https?:\/\/\S+$/i.test(s.uri.trim())) throw new Error('The server address has to start with https://')
  if (!s.user.trim()) throw new Error('Enter your user name on the server.')
  const all = loadSettings().xfcc ?? []
  const old = s.id ? all.find((x) => x.id === s.id) : undefined
  const id = old?.id ?? `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const row: XfccServer = { id, name: s.name.trim() || new URL(s.uri.trim()).hostname, uri: s.uri.trim(), user: s.user.trim(), pass: s.password ? seal(s.password) : old?.pass ?? '' }
  saveSettings({ xfcc: old ? all.map((x) => (x.id === id ? row : x)) : [...all, row] })
  return listServers()
}

export function removeServer(id: string): ServerInfo[] {
  saveSettings({ xfcc: (loadSettings().xfcc ?? []).filter((x) => x.id !== id) })
  return listServers()
}

function server(id: string) {
  const s = (loadSettings().xfcc ?? []).find((x) => x.id === id)
  if (!s) throw new Error('That server is no longer set up.')
  const pass = unseal(s.pass)
  if (!pass) throw new Error(`Enter your password for ${s.name} again.`)
  return { ...s, pass }
}

/** Every server's games; a server that fails gives its error and no games. */
export async function allGames(): Promise<{ server: string; games: XfccGame[]; error?: string }[]> {
  return Promise.all((loadSettings().xfcc ?? []).map(async (s) => {
    try { const x = server(s.id); return { server: s.id, games: await getMyGames(x.uri, x.user, x.pass) } } catch (e) { return { server: s.id, games: [], error: (e as Error).message } }
  }))
}

export async function sendMove(serverId: string, m: XfccMove): Promise<void> {
  const s = server(serverId)
  await makeAMove(s.uri, s.user, s.pass, m)
}
