import { useEffect, useState } from 'react'
import { studio } from '../api'
import { flagList } from '../lib/flags'
import * as F from '../flagActions'

/** One toggle for each of Scid's game flags, for game `n` of a database. */
/** `refresh` false leaves the game lists alone (for the list's own menu). */
export function FlagChips({ slot, n, rev = 0, compact = false, refresh = true, onChange }: { slot: number; n: number; rev?: number; compact?: boolean; refresh?: boolean; onChange?: (flags: string) => void }) {
  const [flags, setFlags] = useState<string | null>(null)
  const [custom, setCustom] = useState<string[]>([])
  useEffect(() => {
    let live = true
    studio.scid.gameFlags(slot, n).then((f) => { if (live) setFlags(f) }, () => { if (live) setFlags('') })
    F.customFlagNames(slot).then((c) => { if (live) setCustom(c) })
    return () => { live = false }
  }, [slot, n, rev])
  const writable = F.canFlag(slot)
  const toggle = async (c: string) => {
    const on = !(flags ?? '').includes(c)
    const next = await F.setGameFlag(slot, n, c, on, custom, refresh)
    if (next != null) { setFlags(next); onChange?.(next) }
  }
  const list = flagList(custom).filter((f) => !compact || !/[1-6]/.test(f.c) || custom[Number(f.c) - 1]?.trim() || (flags ?? '').includes(f.c))
  return (
    <div className={'flag-chips' + (compact ? ' compact' : '')} role="group" aria-label={`Flags of game ${n}`}>
      {list.map((f) => {
        const on = (flags ?? '').includes(f.c)
        return (
          <button key={f.c} className={'flag' + (on ? ' on' : '')} aria-pressed={on} disabled={!writable || flags == null}
            title={`${f.name}${writable ? (on ? ' (click to clear)' : ' (click to set)') : ''}`} onClick={() => toggle(f.c)}>
            {f.c}{compact ? '' : <span className="flag-name">{f.name}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** Names for the six custom flags of a database. */
export function CustomFlagNames({ slot, onSaved }: { slot: number; onSaved?: (names: string[]) => void }) {
  const [names, setNames] = useState<string[]>(['', '', '', '', '', ''])
  const [saved, setSaved] = useState<string[]>(['', '', '', '', '', ''])
  const load = async () => {
    const c = await F.customFlagNames(slot)
    const six = [0, 1, 2, 3, 4, 5].map((i) => c[i] ?? '')
    setNames(six); setSaved(six)
    return six
  }
  useEffect(() => { load() }, [slot]) // eslint-disable-line react-hooks/exhaustive-deps
  const writable = F.canFlag(slot)
  const save = async (i: number) => {
    if (names[i].trim() === saved[i].trim()) return
    if (await F.nameCustomFlag(slot, i + 1, names[i])) onSaved?.(await load())
  }
  return (
    <div className="custom-flags">
      <div className="dim small">Custom flag names (up to 8 letters)</div>
      {names.map((v, i) => (
        <label key={i}>{i + 1}
          <input value={v} maxLength={8} disabled={!writable} placeholder={`Custom ${i + 1}`} aria-label={`Name of custom flag ${i + 1}`}
            onChange={(e) => setNames(names.map((x, k) => (k === i ? e.target.value : x)))}
            onBlur={() => save(i)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        </label>
      ))}
    </div>
  )
}
