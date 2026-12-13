import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import * as A from '../../src/renderer/src/actions'
import * as H from '../../src/renderer/src/history'
import { getState, setState, focusGame, GameTab } from '../../src/renderer/src/store'
import { GameModel } from '../../src/renderer/src/lib/game'
import { runCommand } from '../../src/renderer/src/commands'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'

const game = () => focusGame() as GameTab
const sans = () => game().model.toPgn().replace(/\[[^\]]*\]\s*/g, '').trim()
const base = { slot: 2, name: 'db', file: '/d/db', numGames: 3, filterCount: 3, readOnly: false, clipbase: false }

describe('undo and redo', () => {
  it('takes back moves, comments, symbols and headers one step at a time', () => {
    A.newGame()
    expect(game().dirty).toBe(false)
    A.undo() // nothing to undo yet
    A.playSan('e4'); A.playSan('e5'); A.playSan('Nf3')
    A.setComment('Developing')
    A.toggleNag(1)
    A.setHeader('White', 'Kishen')
    expect(sans()).toBe('1. e4 e5 2. Nf3 $1 { Developing } *')
    A.undo()
    expect(game().model.headers.get('White')).toBe('?')
    A.undo()
    expect(sans()).toBe('1. e4 e5 2. Nf3 { Developing } *')
    A.undo(); A.undo()
    expect(sans()).toBe('1. e4 e5 *')
    expect(game().cursor.san).toBe('e5')
    A.undo(); A.undo()
    expect(sans()).toBe('*')
    expect(game().cursor).toBe(game().model.root)
    expect(game().dirty).toBe(false) // back where the game started
    A.redo(); A.redo(); A.redo()
    expect(sans()).toBe('1. e4 e5 2. Nf3 *')
    expect(game().cursor.san).toBe('Nf3')
    expect(game().dirty).toBe(true)
    // A new change after undoing drops what could be redone.
    A.undo()
    A.playSan('Nc3')
    A.redo()
    expect(sans()).toBe('1. e4 e5 2. Nc3 *')
    expect(H.canRedo(game().id)).toBe(false)
  })

  it('keeps variations and puts the cursor back in them', () => {
    A.newGame()
    A.playSan('e4'); A.playSan('e5'); A.nav('prev'); A.playSan('c5')
    expect(sans()).toBe('1. e4 e5 ( 1... c5 ) *')
    A.promoteCursor()
    A.undo()
    expect(sans()).toBe('1. e4 e5 ( 1... c5 ) *')
    expect(game().cursor.san).toBe('c5')
    A.deleteFromCursor()
    expect(sans()).toBe('1. e4 e5 *')
    A.undo()
    expect(game().cursor.san).toBe('c5')
    // Moving through the game is not a change.
    A.nav('start')
    A.undo()
    expect(sans()).toBe('1. e4 e5 *')
  })

  it('knows when the game is back to its saved state', async () => {
    setState({ bases: [base] as any })
    A.newGame()
    A.playSan('d4')
    await A.saveGame()
    expect(game().dirty).toBe(false)
    A.playSan('d5')
    A.undo()
    expect(game().dirty).toBe(false)
    A.undo()
    expect(game().dirty).toBe(true)
  })

  it('makes engine scores one step, and leaves text boxes their own undo', () => {
    const model = GameModel.fromPgn('1. e4 e5 *')
    A.openModel(model)
    const id = game().id
    game().model.mainlineEnd().comment = '[%eval 0.2]'
    H.record(id, game().model, game().cursor, true)
    game().model.mainlineEnd().parent!.comment = '[%eval 0.3]'
    H.record(id, game().model, game().cursor, true)
    H.record(id, game().model, game().cursor) // no change, no step
    A.undo()
    expect(sans()).toBe('1. e4 e5 *')
    expect(H.canUndo(id)).toBe(false)
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    const exec = vi.fn()
    ;(document as any).execCommand = exec
    runCommand('edit.undo')
    runCommand('edit.redo')
    expect(exec.mock.calls).toEqual([['undo'], ['redo']])
    expect(sans()).toBe('1. e4 e5 *')
    input.remove()
  })

  it('keeps a limited history and forgets closed games', () => {
    A.newGame()
    const id = game().id
    for (let i = 0; i < H.UNDO_LIMIT + 5; i++) A.setComment(`c${i}`)
    let n = 0
    while (H.canUndo(id)) { A.undo(); n++ }
    expect(n).toBe(H.UNDO_LIMIT)
    A.closeTab(id)
    expect(H.canRedo(id)).toBe(false)
    // A tab that was never tracked starts its history at its first change.
    H.record('stray', new GameModel(), new GameModel().root)
    expect(H.canUndo('stray')).toBe(false)
    H.markSaved('nothing')
    expect(H.step('nothing', true)).toBeNull()
    const t = H.restore({ pgn: '1. e4 *', path: [0, 3] })
    expect(t.cursor.san).toBe('e4')
  })

  it('has toolbar buttons', () => {
    A.newGame()
    const view = render(<GameEditor tab={game()} />)
    const undo = screen.getByTitle('Undo (⌘Z)') as HTMLButtonElement
    expect(undo.disabled).toBe(true)
    act(() => A.playSan('e4'))
    view.rerender(<GameEditor tab={game()} />)
    fireEvent.click(screen.getByTitle('Undo (⌘Z)'))
    expect(sans()).toBe('*')
    view.rerender(<GameEditor tab={game()} />)
    fireEvent.click(screen.getByTitle('Redo (⌘⇧Z)'))
    expect(sans()).toBe('1. e4 *')
    expect(getState().tabs.length).toBeGreaterThan(0)
  })
})
