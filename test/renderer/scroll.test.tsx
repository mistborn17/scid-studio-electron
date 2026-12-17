import { describe, it, expect } from 'vitest'
import './cg-mock'
import { render, act } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { MoveList } from '../../src/renderer/src/components/PlayEditor'
import { GameModel } from '../../src/renderer/src/lib/game'

/** jsdom has no layout, so give an element the sizes a real list would have. */
function sized(el: HTMLElement, client: number, scroll: number) {
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => client })
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scroll })
}

describe('scrolling in the side panes', () => {
  it('keeps the newest move in view while you play, until you scroll up', () => {
    const m = GameModel.fromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *')
    const path = m.path(m.mainlineEnd())
    const { container, rerender } = render(<MoveList moves={path.slice(0, 2)} />)
    const box = container.querySelector('.play-moves') as HTMLElement
    sized(box, 100, 400)
    rerender(<MoveList moves={path.slice(0, 4)} />)
    expect(box.scrollTop).toBe(400)
    // You scroll up to read: new moves no longer pull the list down.
    box.scrollTop = 0
    act(() => { box.dispatchEvent(new Event('scroll')) })
    rerender(<MoveList moves={path} />)
    expect(box.scrollTop).toBe(0)
  })

  it('never squashes a list inside a side pane that scrolls', () => {
    const css = readFileSync('src/renderer/src/styles.css', 'utf8')
    expect(css).toMatch(/\.puzzle-side > \*[^{]*\{ flex-shrink: 0; \}/)
    expect(css).toMatch(/\.play-moves \{[^}]*overscroll-behavior: contain/)
  })
})
