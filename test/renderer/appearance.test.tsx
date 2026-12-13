import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import './cg-mock'
import { studio } from '../../src/renderer/src/api'
import { getState, setState, activeTab } from '../../src/renderer/src/store'
import * as A from '../../src/renderer/src/actions'
import { runCommand } from '../../src/renderer/src/commands'
import { settings } from './fake-studio'
import { BOARDS, PIECE_SETS, boardImage, boardTheme, pieceSet, applyAppearance } from '../../src/renderer/src/lib/appearance'
import { AppearanceEditor } from '../../src/renderer/src/components/AppearanceEditor'

const S = studio as any
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

describe('board and pieces', () => {
  it('draws boards with a1 dark and falls back to the first choice', () => {
    const img = decodeURIComponent(boardImage(BOARDS[1], 2))
    expect(img).toContain('fill="#dee3e6"')
    expect(img).toContain('<g fill="#8ca2ad"><rect x="1" y="0" width="1" height="1"/><rect x="0" y="1" width="1" height="1"/></g>')
    expect(boardTheme('nope')).toBe(BOARDS[0])
    expect(pieceSet(undefined)).toBe(PIECE_SETS[0])
    expect(new Set(BOARDS.map((b) => b.id)).size).toBe(BOARDS.length)
  })

  it('puts the choice on the page', () => {
    applyAppearance('purple', 'merida')
    expect(document.getElementById('board-theme')!.textContent).toContain('#9f90b0')
    expect(document.body.classList.contains('pieces-merida')).toBe(true)
    applyAppearance('blue', 'celtic')
    expect(document.querySelectorAll('#board-theme')).toHaveLength(1)
    expect(document.body.classList.contains('pieces-merida')).toBe(false)
    expect(document.body.classList.contains('pieces-celtic')).toBe(true)
  })

  it('opens from the command and keeps what you pick', async () => {
    setState({ settings: settings() as any })
    runCommand('view.appearance')
    expect(activeTab()?.kind).toBe('appearance')
    render(<AppearanceEditor />)
    expect(screen.getByRole('radio', { name: /Brown/ }).getAttribute('aria-checked')).toBe('true')
    expect(document.querySelectorAll('.piece-row img')).toHaveLength(PIECE_SETS.length * 6)
    fireEvent.click(screen.getByRole('radio', { name: /Night/ }))
    fireEvent.click(screen.getByTitle('Fantasy by Maurizio Monge'))
    await flush()
    expect(S.settings.set).toHaveBeenCalledWith({ boardTheme: 'night' })
    expect(S.settings.set).toHaveBeenCalledWith({ pieceSet: 'fantasy' })
    expect(getState().settings!.boardTheme).toBe('night')
    expect(screen.getByRole('radio', { name: /Night/ }).getAttribute('aria-checked')).toBe('true')
    expect(document.body.classList.contains('pieces-fantasy')).toBe(true)
    setState({ settings: null })
    await A.setAppearance({ boardTheme: 'green' }) // nothing to change before settings load
  })
})
