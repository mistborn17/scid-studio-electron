import { useEffect, useRef, useState, useCallback } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { studio } from '../api'
import { useStore, ListTab, updateTab } from '../store'
import * as A from '../actions'
import { SearchPanel } from './SearchPanel'
import { searchFen } from '../lib/search'
import * as C from '../cleanupActions'
import * as F from '../flagActions'
import { FlagChips, CustomFlagNames } from './GameFlags'
import { describeFlags, shownFlags } from '../lib/flags'

interface Row { deleted: boolean; flags: string; n: number; white: string; black: string; result: string; date: string; event: string; moves: string; welo: string; belo: string; eco: string; site: string; round: string }

const PAGE = 200
const COLS: { key: keyof Row; label: string; w: number; align?: 'right' | 'center' }[] = [
  { key: 'n', label: '#', w: 72, align: 'right' },
  { key: 'white', label: 'White', w: 180 },
  { key: 'welo', label: 'Elo', w: 52, align: 'right' },
  { key: 'black', label: 'Black', w: 180 },
  { key: 'belo', label: 'Elo', w: 52, align: 'right' },
  { key: 'result', label: 'Result', w: 64, align: 'center' },
  { key: 'moves', label: 'Moves', w: 58, align: 'right' },
  { key: 'eco', label: 'ECO', w: 52 },
  { key: 'date', label: 'Date', w: 96 },
  { key: 'event', label: 'Event', w: 200 },
  { key: 'site', label: 'Site', w: 160 },
  { key: 'round', label: 'Round', w: 60 },
  { key: 'flags', label: 'Flags', w: 64 }
]

/** The sort key behind each column. */
const SORT_KEY: Record<keyof Row, string> = { n: 'n', white: 'white', welo: 'welo', black: 'black', belo: 'belo', result: 'result', moves: 'moves', eco: 'eco', date: 'date', event: 'event', site: 'site', round: 'round', deleted: 'n', flags: '' }

/** A name for a sort the menu doesn't list, such as "Event, Z to A" from a second click. */
function sortLabel(sort: string): string {
  const names: Record<string, string> = { n: 'Game number', white: 'White', black: 'Black', welo: 'White rating', belo: 'Black rating', elo: 'Rating', result: 'Result', moves: 'Length', eco: 'Opening (ECO)', date: 'Date', event: 'Event', site: 'Site', round: 'Round' }
  const key = sort.replace(/[+-]$/, '')
  const desc = sort.endsWith('-')
  const numeric = ['n', 'welo', 'belo', 'elo', 'moves', 'date', 'eco', 'result'].includes(key)
  return `${names[key] ?? key}, ${numeric ? (desc ? 'high to low' : 'low to high') : desc ? 'Z to A' : 'A to Z'}`
}

const RESULTS: Record<string, string> = { '=-=': '½-½', '1-0': '1-0', '0-1': '0-1', '*': '*' }

function parseRows(text: string): Row[] {
  const out: Row[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const f = line.split('\t').map((x) => x.trim())
    out.push({ n: Number(f[0]), white: f[1], black: f[2], result: RESULTS[f[3]] ?? f[3], date: f[4], event: f[5], moves: f[6], welo: f[7], belo: f[8], eco: f[9], site: f[10], round: f[11], flags: f[13] ?? '', deleted: (f[13] ?? '').includes('D') })
  }
  return out
}

