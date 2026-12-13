# Scid Studio: Product Requirements

Status: draft, open for editing
Owner: mistborn
Last updated: 2026-12-13

## 1. Summary

Scid Studio is a desktop chess database app that replaces the Tcl/Tk front end of Scid vs. Mac (Scid vs. PC) with an Electron app that looks and works like VS Code. It keeps full compatibility with existing Scid databases (.si4/.sn4/.sg4) and PGN files, and adds the modern pieces Scid lacks: a fast board, a command palette, the Lichess opening explorer, and Lichess game import.

## 2. Problem

Scid vs. Mac is powerful, but its Tk interface is slow, dated and awkward on macOS:

- Windows redraw slowly, and scrolling large game lists stutters.
- Many floating windows and no consistent layout or keyboard model.
- No modern features: no command palette, no online opening explorer, no easy way to pull games from Lichess.

## 3. Goals

1. Every interaction responds in under 100 ms, and opening a game or moving through it feels instant.
2. A single-window VS Code style workbench: activity bar, side bar, editor tabs, bottom panel, status bar, command palette and quick open.
3. Read and write existing Scid databases without converting them.
4. Use Scid's own C++ core directly, with no Tcl or Tk anywhere in the app.
5. Run on macOS first (Apple silicon and Intel), with Windows and Linux builds from the same code.

## 4. Non-goals (for now)

- Playing games against an engine or online.
- Re-implementing every Scid feature (crosstables, player reports, pattern search, CQL, tablebases) in the first release.
- A web or mobile version.

## 5. Users

- Club and tournament players who keep their own games and preparation in Scid.
- Coaches who build opening files and annotate games.
- Existing Scid vs. Mac users who want the same data in a faster app.

## 6. Features

Status: Done, In progress, Planned.

### 6.1 Workbench
| Feature | Status |
|---|---|
| Activity bar with Databases, Opening Tree, Lichess Explorer, Opening Books, Engines | Done |
| Editor tabs with preview tabs (single click) and pinned tabs (double click or edit) | Done |
| Bottom panel with Analysis and Output | Done |
| Command palette (Cmd+Shift+P) and quick open of games (Cmd+P) | Done |
| Dark and light themes | Done |
| Resizable side bar, panel and notation column, remembered between runs | Done |
| Native menus and keyboard shortcuts | Done |

### 6.2 Databases
| Feature | Status |
|---|---|
| Open, create and close Scid databases (.si4) | Done |
| Open PGN files as in-memory databases | Done |
| Import a PGN file into a database | Done |
| Virtualized game list that scrolls smoothly through millions of games | Done |
| Quick text filter on players, event, site and date | Done |
| Reopen the databases that were open last time | Done |
| Header search (players, Elo, dates, ECO, result) | Planned |
| Position and material search | Planned |
| Delete, flag and sort games | Planned |
| Export filtered games to PGN | Planned |

### 6.3 Game editor
| Feature | Status |
|---|---|
| Lichess board (chessground) with legal-move hints and promotion picker | Done |
| Move list with variations, comments and NAGs | Done |
| Add variations, promote, delete from here | Done |
| Edit comments, NAGs and game headers | Done |
| Save to the current database, or save as a new game | Done |
| Copy and paste FEN and PGN | Done |
| Board arrows and square highlights from PGN ([%cal], [%csl]) | Planned |
| Undo and redo | Planned |

### 6.4 Opening study
| Feature | Status |
|---|---|
| Opening tree from the open database (Scid's tree search) | Done |
| Polyglot .bin opening books, with Scid's bundled books added on first run | Done |
| Lichess opening explorer (Masters and Lichess games), with a personal access token | Done |
| ECO code and opening name for each position | In progress |
| Repertoire builder | Planned |

### 6.5 Engines
| Feature | Status |
|---|---|
| Any UCI engine, with Homebrew and Scid vs. Mac engines found automatically | Done |
| Built-in Stockfish 19 lite (WebAssembly), so analysis works with nothing installed | Done |
| MultiPV lines, eval bar, best-move arrows, click a line to play it | Done |
| Engine options editor | Planned |
| Annotate a whole game with the engine | Planned |

### 6.6 Lichess
| Feature | Status |
|---|---|
| Opening explorer (see 6.4) | Done |
| Import a username's newest games into a database, fetching only new games on later imports | In progress |
| Import broadcasts and studies | Planned |

## Screenshots

The app as it stands, taken from the running build.

![Databases and game list](screenshots/databases.png)
![Game editor with opening books](screenshots/game-and-books.png)
![Opening tree](screenshots/opening-tree.png)
![Engines](screenshots/engines.png)
![Command palette](screenshots/command-palette.png)
![Light theme](screenshots/light-theme.png)

## 7. Architecture

- **Electron main process**: windows, menus, settings, file dialogs, UCI engines, Polyglot book lookups, Lichess requests.
- **Scid core**: Scid vs. PC 4.27's C++ (index, namebase, game file, PGN parser, tree search) compiled into a Node native module. Heavy calls run on background threads so the window never blocks. No Tcl or Tk.
- **Renderer**: React 19 and TypeScript, chessground for the board, chessops for rules and PGN, a virtualized list for games.
- **Packaging**: electron-builder (dmg and zip for macOS, AppImage for Linux, NSIS for Windows).
- **License**: GPL-3.0-or-later, matching Scid and chessground.

## 8. Performance targets

| Action | Target |
|---|---|
| App start to usable window | under 1.5 s |
| Open a 1,000,000-game database | under 2 s |
| Scroll the game list | 60 fps |
| Load a game from the list | under 50 ms |
| Step through moves | under 16 ms per move |
| Opening tree at the start position, 1,000,000 games | under 1 s, then cached |
| Quick text filter, 1,000,000 games | under 300 ms |

## 9. Milestones

1. **M1, foundation**: workbench, databases, game editor, tree, books, engines. Done.
2. **M2, no Tcl**: Scid's C++ as a native module, Tcl removed from the build. Done.
3. **M3, Lichess**: game import, then broadcasts and studies.
4. **M4, search**: header, position and material search, export.
5. **M5, release**: signed and notarized macOS build, auto-update.

## 10. Open questions

- Should new databases use Scid's .si4 format, or the newer .si5 format from Scid 5?
- Should the Lichess token live in the macOS Keychain only, or also sync between machines?
- Which Scid features beyond section 6 matter most to keep?
