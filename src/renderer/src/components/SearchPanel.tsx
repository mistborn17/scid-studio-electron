import { useEffect, useState } from 'react'
import { useStore, ListTab, updateTab, focusGame } from '../store'
import { buildQuery, emptySearch, formFromQuery, SearchForm } from '../lib/search'
import { flagList } from '../lib/flags'

/** The full search: players, ratings, dates, results, openings, length and position. */
export function SearchPanel({ tab }: { tab: ListTab }) {
  const [f, setF] = useState<SearchForm>(() => formFromQuery(tab.filter))
  // The form follows the box, so it always shows what is being searched.
  useEffect(() => { setF((x) => (buildQuery(x) === tab.filter ? x : formFromQuery(tab.filter))) }, [tab.filter])
  const game = useStore((s) => focusGame(s))
  const fen = game?.cursor.fen ?? ''
  const set = (p: Partial<SearchForm>) => setF((x) => ({ ...x, ...p }))
  const setR = (k: keyof SearchForm['results'], v: boolean) => setF((x) => ({ ...x, results: { ...x.results, [k]: v } }))
  /** A flag goes from any, to must have, to must not have, and back. */
  const cycleFlag = (c: string) => setF((x) => {
    const on = x.flagsOn.includes(c), off = x.flagsOff.includes(c)
    const flagsOn = on ? x.flagsOn.replace(c, '') : off ? x.flagsOn : x.flagsOn + c
    const flagsOff = on ? x.flagsOff + c : x.flagsOff.replace(c, '')
    return { ...x, flagsOn, flagsOff }
  })
  const query = buildQuery(f)
  const run = () => updateTab(tab.id, { filter: query })
  const clear = () => { setF(emptySearch()); updateTab(tab.id, { filter: '' }) }
  const posFrom = !f.fen ? '' : f.fen === fen && game ? `the board in “${game.model.title()}”` : 'the search'
  const text = (label: string, k: keyof SearchForm, ph = '') => (
    <label>{label}<input value={f[k] as string} placeholder={ph} onChange={(e) => set({ [k]: e.target.value })} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') run() }} /></label>
  )
  return (
    <div className="search-panel" role="search">
      <div className="search-grid">
        {text('Words', 'words', 'Player, event, site or date')}
        {text('White', 'white', 'Part of a name')}
        {text('Black', 'black', 'Part of a name')}
        <label className="check"><input type="checkbox" checked={f.anyColor} onChange={(e) => set({ anyColor: e.target.checked })} /> Either colour</label>
        {text('Event', 'event')}
        {text('Site', 'site')}
        <div className="pair">{text('Elo from', 'eloMin', 'Both players')}{text('to', 'eloMax')}</div>
        <div className="pair">{text('Date from', 'dateFrom', '2010 or 2010.03.01')}{text('to', 'dateTo')}</div>
        <div className="pair">{text('Opening (ECO) from', 'ecoFrom', 'B or B20')}{text('to', 'ecoTo')}</div>
        <div className="pair">{text('Moves from', 'movesMin')}{text('to', 'movesMax')}</div>
        <fieldset className="results">
          <legend>Result</legend>
          <label className="check"><input type="checkbox" checked={f.results.white} onChange={(e) => setR('white', e.target.checked)} /> 1-0</label>
          <label className="check"><input type="checkbox" checked={f.results.black} onChange={(e) => setR('black', e.target.checked)} /> 0-1</label>
          <label className="check"><input type="checkbox" checked={f.results.draw} onChange={(e) => setR('draw', e.target.checked)} /> ½-½</label>
          <label className="check"><input type="checkbox" checked={f.results.none} onChange={(e) => setR('none', e.target.checked)} /> Unfinished</label>
        </fieldset>
        <fieldset className="flags">
          <legend>Flags</legend>
          <div className="flag-chips compact">
            {flagList().map((x) => {
              const st = f.flagsOn.includes(x.c) ? 'on' : f.flagsOff.includes(x.c) ? 'off' : ''
              return <button key={x.c} className={'flag ' + st} aria-label={`${x.name}: ${st === 'on' ? 'must have' : st === 'off' ? 'must not have' : 'any'}`}
                title={`${x.name}. Click to require it, again to exclude it, again for any.`} onClick={() => cycleFlag(x.c)}>{st === 'off' ? '−' : ''}{x.c}</button>
            })}
          </div>
        </fieldset>
        <fieldset className="position">
          <legend>Position</legend>
          <label className="check"><input type="checkbox" checked={!!f.fen} disabled={!fen && !f.fen} onChange={(e) => set({ fen: e.target.checked ? fen : '' })} /> {f.fen ? `Reaches the position from ${posFrom}` : `Reaches the board position of ${game ? `“${game.model.title()}”` : 'the current game'}`}</label>
          <label>Match
            <select value={f.posType} disabled={!f.fen} onChange={(e) => set({ posType: e.target.value as SearchForm['posType'] })}>
              <option value="exact">The exact position</option>
              <option value="pawns">The same pawns</option>
              <option value="material">The same material</option>
            </select>
          </label>
          {!fen && !f.fen && <span className="dim small">Open a game to search for one of its positions.</span>}
        </fieldset>
      </div>
      <div className="form-actions">
        <button className="primary" onClick={run}>Search</button>
        <button onClick={clear}>Clear</button>
        <button onClick={() => updateTab(tab.id, { searchOpen: false })}>Close</button>
        <span className="dim small mono search-preview">{query || 'All games'}</span>
      </div>
    </div>
  )
}
