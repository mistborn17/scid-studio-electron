import { prettyResult } from '../lib/format'
import { memo, useCallback, useEffect, useRef, useState, ReactNode } from 'react'
import type { GameModel, MoveNode } from '../lib/game'
import { moveLabel, nagText } from '../lib/game'
import { visibleText } from '../lib/annot'
import { setCursor, setCommentAt, promoteCursor, deleteFromCursor, toggleNag, CommentSpot } from '../actions'

interface Props { model: GameModel; rev: number; cursorId: number; tabId: string }

/** The comment being typed in the move list: which move, and whether it comes before or after it. */
export interface Editing { id: number; where: CommentSpot }

interface Menu { x: number; y: number; id: number }

/**
 * Move list with variations. The tree is rendered once per edit; moving through it only flips a CSS class.
 * Click a comment to change it where it stands; right-click a move to add one.
 */
export function Notation({ model, rev, cursorId, tabId }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)

  useEffect(() => {
    const root = box.current
    if (!root) return
    root.querySelector('.mv.active')?.classList.remove('active')
    const el = root.querySelector(`[data-id="${cursorId}"]`) as HTMLElement | null
    if (el) {
      el.classList.add('active')
      const r = el.getBoundingClientRect(), b = root.getBoundingClientRect()
      // Scroll only the move list itself, so the panes around it never jump.
      if (r.top < b.top + 4 || r.bottom > b.bottom - 4) root.scrollTop += r.top - b.top - (root.clientHeight - (r.bottom - r.top)) / 2
    } else root.scrollTop = 0
  }, [cursorId, rev, editing])

  // Another game: drop a half-typed comment's place.
  useEffect(() => { setEditing(null); setMenu(null) }, [model, tabId])
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', close) }
  }, [menu])

  const nodeOf = (el: Element | null) => {
    const id = Number(el?.getAttribute('data-id') ?? el?.getAttribute('data-cmt'))
    return el ? model.byId.get(id) : undefined
  }

  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement
    if (t.closest('.cmt-edit')) return
    const cmt = t.closest('[data-cmt]')
    if (cmt) {
      const where = cmt.getAttribute('data-where') as CommentSpot
      const n = nodeOf(cmt)
      if (n && where !== 'game') setCursor(n, tabId)
      setEditing({ id: n?.id ?? model.root.id, where })
      return
    }
    const n = nodeOf(t.closest('[data-id]'))
    if (n) setCursor(n, tabId)
  }

  const onMenu = (e: React.MouseEvent) => {
    const n = nodeOf((e.target as HTMLElement).closest('[data-id]'))
    if (!n) return
    e.preventDefault()
    setCursor(n, tabId)
    const r = box.current!.getBoundingClientRect()
    setMenu({ x: e.clientX - r.left, y: e.clientY - r.top + box.current!.scrollTop, id: n.id })
  }

  // Kept the same between renders, so moving through the game doesn't redraw the move list.
  const editRef = useRef(editing)
  editRef.current = editing
  const save = useCallback((text: string) => {
    const e = editRef.current
    if (e) setCommentAt(tabId, e.id, e.where, text)
    setEditing(null)
  }, [tabId])
  const cancel = useCallback(() => setEditing(null), [])

  const mnode = menu ? model.byId.get(menu.id) : undefined
  const pick = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); setMenu(null); fn() }

  return (
    <div className="notation" ref={box} onClick={onClick} onContextMenu={onMenu}>
      <Tree model={model} rev={rev} editing={editing} onSave={save} onCancel={cancel} />
      {menu && mnode && (
        <div className="ctx-menu" role="menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
          <button role="menuitem" onClick={pick(() => setEditing({ id: mnode.id, where: 'after' }))}>{visibleText(mnode.comment) ? 'Edit comment' : 'Add comment'}</button>
          <button role="menuitem" onClick={pick(() => setEditing({ id: mnode.id, where: 'before' }))}>{visibleText(mnode.startComment) ? 'Edit comment before the move' : 'Add comment before the move'}</button>
          {(visibleText(mnode.comment) || visibleText(mnode.startComment)) && (
            <button role="menuitem" onClick={pick(() => { setCommentAt(tabId, mnode.id, 'after', ''); setCommentAt(tabId, mnode.id, 'before', '') })}>Delete comment</button>
          )}
          <hr />
          <button role="menuitem" onClick={pick(() => toggleNag(1))}>Mark as good (!)</button>
          <button role="menuitem" onClick={pick(() => toggleNag(2))}>Mark as a mistake (?)</button>
          <hr />
          {mnode.parent!.children[0] !== mnode && <button role="menuitem" onClick={pick(() => promoteCursor())}>Promote variation</button>}
          <button role="menuitem" className="danger" onClick={pick(() => deleteFromCursor())}>Delete from here</button>
        </div>
      )}
    </div>
  )
}

