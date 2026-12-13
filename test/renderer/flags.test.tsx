import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, useStore, focusGame, GameTab, ListTab } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import * as F from '../../src/renderer/src/flagActions'
import { FLAGS, flagList, flagName, shownFlags, describeFlags } from '../../src/renderer/src/lib/flags'
import * as L from '../../src/renderer/src/lib/search'
import { FlagChips, CustomFlagNames } from '../../src/renderer/src/components/GameFlags'
import { GameListEditor } from '../../src/renderer/src/components/GameListEditor'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'
import { SearchPanel } from '../../src/renderer/src/components/SearchPanel'

const S = studio as any
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const base = (b: any = {}) => ({ slot: 2, name: 'db', file: '/db', numGames: 3, filterCount: 3, readOnly: false, clipbase: false, ...b })

describe('flag names', () => {
  it('names flags, with the database names for custom ones', () => {
    expect(FLAGS).toHaveLength(18)
    expect(flagName('w')).toBe('White opening')
    expect(flagName('3', ['', '', 'Prep'])).toBe('Prep')
    expect(flagName('3')).toBe('Custom 3')
    expect(flagName('Z')).toBe('Z')
    expect(flagList(['Rep', ' ']).slice(12, 14).map((f) => f.name)).toEqual(['Rep', 'Custom 2'])
    expect(shownFlags('DWT')).toBe('WT')
    expect(describeFlags('DW!')).toBe('White opening, Brilliancy')
  })
})

describe('flag actions', () => {
  it('flags games, refreshes the lists and reports errors', async () => {
    setState({ bases: [base(), base({ slot: 3, readOnly: true }), base({ slot: 4, memoryOnly: true }), base({ slot: 5, clipbase: true })], tabs: [{ kind: 'list', id: 'l', slot: 2, filter: '', rev: 0, preview: false }] })
    expect([F.canFlag(2), F.canFlag(3), F.canFlag(4), F.canFlag(5), F.canFlag(9), F.canFlag(undefined)]).toEqual([true, false, false, false, false, false])
    S.scid.gameFlags.mockResolvedValueOnce('WT')
    expect(await F.setGameFlag(2, 1, 'T', true)).toBe('WT')
    expect(S.scid.setFlag).toHaveBeenLastCalledWith(2, [1], 'T', true)
    expect((getState().tabs[0] as ListTab).rev).toBe(1)
    expect(getState().toast?.text).toBe('Flagged game 1: Tactics')
    await F.setGameFlag(2, 1, 'T', false, [], false)
    expect((getState().tabs[0] as ListTab).rev).toBe(1)
    expect(getState().toast?.text).toBe('Unflagged game 1: Tactics')
    S.scid.setFlag.mockRejectedValueOnce(new Error('This database is read-only.'))
    expect(await F.setGameFlag(2, 1, 'T', true)).toBeNull()
    expect(getState().toast).toMatchObject({ text: 'This database is read-only.', kind: 'error' })

    S.scid.customFlags.mockRejectedValueOnce(new Error('closed'))
    expect(await F.customFlagNames(2)).toEqual([])
    expect(await F.nameCustomFlag(2, 1, ' Prep ')).toBe(true)
    expect(S.scid.setCustomFlag).toHaveBeenLastCalledWith(2, 1, 'Prep')
    S.scid.setCustomFlag.mockRejectedValueOnce(new Error('read-only'))
    expect(await F.nameCustomFlag(2, 1, 'X')).toBe(false)
  })
})

