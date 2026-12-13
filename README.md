# Scid Studio

A fast desktop chess database app that looks and works like VS Code. It runs Scid's own C++ database engine directly, so it opens your existing Scid databases (.si4) and PGN files, with no Tcl or Tk anywhere.

![Scid Studio](docs/screenshots/databases.png)

| | |
|---|---|
| ![Game editor with opening books](docs/screenshots/game-and-books.png) | ![Opening tree](docs/screenshots/opening-tree.png) |
| ![Command palette](docs/screenshots/command-palette.png) | ![Light theme](docs/screenshots/light-theme.png) |

## What it does

- Opens Scid databases and PGN files, and scrolls a list of millions of games smoothly.
- Quick search by player, event, site or date.
- Game editor with the Lichess board, variations, comments and annotation symbols.
- Opening tree from your own databases, Polyglot opening books, and the Lichess opening explorer.
- UCI engines, with Stockfish built in.
- Command palette (⌘⇧P), go to game (⌘P), dark and light themes.

See [docs/PRD.md](docs/PRD.md) for the full plan.

## Build and run on a Mac

You need Node 20 or newer and Xcode's command line tools (`xcode-select --install`).

```sh
npm install          # also builds the Scid core and copies Stockfish
npm run dev          # run the app with live reload
npm run dist:mac     # build a .dmg in dist/
```

`npm run native` rebuilds just the Scid core (`resources/native/<platform>-<arch>/scidcore.node`).

On Linux, install a C++ compiler and zlib headers first, then use the same commands with `npm run dist:linux`.

## Tests

```sh
npm test             # unit tests
npm run coverage     # tests with a coverage report in coverage/
```

## How it's built

- **Main process** (`src/main`): menus, dialogs, settings, UCI engines, Polyglot books, Lichess requests, and the Scid core.
- **Scid core** (`native/`): Scid vs. PC 4.27's C++ compiled into a Node-API module (`native/scidcore.cpp`). Every call runs on a background thread, so the window never waits.
- **Renderer** (`src/renderer`): React, [chessground](https://github.com/lichess-org/chessground) for the board and [chessops](https://github.com/niklasf/chessops) for rules and PGN.

## Credits and license

GPL-3.0-or-later. Scid's C++, bundled databases, ECO file and opening books come from [Scid vs. PC](https://scidvspc.sourceforge.net/) (GPL-2.0-or-later). The board and piece set come from Lichess (chessground, GPL-3.0; cburnett pieces, CC BY-SA 3.0). Stockfish is GPL-3.0.
