import { vi, beforeEach, afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import { makeStudio } from './fake-studio'

const studio = makeStudio()
;(window as any).studio = studio

class RO { observe() {} unobserve() {} disconnect() {} }
;(globalThis as any).ResizeObserver = RO
Element.prototype.scrollIntoView = vi.fn()
Element.prototype.scrollTo = vi.fn() as any
HTMLElement.prototype.setPointerCapture = vi.fn()
HTMLElement.prototype.releasePointerCapture = vi.fn()
HTMLElement.prototype.hasPointerCapture = vi.fn(() => true)
Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}), readText: vi.fn(async () => '') }, configurable: true })
window.confirm = vi.fn(() => true)

beforeEach(async () => {
  const fresh = makeStudio()
  for (const k of Object.keys(fresh) as (keyof typeof fresh)[]) (studio as any)[k] = fresh[k]
  const { setState, initialState } = await import('../../src/renderer/src/store')
  setState(initialState())
})
afterEach(() => { cleanup(); vi.useRealTimers() })
