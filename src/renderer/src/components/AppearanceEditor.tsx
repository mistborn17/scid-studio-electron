import { useStore } from '../store'
import { BOARDS, PIECE_SETS, boardImage, boardTheme, pieceSet } from '../lib/appearance'
import * as A from '../actions'

const PIECE_URLS = import.meta.glob('../assets/pieces/*/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const pieceUrl = (set: string, piece: string) => PIECE_URLS[`../assets/pieces/${set}/${piece}.svg`]
const PREVIEW = ['wK', 'wQ', 'wN', 'bK', 'bQ', 'bN']

/** Pick the board colours and the piece set, with a preview of each. */
export function AppearanceEditor() {
  const board = useStore((s) => boardTheme(s.settings?.boardTheme))
  const pieces = useStore((s) => pieceSet(s.settings?.pieceSet))
  return (
    <div className="welcome appearance">
      <h1>Board and pieces</h1>
      <p className="dim">The choice applies to every board in Scid Studio.</p>
      <h3>Board</h3>
      <div className="swatches" role="radiogroup" aria-label="Board">
        {BOARDS.map((b) => (
          <button key={b.id} role="radio" aria-checked={b.id === board.id} className={'swatch' + (b.id === board.id ? ' on' : '')} title={b.name} onClick={() => A.setAppearance({ boardTheme: b.id })}>
            <span className="swatch-board" style={{ backgroundImage: boardImage(b, 4) }} />
            <span>{b.name}</span>
          </button>
        ))}
      </div>
      <h3>Pieces</h3>
      <div className="piece-sets" role="radiogroup" aria-label="Pieces">
        {PIECE_SETS.map((p) => (
          <button key={p.id} role="radio" aria-checked={p.id === pieces.id} className={'piece-set' + (p.id === pieces.id ? ' on' : '')} title={`${p.name} by ${p.author}`} onClick={() => A.setAppearance({ pieceSet: p.id })}>
            <span className="piece-row" style={{ background: `repeating-linear-gradient(90deg, ${board.light} 0 32px, ${board.dark} 32px 64px)` }}>
              {PREVIEW.map((k) => <img key={k} src={pieceUrl(p.id, k)} alt="" />)}
            </span>
            <span>{p.name} <span className="dim small">by {p.author}</span></span>
          </button>
        ))}
      </div>
      <p className="dim small">The piece sets come from Lichess, each under its own free licence.</p>
    </div>
  )
}
