import { useMemo, useState, useEffect } from 'react'
import * as X from '../crosstableActions'
import { FlagChips } from './GameFlags'
import { NoveltyStrip } from './NoveltyStrip'
import * as Nv from '../noveltyActions'
import * as Bm from '../bookmarkActions'
import * as H from '../history'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { useStore, GameTab } from '../store'
import { Board } from './Board'
import { Notation } from './Notation'
import { EvalBar } from './EvalBar'
import { EvalGraph } from './EvalGraph'
import { parseAnnot, visibleText } from '../lib/annot'
import { Splitter } from './Splitter'
import * as A from '../actions'
import * as Rep from '../repActions'
import * as Su from '../setupActions'
import * as N from '../annotateActions'
import { AnnotateStrip } from './AnnotateEditor'
import { prettyResult } from '../lib/format'

const NAG_BUTTONS: [number, string, string][] = [
  [1, '!', 'Good move'], [2, '?', 'Mistake'], [3, '!!', 'Brilliant move'], [4, '??', 'Blunder'], [5, '!?', 'Interesting move'], [6, '?!', 'Dubious move'],
  [220, '⊞', 'Show a diagram here when the game is exported']
]

export function GameEditor({ tab }: { tab: GameTab }) {
  const flipped = useStore((s) => s.flipped)
  const notationW = useStore((s) => s.settings?.layout.notation ?? 380)
  const update = useStore((s) => (s.engineOn ? s.engineUpdate : null))
  const update2 = useStore((s) => (s.engine2On ? s.engine2Update : null))
  const c = tab.cursor
  const bookmarked = useStore((s) => !!s.settings?.bookmarks?.length && !!Bm.bookmarkHere(tab))
  const whiteToMove = c.fen.split(' ')[1] === 'w'
  const lines = update && update.fen === c.fen ? update.lines : []
  const best2 = update2 && update2.fen === c.fen ? update2.lines[0]?.pv[0] : undefined

  // The main engine's lines in blue and grey; the second engine's best move in green.
  const shapes = useMemo<DrawShape[]>(() => [
    ...lines.slice(0, 3).filter((l) => l.pv[0]).map((l, i) => ({
      orig: l.pv[0].slice(0, 2) as Key,
      dest: l.pv[0].slice(2, 4) as Key,
      brush: i === 0 ? 'paleBlue' : 'paleGrey',
      modifiers: { lineWidth: i === 0 ? 12 : 7 }
    })),
    ...(best2 && best2 !== lines[0]?.pv[0] ? [{ orig: best2.slice(0, 2) as Key, dest: best2.slice(2, 4) as Key, brush: 'paleGreen', modifiers: { lineWidth: 10 } }] : [])
  ], [lines, best2])

  const ownComment = c.parent ? c.comment : tab.model.gameComment
  const drawn = useMemo(() => parseAnnot(ownComment).shapes, [ownComment, c.id])

  const h = tab.model.headers
  const welo = h.get('WhiteElo'), belo = h.get('BlackElo')

  return (
    <div className="game-editor">
      <div className="board-col">
        <EvalBar line={lines[0]} whiteToMove={whiteToMove} flipped={flipped} />
        <div className="board-square">
          <Board
            fen={c.fen}
            lastMove={c.uci || undefined}
            check={c.check}
            orientation={flipped ? 'black' : 'white'}
            shapes={shapes}
            drawn={drawn}
            onDraw={(sh) => A.setShapes(sh, tab.id)}
            onMove={(o, d, p) => A.boardMove(o, d, p)}
          />
        </div>
      </div>
      <Splitter dir="x" reverse onResize={(dx) => A.resizeLayout('notation', dx, 260, 800)} />
      <div className="notation-col" style={{ width: notationW }}>
        <div className="game-head">
          <div className="players">
            <span className="pl"><span className="dot white" />{h.get('White') || '?'}{welo && welo !== '0' ? <em> {welo}</em> : null}</span>
            <span className="res">{prettyResult(h.get('Result')) || '*'}</span>
            <span className="pl"><span className="dot black" />{h.get('Black') || '?'}{belo && belo !== '0' ? <em> {belo}</em> : null}</span>
          </div>
          {tab.slot != null && tab.gameNumber ? <FlagChips slot={tab.slot} n={tab.gameNumber} compact /> : null}
          <div className="meta">{[h.get('Event'), h.get('Site'), h.get('Date'), h.get('ECO'), h.get('Opening')].filter((x) => x && x !== '?' && !/^\?+[.?]*$/.test(x)).join(' · ')}</div>
        </div>
        <AnnotateStrip tabId={tab.id} />
        <NoveltyStrip tabId={tab.id} />
        {tab.dirty && <SaveBar tab={tab} />}
        <Notation model={tab.model} rev={tab.rev} cursorId={c.id} tabId={tab.id} />
        <EvalGraph model={tab.model} rev={tab.rev} cursorId={c.id} tabId={tab.id} />
        <div className="toolbar">
          <button title="Start (Home)" onClick={() => A.nav('start')}>⏮</button>
          <button title="Back (←)" onClick={() => A.nav('prev')}>◀</button>
          <button title="Forward (→)" onClick={() => A.nav('next')}>▶</button>
          <button title="End (End)" onClick={() => A.nav('end')}>⏭</button>
          <span className="sep" />
          <button title="Undo (⌘Z)" disabled={!H.canUndo(tab.id)} onClick={() => A.undo()}>↶</button>
          <button title="Redo (⌘⇧Z)" disabled={!H.canRedo(tab.id)} onClick={() => A.redo()}>↷</button>
          <span className="sep" />
          <button title="Flip board (⌘F)" onClick={() => A.getFlip()}>⇅</button>
          <button title="Promote variation" disabled={!c.parent} onClick={() => A.promoteCursor()}>⤒</button>
          <button title="Delete from here (Delete)" disabled={!c.parent} onClick={() => A.deleteFromCursor()}>✕</button>
          <button title={`Add the moves up to here to my ${flipped ? 'Black' : 'White'} repertoire`} disabled={!c.parent} onClick={() => Rep.addGameToRep(false)}>♜+</button>
          <button title="Find games with this position" onClick={() => A.searchPosition()}>⌕</button>
          <button title="Set up a position from here (⌘⇧N)" onClick={() => Su.openSetup()}>✎</button>
          <button title="Annotate this game with the engine (⌘⇧H)" onClick={() => N.annotateGame(tab.id)}>✍</button>
          <button title="Tournament crosstable (⌘⇧X)" disabled={tab.slot == null} onClick={() => X.openCrosstable()}>▦</button>
          <button title="Find the novelty: the first move no game in the database reaches (⌘⌥N)" disabled={!tab.model.root.children.length} onClick={() => Nv.findNovelty()}>✦</button>
          <button title={bookmarked ? 'Remove the bookmark on this position (⌘D)' : 'Bookmark this position (⌘D)'} className={bookmarked ? 'on' : ''} onClick={() => void Bm.toggleBookmark()}>{bookmarked ? '★' : '☆'}</button>
          <span className="sep" />
          {NAG_BUTTONS.map(([n, s, t]) => (
            <button key={n} title={t} disabled={!c.parent} className={c.nags.includes(n) || (n === 220 && c.nags.some((x) => x === 201 || x === 221)) ? 'on' : ''} onClick={() => A.toggleNag(n)}>{s}</button>
          ))}
        </div>
        <CommentBox key={`${tab.id}-${c.id}`} initial={visibleText(ownComment)} label={c.parent ? `Comment after ${c.san}` : 'Game comment'} />
        <HeaderEditor tab={tab} />
      </div>
    </div>
  )
}

