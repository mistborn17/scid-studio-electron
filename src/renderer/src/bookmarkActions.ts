import { studio, Bookmark } from './api'
import { getState, setState, toast, focusGame, updateTab, GameTab } from './store'
import { errText, openBase, openGame, loadPgnText, singleTab } from './actions'
import { pathOf, nodeAt, moveName, gameTitle } from './lib/bookmarks'

export const bookmarks = (): Bookmark[] => getState().settings?.bookmarks ?? []

async function save(list: Bookmark[]) {
  try { setState({ settings: await studio.settings.set({ bookmarks: list }) }) } catch (e) { toast(errText(e), 'error') }
}

const fileOf = (t: GameTab) => (t.slot == null ? undefined : getState().bases.find((b) => b.slot === t.slot)?.file)

/** The bookmark for the game and position in view, if there is one. */
export function bookmarkHere(t: GameTab | undefined = focusGame()): Bookmark | undefined {
  if (!t) return undefined
  const file = fileOf(t)
  return bookmarks().find((b) => b.fen === t.cursor.fen && (file ? b.file === file && b.n === t.gameNumber : !b.file && b.title === gameTitle(t.model)))
}

/** Bookmarks the game in view at its current position, or takes the bookmark off if it has one. */
export async function toggleBookmark() {
  const t = focusGame()
  if (!t) { toast('Open a game to bookmark a position in it.'); return }
  const here = bookmarkHere(t)
  if (here) { await removeBookmark(here.id); toast('Bookmark removed'); return }
  const file = fileOf(t)
  const inBase = !!file && t.gameNumber != null && !getState().bases.find((b) => b.slot === t.slot)?.clipbase
  const b: Bookmark = {
    id: `bm${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    title: gameTitle(t.model),
    ...(inBase ? { file, n: t.gameNumber } : { pgn: t.model.toPgn() }),
    path: pathOf(t.model, t.cursor),
    fen: t.cursor.fen,
    move: moveName(t.cursor),
    added: new Date().toISOString()
  }
  await save([b, ...bookmarks()])
  toast(`Bookmarked ${b.title} at ${b.move}`)
}

export async function removeBookmark(id: string) { await save(bookmarks().filter((b) => b.id !== id)) }

export async function renameBookmark(id: string, title: string) {
  const t = title.trim()
  if (!t) return
  await save(bookmarks().map((b) => (b.id === id ? { ...b, title: t } : b)))
}

/** Moves a bookmark up or down the list. */
export async function moveBookmark(id: string, by: -1 | 1) {
  const list = [...bookmarks()]
  const i = list.findIndex((b) => b.id === id)
  const j = i + by
  if (i < 0 || j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j], list[i]]
  await save(list)
}

/** Opens a bookmarked game at its position, opening its database first if it's closed. */
export async function openBookmark(id: string) {
  const b = bookmarks().find((x) => x.id === id)
  if (!b) return
  if (b.file && b.n != null) {
    const base = await openBase(b.file, { quiet: true, openList: false })
    if (!base) { toast(`Couldn't open ${b.file}. Has it moved?`, 'error'); return }
    await openGame(base.slot, b.n)
    const t = focusGame()
    if (t?.slot !== base.slot || t.gameNumber !== b.n) return
    goTo(t, b)
  } else if (b.pgn) {
    try { loadPgnText(b.pgn) } catch (e) { toast(errText(e), 'error'); return }
    goTo(focusGame()!, b)
  }
}

function goTo(t: GameTab, b: Bookmark) {
  const { node, exact } = nodeAt(t.model, b.path, b.fen)
  updateTab(t.id, { cursor: node })
  if (!exact) toast(`The game has changed since you bookmarked it, so ${b.move} isn't in it now.`)
}

export function openBookmarks() { singleTab('bookmarks') }