interface Ctx { editing: Editing | null; onSave: (t: string) => void; onCancel: () => void }
interface TreeProps extends Ctx { model: GameModel; rev: number }

const same = (a: Editing | null, b: Editing | null) => a === b || (!!a && !!b && a.id === b.id && a.where === b.where)

const Tree = memo(function Tree({ model, editing, onSave, onCancel }: TreeProps) {
  const ctx = { editing, onSave, onCancel }
  const out: ReactNode[] = []
  const gc = visibleText(model.gameComment)
  if (editing?.where === 'game') out.push(<CommentEditor key="gc" initial={gc} block {...ctx} label="Comment on the whole game" />)
  else if (gc) out.push(<div key="gc" className="cmt block" data-cmt={model.root.id} data-where="game" title="Click to change">{gc}</div>)
  const first = model.root.children[0]
  if (first) out.push(<Line key="main" first={first} depth={0} ctx={ctx} />)
  else out.push(<div key="empty" className="empty-hint">Make a move on the board to start.</div>)
  const res = model.headers.get('Result')
  if (res && res !== '*') out.push(<div key="res" className="result">{prettyResult(res)}</div>)
  return <>{out}</>
}, (a, b) => a.rev === b.rev && a.model === b.model && same(a.editing, b.editing) && a.onSave === b.onSave)

function Line({ first, depth, ctx }: { first: MoveNode; depth: number; ctx: Ctx }) {
  const parts: ReactNode[] = []
  let n: MoveNode | undefined = first
  let force = true
  const isEditing = (id: number, where: CommentSpot) => ctx.editing?.id === id && ctx.editing.where === where
  while (n) {
    const before = visibleText(n.startComment)
    if (isEditing(n.id, 'before')) { parts.push(<CommentEditor key={`sc${n.id}`} initial={before} {...ctx} label={`Comment before ${n.san}`} />); force = true }
    else if (before) { parts.push(<span key={`sc${n.id}`} className="cmt" data-cmt={n.id} data-where="before" title="Click to change">{before}</span>); force = true }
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
    if (isEditing(n.id, 'after')) { parts.push(<CommentEditor key={`c${n.id}`} initial={text} {...ctx} label={`Comment after ${n.san}`} />); force = true }
    else if (text) { parts.push(<span key={`c${n.id}`} className="cmt" data-cmt={n.id} data-where="after" title="Click to change">{text}</span>); force = true }
    const p: MoveNode = n.parent!
    if (p.children[0] === n && p.children.length > 1) {
      const vars = p.children.slice(1).map((v) => (
        depth === 0
          ? <div key={`v${v.id}`} className="var block"><Line first={v} depth={depth + 1} ctx={ctx} /></div>
          : <span key={`v${v.id}`} className="var inline">(<Line first={v} depth={depth + 1} ctx={ctx} />)</span>
      ))
      parts.push(...vars)
      force = true
    }
    n = n.children[0]
  }
  return <>{parts.flatMap((x, i) => (i ? [' ', x] : [x]))}</>
}

/** A comment typed where it stands in the move list. Enter or clicking away keeps it, Escape drops the change. */
function CommentEditor({ initial, label, block, onSave, onCancel }: { initial: string; label: string; block?: boolean } & Ctx) {
  const [v, setV] = useState(initial)
  const done = useRef(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { const el = ref.current!; el.focus(); el.setSelectionRange(el.value.length, el.value.length) }, [])
  const finish = (keep: boolean) => {
    if (done.current) return
    done.current = true
    if (keep) onSave(v)
    else onCancel()
  }
  return (
    <textarea
      ref={ref}
      className={'cmt-edit' + (block ? ' block' : '')}
      aria-label={label}
      placeholder={label}
      value={v}
      rows={Math.min(6, Math.max(2, Math.ceil(v.length / 40)))}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') { e.preventDefault(); finish(false) } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true) }
      }}
    />
  )
}
