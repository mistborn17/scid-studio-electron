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