/** Virtualized game list: only visible rows are fetched (200 at a time) and drawn. */
export function GameListEditor({ tab }: { tab: ListTab }) {
  const base = useStore((s) => s.bases.find((b) => b.slot === tab.slot))
  const [count, setCount] = useState(0)
  const [selected, setSelected] = useState(0)
  const [query, setQuery] = useState(tab.filter)
  const [error, setError] = useState('')
  const [menu, setMenu] = useState<{ index: number; n: number; x: number; y: number } | null>(null)
  const [names, setNames] = useState(0)
  const pages = useRef(new Map<number, Row[] | 'loading'>())
  const [, force] = useState(0)
  const gen = useRef(0)
  const scroller = useRef<HTMLDivElement>(null)

  const reset = useCallback(async (filter: string) => {
    const g = ++gen.current
    pages.current.clear()
    let c = 0
    try {
      c = await studio.scid.filterText(tab.slot, filter)
      if (g !== gen.current) return
      setError('')
    } catch (e) {
      if (g !== gen.current) return
      setError(A.errText(e))
    }
    setCount(c)
    setSelected(0)
    force((x) => x + 1)
  }, [tab.slot])

  useEffect(() => { reset(tab.filter) }, [tab.rev, tab.filter, tab.sort, reset])
  // A search from elsewhere (the form, a position search) shows up in the box.
  useEffect(() => { setQuery(tab.filter) }, [tab.filter])

  // Debounced search as you type.
  useEffect(() => {
    if (query === tab.filter) return
    const t = setTimeout(() => updateTab(tab.id, { filter: query }), 180)
    return () => clearTimeout(t)
  }, [query, tab.filter, tab.id])

  const v = useVirtualizer({ count, getScrollElement: () => scroller.current, estimateSize: () => 24, overscan: 20 })

  const rowAt = (i: number): Row | undefined => {
    const p = Math.floor(i / PAGE)
    const page = pages.current.get(p)
    if (page === undefined) {
      pages.current.set(p, 'loading')
      const g = gen.current
      ;(async () => {
        // The engine keeps one filter per base; passing ours re-applies it if another view changed it.
        const r = await studio.scid.list(tab.slot, tab.filter, p * PAGE + 1, PAGE, tab.sort ?? '')
        if (g !== gen.current) return
        pages.current.set(p, parseRows(r.text))
        force((x) => x + 1)
      })()
      return undefined
    }
    return page === 'loading' ? undefined : page[i % PAGE]
  }

  const open = (i: number, preview: boolean) => {
    const r = rowAt(i)
    if (r) A.openGame(tab.slot, r.n, preview, searchFen(tab.filter))
  }

  /** Marks or unmarks a game as deleted; it stays in the list, greyed out, until the base is cleaned up. */
  const toggleDelete = async (i: number) => {
    const r = rowAt(i)
    if (!r) return
    try {
      await C.toggleDeleted(tab.slot, r.n, !r.deleted)
      r.deleted = !r.deleted
      force((x) => x + 1)
    } catch (e) { setError(A.errText(e)) }
  }

  /** Opens the flag menu for row `i`, at the pointer or under the row. */
  const openFlags = (i: number, x?: number, y?: number) => {
    const r = rowAt(i)
    if (!r) return
    const box = scroller.current?.getBoundingClientRect()
    setMenu({ index: i, n: r.n, x: x ?? (box?.left ?? 0) + 80, y: y ?? (box?.top ?? 0) + 48 })
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const n = Math.max(0, Math.min(count - 1, selected + (e.key === 'ArrowDown' ? 1 : -1)))
      setSelected(n)
      v.scrollToIndex(n)
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault()
      const n = Math.max(0, Math.min(count - 1, selected + (e.key === 'PageDown' ? 25 : -25)))
      setSelected(n); v.scrollToIndex(n)
    } else if (e.key === 'Enter') {
      open(selected, false)
    } else if (e.key === ' ') {
      e.preventDefault(); open(selected, true)
    } else if (e.key === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); openFlags(selected)
    } else if (e.key === 'Escape' && menu) {
      setMenu(null)
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !base?.readOnly && !base?.clipbase) {
      e.preventDefault(); toggleDelete(selected)
    }
    e.stopPropagation()
  }

  if (!base) return <div className="empty-hint pad">This database is closed.</div>
  const totalW = COLS.reduce((a, c) => a + c.w, 0)

  return (
    <div className="game-list">
      <div className="list-bar">
        <input
          className="search"
          placeholder={`Search ${base.numGames.toLocaleString()} games by player, event, site or date, or with terms like elo:2500 eco:B20`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); scroller.current?.focus() } e.stopPropagation() }}
        />
        <label className="sort" title="Sort the list. You can also click a column heading.">Sort
          <select aria-label="Sort" value={tab.sort ?? ''} onChange={(e) => A.setListSort(tab.id, e.target.value)}>
            {!A.LIST_SORTS.some((x) => x.v === (tab.sort ?? '')) && <option value={tab.sort}>{sortLabel(tab.sort ?? '')}</option>}
            {A.LIST_SORTS.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
          </select>
        </label>
        <span className="count">{count.toLocaleString()} {count === 1 ? 'game' : 'games'}{query ? ` of ${base.numGames.toLocaleString()}` : ''}</span>
        <button className={tab.searchOpen ? 'on' : ''} onClick={() => updateTab(tab.id, { searchOpen: !tab.searchOpen })} title="Search by rating, date, result, opening or position (⌘⇧F)">Search…</button>
        <button onClick={() => A.newGame()} title="New game (⌘N)">New game</button>
        {!base.readOnly && <button onClick={() => A.importPgnInto(tab.slot)}>Import PGN…</button>}
        <button disabled={count === 0} onClick={() => openFlags(selected)} title="Flag the selected game: white or black opening, endgame, tactics and others (F, or right-click a game)">Flags…</button>
        <button onClick={() => C.openCleanup(tab.slot)} title="Repeated games, player names, opening codes, deleted games and export">Clean up…</button>
      </div>
      {tab.searchOpen && <SearchPanel tab={tab} />}
      {error && <div className="list-error error">{error}</div>}
      <div className="list-scroll" ref={scroller} tabIndex={0} onKeyDown={onKey}>
        <div className="list-head" style={{ width: totalW }}>
          {COLS.map((c) => {
            const k = SORT_KEY[c.key]
            if (!k) return <div key={c.label + c.key} className="cell" style={{ width: c.w, textAlign: c.align }} title="Scid's game flags. Search them with flag:WT or noflag:T.">{c.label}</div>
            const dir = tab.sort === `${k}+` ? 'asc' : tab.sort === `${k}-` ? 'desc' : ''
            return (
              <button key={c.label + c.key} className={'cell sortable' + (dir ? ' sorted' : '')} style={{ width: c.w, textAlign: c.align }}
                aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
                title={`Sort by ${c.key === 'welo' ? 'White rating' : c.key === 'belo' ? 'Black rating' : c.key === 'n' ? 'game number' : c.label.toLowerCase()}`}
                onClick={() => A.setListSort(tab.id, A.nextSort(tab.sort, k))}>
                {c.label}{dir === 'asc' ? ' ▲' : dir === 'desc' ? ' ▼' : ''}
              </button>
            )
          })}
        </div>
        <div style={{ height: v.getTotalSize(), width: totalW, position: 'relative' }}>
          {v.getVirtualItems().map((it) => {
            const r = rowAt(it.index)
            return (
              <div
                key={it.key}
                className={'list-row' + (it.index === selected ? ' sel' : '') + (it.index % 2 ? ' odd' : '') + (r?.deleted ? ' deleted' : '')}
                title={r?.deleted ? 'Deleted. Press Delete to restore it, or clean up the database to remove it.' : undefined}
                style={{ transform: `translateY(${it.start}px)`, height: it.size }}
                onClick={() => { setSelected(it.index); open(it.index, true) }}
                onDoubleClick={() => open(it.index, false)}
                onContextMenu={(e) => { e.preventDefault(); setSelected(it.index); openFlags(it.index, e.clientX, e.clientY) }}
              >
                {r ? COLS.map((c) => (
                  c.key === 'flags'
                    ? <div key={c.label + c.key} className="cell flags mono" style={{ width: c.w }} title={describeFlags(r.flags) || undefined}>{shownFlags(r.flags)}</div>
                    : <div key={c.label + c.key} className={'cell' + (c.key === 'result' ? ' res' : '')} style={{ width: c.w, textAlign: c.align }}>
                      {String(r[c.key] ?? '').replace(/^\?+$/, '').replace(/\.\?\?/g, '')}
                    </div>
                )) : <div className="cell loading" style={{ width: totalW }}>…</div>}
              </div>
            )
          })}
        </div>
        {menu && (
          <>
            <div className="menu-shade" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null) }} />
            <div className="flag-menu" role="dialog" aria-label={`Flags of game ${menu.n}`} style={{ left: Math.min(menu.x, window.innerWidth - 300), top: Math.min(menu.y, window.innerHeight - 420) }}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null) } }}>
              <div className="flag-menu-head">Flags of game {menu.n.toLocaleString()}<button className="x" aria-label="Close" onClick={() => setMenu(null)}>×</button></div>
              {!F.canFlag(tab.slot) && <div className="dim small">{base.readOnly ? 'This database is open read-only.' : 'Flags are kept in Scid databases. Import these games into one to flag them.'}</div>}
              <FlagChips slot={tab.slot} n={menu.n} rev={tab.rev + names} refresh={false} onChange={(f) => { const r = rowAt(menu.index); if (r && r.n === menu.n) { r.flags = f; force((x) => x + 1) } }} />
              <CustomFlagNames slot={tab.slot} onSaved={() => setNames((x) => x + 1)} />
            </div>
          </>
        )}
        {count === 0 && !error && <div className="empty-hint pad">{query ? 'No games match.' : 'This database has no games yet. Import a PGN file or save a game into it.'}</div>}
      </div>
    </div>
  )
}