describe('flag chips', () => {
  it('shows and toggles a game\'s flags', async () => {
    setState({ bases: [base()] })
    S.scid.gameFlags.mockResolvedValue('W')
    S.scid.customFlags.mockResolvedValue(['Prep', '', '', '', '', ''])
    const onChange = vi.fn()
    render(<FlagChips slot={2} n={1} onChange={onChange} />)
    await tick()
    const w = screen.getByRole('button', { name: /^WWhite opening/ })
    expect(w.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Prep')).toBeTruthy()
    S.scid.gameFlags.mockResolvedValue('WT')
    fireEvent.click(screen.getByRole('button', { name: /^TTactics/ }))
    await tick()
    expect(S.scid.setFlag).toHaveBeenLastCalledWith(2, [1], 'T', true)
    expect(onChange).toHaveBeenLastCalledWith('WT')
    fireEvent.click(screen.getByRole('button', { name: /^WWhite opening/ }))
    await tick()
    expect(S.scid.setFlag).toHaveBeenLastCalledWith(2, [1], 'W', false)
    S.scid.setFlag.mockRejectedValueOnce(new Error('nope'))
    onChange.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /^NNovelty/ }))
    await tick()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('is compact in the game editor, hides unnamed custom flags and is locked in a read-only base', async () => {
    setState({ bases: [base({ readOnly: true })] })
    S.scid.gameFlags.mockRejectedValueOnce(new Error('gone'))
    S.scid.customFlags.mockResolvedValue(['', 'Rep', '', '', '', ''])
    const { unmount } = render(<FlagChips slot={2} n={1} compact />)
    await tick()
    expect(screen.queryByRole('button', { name: '1' })).toBeNull()
    expect(screen.getByRole('button', { name: '2' })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'W' }) as HTMLButtonElement).disabled).toBe(true)
    unmount()
  })

  it('names custom flags when one changes', async () => {
    setState({ bases: [base()] })
    S.scid.customFlags.mockResolvedValue(['Prep'])
    const onSaved = vi.fn()
    render(<CustomFlagNames slot={2} onSaved={onSaved} />)
    await tick()
    const one = screen.getByLabelText('Name of custom flag 1') as HTMLInputElement
    expect(one.value).toBe('Prep')
    fireEvent.blur(one)
    await tick()
    expect(S.scid.setCustomFlag).not.toHaveBeenCalled()
    const two = screen.getByLabelText('Name of custom flag 2')
    fireEvent.change(two, { target: { value: 'Rep' } })
    S.scid.customFlags.mockResolvedValue(['Prep', 'Rep'])
    fireEvent.keyDown(two, { key: 'Enter' })
    fireEvent.blur(two)
    await tick()
    expect(S.scid.setCustomFlag).toHaveBeenLastCalledWith(2, 2, 'Rep')
    expect(onSaved).toHaveBeenLastCalledWith(['Prep', 'Rep', '', '', '', ''])
    fireEvent.keyDown(two, { key: 'a' })
    S.scid.setCustomFlag.mockRejectedValueOnce(new Error('read-only'))
    fireEvent.change(two, { target: { value: 'X' } })
    fireEvent.blur(two)
    await tick()
    expect(onSaved).toHaveBeenCalledTimes(1)
  })
})

