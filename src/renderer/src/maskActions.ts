import { studio, TreeMask, MaskMove } from './api'
import { getState, setState, toast, focusGame } from './store'
import { errText } from './actions'
import { setMaskMove, setMaskNote, addGameToMask, maskSize } from './lib/mask'

let loading: Promise<void> | null = null

/** Loads the tree mask once: the file picked before, or the default one. */
export function ensureMask(): Promise<void> {
  if (getState().mask) return Promise.resolve()
  loading ??= (async () => {
    const want = getState().settings?.maskFile
    try {
      const r = await studio.mask.load(want)
      setState({ mask: { file: r.file, data: r.mask } })
    } catch (e) {
      toast(`${errText(e)} Using an empty mask.`, 'error')
      const r = await studio.mask.load().catch(() => ({ file: '', mask: { positions: {} } as TreeMask }))
      setState({ mask: { file: r.file, data: r.mask } })
    } finally {
      loading = null
    }
  })()
  return loading
}

async function change(fn: (m: TreeMask) => TreeMask) {
  await ensureMask()
  const cur = getState().mask!
  const data = fn(cur.data)
  setState({ mask: { ...cur, data } })
  if (!cur.file) return
  try { await studio.mask.save(cur.file, data) } catch (e) { toast(`Couldn't save the tree mask: ${errText(e)}`, 'error') }
}

export const markMove = (fen: string, san: string, patch: Partial<MaskMove> | null) => change((m) => setMaskMove(m, fen, san, patch))
export const notePosition = (fen: string, text: string) => change((m) => setMaskNote(m, fen, text))
export function setMaskOnly(on: boolean) { setState({ maskOnly: on }) }

/** Marks every move of the game in view, variations too, as yours. */
export async function addGameMoves() {
  const t = focusGame()
  if (!t) { toast('Open a game to add its moves to the tree mask.'); return }
  let added = 0
  await change((m) => { const r = addGameToMask(m, t.model); added = r.added; return r.mask })
  toast(added ? `Added ${added} move${added === 1 ? '' : 's'} to the tree mask` : 'Every move of this game is already in the tree mask')
}

async function useFile(file: string, data?: TreeMask) {
  try {
    const mask = data ?? (await studio.mask.load(file)).mask
    if (data) await studio.mask.save(file, data)
    setState({ mask: { file, data: mask } })
    setState({ settings: await studio.settings.set({ maskFile: file }) })
    const n = maskSize(mask)
    toast(`Tree mask: ${n.moves.toLocaleString()} marked move${n.moves === 1 ? '' : 's'} in ${n.positions.toLocaleString()} position${n.positions === 1 ? '' : 's'}`)
  } catch (e) { toast(errText(e), 'error') }
}

export async function openMaskFile() {
  const f = await studio.dialog.openMask()
  if (f) await useFile(f)
}

/** Saves the mask to a new file and keeps working in that file. */
export async function saveMaskAs() {
  await ensureMask()
  const f = await studio.dialog.saveMask()
  if (f) await useFile(f, getState().mask!.data)
}

/** Empties the mask, after asking. */
export async function clearMask() {
  await ensureMask()
  const n = maskSize(getState().mask!.data)
  if (!n.moves && !n.positions) return
  if (!window.confirm(`Remove all ${n.moves.toLocaleString()} marked moves and notes from the tree mask? This can't be undone.`)) return
  await change(() => ({ positions: {} }))
}
