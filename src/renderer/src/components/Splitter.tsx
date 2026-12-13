import { useRef } from 'react'

/** Drag handle; reports the movement since the drag started each frame. */
export function Splitter({ dir, onResize, reverse }: { dir: 'x' | 'y'; onResize: (delta: number) => void; reverse?: boolean }) {
  const start = useRef(0)
  const last = useRef(0)
  const onDown = (e: React.PointerEvent) => {
    start.current = dir === 'x' ? e.clientX : e.clientY
    last.current = 0
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    document.body.classList.add(dir === 'x' ? 'resizing-x' : 'resizing-y')
  }
  const onMove = (e: React.PointerEvent) => {
    if (!(e.target as HTMLElement).hasPointerCapture(e.pointerId)) return
    const pos = dir === 'x' ? e.clientX : e.clientY
    let d = pos - start.current
    if (reverse) d = -d
    const step = d - last.current
    last.current = d
    if (step) onResize(step)
  }
  const onUp = (e: React.PointerEvent) => {
    ;(e.target as HTMLElement).releasePointerCapture(e.pointerId)
    document.body.classList.remove('resizing-x', 'resizing-y')
  }
  return <div className={`splitter splitter-${dir}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} />
}
