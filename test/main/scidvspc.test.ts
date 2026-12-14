import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { tclCommands, tclList, tclSets, parseEngines, readScidvspc, planImport } from '../../src/main/scidvspc'
import type { Settings } from '../../src/main/settings'

const base: Settings = {
  engines: [], books: [], recentBases: [], openBases: [], theme: 'dark', boardTheme: 'brown', pieceSet: 'cburnett', multiPv: 3,
  layout: { sidebar: 300, panel: 220, notation: 380 }
}

describe('Tcl reading', () => {
  it('splits commands and words the way Tcl does', () => {
    expect(tclCommands('# a comment\nset a 1; set b {x {y z}}\nset c "q\\"r"\nset d e\\ f')).toEqual([
      ['set', 'a', '1'], ['set', 'b', 'x {y z}'], ['set', 'c', 'q"r'], ['set', 'd', 'e f']
    ])
    expect(tclList('{/My Bases/a.si4} /b.pgn  "c d"')).toEqual(['/My Bases/a.si4', '/b.pgn', 'c d'])
    expect(tclList('')).toEqual([])
    expect(tclSets('set ::book::lastBook1 gm2600.bin\nset x 1\nset x 2').get('book::lastBook1')).toBe('gm2600.bin')
    expect(tclSets('set x 1\nset x 2').get('x')).toBe('2')
    // A line continued with a backslash is one command.
    expect(tclCommands('set a \\\n  b')).toEqual([['set', 'a', 'b']])
  })

  it('reads the engine list Scid writes', () => {
    const src = `# Analysis Engines configuration for Scid vs. PC 4.27

engine {
  Name {Stockfish 16}
  Cmd  /opt/homebrew/bin/stockfish
  Args {}
  Dir  .
  Elo  3500
  Time 1700000000
  URL  {}
  UCI  1
  UCIoptions {{Hash 512} {Threads 4} {{Skill Level} 20} {Ponder false} {SyzygyPath /tb}}
}

engine {
  Name Crafty
  Cmd  crafty
  Args {bookpath=/x}
  Dir  ~/crafty
  Elo  0
  Time 0
  URL  {}
  UCI  0
  UCIoptions {}
}
`
    expect(parseEngines(src)).toEqual([
      { name: 'Stockfish 16', cmd: '/opt/homebrew/bin/stockfish', args: [], dir: '.', uci: true, options: { Hash: 512, Threads: 4, 'Skill Level': 20, Ponder: false, SyzygyPath: '/tb' } },
      { name: 'Crafty', cmd: 'crafty', args: ['bookpath=/x'], dir: '~/crafty', uci: false, options: {} }
    ])
    expect(parseEngines('engine {Name {}}\nset x 1')).toEqual([])
  })
})

