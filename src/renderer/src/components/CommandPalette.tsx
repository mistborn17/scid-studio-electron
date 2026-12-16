import { useEffect, useMemo, useRef, useState } from 'react'
import { studio } from '../api'
import { useStore, setState, getState } from '../store'
import { COMMANDS } from '../commands'
import * as A from '../actions'

/** How well a command matches: its label first, then the other words it goes by, each word of the query on its own. */
export function commandScore(q: string, label: string, also = ''): number {
  const direct = fuzzy(q, label)
  if (direct >= 0) return direct
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hay = `${label} ${also}`.toLowerCase()
  return words.length && words.every((w) => hay.includes(w)) ? 40 : -1
}

function fuzzy(q: string, s: string): number {
  q = q.toLowerCase(); s = s.toLowerCase()
  if (!q) return 1
  const i = s.indexOf(q)
  if (i >= 0) return 100 - i
  let j = 0
  for (const ch of s) if (ch === q[j]) j++
  return j === q.length ? 10 : -1
}

interface Item { id: string; label: string; hint?: string; run: () => void }

export function CommandPalette() {
  const mode = useStore((s) => s.palette)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [games, setGames] = useState<Item[]>([])
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => { if (mode) { setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 0) } }, [mode])

  // Quick open: search the current database's games.
  useEffect(() => {
    if (mode !== 'games') return
    const s = getState()
    const t = s.tabs.find((x) => x.id === s.activeId)
    const slot = t?.kind === 'list' ? t.slot : t?.kind === 'game' && t.slot ? t.slot : s.bases.find((b) => !b.clipbase)?.slot
    if (!slot) { setGames([]); return }
    let live = true
    const timer = setTimeout(async () => {
      if (!q.trim()) { setGames([]); return }
      const r = await studio.scid.list(slot, q.trim(), 1, 50)
      if (!live) return
      setGames(r.text.split('\n').filter((l) => l.trim()).map((l) => {
        const f = l.split('\t').map((x) => x.trim())
        return { id: f[0], label: `${f[1]} – ${f[2]}  ${f[3]}`, hint: [f[5], f[4]].filter((x) => x && !/^\?+$/.test(x)).join(' · '), run: () => A.openGame(slot, Number(f[0])) }
      }))
      setSel(0)
    }, 120)
    return () => { live = false; clearTimeout(timer) }
  }, [mode, q])

  const items: Item[] = useMemo(() => {
    const cmds = (text: string) => COMMANDS.map((c) => ({ id: c.id, label: c.label, hint: c.key, run: c.run, score: commandScore(text, c.label, c.also) }))
      .filter((c) => c.score >= 0).sort((a, b) => b.score - a.score)
    if (mode !== 'games') return cmds(q)
    // ">" switches to commands, as in VS Code; otherwise close matches come above the games.
    if (q.startsWith('>')) return cmds(q.slice(1).trim())
    const t = q.trim()
    const near = t.length >= 3 ? cmds(t).filter((c) => c.score >= 40).slice(0, 4) : []
    return [...near.map((c) => ({ ...c, label: c.label, hint: c.hint ? `Command · ${c.hint}` : 'Command' })), ...games]
  }, [mode, q, games])

  if (!mode) return null
  const close = () => setState({ palette: null })
  const run = (i: Item) => { close(); setTimeout(i.run, 0) }

  return (
    <div className="palette-backdrop" onMouseDown={close}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          placeholder={mode === 'games' ? 'Search games, or type > for commands…' : 'Type a command'}
          onChange={(e) => { setQ(e.target.value); setSel(0) }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') close()
            else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
            else if (e.key === 'Enter' && items[sel]) run(items[sel])
          }}
        />
        <div className="palette-list">
          {items.map((it, i) => (
            <div key={it.id + i} className={'palette-item' + (i === sel ? ' sel' : '')} onMouseEnter={() => setSel(i)} onClick={() => run(it)}>
              <span>{it.label}</span>{it.hint && <span className="dim">{it.hint}</span>}
            </div>
          ))}
          {mode === 'games' && !q && <div className="palette-item dim">Type a player, event or site name, or a command such as flip</div>}
          {mode === 'games' && q && !q.startsWith('>') && !items.length && <div className="palette-item dim">No games or commands found</div>}
        </div>
      </div>
    </div>
  )
}
