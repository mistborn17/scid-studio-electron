import { studio } from './api'
import { getState, toast } from './store'
import { bumpLists, errText } from './actions'
import { flagName } from './lib/flags'

/** Whether games in this base can be flagged: it has to be a Scid database you can write to. */
export function canFlag(slot: number | undefined): boolean {
  const b = slot == null ? undefined : getState().bases.find((x) => x.slot === slot)
  return !!b && !b.readOnly && !b.memoryOnly && !b.clipbase
}

/** Turns one flag on or off for a game, and refreshes the lists of that base. Gives the game's new flags. */
/** `refresh` false leaves the game lists alone, for a list that updates its own row. */
export async function setGameFlag(slot: number, n: number, c: string, on: boolean, custom: string[] = [], refresh = true): Promise<string | null> {
  try {
    await studio.scid.setFlag(slot, [n], c, on)
    if (refresh) bumpLists(slot)
    toast(`${on ? 'Flagged' : 'Unflagged'} game ${n.toLocaleString()}: ${flagName(c, custom)}`)
    return await studio.scid.gameFlags(slot, n)
  } catch (e) {
    toast(errText(e), 'error')
    return null
  }
}

/** The database's names for its six custom flags. */
export async function customFlagNames(slot: number): Promise<string[]> {
  try { return await studio.scid.customFlags(slot) } catch { return [] }
}

/** Names a custom flag (Scid keeps up to 8 letters). */
export async function nameCustomFlag(slot: number, c: number, name: string): Promise<boolean> {
  try {
    await studio.scid.setCustomFlag(slot, c, name.trim())
    return true
  } catch (e) {
    toast(errText(e), 'error')
    return false
  }
}
