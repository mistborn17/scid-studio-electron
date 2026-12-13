import { vi } from 'vitest'

/** Records what the components ask of chessground, which needs a real layout to draw. */
export const cg = { configs: [] as any[], sets: [] as any[], shapes: [] as any[], destroyed: 0 }
vi.mock('chessground', () => ({
  Chessground: (_el: HTMLElement, config: any) => {
    cg.configs.push(config)
    return { set: (c: any) => cg.sets.push(c), setAutoShapes: (s: any) => cg.shapes.push(s), destroy: () => { cg.destroyed++ } }
  }
}))
