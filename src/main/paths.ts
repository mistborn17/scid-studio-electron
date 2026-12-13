import { app } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'

/** Folder holding tcscid, Tcl's library, bridge.tcl, sample bases and books. */
export function resourcesDir(): string {
  const packaged = join(process.resourcesPath, 'resources')
  if (app.isPackaged && existsSync(packaged)) return packaged
  return join(app.getAppPath(), 'resources')
}

export function tcscidPath(): string {
  if (process.env.SCID_TCSCID) return process.env.SCID_TCSCID
  const exe = process.platform === 'win32' ? 'tcscid.exe' : 'tcscid'
  return join(resourcesDir(), 'bin', `${process.platform}-${process.arch}`, exe)
}
