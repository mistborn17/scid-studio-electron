import { Chess, Position, normalizeMove } from 'chessops/chess'
import { parseFen, makeFen, INITIAL_FEN } from 'chessops/fen'
import { parsePgn, makePgn, ChildNode, Node, PgnNodeData, Game } from 'chessops/pgn'
import { parseSan, makeSanAndPlay } from 'chessops/san'
import { makeUci, parseUci } from 'chessops/util'
import type { Move } from 'chessops/types'
import { needs960, chess960Number, isChess960Variant } from './chess960'

export interface MoveNode {
  id: number
  parent: MoveNode | null
  children: MoveNode[]
  san: string
  uci: string
  ply: number
  fen: string
  check: boolean
  comment: string
  startComment: string
  nags: number[]
}

let nextId = 1

export function positionFromFen(fen: string): Position {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
}

function plyFromFen(fen: string): number {
  const parts = fen.split(' ')
  const full = Number(parts[5] || 1)
  return (full - 1) * 2 + (parts[1] === 'b' ? 1 : 0)
}

const SEVEN_ROSTER = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result']

export class GameModel {
  headers = new Map<string, string>()
  root: MoveNode
  startFen: string
  gameComment = ''
  byId = new Map<number, MoveNode>()

  constructor(startFen: string = INITIAL_FEN) {
    this.startFen = startFen
    this.root = this.makeNode(null, '', '', plyFromFen(startFen), startFen, false)
    for (const k of SEVEN_ROSTER) this.headers.set(k, k === 'Result' ? '*' : '?')
    this.headers.set('Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'))
  }

  private makeNode(parent: MoveNode | null, san: string, uci: string, ply: number, fen: string, check: boolean): MoveNode {
    const n: MoveNode = { id: nextId++, parent, children: [], san, uci, ply, fen, check, comment: '', startComment: '', nags: [] }
    this.byId.set(n.id, n)
    return n
  }

  get isStandardStart() { return this.startFen === INITIAL_FEN }

  /** A Chess960 game: marked so in its headers, or starting where only Chess960 castling makes sense. */
  get isChess960() {
    return isChess960Variant(this.headers.get('Variant')) || needs960(this.startFen) || (!this.isStandardStart && chess960Number(this.startFen) != null)
  }

  static fromPgn(pgn: string): GameModel {
    const games = parsePgn(pgn)
    const g: Game<PgnNodeData> = games[0] ?? { headers: new Map(), moves: new Node() }
    const fen = g.headers.get('FEN') ?? INITIAL_FEN
    const model = new GameModel(fen)
    model.headers = new Map(g.headers)
    model.gameComment = (g.comments ?? []).join(' ')
    const walk = (src: Node<PgnNodeData>, dst: MoveNode, pos: Position) => {
      for (const child of src.children) {
        const p = pos.clone()
        const move = parseSan(p, child.data.san)
        if (!move) continue // illegal: cut this branch
        const uci = makeUci(move)
        const san = makeSanAndPlay(p, move)
        const node = model.makeNode(dst, san, uci, dst.ply + 1, makeFen(p.toSetup()), p.isCheck())
        node.comment = (child.data.comments ?? []).join(' ')
        node.startComment = (child.data.startingComments ?? []).join(' ')
        node.nags = child.data.nags ?? []
        dst.children.push(node)
        walk(child, node, p)
      }
    }
    walk(g.moves, model.root, positionFromFen(fen))
    return model
  }

  toPgn(): string {
    const headers = new Map(this.headers)
    if (!this.isStandardStart) { headers.set('SetUp', '1'); headers.set('FEN', this.startFen) }
    if (this.isChess960 && !isChess960Variant(headers.get('Variant'))) headers.set('Variant', 'Chess960')
    const game: Game<PgnNodeData> = { headers, moves: new Node(), comments: this.gameComment ? [this.gameComment] : [] }
    const build = (src: MoveNode, dst: Node<PgnNodeData>) => {
      for (const c of src.children) {
        const data: PgnNodeData = { san: c.san }
        if (c.comment) data.comments = [c.comment]
        if (c.startComment) data.startingComments = [c.startComment]
        if (c.nags.length) data.nags = c.nags
        const n = new ChildNode(data)
        dst.children.push(n)
        build(c, n)
      }
    }
    build(this.root, game.moves)
    return makePgn(game)
  }

  /** Plays a move after `parent`; reuses an existing child if it is the same move. */
  play(parent: MoveNode, move: Move): MoveNode {
    const pos = positionFromFen(parent.fen)
    const m = normalizeMove(pos, move)
    const uci = makeUci(m)
    const existing = parent.children.find((c) => c.uci === uci)
    if (existing) return existing
    const san = makeSanAndPlay(pos, m)
    const node = this.makeNode(parent, san, uci, parent.ply + 1, makeFen(pos.toSetup()), pos.isCheck())
    parent.children.push(node)
    return node
  }

  playUci(parent: MoveNode, uci: string): MoveNode | null {
    const m = parseUci(uci)
    if (!m) return null
    const pos = positionFromFen(parent.fen)
    if (!pos.isLegal(normalizeMove(pos, m))) return null
    return this.play(parent, m)
  }

  playSan(parent: MoveNode, san: string): MoveNode | null {
    const pos = positionFromFen(parent.fen)
    const m = parseSan(pos, san)
    return m ? this.play(parent, m) : null
  }

  /** Whether any move castles the Chess960 way, which Scid databases can't store. */
  has960Castling(): boolean {
    const walk = (n: MoveNode): boolean => n.children.some((c) => (c.san.startsWith('O-O') && needs960(n.fen)) || walk(c))
    return walk(this.root)
  }

  path(node: MoveNode): MoveNode[] {
    const out: MoveNode[] = []
    for (let n: MoveNode | null = node; n && n.parent; n = n.parent) out.push(n)
    return out.reverse()
  }

  sanLine(node: MoveNode): string[] { return this.path(node).map((n) => n.san) }

  mainlineEnd(from: MoveNode = this.root): MoveNode {
    let n = from
    while (n.children.length) n = n.children[0]
    return n
  }

  /** Removes `node` and everything after it. Returns the node to select next. */
  deleteFrom(node: MoveNode): MoveNode {
    const parent = node.parent
    if (!parent) return node
    parent.children = parent.children.filter((c) => c !== node)
    const drop = (n: MoveNode) => { this.byId.delete(n.id); n.children.forEach(drop) }
    drop(node)
    return parent
  }

  /** Makes the variation containing `node` the main line at its branch point. */
  promote(node: MoveNode) {
    let n = node
    while (n.parent && n.parent.children[0] === n) n = n.parent
    const p = n.parent
    if (!p) return
    p.children = [n, ...p.children.filter((c) => c !== n)]
  }

  isMainline(node: MoveNode): boolean {
    for (let n: MoveNode | null = node; n && n.parent; n = n.parent) if (n.parent.children[0] !== n) return false
    return true
  }

  title(): string {
    const w = this.headers.get('White') ?? '?'
    const b = this.headers.get('Black') ?? '?'
    if ((w === '?' || !w) && (b === '?' || !b)) return 'New game'
    return `${w} – ${b}`
  }
}

export const NAG_SYMBOLS: Record<number, string> = {
  1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!', 7: '□', 10: '=', 13: '∞', 14: '⩲', 15: '⩱', 16: '±', 17: '∓', 18: '+−', 19: '−+', 22: '⨀', 32: '⟳', 36: '→', 40: '↑', 132: '⇆', 138: '⊕', 146: 'N', 201: '⊞', 220: '⊞', 221: '⊞'
}

export function nagText(nags: number[]): string {
  return nags.map((n) => NAG_SYMBOLS[n] ?? `$${n}`).join('')
}

export function moveLabel(node: MoveNode, forceNumber: boolean): string {
  const moveNo = Math.floor((node.ply - 1) / 2) + 1
  const white = node.ply % 2 === 1
  if (white) return `${moveNo}.`
  return forceNumber ? `${moveNo}…` : ''
}
