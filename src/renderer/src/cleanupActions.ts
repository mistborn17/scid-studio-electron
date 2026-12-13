import { studio } from './api'
import { getState, setState, activeTab, toast } from './store'
import { spellingGroups, NameGroup } from './lib/names'
import * as A from './actions'

/** The database to clean up: the one whose game list is showing, else the first one you can change. */
export function cleanupSlot(): number | undefined {
  const t = activeTab()
  if (t && (t.kind === 'list' || t.kind === 'cleanup')) return t.slot
  if (t?.kind === 'game' && t.slot) return t.slot
  return getState().bases.find((b) => !b.clipbase && !b.readOnly)?.slot ?? getState().bases.find((b) => !b.clipbase)?.slot
}

export function openCleanup(slot = cleanupSlot()) {
  if (slot == null) { toast('Open a database first.', 'error'); return }
  const id = `cleanup-${slot}`
  const s = getState()
  if (!s.tabs.some((t) => t.id === id)) setState({ tabs: [...s.tabs.filter((t) => t.kind !== 'welcome'), { kind: 'cleanup', id, slot, preview: false }] })
  A.activate(id)
}

/** Every game number in a base, for undeleting them all. */
const allNumbers = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

export interface DupeGroup { nums: number[]; title: string }

/** Duplicate groups with a short title for each, the copy to keep first. */
export async function findDuplicates(slot: number, show = 40): Promise<DupeGroup[]> {
  const groups = await studio.scid.duplicates(slot)
  const out: DupeGroup[] = []
  for (const [i, nums] of groups.entries()) {
    let title = `Games ${nums.join(', ')}`
    if (i < show) {
      try {
        const g = await studio.scid.game(slot, nums[0])
        const h = (k: string) => g.pgn.match(new RegExp(`\\[${k} "([^"]*)"\\]`))?.[1] ?? '?'
        title = `${h('White')} – ${h('Black')}, ${h('Date').replace(/\.\?\?/g, '')}, ${h('Result')}`
      } catch { /* keep the numbers */ }
    }
    out.push({ nums, title })
  }
  return out
}

/** Marks every copy but the first in each group as deleted. Returns how many were marked. */
export async function deleteDuplicates(slot: number, groups: DupeGroup[]): Promise<number> {
  const extra = groups.flatMap((g) => g.nums.slice(1))
  if (!extra.length) return 0
  const n = await studio.scid.setDeleted(slot, extra, true)
  bump(slot)
  return n
}

export async function playerSpellings(slot: number): Promise<NameGroup[]> {
  return spellingGroups(await studio.scid.players(slot))
}

/** Renames every other spelling in the group to the chosen one. Returns games changed. */
export async function mergeNames(slot: number, names: string[], target: string): Promise<number> {
  let n = 0
  for (const name of names) if (name !== target) n += await studio.scid.renamePlayer(slot, name, target)
  bump(slot)
  return n
}

export async function renamePlayer(slot: number, from: string, to: string): Promise<number> {
  const n = await studio.scid.renamePlayer(slot, from.trim(), to.trim())
  bump(slot)
  return n
}

export async function classify(slot: number, all: boolean): Promise<number> {
  const n = await studio.scid.classify(slot, all)
  bump(slot)
  return n
}

export async function undeleteAll(slot: number): Promise<number> {
  const b = getState().bases.find((x) => x.slot === slot)
  const n = await studio.scid.setDeleted(slot, allNumbers(b?.numGames ?? 0), false)
  bump(slot)
  return n
}

/** Removes deleted games for good, after asking. Returns null if you said no. */
export async function compact(slot: number, deleted: number): Promise<{ removed: number; numGames: number } | null> {
  if (!window.confirm(`Remove ${deleted.toLocaleString()} deleted ${deleted === 1 ? 'game' : 'games'} for good? This can't be undone.`)) return null
  const r = await studio.scid.compact(slot)
  await A.refreshBases()
  bump(slot)
  // Game numbers have changed, so open games no longer point at the right record.
  setState((s) => ({ tabs: s.tabs.map((t) => (t.kind === 'game' && t.slot === slot ? { ...t, slot: undefined, gameNumber: undefined, dirty: true } : t)) }))
  return r
}

export async function exportGames(slot: number, kind: 'pgn' | 'pdf' | 'html' | 'tex', filter = '') {
  const b = getState().bases.find((x) => x.slot === slot)
  const r = await studio.scid.export(slot, kind, b?.name ?? 'games', filter, !!filter)
  if (!r) return null
  toast(`Exported ${r.count.toLocaleString()} ${r.count === 1 ? 'game' : 'games'}${r.capped ? ' (the first ones only; an export holds at most 2,000)' : ''}`)
  return r
}

export async function toggleDeleted(slot: number, n: number, on: boolean) {
  await studio.scid.setDeleted(slot, [n], on)
}

function bump(slot: number) {
  setState((s) => ({ tabs: s.tabs.map((t) => (t.kind === 'list' && t.slot === slot ? { ...t, rev: t.rev + 1 } : t)) }))
}
