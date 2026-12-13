import { app } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import { dirname, join } from 'path'
import { loadSettings, saveSettings, LichessSync } from './settings'
import { userGames, splitPgn, gameTime } from './lichess'
import type { ScidCore } from './scidcore'

export interface SyncResult { added: number; username: string; slot: number; base: string; numGames: number }

/** Where pulled games go unless the user picks another database. */
export function defaultSyncBase(username: string): string {
  return join(app.getPath('documents'), 'Scid Studio', `Lichess ${username}.si4`)
}

const norm = (p: string) => p.replace(/\.si4$/i, '')

/**
 * Pulls the games the player finished on Lichess since the last pull into a Scid database,
 * oldest first so the database stays in playing order. The first pull takes the latest `max` games.
 */
export async function syncLichess(scid: ScidCore, max = 300): Promise<SyncResult> {
  const s: LichessSync | undefined = loadSettings().lichessSync
  const username = s?.username?.trim()
  if (!username) throw new Error('Choose the Lichess player whose games to pull.')
  const base = s?.base || defaultSyncBase(username)
  let info = (await scid.bases()).find((b) => norm(b.file) === norm(base))
  if (!info) {
    if (existsSync(base) || existsSync(norm(base) + '.si4')) info = await scid.open(base)
    else { mkdirSync(dirname(base), { recursive: true }); info = await scid.create(base) }
  }
  const pgn = await userGames(username, { max, since: s?.since || undefined })
  const games = splitPgn(pgn)
  let added = 0
  let numGames = info.numGames
  if (games.length) {
    const r = await scid.importText(info.slot, games.slice().reverse().join('\n\n') + '\n')
    added = r.added
    numGames = r.numGames
  }
  const newest = Math.max(s?.since ? s.since - 1 : 0, ...games.map(gameTime))
  saveSettings({ lichessSync: { ...s!, username, base, since: newest ? newest + 1 : s?.since ?? 0, lastRun: Date.now(), lastAdded: added } })
  return { added, username, slot: info.slot, base, numGames }
}
