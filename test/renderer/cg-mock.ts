import { vi } from 'vitest'

/** Records what the components ask of chessground, which needs a real layout to draw. */
export const cg = { configs: [] as any[], sets: [] as any[], shapes: [] as any[], destroyed: 0, fen: '', drags: [] as any[], drawn: [] as any[] }
vi.mock('chessground', () => ({
  Chessground: (_el: HTMLElement, config: any) => {
    cg.configs.push(config)
    return {
      set: (c: any) => cg.sets.push(c),
      setAutoShapes: (s: any) => cg.shapes.push(s),
      setShapes: (s: any) => cg.drawn.push(s),
      destroy: () => { cg.destroyed++ },
      getFen: () => cg.fen,
      dragNewPiece: (piece: any, e: any, force: boolean) => cg.drags.push({ piece, e, force })
    }
  }
}))
