import { safeStorage, net } from 'electron'
import { loadSettings, saveSettings } from './settings'

/**
 * The Lichess opening explorer (explorer.lichess.ovh). Lichess asks for a personal
 * access token for it; the token needs no scopes. It is kept encrypted with the
 * OS keychain where Electron's safeStorage is available.
 */
export interface ExplorerMove { uci: string; san: string; white: number; draws: number; black: number; averageRating?: number }
export interface ExplorerResult { white: number; draws: number; black: number; moves: ExplorerMove[]; opening: { eco: string; name: string } | null }

export function setLichessToken(token: string): boolean {
  const t = token.trim()
  if (!t) { saveSettings({ lichessToken: '' }); return false }
  const stored = safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(t).toString('base64') : 'raw:' + t
  saveSettings({ lichessToken: stored })
  return true
}

function getToken(): string {
  const s = loadSettings().lichessToken ?? ''
  if (s.startsWith('enc:')) {
    try { return safeStorage.decryptString(Buffer.from(s.slice(4), 'base64')) } catch { return '' }
  }
  return s.startsWith('raw:') ? s.slice(4) : ''
}

export const hasLichessToken = () => getToken() !== ''

const cache = new Map<string, ExplorerResult>()

export async function explorer(db: 'masters' | 'lichess', fen: string, play: string[]): Promise<ExplorerResult> {
  const token = getToken()
  if (!token) throw new Error('NO_TOKEN')
  const q = new URLSearchParams({ fen, play: play.join(','), moves: '15', topGames: '0', recentGames: '0' })
  if (db === 'lichess') {
    q.set('variant', 'standard')
    q.set('speeds', 'blitz,rapid,classical,correspondence')
    q.set('ratings', '1800,2000,2200,2500')
  }
  const url = `https://explorer.lichess.ovh/${db}?${q}`
  const hit = cache.get(url)
  if (hit) return hit
  const res = await net.fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } })
  if (res.status === 401 || res.status === 403) throw new Error('Lichess did not accept the access token. Make a new one and paste it again.')
  if (res.status === 429) throw new Error('Lichess is limiting requests for a moment. Try again in a minute.')
  if (!res.ok) throw new Error(`The Lichess explorer answered ${res.status}.`)
  const j = (await res.json()) as ExplorerResult
  const out: ExplorerResult = {
    white: j.white ?? 0, draws: j.draws ?? 0, black: j.black ?? 0,
    opening: j.opening ?? null,
    moves: (j.moves ?? []).map((m) => ({ uci: m.uci, san: m.san, white: m.white, draws: m.draws, black: m.black, averageRating: m.averageRating }))
  }
  if (cache.size > 2000) cache.clear()
  cache.set(url, out)
  return out
}

// ---------- Lichess account, games, tablebase and Wikibooks ----------

function authHeaders(accept: string): Record<string, string> {
  const token = getToken()
  return token ? { Accept: accept, Authorization: `Bearer ${token}` } : { Accept: accept }
}

function netError(e: unknown, site: string): Error {
  const msg = String((e as Error)?.message ?? e)
  return new Error(/net::|fetch/i.test(msg) ? `Could not reach ${site}. Check your internet connection.` : msg)
}

async function get(url: string, accept: string, site: string, auth = true) {
  let res: Response
  try { res = await net.fetch(url, { headers: auth ? authHeaders(accept) : { Accept: accept } }) } catch (e) { throw netError(e, site) }
  if (res.status === 401 || res.status === 403) throw new Error(`${site} did not accept the access token. Make a new one and paste it again.`)
  if (res.status === 404) throw new Error('NOT_FOUND')
  if (res.status === 429) throw new Error(`${site} is limiting requests for a moment. Try again in a minute.`)
  if (!res.ok) throw new Error(`${site} answered ${res.status}.`)
  return res
}

/** The account the saved token belongs to. */
export async function lichessAccount(): Promise<{ username: string }> {
  if (!getToken()) throw new Error('NO_TOKEN')
  const j = (await (await get('https://lichess.org/api/account', 'application/json', 'Lichess')).json()) as { username?: string; id?: string }
  return { username: j.username ?? j.id ?? '' }
}

/** A player's games as PGN, newest first. `since` is a time in milliseconds. */
export async function userGames(username: string, opts: { max: number; since?: number; perfType?: string; evals?: boolean }): Promise<string> {
  const q = new URLSearchParams({ max: String(opts.max), moves: 'true', tags: 'true', clocks: 'false', evals: opts.evals ? 'true' : 'false', opening: 'true' })
  if (opts.since) q.set('since', String(opts.since))
  if (opts.perfType) q.set('perfType', opts.perfType)
  try {
    const res = await get(`https://lichess.org/api/games/user/${encodeURIComponent(username)}?${q}`, 'application/x-chess-pgn', 'Lichess')
    return await res.text()
  } catch (e) {
    if ((e as Error).message === 'NOT_FOUND') throw new Error(`Lichess has no player called ${username}.`)
    throw e
  }
}

