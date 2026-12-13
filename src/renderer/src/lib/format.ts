export function formatScore(cp: number | undefined, mate: number | undefined, whiteToMove: boolean): string {
  if (mate !== undefined) {
    const m = whiteToMove ? mate : -mate
    return (m > 0 ? '#' : '#-') + Math.abs(m)
  }
  if (cp === undefined) return ''
  const v = (whiteToMove ? cp : -cp) / 100
  return (v > 0 ? '+' : '') + v.toFixed(2)
}

/** White's winning chances in 0..1 for the eval bar (lichess formula). */
export function winChance(cp: number | undefined, mate: number | undefined, whiteToMove: boolean): number {
  if (mate !== undefined) return (whiteToMove ? mate : -mate) > 0 ? 1 : 0
  if (cp === undefined) return 0.5
  const c = Math.max(-1000, Math.min(1000, whiteToMove ? cp : -cp))
  return 1 / (1 + Math.exp(-0.00368208 * c))
}

export function formatNodes(n?: number): string {
  if (!n) return ''
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'G'
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'k'
  return String(n)
}

export function baseName(p: string): string {
  return p.split(/[\\/]/).pop()!.replace(/\.(si4|pgn)$/i, '')
}

export function prettyResult(r: string | undefined): string {
  if (!r) return ''
  return r === '1/2-1/2' || r === '=-=' ? '½-½' : r
}