/** Shows while the game has changes that aren't in a database yet. */
function SaveBar({ tab }: { tab: GameTab }) {
  const bases = useStore((s) => s.bases)
  const own = tab.slot != null ? bases.find((b) => b.slot === tab.slot) : undefined
  const target = own && !own.readOnly ? own : bases.find((b) => !b.readOnly && !b.clipbase) ?? bases.find((b) => !b.readOnly)
  const where = !target ? 'Open or create a database to save into.'
    : own === target && tab.gameNumber ? `Unsaved changes · ${target.name} #${tab.gameNumber}`
    : `Not saved yet · goes into ${target.name}`
  return (
    <div className="save-bar" role="status">
      <span className="dot-dirty" />
      <span className="save-where" title={where}>{where}</span>
      <button className="primary" disabled={!target} onClick={() => A.saveGame()} title="Save (⌘S)">Save</button>
      {own === target && tab.gameNumber ? <button onClick={() => A.saveGame(true)} title="Save as a new game (⌘⇧S)">Save as new</button> : null}
    </div>
  )
}

function CommentBox({ initial, label }: { initial: string; label: string }) {
  const [v, setV] = useState(initial)
  useEffect(() => setV(initial), [initial])
  return (
    <textarea
      className="comment-box"
      placeholder={label}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (v !== initial) A.setComment(v) }}
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.target as HTMLTextAreaElement).blur(); e.stopPropagation() }}
      rows={2}
    />
  )
}

const HEADER_FIELDS = ['White', 'Black', 'WhiteElo', 'BlackElo', 'Event', 'Site', 'Date', 'Round', 'Result', 'ECO']

function HeaderEditor({ tab }: { tab: GameTab }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="header-editor" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>Game details</summary>
      {open && (
        <div className="fields">
          {HEADER_FIELDS.map((k) => (
            <label key={k}>
              <span>{k}</span>
              {k === 'Result'
                ? <select value={tab.model.headers.get(k) ?? '*'} onChange={(e) => A.setHeader(k, e.target.value)}>
                    {['*', '1-0', '0-1', '1/2-1/2'].map((r) => <option key={r}>{r}</option>)}
                  </select>
                : <input defaultValue={tab.model.headers.get(k) ?? ''} onBlur={(e) => { if (e.target.value !== (tab.model.headers.get(k) ?? '')) A.setHeader(k, e.target.value) }} onKeyDown={(e) => e.stopPropagation()} />}
            </label>
          ))}
        </div>
      )}
    </details>
  )
}