/** Splits a PGN file into its games. */
export function splitPgn(text: string): string[] {
  return text.replace(/\r\n/g, '\n').split(/\n\s*\n(?=\[Event )/).map((g) => g.trim()).filter((g) => g.startsWith('['))
}

/** When a game was played, from its UTCDate/UTCTime (or Date) tags, in milliseconds. */
export function gameTime(pgn: string): number {
  const tag = (k: string) => new RegExp(`\\[${k} "([^"]*)"\\]`).exec(pgn)?.[1] ?? ''
  const d = (tag('UTCDate') || tag('Date')).split('.').map(Number)
  const t = (tag('UTCTime') || '00:00:00').split(':').map(Number)
  if (d.length !== 3 || d.some((x) => !Number.isFinite(x))) return 0
  return Date.UTC(d[0], d[1] - 1, d[2], t[0] || 0, t[1] || 0, t[2] || 0)
}

export interface TablebaseMove { uci: string; san: string; category: string; dtz: number | null; dtm: number | null; zeroing: boolean; checkmate: boolean; stalemate: boolean }
export interface TablebaseResult { category: string; dtz: number | null; dtm: number | null; checkmate: boolean; stalemate: boolean; insufficientMaterial: boolean; moves: TablebaseMove[] }

const tbCache = new Map<string, TablebaseResult>()

/** Perfect play for positions with up to 7 pieces, from tablebase.lichess.ovh. */
export async function tablebase(fen: string): Promise<TablebaseResult> {
  const hit = tbCache.get(fen)
  if (hit) return hit
  const res = await get(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`, 'application/json', 'the Lichess tablebase', false)
  const j = (await res.json()) as any
  const out: TablebaseResult = {
    category: j.category ?? 'unknown', dtz: j.dtz ?? null, dtm: j.dtm ?? null,
    checkmate: !!j.checkmate, stalemate: !!j.stalemate, insufficientMaterial: !!j.insufficient_material,
    moves: (j.moves ?? []).map((m: any) => ({ uci: m.uci, san: m.san, category: m.category ?? 'unknown', dtz: m.dtz ?? null, dtm: m.dtm ?? null, zeroing: !!m.zeroing, checkmate: !!m.checkmate, stalemate: !!m.stalemate }))
  }
  if (tbCache.size > 5000) tbCache.clear()
  tbCache.set(fen, out)
  return out
}

export interface WikiPage { title: string; url: string; blocks: { kind: 'h' | 'p'; text: string }[] }

/** The Wikibooks "Chess Opening Theory" page title for a line of SAN moves from the start. */
export function wikiTitle(sans: string[]): string {
  const path = sans.map((san, i) => `${Math.floor(i / 2) + 1}${i % 2 === 0 ? '._' : '...'}${san}`).join('/').replace(/[+!#?]/g, '')
  return 'Chess_Opening_Theory' + (path ? '/' + path : '')
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…' }
export function htmlText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, k) => ENTITIES[k] ?? m)
    .replace(/\s+/g, ' ')
    .trim()
}

/** Turns a Wikibooks extract into headings and paragraphs, as plain text, leaving out the reference sections. */
export function wikiBlocks(html: string): WikiPage['blocks'] {
  const out: WikiPage['blocks'] = []
  const re = /<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    const text = htmlText(m[2])
    if (!text) continue
    if (m[1][0].toLowerCase() === 'h') {
      if (/references|theory table|external links|further reading|see also|statistics|all possible/i.test(text)) break
      out.push({ kind: 'h', text })
    } else out.push({ kind: 'p', text })
  }
  return out
}

const wikiCache = new Map<string, WikiPage | null>()

/** The Wikibooks Chess Opening Theory page for a line, or null when there is none. */
export async function wikibook(sans: string[]): Promise<WikiPage | null> {
  if (sans.length > 40) return null
  const title = wikiTitle(sans)
  if (wikiCache.has(title)) return wikiCache.get(title)!
  const q = new URLSearchParams({ action: 'query', prop: 'extracts', formatversion: '2', format: 'json', redirects: '1', titles: title })
  const res = await get(`https://en.wikibooks.org/w/api.php?${q}`, 'application/json', 'Wikibooks', false)
  const j = (await res.json()) as { query?: { pages?: { title?: string; extract?: string; missing?: boolean }[] } }
  const p = j.query?.pages?.[0]
  const blocks = p && !p.missing && p.extract ? wikiBlocks(p.extract) : []
  const page = blocks.length ? { title: (p!.title ?? title).replace(/_/g, ' '), url: `https://en.wikibooks.org/wiki/${encodeURI((p!.title ?? title).replace(/ /g, '_'))}`, blocks } : null
  wikiCache.set(title, page)
  return page
}

export interface OnlinePuzzle { id: string; rating: number; themes: string[]; solution: string[]; initialPly: number; pgn: string; gameId?: string }

/**
 * One puzzle from the Lichess API, for when the puzzle set isn't downloaded. `angle` is a theme
 * (or "mix") and `difficulty` one of easiest, easier, normal, harder, hardest. The game's moves
 * lead up to the puzzle; the solution starts with the solver's move.
 */
export async function lichessPuzzle(angle: string, difficulty: string): Promise<OnlinePuzzle> {
  const q = new URLSearchParams({ angle: angle || 'mix', difficulty: difficulty || 'normal' })
  const j = (await (await get(`https://lichess.org/api/puzzle/next?${q}`, 'application/json', 'Lichess')).json()) as any
  if (!j?.puzzle?.solution?.length || typeof j?.game?.pgn !== 'string') throw new Error('Lichess sent a puzzle this app could not read.')
  return { id: String(j.puzzle.id), rating: Number(j.puzzle.rating) || 1500, themes: j.puzzle.themes ?? [], solution: j.puzzle.solution, initialPly: Number(j.puzzle.initialPly) || 0, pgn: j.game.pgn, gameId: j.game.id }
}
