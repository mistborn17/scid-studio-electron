import { prettyResult } from '../lib/format'
import { memo, useEffect, useRef, ReactNode } from 'react'
import type { GameModel, MoveNode } from '../lib/game'
import { moveLabel, nagText } from '../lib/game'
import { visibleText } from '../lib/annot'
import { setCursor } from '../actions'

interface Props { model: GameModel; rev: number; cursorId: number; tabId: string }

/** Move list with variations. The tree is rendered once per edit; moving through it only flips a CSS class. */
export function Notation({ model, rev, cursorId, tabId }: Props) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = box.current
    if (!root) return
    root.querySelector('.mv.active')?.classList.remove('active')
    const el = root.querySelector(`[data-id="${cursorId}"]`) as HTMLElement | null
    if (el) {
      el.classList.add('active')
      const r = el.getBoundingClientRect(), b = root.getBoundingClientRect()
      if (r.top < b.top + 4 || r.bottom > b.bottom - 4) el.scrollIntoView({ block: 'center' })
    } else root.scrollTop = 0
  }, [cursorId, rev])

  const onClick = (e: React.MouseEvent) => {
    const id = Number((e.target as HTMLElement).closest('[data-id]')?.getAttribute('data-id'))
    const n = id && model.byId.get(id)
    if (n) setCursor(n, tabId)
  }

  return (
    <div className="notation" ref={box} onClick={onClick}>
      <Tree model={model} rev={rev} />
    </div>
  )
}

const Tree = memo(function Tree({ model }: { model: GameModel; rev: number }) {
  const out: ReactNode[] = []
  const gc = visibleText(model.gameComment)
  if (gc) out.push(<div key="gc" className="cmt block">{gc}</div>)
  const first = model.root.children[0]
  if (first) out.push(<Line key="main" first={first} depth={0} />)
  else out.push(<div key="empty" className="empty-hint">Make a move on the board to start.</div>)
  const res = model.headers.get('Result')
  if (res && res !== '*') out.push(<div key="res" className="result">{prettyResult(res)}</div>)
  return <>{out}</>
}, (a, b) => a.rev === b.rev && a.model === b.model)

function Line({ first, depth }: { first: MoveNode; depth: number }) {
  const parts: ReactNode[] = []
  let n: MoveNode | undefined = first
  let force = true
  while (n) {
    if (visibleText(n.startComment)) { parts.push(<span key={`sc${n.id}`} className="cmt">{visibleText(n.startComment)}</span>); force = true }
    const label = moveLabel(n, force)
    parts.push(
      <span key={n.id} data-id={n.id} className={'mv' + (depth === 0 ? ' main' : '')}>
        {label && <span className="num">{label}</span>}
        {n.san}
        {n.nags.length > 0 && <span className="nag">{nagText(n.nags)}</span>}
      </span>
    )
    force = false
    const text = visibleText(n.comment)
    if (text) { parts.push(<span key={`c${n.id}`} className="cmt">{text}</span>); force = true }
    const p: MoveNode = n.parent!
    if (p.children[0] === n && p.children.length > 1) {
      const vars = p.children.slice(1).map((v) => (
        depth === 0
          ? <div key={`v${v.id}`} className="var block"><Line first={v} depth={depth + 1} /></div>
          : <span key={`v${v.id}`} className="var inline">(<Line first={v} depth={depth + 1} />)</span>
      ))
      parts.push(...vars)
      force = true
    }
    n = n.children[0]
  }
  return <>{parts.flatMap((x, i) => (i ? [' ', x] : [x]))}</>
}
