import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'fs'
import { join, dirname } from 'path'

/**
 * The opening repertoire: one card per position where you have a move, with its
 * spaced-repetition schedule. The renderer owns the rules; this file only keeps them.
 */
export interface RepCard {
  key: string
  fen: string
  move: string
  san: string
  color: 'white' | 'black'
  line: string[]
  due: number
  interval: number
  ease: number
  reps: number
  lapses: number
  added: number
}

const file = () => join(app.getPath('userData'), 'repertoire.json')

export function loadRepertoire(): RepCard[] {
  try {
    if (!existsSync(file())) return []
    const j = JSON.parse(readFileSync(file(), 'utf8')) as { cards?: RepCard[] }
    return Array.isArray(j.cards) ? j.cards.filter((c) => c && typeof c.fen === 'string' && typeof c.move === 'string') : []
  } catch { return [] }
}

/** Saves the whole repertoire, writing a temporary file first so a crash can't leave half a file. */
export function saveRepertoire(cards: RepCard[]): number {
  mkdirSync(dirname(file()), { recursive: true })
  writeFileSync(file() + '.part', JSON.stringify({ version: 1, cards }))
  renameSync(file() + '.part', file())
  return cards.length
}
