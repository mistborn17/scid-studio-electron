import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'fs'
import { join, dirname } from 'path'

/**
 * A tree mask, as in Scid: your own marks on moves in the opening tree (in your repertoire,
 * a colour, a symbol, a note) and notes on positions, kept apart from any database.
 * The renderer owns the contents; this file only reads and writes them as JSON.
 */
export interface MaskMove { mine?: boolean; color?: string; nag?: string; comment?: string }
export interface MaskPos { comment?: string; moves: Record<string, MaskMove> }
export interface TreeMask { positions: Record<string, MaskPos> }

export const defaultMaskFile = () => join(app.getPath('userData'), 'tree-mask.json')

/** Reads a mask file; a missing file is an empty mask. Throws for a file that isn't a mask. */
export function loadMask(file = defaultMaskFile()): { file: string; mask: TreeMask } {
  if (!existsSync(file)) return { file, mask: { positions: {} } }
  let j: unknown
  try { j = JSON.parse(readFileSync(file, 'utf8')) } catch { throw new Error(`${file} isn't a tree mask file.`) }
  const p = (j as { positions?: unknown })?.positions
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error(`${file} isn't a tree mask file.`)
  const positions: Record<string, MaskPos> = {}
  for (const [k, v] of Object.entries(p as Record<string, MaskPos>)) {
    if (v && typeof v === 'object' && v.moves && typeof v.moves === 'object') positions[k] = { ...(typeof v.comment === 'string' ? { comment: v.comment } : {}), moves: v.moves }
  }
  return { file, mask: { positions } }
}

/** Saves a mask, writing a temporary file first so a crash can't leave half a file. Gives the number of positions. */
export function saveMask(file: string, mask: TreeMask): number {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file + '.part', JSON.stringify({ version: 1, positions: mask.positions }))
  renameSync(file + '.part', file)
  return Object.keys(mask.positions).length
}
