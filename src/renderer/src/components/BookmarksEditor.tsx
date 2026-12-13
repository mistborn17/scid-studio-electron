import { useState } from 'react'
import { useStore } from '../store'
import { baseName } from '../lib/format'
import * as Bm from '../bookmarkActions'

/** Games and positions you bookmarked, to come back to. */
export function BookmarksEditor() {
  const list = useStore((s) => s.settings?.bookmarks ?? [])
  const bases = useStore((s) => s.bases)
  const [editing, setEditing] = useState<string | null>(null)
  const where = (b: (typeof list)[number]) => {
    if (!b.file) return 'Saved with the bookmark'
    const open = bases.find((x) => x.file.replace(/\.si4$/i, '') === b.file!.replace(/\.si4$/i, ''))
    return `${open?.name ?? baseName(b.file)}, game ${b.n}${open ? '' : ' (closed)'}`
  }
  return (
    <div className="bookmarks">
      <div className="bm-head">
        <h2>Bookmarks</h2>
        <span className="dim">Press ⌘D in a game to bookmark the position on the board.</span>
      </div>
      {!list.length && <div className="empty-hint pad">No bookmarks yet. Open a game, go to a position and press ☆ above the moves.</div>}
      <ul className="bm-list">
        {list.map((b, i) => (
          <li key={b.id}>
            {editing === b.id ? (
              <input
                aria-label="Bookmark name" autoFocus defaultValue={b.title}
                onBlur={(e) => { setEditing(null); void Bm.renameBookmark(b.id, e.target.value) }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null) }}
              />
            ) : (
              <button className="bm-open link" onClick={() => void Bm.openBookmark(b.id)} title="Open the game at this position">
                <span className="bm-title">{b.title}</span>
                <span className="bm-move">{b.move}</span>
              </button>
            )}
            <span className="dim bm-where">{where(b)} · {new Date(b.added).toLocaleDateString()}</span>
            <span className="bm-tools">
              <button title="Move up" aria-label="Move up" disabled={i === 0} onClick={() => void Bm.moveBookmark(b.id, -1)}>↑</button>
              <button title="Move down" aria-label="Move down" disabled={i === list.length - 1} onClick={() => void Bm.moveBookmark(b.id, 1)}>↓</button>
              <button onClick={() => setEditing(b.id)}>Rename</button>
              <button onClick={() => void Bm.removeBookmark(b.id)}>Remove</button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