describe('flags in the game list', () => {
  function mount(b: any = {}) {
    setState({ bases: [base(b)] })
    setState({ tabs: [{ kind: 'list', id: 'l1', slot: 2, filter: '', rev: 0, preview: false }], activeId: 'l1' })
    function Live() { const t = useStore((s) => s.tabs.find((x) => x.id === 'l1')) as ListTab; return <GameListEditor tab={t} /> }
    return render(<Live />)
  }

  it('shows a flags column and flags a game from its menu', async () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1000, height: 600, top: 0, left: 0, bottom: 600, right: 1000, x: 0, y: 0, toJSON() {} } as DOMRect)
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 600 })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
    S.scid.filterText.mockResolvedValue(2)
    S.scid.list.mockResolvedValue({ filterCount: 2, text: '1\tAnna\tB\t1-0\t2020\tE\t40\t0\t0\tB20\tS\t1\tf\tWT\n2\tBob\tB\t1-0\t2020\tE\t40\t0\t0\tB20\tS\t1\tf\tDN\n' })
    S.scid.gameFlags.mockResolvedValue('WT')
    S.scid.customFlags.mockResolvedValue([])
    mount()
    await tick(10); await tick(10)
    const row = (t: string) => screen.getByText(t).closest('.list-row')!
    expect(row('Anna').querySelector('.cell.flags')!.textContent).toBe('WT')
    expect(row('Anna').querySelector('.cell.flags')!.getAttribute('title')).toBe('White opening, Tactics')
    expect(row('Bob').querySelector('.cell.flags')!.textContent).toBe('N')
    expect(row('Bob').className).toContain('deleted')
    expect(screen.getByText('Flags').closest('.list-head')).toBeTruthy()

    fireEvent.contextMenu(row('Bob'), { clientX: 50, clientY: 60 })
    await tick()
    expect(screen.getByRole('dialog', { name: 'Flags of game 2' })).toBeTruthy()
    S.scid.gameFlags.mockResolvedValue('DNE')
    fireEvent.click(screen.getByRole('button', { name: /^EEndgame/ }))
    await tick()
    expect(S.scid.setFlag).toHaveBeenLastCalledWith(2, [2], 'E', true)
    expect(row('Bob').querySelector('.cell.flags')!.textContent).toBe('NE')
    expect((getState().tabs[0] as ListTab).rev).toBe(0)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    const list = document.querySelector('.list-scroll')!
    fireEvent.keyDown(list, { key: 'f' })
    expect(screen.getByRole('dialog', { name: 'Flags of game 2' })).toBeTruthy()  // the right-clicked row stays selected
    fireEvent.keyDown(list, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByText('Flags…'))
    fireEvent.click(screen.getByLabelText('Close'))
    fireEvent.click(screen.getByText('Flags…'))
    fireEvent.click(document.querySelector('.menu-shade')!)
    fireEvent.click(screen.getByText('Flags…'))
    fireEvent.contextMenu(document.querySelector('.menu-shade')!)
    expect(screen.queryByRole('dialog')).toBeNull()

    // A custom flag name makes the menu read the names again.
    fireEvent.click(screen.getByText('Flags…'))
    await tick()
    S.scid.customFlags.mockResolvedValue(['Prep'])
    const one = screen.getByLabelText('Name of custom flag 1')
    fireEvent.change(one, { target: { value: 'Prep' } })
    fireEvent.blur(one)
    await tick(); await tick()
    expect(screen.getAllByText('Prep').length).toBeGreaterThan(0)
    rect.mockRestore()
  })

  it('explains why games in a PGN file or a read-only base can\'t be flagged', async () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1000, height: 600, top: 0, left: 0, bottom: 600, right: 1000, x: 0, y: 0, toJSON() {} } as DOMRect)
    S.scid.filterText.mockResolvedValue(1)
    S.scid.list.mockResolvedValue({ filterCount: 1, text: '1\tAnna\tB\t1-0\t2020\tE\t40\t0\t0\tB20\tS\t1\tf\n' })
    const { unmount } = mount({ memoryOnly: true })
    await tick(10); await tick(10)
    fireEvent.keyDown(document.querySelector('.list-scroll')!, { key: 'f' })
    expect(screen.getByText(/Import these games into one/)).toBeTruthy()
    unmount()
    mount({ readOnly: true })
    await tick(10); await tick(10)
    fireEvent.keyDown(document.querySelector('.list-scroll')!, { key: 'f' })
    expect(screen.getByText('This database is open read-only.')).toBeTruthy()
    rect.mockRestore()
  })
})

describe('flags in the game editor and search', () => {
  it('shows the flags of a game from a database', async () => {
    setState({ bases: [base()] })
    S.scid.gameFlags.mockResolvedValue('N')
    S.scid.customFlags.mockResolvedValue([])
    await A.openGame(2, 1)
    function Live() { const t = useStore((s) => focusGame(s)) as GameTab; return t ? <GameEditor tab={t} /> : null }
    render(<Live />)
    await tick()
    const chips = screen.getByRole('group', { name: 'Flags of game 1' })
    expect(chips.querySelector('.flag.on')!.textContent).toBe('N')
  })

  it('builds and reads flag searches', () => {
    expect(L.buildQuery({ ...L.emptySearch(), flagsOn: 'WT', flagsOff: 'D' })).toBe('flag:WT noflag:D')
    expect(L.formFromQuery('flag:wtw noflag:d')).toMatchObject({ flagsOn: 'WT', flagsOff: 'D', words: '' })
  })

  it('cycles a flag in the search form from any to must have to must not have', () => {
    setState({ bases: [base()], tabs: [{ kind: 'list', id: 'l1', slot: 2, filter: '', rev: 0, preview: false, searchOpen: true }], activeId: 'l1' })
    function Live() { const t = useStore((s) => s.tabs.find((x) => x.id === 'l1')) as ListTab; return <SearchPanel tab={t} /> }
    render(<Live />)
    const t = () => screen.getByRole('button', { name: /^Tactics:/ })
    fireEvent.click(t())
    expect(t().getAttribute('aria-label')).toBe('Tactics: must have')
    expect(screen.getByText('flag:T')).toBeTruthy()
    fireEvent.click(t())
    expect(t().getAttribute('aria-label')).toBe('Tactics: must not have')
    expect(t().textContent).toBe('−T')
    fireEvent.click(t())
    expect(t().getAttribute('aria-label')).toBe('Tactics: any')
    fireEvent.click(t()); fireEvent.click(screen.getByText('Search'))
    expect((getState().tabs[0] as ListTab).filter).toBe('flag:T')
  })
})
