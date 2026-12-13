import { useCallback, useEffect, useState } from 'react'
import { studio } from '../api'
import { useStore, CleanupTab, toast } from '../store'
import * as A from '../actions'
import * as C from '../cleanupActions'
import type { NameGroup } from '../lib/names'
import { Card } from './PrepEditor'

type Info = { numGames: number; deleted: number; noEco: number }

const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`

/** Tools that tidy one database: duplicates, name spellings, ECO codes, deleted games and export. */
export function CleanupEditor({ tab }: { tab: CleanupTab }) {
  const base = useStore((s) => s.bases.find((b) => b.slot === tab.slot))
  const [info, setInfo] = useState<Info | null>(null)
  const [infoError, setInfoError] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [dupes, setDupes] = useState<C.DupeGroup[] | null>(null)
  const [names, setNames] = useState<NameGroup[] | null>(null)
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const refresh = useCallback(async () => {
    try { setInfo(await studio.scid.cleanupInfo(tab.slot)); setInfoError('') } catch (e) { setInfo(null); setInfoError(A.errText(e)) }
  }, [tab.slot])
  useEffect(() => { refresh() }, [refresh, base?.numGames])

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label); setError('')
    try { await fn() } catch (e) { setError(A.errText(e)) } finally { setBusy(''); refresh() }
  }

  if (!base) return <div className="empty-hint pad">This database is closed.</div>
  const locked = base.clipbase || base.readOnly || !!infoError
  const why = infoError || (base.readOnly ? 'This database is read-only.' : 'The clipbase only lives in memory.')

  return (
    <div className="review cleanup">
      <div className="review-form">
        <h2>Clean up {base.name}</h2>
        <p className="dim">Find repeated games, fix player names that are spelled more than one way, add opening codes and remove deleted games.</p>
        {locked && <div className="note">{why} You can still export its games.</div>}
        {info && (
          <div className="cards">
            <Card label="Games" value={info.numGames.toLocaleString()} />
            <Card label="Marked as deleted" value={info.deleted.toLocaleString()} tone={info.deleted ? 'bad' : ''} />
            <Card label="Without an opening code" value={info.noEco.toLocaleString()} />
          </div>
        )}
        {busy && <div className="dim"><span className="spinner" /> {busy}</div>}
        {error && <div className="error">{error}</div>}
      </div>

      {!locked && (
        <>
          <section className="cleanup-sec">
            <h3>Repeated games</h3>
            <p className="dim small">Games with the same players, date, result and moves. The copy with the most notes is kept.</p>
            <div className="form-actions">
              <button disabled={!!busy} onClick={() => run('Looking for repeated games…', async () => setDupes(await C.findDuplicates(tab.slot)))}>Find repeated games</button>
              {dupes && dupes.length > 0 && (
                <button className="primary" disabled={!!busy} onClick={() => run('Deleting the extra copies…', async () => {
                  const n = await C.deleteDuplicates(tab.slot, dupes)
                  toast(`Marked ${plural(n, 'extra copy', 'extra copies')} as deleted`)
                  setDupes([])
                })}>Delete {plural(dupes.reduce((a, g) => a + g.nums.length - 1, 0), 'extra copy', 'extra copies')}</button>
              )}
            </div>
            {dupes && dupes.length === 0 && <div className="dim">No repeated games.</div>}
            {dupes && dupes.length > 0 && (
              <table className="stat-table clickable">
                <thead><tr><th>Game</th><th>Copies</th></tr></thead>
                <tbody>
                  {dupes.slice(0, 40).map((g) => (
                    <tr key={g.nums.join()} onClick={() => A.openGame(tab.slot, g.nums[0], true)} title="Open the copy that is kept">
                      <td>{g.title}</td><td className="dim">#{g.nums[0]} kept, {g.nums.slice(1).map((n) => '#' + n).join(', ')} deleted</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {dupes && dupes.length > 40 && <div className="dim small">And {plural(dupes.length - 40, 'more group')}.</div>}
          </section>

          <section className="cleanup-sec">
            <h3>Player names</h3>
            <p className="dim small">Names that look like the same person, such as "Carlsen, Magnus", "Carlsen,M" and "Magnus Carlsen".</p>
            <div className="form-actions">
              <button disabled={!!busy} onClick={() => run('Reading player names…', async () => { setNames(await C.playerSpellings(tab.slot)); setPicked({}) })}>Find spellings</button>
            </div>
            {names && names.length === 0 && <div className="dim">Every player has one spelling.</div>}
            {names && names.length > 0 && (
              <table className="stat-table">
                <thead><tr><th>Spellings</th><th>Use</th><th /></tr></thead>
                <tbody>
                  {names.slice(0, 60).map((g) => {
                    const target = picked[g.target] ?? g.target
                    return (
                      <tr key={g.target}>
                        <td>{g.names.map((n) => <div key={n.name}>{n.name} <span className="dim small">{plural(n.games, 'game')}</span></div>)}{g.byInitial && <div className="dim small">Matched by first initial, so check it's the same person.</div>}</td>
                        <td>
                          <select aria-label={`Name to use for ${g.target}`} value={target} onChange={(e) => setPicked({ ...picked, [g.target]: e.target.value })}>
                            {g.names.map((n) => <option key={n.name}>{n.name}</option>)}
                          </select>
                        </td>
                        <td><button disabled={!!busy} onClick={() => run(`Renaming to ${target}…`, async () => {
                          const n = await C.mergeNames(tab.slot, g.names.map((x) => x.name), target)
                          toast(`Renamed the player in ${plural(n, 'game')}`)
                          setNames((list) => list!.filter((x) => x !== g))
                        })}>Merge</button></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            <div className="rename-row">
              <input placeholder="Rename this player" value={from} onChange={(e) => setFrom(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
              <span className="dim">to</span>
              <input placeholder="New name" value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
              <button disabled={!!busy || !from.trim() || !to.trim()} onClick={() => run(`Renaming ${from}…`, async () => {
                const n = await C.renamePlayer(tab.slot, from, to)
                toast(`Renamed ${from.trim()} in ${plural(n, 'game')}`)
                setFrom(''); setTo('')
              })}>Rename</button>
            </div>
          </section>

          <section className="cleanup-sec">
            <h3>Opening codes</h3>
            <p className="dim small">Works out each game's ECO code from its moves.</p>
            <div className="form-actions">
              <button disabled={!!busy || info?.noEco === 0} onClick={() => run('Adding opening codes…', async () => toast(`Added codes to ${plural(await C.classify(tab.slot, false), 'game')}`))}>Add missing codes</button>
              <button disabled={!!busy} onClick={() => run('Redoing every opening code…', async () => toast(`Set codes on ${plural(await C.classify(tab.slot, true), 'game')}`))}>Redo all codes</button>
            </div>
          </section>

          <section className="cleanup-sec">
            <h3>Deleted games</h3>
            <p className="dim small">Press Delete in the game list to mark a game. Marked games stay until you remove them here.</p>
            <div className="form-actions">
              <button className="danger" disabled={!!busy || !info?.deleted} onClick={() => run('Removing deleted games…', async () => {
                const r = await C.compact(tab.slot, info!.deleted)
                if (r) toast(`Removed ${plural(r.removed, 'game')}. ${plural(r.numGames, 'game')} left.`)
              })}>Remove deleted games</button>
              <button disabled={!!busy || !info?.deleted} onClick={() => run('Restoring games…', async () => { await C.undeleteAll(tab.slot); toast('Restored every deleted game') })}>Restore them all</button>
            </div>
          </section>
        </>
      )}

      <section className="cleanup-sec">
        <h3>Export</h3>
        <p className="dim small">Saves every game except deleted ones. A PDF prints the moves and comments, two columns to a page.</p>
        <div className="form-actions">
          <button disabled={!!busy} onClick={() => run('Exporting…', () => C.exportGames(tab.slot, 'pgn'))}>Export PGN…</button>
          <button disabled={!!busy} onClick={() => run('Making the PDF…', () => C.exportGames(tab.slot, 'pdf'))}>Export PDF…</button>
        </div>
      </section>
    </div>
  )
}
