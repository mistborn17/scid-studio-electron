import { useEffect, useRef } from 'react'

const RESIZING = ['resizing-x', 'resizing-y']
let dragging = 0

// A press anywhere while no handle is being dragged clears a resize cursor left behind,
// so the window can never stay unclickable behind it.
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { if (!dragging) clearResizeCursor() }, true)
}

/**
 * Drag handle; reports the movement since the last report, at most once a frame.
 *
 * The drag ends however the mouse lets go: a release anywhere, even outside the
 * window, the window losing focus, the system cancelling the pointer, or the
 * handle going away mid-drag. So the resize cursor never stays stuck.
 */
export function Splitter({ dir, onResize, reverse }: { dir: 'x' | 'y'; onResize: (delta: number) => void; reverse?: boolean }) {
  const cb = useRef(onResize)
  cb.current = onResize
  const stop = useRef<(() => void) | null>(null)

  useEffect(() => () => stop.current?.(), [])

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    stop.current?.()
    const handle = e.currentTarget as HTMLElement
    const id = e.pointerId
    let last = dir === 'x' ? e.clientX : e.clientY
    let pending = 0
    let frame = false
    let rafId = 0
    const flush = () => {
      frame = false
      if (pending) { const d = pending; pending = 0; cb.current(d) }
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      // A move with no button down means the release was missed (it happened outside the window).
      if (ev.buttons === 0) { end(); return }
      const pos = dir === 'x' ? ev.clientX : ev.clientY
      pending += reverse ? last - pos : pos - last
      last = pos
      if (!frame) { frame = true; rafId = requestAnimationFrame(flush) }
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
      handle.removeEventListener('lostpointercapture', end)
      if (frame) { cancelAnimationFrame(rafId); flush() }
      try { if (handle.hasPointerCapture?.(id)) handle.releasePointerCapture(id) } catch { /* already gone */ }
      clearResizeCursor()
      handle.classList.remove('dragging')
      stop.current = null
      dragging = Math.max(0, dragging - 1)
    }
    stop.current = end
    dragging++
    try { handle.setPointerCapture?.(id) } catch { /* the pointer may already be up */ }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', end)
    handle.addEventListener('lostpointercapture', end)
    document.body.classList.add(dir === 'x' ? 'resizing-x' : 'resizing-y')
    handle.classList.add('dragging')
  }
  return <div className={`splitter splitter-${dir}`} role="separator" aria-orientation={dir === 'x' ? 'vertical' : 'horizontal'} onPointerDown={onDown} />
}

/** Clears a resize cursor left behind, whatever left it. */
export function clearResizeCursor() {
  document.body.classList.remove(...RESIZING)
}
