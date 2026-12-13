/** Scid's game flags. D (deleted) is kept apart, since the list has its own way to delete. */
export interface Flag { c: string; name: string }

export const FLAGS: Flag[] = [
  { c: 'W', name: 'White opening' },
  { c: 'B', name: 'Black opening' },
  { c: 'M', name: 'Middlegame' },
  { c: 'E', name: 'Endgame' },
  { c: 'N', name: 'Novelty' },
  { c: 'P', name: 'Pawn structure' },
  { c: 'T', name: 'Tactics' },
  { c: 'K', name: 'Kingside play' },
  { c: 'Q', name: 'Queenside play' },
  { c: '!', name: 'Brilliancy' },
  { c: '?', name: 'Blunder' },
  { c: 'U', name: 'User' },
  { c: '1', name: 'Custom 1' },
  { c: '2', name: 'Custom 2' },
  { c: '3', name: 'Custom 3' },
  { c: '4', name: 'Custom 4' },
  { c: '5', name: 'Custom 5' },
  { c: '6', name: 'Custom 6' }
]

/** The flags with the database's own names for its custom flags. */
export function flagList(custom: string[] = []): Flag[] {
  return FLAGS.map((f) => {
    const i = Number(f.c) - 1
    const own = i >= 0 ? custom[i]?.trim() : ''
    return own ? { c: f.c, name: own } : f
  })
}

/** The name of one flag letter. */
export const flagName = (c: string, custom: string[] = []) => flagList(custom).find((f) => f.c === c.toUpperCase())?.name ?? c

/** The flags to show in the list: everything but D. */
export const shownFlags = (s: string) => s.replace(/D/g, '')

/** "White opening, Tactics" for a flag string. */
export const describeFlags = (s: string, custom: string[] = []) => shownFlags(s).split('').map((c) => flagName(c, custom)).join(', ')
