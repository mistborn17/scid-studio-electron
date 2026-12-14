import { vi } from 'vitest'

export const settings = () => ({
  engines: [] as any[], books: [] as string[], recentBases: [] as string[], openBases: [] as string[],
  theme: 'dark' as const, boardTheme: 'brown', pieceSet: 'cburnett', multiPv: 3,
  layout: { sidebar: 300, panel: 220, notation: 380 }, explorerDb: undefined as any
})

/** A fake window.studio. Each test replaces whichever calls it cares about. */
export function makeStudio() {
  let current = settings()
  const listeners: Record<string, ((...a: any[]) => void)[]> = {}
  const on = (ch: string) => vi.fn((cb: any) => { (listeners[ch] ??= []).push(cb); return vi.fn(() => { listeners[ch] = listeners[ch].filter((x) => x !== cb) }) })
  const studio = {
    platform: 'darwin',
    scid: {
      version: vi.fn(async () => '4.27'),
      status: vi.fn(async () => ({ version: '4.27', error: '' })),
      bases: vi.fn(async () => [] as any[]),
      open: vi.fn(async (p: string) => ({ slot: 2, name: 'db', file: p, numGames: 3, filterCount: 3, readOnly: false, clipbase: false })),
      create: vi.fn(async (p: string) => ({ slot: 3, name: 'new', file: p, numGames: 0, filterCount: 0, readOnly: false, clipbase: false })),
      close: vi.fn(async () => true),
      list: vi.fn(async () => ({ filterCount: 0, text: '' })),
      filterText: vi.fn(async () => 0),
      game: vi.fn(async () => ({ number: 1, pgn: '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1.e4 e5 1-0' })),
      save: vi.fn(async () => ({ number: 7, numGames: 7 })),
      importFile: vi.fn(async () => ({ added: 2, numGames: 2 })),
      importText: vi.fn(async () => ({ added: 1, numGames: 1 })),
      tree: vi.fn(async () => [] as any[]),
      setDeleted: vi.fn(async (_s: number, nums: number[]) => nums.length),
      setFlag: vi.fn(async (_s: number, nums: number[]) => nums.length),
      ecoStats: vi.fn(async () => ({ codes: { B20: [10, 4, 3, 2, 1], B21: [2, 1, 0, 1, 0], C20: [5, 2, 2, 1, 0] }, none: 3 })),
      novelty: vi.fn(async () => ({ first: 3, games: 12, example: 7, searched: 100 })),
      gameFlags: vi.fn(async () => ''),
      customFlags: vi.fn(async () => ['', '', '', '', '', '']),
      setCustomFlag: vi.fn(async () => undefined),
      cleanupInfo: vi.fn(async () => ({ numGames: 10, deleted: 0, noEco: 4 })),
      duplicates: vi.fn(async () => [] as number[][]),
      players: vi.fn(async () => [] as { name: string; games: number }[]),
      renamePlayer: vi.fn(async () => 2),
      classify: vi.fn(async () => 4),
      eco: vi.fn(async (fens: string[]) => fens.map(() => null as { eco: string; name: string } | null)),
      compact: vi.fn(async () => ({ removed: 1, numGames: 9 })),
      export: vi.fn(async () => ({ path: '/tmp/out.pgn', count: 10 }) as { path: string; count: number; capped?: boolean } | null)
    },
    dialog: {
      openBase: vi.fn(async () => [] as string[]),
      openPgn: vi.fn(async () => null as string | null),
      createBase: vi.fn(async () => null as string | null),
      chooseEngine: vi.fn(async () => null as string | null),
      chooseBook: vi.fn(async () => [] as string[]),
      openMask: vi.fn(async () => null as string | null),
      saveMask: vi.fn(async () => null as string | null),
      savePgn: vi.fn(async (_t: string, name: string) => `/games/${name}.pgn` as string | null),
      exportGame: vi.fn(async (_p: string, name: string, kind: string) => `/games/${name}.${kind}` as string | null),
      saveReport: vi.fn(async (_h: string, name: string, kind: string) => `/reports/${name}.${kind}` as string | null)
    },
    app: {
      samples: vi.fn(async () => ({ bases: [] as string[], books: [] as string[] })),
      revealFile: vi.fn(async () => {}),
      pendingOpen: vi.fn(async () => [] as string[]),
      openExternal: vi.fn(async () => {})
    },
    cc: {
      servers: vi.fn(async () => [] as any[]),
      saveServer: vi.fn(async (sv: any) => [{ id: sv.id ?? 's1', name: sv.name, uri: sv.uri, user: sv.user, hasPassword: true }]),
      removeServer: vi.fn(async () => [] as any[]),
      games: vi.fn(async () => [] as any[]),
      move: vi.fn(async () => {}),
      mail: vi.fn(async () => {})
    },
    settings: {
      get: vi.fn(async () => current),
      set: vi.fn(async (p: any) => { current = { ...current, ...p }; return current }),
      importScidvspc: vi.fn(async () => { current = { ...current, scidvspcImported: 1 }; return { dir: null, added: { engines: [] as string[], bases: [] as string[], books: [] as string[], playerNames: [] as string[] }, skippedEngines: [] as { name: string; why: string }[], settings: current } })
    },
    lichess: {
      explorer: vi.fn(async () => ({ white: 0, draws: 0, black: 0, moves: [], opening: null })),
      setToken: vi.fn(async (t: string) => !!t.trim()),
      hasToken: vi.fn(async () => true),
      account: vi.fn(async () => ({ id: 'kishen', username: 'Kishen', perfs: {} })),
      games: vi.fn(async () => [] as string[]),
      sync: vi.fn(async () => ({ added: 0, username: 'Kishen', slot: 4, base: '/tmp/l.si4', numGames: 0 })),
      defaultSyncBase: vi.fn(async (u: string) => `/docs/Lichess ${u}.si4`),
      tablebase: vi.fn(async () => null as any),
      wikibook: vi.fn(async () => null as any),
      onSynced: on('lichess:synced')
    },
    repertoire: { load: vi.fn(async () => [] as any[]), save: vi.fn(async (c: any[]) => c.length) },
    daily: { load: vi.fn(async () => null as unknown), save: vi.fn(async () => true) },
    mask: { load: vi.fn(async (file?: string) => ({ file: file || '/user/tree-mask.json', mask: { positions: {} } as any })), save: vi.fn(async (_f: string, m: any) => Object.keys(m.positions).length) },
    puzzles: {
      status: vi.fn(async () => ({ pack: 0, mine: 0 })),
      download: vi.fn(async () => 100),
      cancel: vi.fn(async () => true),
      pick: vi.fn(async () => null as any),
      online: vi.fn(async () => ({ id: 'on1', rating: 1600, themes: ['fork'], solution: ['h5f7'], initialPly: 4, pgn: 'e4 e5 Bc4 Nc6 Qh5 Nf6', gameId: 'g1' })),
      addMine: vi.fn(async (l: any[]) => l.length),
      removeMine: vi.fn(async () => 0),
      onProgress: on('puzzles:progress')
    },
    review: { evaluate: vi.fn(async () => ({ scoreCp: 20, best: 'e2e4', depth: 12 })), stop: vi.fn(async () => true), workers: vi.fn(async () => 1) },
    match: { move: vi.fn(async (): Promise<any> => ({ best: 'e2e4', scoreCp: 0, depth: 1 })), stop: vi.fn(async () => true) },
    play: { move: vi.fn(async (): Promise<string | null> => 'e7e5'), stop: vi.fn(async () => true) },
    book: { lookup: vi.fn(async () => [] as any[]) },
    eco: { book: vi.fn(async () => [{ code: 'B20', name: 'Sicilian Defence', moves: '1.e4 c5' }, { code: 'B20a', name: 'Sicilian: Wing Gambit', moves: '1.e4 c5 2.b4' }, { code: 'C20', name: 'Open Game', moves: '1.e4 e5' }]) },
    engine: {
      detect: vi.fn(async () => [] as any[]),
      analyse: vi.fn(async () => 'Fake'),
      stop: vi.fn(async () => true),
      quit: vi.fn(async () => true),
      onUpdate: on('engine:update'),
      onStopped: on('engine:stopped')
    },
    onCommand: on('command'),
    onOpenPath: on('open-path'),
    onLog: on('log'),
    emit: (ch: string, ...a: any[]) => (listeners[ch] ?? []).forEach((l) => l(...a)),
    reset() { current = settings() }
  }
  return studio
}
