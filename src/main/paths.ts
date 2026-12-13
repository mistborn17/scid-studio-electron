import { app } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'

/** Folder holding the Scid core, the ECO file, sample bases, books and Stockfish. */
export function resourcesDir(): string {
  if (app.isPackaged) {
    const packaged = join(process.resourcesPath, 'resources')
    if (existsSync(packaged)) return packaged
  }
  return join(app.getAppPath(), 'resources')
}
