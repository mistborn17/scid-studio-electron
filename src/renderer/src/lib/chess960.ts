/**
 * Chess960 (Fischer Random): the 960 starting positions, numbered the standard way
 * (Scharnagl), and telling a Chess960 position from a normal one.
 * No imports, so the main process can use it too.
 */

/** Where the two knights go among the five squares left after the bishops and queen. */
const KNIGHTS: [number, number][] = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]]

/** The back rank of start position `n` (0 to 959), White's pieces from a to h, like "RNBQKBNR" for 518. */
export function backRank(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 959) throw new Error(`There is no Chess960 position ${n}.`)
  const r: (string | null)[] = Array(8).fill(null)
  r[(n % 4) * 2 + 1] = 'B'
  n = Math.floor(n / 4)
  r[(n % 4) * 2] = 'B'
  n = Math.floor(n / 4)
  const empty = () => r.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0)
  r[empty()[n % 6]] = 'Q'
  n = Math.floor(n / 6)
  const free = empty()
  const [a, b] = KNIGHTS[n]
  r[free[a]] = 'N'
  r[free[b]] = 'N'
  // Rook, king, rook on the three squares left, so the king sits between the rooks.
  const last = empty()
  r[last[0]] = 'R'; r[last[1]] = 'K'; r[last[2]] = 'R'
  return r.join('')
}

/**
 * The FEN of start position `n`, with castling rights written the X-FEN way, which most
 * programs read: KQkq where each rook is the outermost one on its side, as it always is at the start.
 */
export function chess960Fen(n: number): string {
  const rank = backRank(n)
  return `${rank.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${rank} w KQkq - 0 1`
}

/** The number of a Chess960 start position, or null when `fen` isn't one. */
export function chess960Number(fen: string): number | null {
  const [board = '', turn, castling] = fen.trim().split(/\s+/)
  const rows = board.split('/')
  if (rows.length !== 8 || rows[1] !== 'pppppppp' || rows[6] !== 'PPPPPPPP' || rows.slice(2, 6).some((r) => r !== '8')) return null
  if (rows[0] !== rows[7].toLowerCase() || (turn && turn !== 'w') || (castling && castling !== 'KQkq' && castling !== '-' && !/^[A-H]{2}[a-h]{2}$/.test(castling))) return null
  for (let n = 0; n < 960; n++) if (backRank(n) === rows[7]) return n
  return null
}

/** A random start position, but not the normal one unless `allowStandard`. */
export function randomChess960(rand: () => number = Math.random, allowStandard = false): number {
  for (;;) {
    const n = Math.floor(rand() * 960)
    if (allowStandard || n !== 518) return n
  }
}

const rank = (row: string) => row.replace(/\d/g, (d) => '.'.repeat(Number(d)))

/**
 * Whether castling in this position works the Chess960 way, so castling moves have to be
 * read and written as the king taking its own rook. False for every normal chess position.
 */
export function needs960(fen: string): boolean {
  const [board = '', , castling = '-'] = fen.trim().split(/\s+/)
  if (castling === '-') return false
  if (/[A-Ha-h]/.test(castling.replace(/[KQkq]/g, ''))) return true
  const rows = board.split('/')
  const r1 = rank(rows[7] ?? ''), r8 = rank(rows[0] ?? '')
  if (/[KQ]/.test(castling) && r1[4] !== 'K') return true
  if (/[kq]/.test(castling) && r8[4] !== 'k') return true
  if (castling.includes('K') && r1[7] !== 'R') return true
  if (castling.includes('Q') && r1[0] !== 'R') return true
  if (castling.includes('k') && r8[7] !== 'r') return true
  if (castling.includes('q') && r8[0] !== 'r') return true
  return false
}

/** Whether a game's headers mark it as Chess960. */
export const isChess960Variant = (v: string | undefined) => !!v && /^(chess\s*960|fischer\s*random|fischerandom|frc)$/i.test(v.trim())
