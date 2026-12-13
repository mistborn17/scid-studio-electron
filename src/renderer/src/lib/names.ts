/**
 * Finds player names that are probably the same person spelled differently:
 * "Carlsen, Magnus", "Carlsen,Magnus", "Magnus Carlsen" and "Carlsén, Magnus" all
 * become one key, and "Carlsen, M" joins them when only one Carlsen has a first name
 * starting with M.
 */
export interface PlayerName { name: string; games: number }
export interface NameGroup { target: string; names: PlayerName[]; games: number; byInitial: boolean }

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Surname and first names as lower-case words without accents or punctuation. */
export function nameParts(name: string): { surname: string; given: string[] } {
  const p = plain(name).replace(/[^a-z,\s]/g, ' ')
  if (p.includes(',')) {
    const [s, ...rest] = p.split(',')
    return { surname: s.trim().replace(/\s+/g, ' '), given: rest.join(' ').split(/\s+/).filter(Boolean) }
  }
  const words = p.split(/\s+/).filter(Boolean)
  // "Magnus Carlsen": the last word is the surname. One word is a handle or a surname alone.
  return words.length > 1 ? { surname: words[words.length - 1], given: words.slice(0, -1) } : { surname: words[0] ?? '', given: [] }
}

export const nameKey = (name: string) => { const { surname, given } = nameParts(name); return [surname, ...given].join(' ') }

/** Groups of two or more spellings, the most-played spelling first as the suggested name. */
export function spellingGroups(players: PlayerName[]): NameGroup[] {
  const byKey = new Map<string, PlayerName[]>()
  for (const p of players) {
    const k = nameKey(p.name)
    if (!k || k.length < 3) continue
    let list = byKey.get(k)
    if (!list) byKey.set(k, (list = []))
    list.push(p)
  }
  const groups = new Map<string, { names: PlayerName[]; byInitial: boolean }>()
  for (const [k, names] of byKey) groups.set(k, { names: [...names], byInitial: false })

  // "Carlsen, M" goes with the one full name that matches it, if there is exactly one.
  const full = new Map<string, string[]>() // "carlsen m" -> keys with a longer first name
  for (const k of byKey.keys()) {
    const { surname, given } = nameParts(byKey.get(k)![0].name)
    if (given.length && given[0].length > 1) {
      const ik = `${surname} ${given[0][0]}`
      full.set(ik, [...(full.get(ik) ?? []), k])
    }
  }
  for (const k of [...groups.keys()]) {
    const { surname, given } = nameParts(byKey.get(k)![0].name)
    if (given.length !== 1 || given[0].length !== 1) continue
    const matches = full.get(`${surname} ${given[0]}`) ?? []
    if (matches.length !== 1) continue
    const into = groups.get(matches[0])!
    into.names.push(...groups.get(k)!.names)
    into.byInitial = true
    groups.delete(k)
  }

  const out: NameGroup[] = []
  for (const g of groups.values()) {
    if (g.names.length < 2) continue
    // The most-played spelling wins; on a tie, the longer one, which usually has the full first name.
    const names = [...g.names].sort((a, b) => b.games - a.games || b.name.length - a.name.length || a.name.localeCompare(b.name))
    out.push({ target: names[0].name, names, games: names.reduce((a, n) => a + n.games, 0), byInitial: g.byInitial })
  }
  return out.sort((a, b) => b.games - a.games || a.target.localeCompare(b.target))
}
