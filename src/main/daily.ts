import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'fs'
import { join, dirname } from 'path'

/**
 * Daily training progress: the schedule of each drill, the courses you chose and a log of
 * each day. The renderer owns the rules; this file only keeps them.
 */
const file = () => join(app.getPath('userData'), 'daily.json')

export function loadDaily(): unknown {
  try { return existsSync(file()) ? JSON.parse(readFileSync(file(), 'utf8')) : null } catch { return null }
}

/** Writes a temporary file first so a crash can't leave half a file. */
export function saveDaily(data: unknown): boolean {
  mkdirSync(dirname(file()), { recursive: true })
  writeFileSync(file() + '.part', JSON.stringify(data))
  renameSync(file() + '.part', file())
  return true
}
