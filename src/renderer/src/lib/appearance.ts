/** Board colours and piece sets. The board is drawn as an 8 by 8 SVG behind chessground. */
export interface BoardTheme { id: string; name: string; light: string; dark: string }
export interface PieceSet { id: string; name: string; author: string }

export const BOARDS: BoardTheme[] = [
  { id: 'brown', name: 'Brown', light: '#f0d9b5', dark: '#b58863' },
  { id: 'blue', name: 'Blue', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'green', name: 'Green', light: '#ffffdd', dark: '#86a666' },
  { id: 'olive', name: 'Olive', light: '#ececec', dark: '#c1c18e' },
  { id: 'purple', name: 'Purple', light: '#9f90b0', dark: '#7d4a8d' },
  { id: 'grey', name: 'Grey', light: '#dcdcdc', dark: '#a0a0a0' },
  { id: 'coral', name: 'Coral', light: '#f1f1c9', dark: '#f07272' },
  { id: 'night', name: 'Night', light: '#8b8b8b', dark: '#4b4b4b' }
]

export const PIECE_SETS: PieceSet[] = [
  { id: 'cburnett', name: 'Classic', author: 'Colin M.L. Burnett' },
  { id: 'merida', name: 'Merida', author: 'Armando Hernandez Marroquin' },
  { id: 'chessnut', name: 'Chessnut', author: 'Alexis Luengas' },
  { id: 'mpchess', name: 'MPChess', author: 'Maxime Chupin' },
  { id: 'fantasy', name: 'Fantasy', author: 'Maurizio Monge' },
  { id: 'celtic', name: 'Celtic', author: 'Maurizio Monge' },
  { id: 'spatial', name: 'Spatial', author: 'Maurizio Monge' }
]

export const boardTheme = (id?: string) => BOARDS.find((b) => b.id === id) ?? BOARDS[0]
export const pieceSet = (id?: string) => PIECE_SETS.find((p) => p.id === id) ?? PIECE_SETS[0]

/** The checkered board as an SVG data URL, with a1 a dark square. */
export function boardImage(t: BoardTheme, size = 8): string {
  let rects = ''
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if ((x + y) % 2 === 1) rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${t.light}"/><g fill="${t.dark}">${rects}</g></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/** Puts the chosen board and pieces on the page: a style rule for the board, a class for the pieces. */
export function applyAppearance(board?: string, pieces?: string) {
  const t = boardTheme(board)
  let style = document.getElementById('board-theme')
  if (!style) {
    style = document.createElement('style')
    style.id = 'board-theme'
    document.head.appendChild(style)
  }
  style.textContent = `cg-board { background-color: ${t.light}; background-image: ${boardImage(t)}; }`
  const body = document.body
  for (const c of [...body.classList]) if (c.startsWith('pieces-')) body.classList.remove(c)
  const p = pieceSet(pieces)
  body.classList.add(`pieces-${p.id}`)
}
