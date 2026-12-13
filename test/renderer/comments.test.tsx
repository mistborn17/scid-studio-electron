import { describe, it, expect } from 'vitest'
import './cg-mock'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'
import * as A from '../../src/renderer/src/actions'
import { getState, setState, focusGame, useStore, GameTab, updateTab } from '../../src/renderer/src/store'
import { GameModel } from '../../src/renderer/src/lib/game'
import { studio } from '../../src/renderer/src/api'

const S = studio as any
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const base = (slot: number, o: any = {}) => ({ slot, name: `db${slot}`, file: `/db${slot}`, numGames: 10, filterCount: 10, readOnly: false, clipbase: false, ...o })

function LiveEditor() {
  const tab = useStore((s) => focusGame(s)) as GameTab | undefined
  return tab ? <GameEditor tab={tab} /> : null
}
const game = () => focusGame() as GameTab
const node = (san: string) => [...game().model.byId.values()].find((n) => n.san === san)!
const mv = (san: string) => document.querySelector(`.notation [data-id="${node(san).id}"]`)!

function open(pgn: string) {
  act(() => A.openModel(GameModel.fromPgn(pgn)))
  return render(<LiveEditor />)
}

describe('comments in the move list', () => {
  it('edits a comment where it stands, keeping arrows, and cancels with Escape', () => {
    open('{ Intro } 1. e4 { Centre [%cal Gd2d4] } e5 { Before } 2. Nf3 *')
    fireEvent.click(screen.getByText('Centre'))
    expect(game().cursor.san).toBe('e4')
    const box = screen.getByLabelText('Comment after e4') as HTMLTextAreaElement
    expect(box.value).toBe('Centre')
    fireEvent.change(box, { target: { value: 'Takes the centre' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(node('e4').comment).toBe('Takes the centre [%cal Gd2d4]')
    expect(game().dirty).toBe(true)
    expect(document.querySelector('.notation .cmt')!.nextElementSibling).toBeTruthy()
    expect([...document.querySelectorAll('.notation .cmt')].map((e) => e.textContent)).toContain('Takes the centre')

    fireEvent.click(screen.getByText('Intro'))
    const gc = screen.getByLabelText('Comment on the whole game')
    fireEvent.change(gc, { target: { value: 'Changed' } })
    fireEvent.keyDown(gc, { key: 'Escape' })
    expect(game().model.gameComment).toBe('Intro')
    fireEvent.click(screen.getByText('Intro'))
    fireEvent.change(screen.getByLabelText('Comment on the whole game'), { target: { value: 'A sharp game' } })
    fireEvent.blur(screen.getByLabelText('Comment on the whole game'))
    expect(game().model.gameComment).toBe('A sharp game')

    // A typed newline with Shift stays in the box; other keys don't reach the board.
    fireEvent.click(screen.getByText('Before'))
    const after = screen.getByLabelText('Comment after e5')
    fireEvent.keyDown(after, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(after, { key: 'ArrowLeft' })
    expect(game().cursor.san).toBe('e5')
    // Clicking inside the box does nothing; clicking the same text again after saving reopens it.
    fireEvent.click(after)
    fireEvent.keyDown(after, { key: 'Enter' })
    fireEvent.blur(after)
    expect(node('e5').comment).toBe('Before')
  })

  it('adds, edits and deletes comments from the right-click menu', () => {
    open('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *')
    fireEvent.contextMenu(document.querySelector('.notation')!)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.contextMenu(mv('c5'))
    expect(game().cursor.san).toBe('c5')
    expect(screen.getByText('Promote variation')).toBeTruthy()
    fireEvent.click(screen.getByText('Add comment'))
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.change(screen.getByLabelText('Comment after c5'), { target: { value: 'The Sicilian' } })
    fireEvent.keyDown(screen.getByLabelText('Comment after c5'), { key: 'Enter' })
    expect(node('c5').comment).toBe('The Sicilian')

    fireEvent.contextMenu(mv('e4'))
    expect(screen.queryByText('Promote variation')).toBeNull()
    expect(screen.queryByText('Delete comment')).toBeNull()
    fireEvent.click(screen.getByText('Add comment before the move'))
    fireEvent.change(screen.getByLabelText('Comment before e4'), { target: { value: 'Opening' } })
    fireEvent.keyDown(screen.getByLabelText('Comment before e4'), { key: 'Enter' })
    expect(node('e4').startComment).toBe('Opening')
    expect(screen.getByText('Opening')).toBeTruthy()
    fireEvent.click(screen.getByText('Opening'))
    fireEvent.change(screen.getByLabelText('Comment before e4'), { target: { value: 'Opening move' } })
    fireEvent.blur(screen.getByLabelText('Comment before e4'))
    expect(node('e4').startComment).toBe('Opening move')

    fireEvent.contextMenu(mv('e4'))
    expect(screen.getByText('Edit comment before the move')).toBeTruthy()
    fireEvent.click(screen.getByText('Delete comment'))
    expect(node('e4').startComment).toBe('')

    fireEvent.contextMenu(mv('c5'))
    expect(screen.getByText('Edit comment')).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole('menu'))
    expect(screen.getByRole('menu')).toBeTruthy()
    fireEvent.click(screen.getByText('Mark as good (!)'))
    expect(node('c5').nags).toEqual([1])
    fireEvent.contextMenu(mv('c5'))
    fireEvent.click(screen.getByText('Mark as a mistake (?)'))
    expect(node('c5').nags).toEqual([2])
    fireEvent.contextMenu(mv('c5'))
    fireEvent.click(screen.getByText('Promote variation'))
    expect(game().model.root.children[0].children[0].san).toBe('c5')
    fireEvent.contextMenu(mv('Nf3'))
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.contextMenu(mv('c5'))
    act(() => { window.dispatchEvent(new Event('blur')) })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.contextMenu(mv('c5'))
    fireEvent.click(screen.getByText('Delete from here'))
    expect(node('c5')).toBeUndefined()
  })

  it('ignores a comment for a game that is gone', () => {
    open('1. e4 *')
    A.setCommentAt('nope', 1, 'after', 'x')
    A.setCommentAt(game().id, 999, 'after', 'On the game')
    expect(game().model.gameComment).toBe('On the game')
    const rev = game().rev
    A.setCommentAt(game().id, node('e4').id, 'after', '  ')
    expect(game().rev).toBe(rev)
  })
})

describe('the save bar', () => {
  it('shows only with unsaved changes and saves where the game came from', async () => {
    setState({ bases: [base(1, { clipbase: true }), base(2)] })
    S.scid.bases.mockResolvedValue([base(1, { clipbase: true }), base(2)])
    open('1. e4 *')
    expect(document.querySelector('.save-bar')).toBeNull()
    act(() => updateTab(game().id, { dirty: true }))
    expect(screen.getByText('Not saved yet · goes into db2')).toBeTruthy()
    expect(screen.queryByText('Save as new')).toBeNull()
    fireEvent.click(screen.getByText('Save'))
    await tick()
    expect(S.scid.save).toHaveBeenLastCalledWith(2, 0, expect.any(String))
    expect(document.querySelector('.save-bar')).toBeNull()

    act(() => updateTab(game().id, { dirty: true }))
    expect(screen.getByText('Unsaved changes · db2 #7')).toBeTruthy()
    fireEvent.click(screen.getByText('Save as new'))
    await tick()
    expect(S.scid.save).toHaveBeenLastCalledWith(2, 0, expect.any(String))

    act(() => { setState({ bases: [base(2, { readOnly: true }), base(3, { clipbase: true })] }); updateTab(game().id, { dirty: true }) })
    expect(screen.getByText('Not saved yet · goes into db3')).toBeTruthy()
    act(() => setState({ bases: [] }))
    expect(screen.getByText('Open or create a database to save into.')).toBeTruthy()
    expect((screen.getByText('Save') as HTMLButtonElement).disabled).toBe(true)
    expect(getState().tabs.length).toBeGreaterThan(0)
  })
})