describe('Scid vs. Mac settings', () => {
  function makeHome() {
    const home = mkdtempSync(join(tmpdir(), 'svp-home-'))
    const root = join(home, '.scidvspc')
    mkdirSync(join(root, 'config'), { recursive: true })
    const bin = join(home, 'engines'); mkdirSync(bin)
    const sf = join(bin, 'stockfish'); writeFileSync(sf, '#!/bin/sh\n'); chmodSync(sf, 0o755)
    const lc0 = join(bin, 'lc0'); writeFileSync(lc0, '#!/bin/sh\n'); chmodSync(lc0, 0o755)
    const bases = join(home, 'My Chess'); mkdirSync(bases)
    writeFileSync(join(bases, 'my_games.si4'), ''); writeFileSync(join(bases, 'twic.pgn'), ''); writeFileSync(join(bases, 'noext.si4'), '')
    const books = join(home, 'books'); mkdirSync(books)
    for (const b of ['a.bin', 'gm2600.bin', 'Performance.bin']) writeFileSync(join(books, b), '')
    writeFileSync(join(root, 'config', 'engines.dat'), `
engine {
  Name {Stockfish 16}
  Cmd  {${sf}}
  Args {}
  Dir  .
  UCI  1
  UCIoptions {{Hash 256}}
}
engine {
  Name Leela
  Cmd  ./lc0
  Args {--weights=net.pb}
  Dir  {${bin}}
  UCI  1
  UCIoptions {}
}
engine {
  Name Gone
  Cmd  /nowhere/engine
  Args {}
  Dir  .
  UCI  1
  UCIoptions {}
}
engine {
  Name Phalanx
  Cmd  {${sf}}
  Args {}
  Dir  .
  UCI  0
  UCIoptions {}
}
`)
    writeFileSync(join(root, 'config', 'recent.dat'), `# Scid vs. PC recent files list

set recentFiles(limit) 10

set recentFiles(data) {{${join(bases, 'my_games.si4')}} {${join(bases, 'twic.pgn')}} {${join(bases, 'noext')}} /gone/old.si4 {${join(bases, 'my_games.si4')}}}
`)
    writeFileSync(join(root, 'config', 'options.dat'), `set scidBooksDir {${books}}
set ::book::lastBook1 gm2600.bin
set ::book::lastBook2 Performance.bin
set myPlayerNames {mistborn17 {Kishen S}}
`)
    return { home, sf, lc0, bin, bases, books }
  }

  it('finds engines, recent databases, books and player names', () => {
    const h = makeHome()
    const f = readScidvspc(h.home)
    expect(f.dir).toBe(join(h.home, '.scidvspc'))
    expect(f.engines).toEqual([
      { id: 'svp-stockfish-16', name: 'Stockfish 16', path: h.sf, options: { Hash: 256 } },
      { id: 'svp-leela', name: 'Leela', path: h.lc0, args: ['--weights=net.pb'], dir: h.bin }
    ])
    expect(f.skippedEngines.map((e) => e.name)).toEqual(['Gone', 'Phalanx'])
    expect(f.skippedEngines[0].why).toContain('/nowhere/engine')
    expect(f.bases).toEqual([join(h.bases, 'my_games.si4'), join(h.bases, 'twic.pgn'), join(h.bases, 'noext.si4')])
    // The books Scid had chosen come first.
    expect(f.books).toEqual([join(h.books, 'gm2600.bin'), join(h.books, 'Performance.bin'), join(h.books, 'a.bin')])
    expect(f.playerNames).toEqual(['mistborn17', 'Kishen S'])
  })

  it('finds nothing when there is no ~/.scidvspc', () => {
    const home = mkdtempSync(join(tmpdir(), 'svp-empty-'))
    expect(readScidvspc(home)).toEqual({ dir: null, engines: [], skippedEngines: [], bases: [], books: [], playerNames: [] })
    // A folder with no config files is fine too.
    mkdirSync(join(home, '.scidvspc'))
    expect(readScidvspc(home)).toMatchObject({ dir: join(home, '.scidvspc'), engines: [], bases: [], books: [] })
  })

  it('adds only what is new, and running it again adds nothing', () => {
    const h = makeHome()
    const f = readScidvspc(h.home)
    const have: Settings = { ...base, engines: [{ id: 'svp-leela', name: 'Old', path: '/other' }], books: [join(h.books, 'a.bin')], recentBases: [join(h.bases, 'twic.pgn')], myNames: ['mistborn17'] }
    const plan = planImport(have, f)
    expect(plan.added).toEqual({
      engines: ['Stockfish 16', 'Leela'],
      bases: [join(h.bases, 'my_games.si4'), join(h.bases, 'noext.si4')],
      books: [join(h.books, 'gm2600.bin'), join(h.books, 'Performance.bin')],
      playerNames: ['Kishen S']
    })
    // Nothing already set up changes, and ids stay unique.
    expect(plan.patch.engines!.slice(2)).toEqual(have.engines)
    expect(plan.patch.engines![0].name).toBe('Stockfish 16')
    expect(plan.patch.books![0]).toBe(join(h.books, 'gm2600.bin'))
    expect(new Set(plan.patch.engines!.map((e) => e.id)).size).toBe(3)
    expect(plan.patch.recentBases![0]).toBe(join(h.bases, 'twic.pgn'))
    expect(plan.patch.scidvspcImported).toBeGreaterThan(0)
    const again = planImport({ ...have, ...plan.patch }, f)
    expect(again.added).toEqual({ engines: [], bases: [], books: [], playerNames: [] })
    expect(Object.keys(again.patch)).toEqual(['scidvspcImported'])
  })
})
