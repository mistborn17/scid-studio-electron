# Scid Studio: Product Requirements

Status: draft, open for editing
Owner: mistborn
Last updated: 2026-12-17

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

- Playing games online (playing the engine and correspondence chess are done).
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
| Header search (players, Elo, dates, ECO, result) | Done |
| Position and material search | Done |
| Delete games (mark, then remove for good in Clean up) | Done |
| Flag games (Scid's white, black, endgame and custom flags) | Done |
| Export filtered games to PGN | Done |
| Sort the game list by any column (date, players, ratings, average rating, result, ECO, length, event, site, round), remembered per database | Done |

### 6.3 Game editor
| Feature | Status |
|---|---|
| Lichess board (chessground) with legal-move hints and promotion picker | Done |
| Move list with variations, comments and NAGs | Done |
| Add variations, promote, delete from here | Done |
| Edit comments, NAGs and game headers | Done |
| Save to the current database, or save as a new game | Done |
| Copy and paste FEN and PGN | Done |
| Board arrows and square highlights from PGN ([%cal], [%csl]) | Done |
| Undo and redo | Done |

### 6.4 Opening study
| Feature | Status |
|---|---|
| Opening tree from the open database (Scid's tree search) | Done |
| Polyglot .bin opening books, with Scid's bundled books added on first run | Done |
| Lichess opening explorer (Masters and Lichess games), with a personal access token | Done |
| ECO code and opening name for each position | In progress |
| Repertoire builder | Done |

### 6.5 Engines
| Feature | Status |
|---|---|
| Any UCI engine, with Homebrew and Scid vs. Mac engines found automatically | Done |
| Built-in Stockfish 19 lite (WebAssembly), so analysis works with nothing installed | Done |
| MultiPV lines, eval bar, best-move arrows, click a line to play it | Done |
| Analysis follows the board on screen, including the puzzle, guess-the-move and repertoire boards | Done |
| Engine options editor | Planned |
| Annotate a whole game, or a batch of Lichess or database games, with the engine: [%eval] on every move, ?!/?/?? by Lichess's winning-chance rules, the better line as a variation, ACPL, ECO and Annotator headers | Done |
| Batch annotation, review and the eval graph run games side by side (one engine per two cores, at most four), analyse from the last move back, and prefer an installed Stockfish over the built-in one | Done |

### 6.6 Lichess
| Feature | Status |
|---|---|
| Opening explorer (see 6.4) | Done |
| Import a username's newest games into a database, fetching only new games on later imports | Done |
| Pull new games automatically every 15 minutes once an account is connected | Done |
| Import broadcasts and studies | Planned |

### 6.7 Learn and review
| Feature | Status |
|---|---|
| Opening theory from the Wikibooks Chess Opening Theory pages, for the position on the board | Done |
| Endgame tablebase (up to 7 pieces), with practice against perfect play | Done |
| Opening and endgame lessons (35 openings in four families, 12 endgames), free books and courses | Done |
| Review the last N games from Lichess or a database: accuracy, mistakes by phase and opening, written feedback | Done |
| Support tab (Buy Me a Coffee or Ko-fi, and UPI) | Done |

### 6.8 Next features (from Lichess, Scid vs. Mac and ChessBase)

Each item notes where the idea comes from. Built roughly in this order.

| # | Feature | What it does | Seen in | Status |
|---|---|---|---|---|
| 1 | Puzzles | Solve puzzles from the free Lichess puzzle set (CC0), filtered by theme and rating, and puzzles made from your own reviewed mistakes ("learn from your mistakes") | Lichess | Done |
| 2 | Opponent prep | Pull any player's Lichess games, show their opening tree as White and Black, their results by opening and where they go wrong | ChessBase, Lichess | Done |
| 3 | Repertoire trainer | Save your own opening lines, drill them with spaced repetition, and flag new games that leave the repertoire | ChessBase | Done |
| 4 | Play the engine | Play against an engine at a chosen strength, with a clock, and review the game afterwards | Lichess, Scid vs. Mac, ChessBase | Done |
| 5 | Search | Find games by player, rating, date, result, event or ECO, and by exact position or material | Scid vs. Mac, ChessBase | Done |
| 6 | Board editor | Set up any position by dragging pieces, with side to move and castling rights | Lichess, Scid vs. Mac, ChessBase | Done |
| 7 | Eval graph and saved arrows | An evaluation chart under each game; arrows and coloured squares saved in the PGN as [%cal] and [%csl], the format Lichess and ChessBase read | Lichess, ChessBase | Done |
| 8 | Player stats | Rating over time, results by opening and by colour, and form over recent games | Lichess Insights, Scid vs. Mac player info, ChessBase dossier | Done |
| 9 | Database cleanup | Find and remove duplicate games, fix player name spellings, delete games, export to PGN and PDF | Scid vs. Mac, ChessBase | Done |
| 10 | Guess the move | Play through master games, guess each move, and score against the master's choice and the engine | ChessBase | Done |

### 6.9 Still missing compared with Scid vs. Mac

Checked against Scid vs. Mac's own windows and menus in December 2026. Roughly in order of usefulness.

| # | Feature | What it does | Status |
|---|---|---|---|
| 1 | Undo and redo in the game editor | Take back any edit to a game (a deleted line, a comment, a promoted variation) with ⌘Z and ⌘⇧Z | Done: up to 200 steps per game, engine scores undo as one step, text boxes keep their own undo |
| 2 | Board and piece themes | Pick the board colours and piece set, as Scid vs. Mac and Lichess offer | Done: 8 boards, 7 piece sets |
| 3 | Tournament crosstable | A crosstable for the event of the open game, with scores and performance ratings | Done: all-play-all and Swiss, SB and FIDE performance |
| 4 | Game flags | Scid's flags (White opening, Black opening, endgame, tactics, brilliancy, custom) set in the list and used in search | Done: list column, right-click menu, chips in the game header, flag:/noflag: search and named custom flags |
| 5 | Two engines at once | Run a second engine beside the first and compare their lines | Done: a second engine under the first, with its own engine choice, a same or different best move badge and a green arrow on the board |
| 6 | Novelty finder | Find the first move of the open game that no game in a reference database played | Done: one pass over the base finds the first position no game reaches, by any move order, optionally only older games; about a quarter of a second on 50,000 games |
| 7 | ECO browser | Browse the opening classification tree, with how each line scores in the database | Done: Database > Browse Openings by ECO Code (⌘⌥O), with counts, results, White's score, the named lines of each code and a button to code unclassified games |
| 8 | Bookmarks | Bookmark games and positions to come back to | Done: ⌘D or ☆ bookmarks the position, ⌘⌥B lists them; opens the database if it's closed, keeps games without a database as PGN |
| 9 | Merge games | Merge another game into the open one as variations | Done: Game > Merge Game (⌘⌥M) from another tab, a database or PGN, joined at the last shared position (transpositions too), with a move limit |
| 10 | Tree mask | Mark moves in the opening tree with your own notes and colours, kept in a mask file | Done: marks (yours, colour, symbol, note) on tree moves and notes on positions, filled from a game, "Mask only" filter, kept as JSON files you can open and save |
| 11 | Engine tournament | Play engines against each other, with a crosstable | Done: round robin with Elo limits, live board, standings with Sonneborn-Berger, adjudication, games saved to a database |
| 12 | Chess960 | Open, play and analyse Chess960 games | Done: numbered and random starts, 960 castling on the board, engines in Chess960 mode, play and tournaments; games with 960 castling save as PGN since the Scid core can't store them |
| 13 | Opening and player reports | A printable report on an opening or a player, from a database | Done: Game > Opening Report (⌘⌥P) reports on the position in front from any database, with moves, results by year, players and key games; reports save as PDF or web pages, and Player Stats saves the same way |
| 14 | Export to HTML and LaTeX | Games with diagrams for a web page or a printed book | Done: File > Export Game and Export Database write web pages and LaTeX (and a PDF for one game), with a diagram at each move marked ⊞ or at the final position; LaTeX uses the chessboard package |
| 15 | Move sounds | Sounds for moves, captures and checks | Done: sounds for moves, captures, castling, check and mate, made with Web Audio; on by default, switched with View > Move Sounds (⌘⌥S), volume in Board, Pieces and Sound |
| 16 | Correspondence chess | Play correspondence games by ICCF's Xfcc or email | Done: Engine > Correspondence Chess (⌘⌥C). Xfcc servers (GetMyGames, MakeAMove) with passwords sealed by the OS keychain; games grouped by whose move it is with time left; draw offers, accepting, resigning and notes; email games send the move and PGN through the mail program and read the pasted reply |

### 6.10 Added in December 2026

| Feature | What it does | Status |
|---|---|---|
| Daily training | A short session each day, like Lotus Chess: new opening lines and endgames are shown once, then played from memory, with spaced repetition, a streak and a calendar | Done |
| Bring over Scid vs. Mac | Engines, databases, opening books and player names from `~/.scidvspc`, on first run or from Settings | Done |
| Flip any board | A ⇅ button on every board and ⌘F everywhere, including the trainers, without changing which side you play | Done |
| Commands in the search bar | The search bar finds commands as well as games; > lists only commands | Done |
| Scid vs. PC 5.0 | The Scid core updated to 5.0's C++: 5.0 databases open and save, with 5.0's faster reading and compacting and its fixes | Done |
| Docs | A user guide, where data is kept, the architecture, the C++ and Node link, testing and releasing ([docs/README.md](README.md)) | Done |

## Screenshots

The app as it stands, taken from the running build.

![Databases and game list](screenshots/databases.png)
![Game editor with opening books](screenshots/game-and-books.png)
![Opening tree](screenshots/opening-tree.png)
![Engines](screenshots/engines.png)
![Command palette](screenshots/command-palette.png)
![Light theme](screenshots/light-theme.png)
![Engine annotation](screenshots/annotate.png)

## 7. Architecture

- **Electron main process**: windows, menus, settings, file dialogs, UCI engines, Polyglot book lookups, Lichess requests.
- **Scid core**: Scid vs. PC 5.0's C++ (index, namebase, game file, PGN parser, tree search) compiled into a Node native module. Heavy calls run on background threads so the window never blocks. No Tcl or Tk.
- **Renderer**: React 19 and TypeScript, chessground for the board, chessops for rules and PGN, a virtualized list for games.
- **Packaging**: electron-builder (dmg and zip for macOS, AppImage for Linux, NSIS for Windows).
- **License**: GPL-3.0-or-later, matching Scid and chessground.

The details are in [ARCHITECTURE.md](ARCHITECTURE.md) and [NATIVE.md](NATIVE.md).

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
3. **M3, Lichess and learning**: game import and auto-pull, Learn tab, game review. Done.
4. **M4, training**: puzzles, opponent prep, repertoire trainer, play the engine, guess the move (6.8 items 1 to 4 and 10), daily training (6.10). Done.
5. **M5, database tools**: search, board editor, eval graph and arrows, player stats, cleanup and export (6.8 items 5 to 9). Done.
6. **M6, release**: Homebrew install (done), signed and notarized macOS build (the workflow is ready, waiting for an Apple Developer ID), auto-update (planned).

## 10. Open questions

- Should new databases use Scid's .si4 format, or the newer .si5 format from Scid 5?
- Should the Lichess token live in the macOS Keychain only, or also sync between machines?
- Which Scid features beyond section 6 matter most to keep?
