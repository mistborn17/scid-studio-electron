import { studio } from './api'
import { getState, setState, focusGame, toast } from './store'
import { buildCrosstable, TGame } from './lib/crosstable'
import { errText, singleTab } from './actions'

/** Most games read for one tournament. */
export const MAX_GAMES = 5000

const known = (v: string | undefined) => !!v && !/^\?*$/.test(v.trim())

/** Reads a tournament's games from a database: the same event, and the same site when it has one. */
export async function loadTournament(slot: number, event: string, site: string): Promise<TGame[]> {
  const r = await studio.scid.list(slot, `event:"${event.replace(/"/g, '')}"`, 1, MAX_GAMES, '')
  const out: TGame[] = []
  for (const line of r.text.split('\n')) {
    if (!line.trim()) continue
    const f = line.split('\t').map((x) => x.trim())
    if (f[5] !== event || (known(site) && f[10] !== site) || (f[13] ?? '').includes('D')) continue
    out.push({ n: Number(f[0]), white: f[1], black: f[2], result: f[3], date: f[4], welo: Number(f[7]) || 0, belo: Number(f[8]) || 0, round: f[11] ?? '' })
  }
  return out
}

/** Opens the crosstable of the open game's tournament. */
export async function openCrosstable() {
  const g = focusGame()
  if (!g) { toast('Open a game from a database to see its tournament.', 'error'); return }
  const event = g.model.headers.get('Event') ?? ''
  if (g.slot == null) { toast('Save the game in a database first: the crosstable is built from the games there.', 'error'); return }
  if (!known(event)) { toast('This game has no event name, so there is no tournament to show.', 'error'); return }
  await showCrosstable(g.slot, event, g.model.headers.get('Site') ?? '')
}

export async function showCrosstable(slot: number, event: string, site: string) {
  setState({ crosstable: { slot, event, site, loading: true, error: '', table: null } })
  singleTab('crosstable')
  try {
    const table = buildCrosstable(await loadTournament(slot, event, site))
    const now = getState().crosstable
    if (now?.slot === slot && now.event === event && now.site === site) setState({ crosstable: { ...now, loading: false, table } })
  } catch (e) {
    const now = getState().crosstable
    if (now) setState({ crosstable: { ...now, loading: false, error: errText(e) } })
  }
}
