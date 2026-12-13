import type { GameModel, MoveNode } from './game'

/** The fields of the search form. Empty fields are left out of the query. */
export interface SearchForm {
  /** Plain words: they match players, event, site or date. */
  words: string
  white: string
  black: string
  /** Match the two names on either side. */
  anyColor: boolean
  event: string
  site: string
  eloMin: string
  eloMax: string
  dateFrom: string
  dateTo: string
  results: { white: boolean; black: boolean; draw: boolean; none: boolean }
  ecoFrom: string
  ecoTo: string
  movesMin: string
  movesMax: string
  /** Search for this position, or '' for none. */
  fen: string
  posType: 'exact' | 'pawns' | 'material'
  /** Flag letters every game must have, and ones it must not have. */
  flagsOn: string
  flagsOff: string
}

export const emptySearch = (): SearchForm => ({
  words: '', white: '', black: '', anyColor: false, event: '', site: '', eloMin: '', eloMax: '', dateFrom: '', dateTo: '',
  results: { white: true, black: true, draw: true, none: true }, ecoFrom: '', ecoTo: '', movesMin: '', movesMax: '', fen: '', posType: 'exact', flagsOn: '', flagsOff: ''
})

/** Quotes a value when it has spaces or quotes; quotes inside are dropped, since the search can't hold them. */
export function quote(v: string): string {
  const t = v.trim().replace(/"/g, '')
  return /\s/.test(t) ? `"${t}"` : t
}

const range = (a: string, b: string) => {
  const lo = a.trim(), hi = b.trim()
  if (!lo && !hi) return ''
  return lo && hi && lo === hi ? lo : `${lo}-${hi}`
}

/** The query the game list understands, for the form. */
export function buildQuery(f: SearchForm): string {
  const out: string[] = []
  const add = (k: string, v: string) => { if (v.trim()) out.push(`${k}:${quote(v)}`) }
  if (f.words.trim()) out.push(quote(f.words))
  if (f.anyColor) { add('player', f.white); add('player', f.black) } else { add('white', f.white); add('black', f.black) }
  add('event', f.event)
  add('site', f.site)
  const elo = range(f.eloMin, f.eloMax)
  if (elo) out.push(`elo:${f.eloMin.trim() && !f.eloMax.trim() ? f.eloMin.trim() : elo}`)
  const date = f.dateFrom.trim() && f.dateTo.trim() ? range(f.dateFrom, f.dateTo) : f.dateFrom.trim() ? `${f.dateFrom.trim()}-` : f.dateTo.trim() ? `-${f.dateTo.trim()}` : ''
  if (date) out.push(`date:${date}`)
  const r = f.results
  const picked = [r.white && '1-0', r.black && '0-1', r.draw && 'draw', r.none && '*'].filter(Boolean)
  if (picked.length && picked.length < 4) out.push(`result:${picked.join(',')}`)
  const eco = range(f.ecoFrom.toUpperCase(), f.ecoTo.toUpperCase())
  if (eco) out.push(`eco:${f.ecoFrom.trim() && !f.ecoTo.trim() ? f.ecoFrom.trim().toUpperCase() + '-' : eco}`)
  const moves = f.movesMin.trim() && !f.movesMax.trim() ? `${f.movesMin.trim()}-` : range(f.movesMin, f.movesMax)
  if (moves) out.push(`moves:${moves}`)
  if (f.flagsOn) out.push(`flag:${f.flagsOn}`)
  if (f.flagsOff) out.push(`noflag:${f.flagsOff}`)
  if (f.fen.trim()) {
    out.push(`fen:"${f.fen.trim()}"`)
    if (f.posType !== 'exact') out.push(`pos:${f.posType}`)
  }
  return out.join(' ')
}

const KEYS = new Set(['white', 'black', 'player', 'event', 'site', 'elo', 'date', 'year', 'result', 'eco', 'moves', 'fen', 'pos', 'flag', 'noflag'])

/** The form for a query, so the form shows what the box searches. Terms the form has no field for are dropped. */
export function formFromQuery(q: string): SearchForm {
  const f = emptySearch()
  const words: string[] = []
  const players: string[] = []
  const split = (v: string) => { const i = v.indexOf('-'); return i < 0 ? [v, v] : [v.slice(0, i), v.slice(i + 1)] }
  for (const m of q.matchAll(/([A-Za-z]+):(?:"([^"]*)"?|(\S*))|"([^"]*)"?|(\S+)/g)) {
    const key = m[1]?.toLowerCase()
    if (!key || !KEYS.has(key)) { words.push(m[0].replace(/"/g, '')); continue }
    const v = (m[2] ?? m[3] ?? '').trim()
    if (!v) continue
    if (key === 'white' || key === 'black' || key === 'event' || key === 'site' || key === 'fen') f[key] = v
    else if (key === 'player') players.push(v)
    else if (key === 'elo') { const [a, b] = split(v); f.eloMin = a; f.eloMax = v.includes('-') ? b : '' }
    else if (key === 'moves') { const [a, b] = split(v); f.movesMin = a; f.movesMax = v.includes('-') ? b : '' }
    else if (key === 'date' || key === 'year') { const [a, b] = split(v); f.dateFrom = a; f.dateTo = v.includes('-') ? b : a }
    else if (key === 'eco') { const [a, b] = split(v.toUpperCase()); f.ecoFrom = a; f.ecoTo = v.includes('-') ? b : a }
    else if (key === 'flag') f.flagsOn = [...new Set(v.toUpperCase())].join('')
    else if (key === 'noflag') f.flagsOff = [...new Set(v.toUpperCase())].join('')
    else if (key === 'pos') { if (v === 'pawns' || v === 'material') f.posType = v }
    else {
      const r = v.toLowerCase().split(',')
      f.results = {
        white: r.some((x) => ['1-0', 'white', 'w'].includes(x)),
        black: r.some((x) => ['0-1', 'black', 'b'].includes(x)),
        draw: r.some((x) => ['draw', '1/2', '1/2-1/2', '=', 'd'].includes(x)),
        none: r.some((x) => ['*', 'none', 'unfinished'].includes(x))
      }
    }
  }
  if (players.length) { f.anyColor = true; f.white = players[0]; f.black = players[1] ?? '' }
  f.words = words.join(' ')
  return f
}

/** The query for a position search. */
export const positionQuery = (fen: string) => `fen:"${fen}"`

/** The position an exact position search looks for, if any. */
export function searchFen(query: string): string | undefined {
  if (/\bpos:(pawns|material)\b/i.test(query)) return undefined
  return /\bfen:"([^"]+)"/i.exec(query)?.[1]
}

const boardKey = (fen: string) => fen.split(' ').slice(0, 2).join(' ')

/** The first move of the main line that reaches the position (board and side to move). */
export function findPosition(model: GameModel, fen: string): MoveNode | undefined {
  const key = boardKey(fen)
  for (let n: MoveNode | undefined = model.root; n; n = n.children[0]) if (boardKey(n.fen) === key) return n
  return undefined
}
