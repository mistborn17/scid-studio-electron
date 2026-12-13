import { describe, it, expect } from 'vitest'
import './cg-mock'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { GameEditor } from '../../src/renderer/src/components/GameEditor'
import * as A from '../../src/renderer/src/actions'
import { getState, focusGame, useStore, GameTab } from '../../src/renderer/src/store'
import { runCommand } from '../../src/renderer/src/commands'
import { studio } from '../../src/renderer/src/api'

const S = studio as any
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

function LiveEditor() {
  const tab = useStore((s) => focusGame(s)) as GameTab | undefined
  return tab ? <GameEditor tab={tab} /> : null
}

describe('exporting a game', () => {
  it('marks diagrams and exports the game as a web page, PDF or LaTeX', async () => {
    A.newGame()
    A.boardMove('e2', 'e4')
    render(<LiveEditor />)
    const mark = screen.getByTitle('Show a diagram here when the game is exported')
    fireEvent.click(mark)
    expect(focusGame()!.cursor.nags).toEqual([220])
    expect(focusGame()!.model.toPgn()).toContain('1. e4 $220')
    expect(mark.className).toBe('on')
    fireEvent.click(mark)
    expect(focusGame()!.cursor.nags).toEqual([])
    // A mark that Scid wrote shows as the same button, and the button takes it off.
    focusGame()!.cursor.nags = [201, 1]
    act(() => { A.toggleNag(1); A.toggleNag(1) })
    expect(screen.getByTitle('Show a diagram here when the game is exported').className).toBe('on')
    fireEvent.click(screen.getByTitle('Show a diagram here when the game is exported'))
    expect(focusGame()!.cursor.nags).toEqual([1])

    await act(async () => runCommand('game.exportHtml'))
    expect(S.dialog.exportGame).toHaveBeenLastCalledWith(expect.stringContaining('1. e4 $1'), focusGame()!.model.title(), 'html')
    expect(getState().toast!.text).toBe(`Exported ${focusGame()!.model.title()}.html`)
    await act(async () => runCommand('game.exportPdf'))
    await act(async () => runCommand('game.exportTex'))
    expect(S.dialog.exportGame.mock.calls.slice(-2).map((c: any[]) => c[2])).toEqual(['pdf', 'tex'])
    S.dialog.exportGame.mockResolvedValueOnce(null)
    const before = getState().toast
    await A.exportGame('html')
    expect(getState().toast).toBe(before)
    S.dialog.exportGame.mockRejectedValueOnce(new Error('disk full'))
    await A.exportGame('tex')
    expect(getState().toast!.text).toBe('Export failed: disk full')
    await flush()
  })
})
