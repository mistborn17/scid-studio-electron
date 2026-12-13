import { app } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'

/** Folder holding the Scid core, the ECO file, sample bases, books and Stockfish. */
export function resourcesDir(): string {
  const packaged = join(process.resourcesPath, 'resources')
  if (app.isPackaged && existsSync(packaged)) return packaged
  return join(app.getAppPath(), 'resources')
}
