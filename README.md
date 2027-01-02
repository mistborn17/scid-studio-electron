# Scid Studio

[![Downloads](https://img.shields.io/github/downloads/mistborn17/scid-studio-electron/total?label=downloads)](https://github.com/mistborn17/scid-studio-electron/blob/stats/README.md)

A fast desktop chess database app that looks and works like VS Code. It runs Scid's own C++ database engine directly, so it opens your existing Scid databases (.si4) and PGN files, with no Tcl or Tk anywhere.

![Scid Studio](docs/screenshots/databases.png)

| | |
|---|---|
| ![Game editor with opening books](docs/screenshots/game-and-books.png) | ![Opening tree](docs/screenshots/opening-tree.png) |
| ![Command palette](docs/screenshots/command-palette.png) | ![Light theme](docs/screenshots/light-theme.png) |
| ![Learn tab with endgame lessons](docs/screenshots/learn.png) | ![Game review](docs/screenshots/review.png) |
| ![Opponent prep](docs/screenshots/opponent-prep.png) | ![Repertoire trainer](docs/screenshots/repertoire.png) |
| ![Playing the engine](docs/screenshots/play.png) | ![Search](docs/screenshots/search.png) |
| ![Board editor](docs/screenshots/board-editor.png) | ![Eval graph and saved arrows](docs/screenshots/eval-graph.png) |
| ![Player stats](docs/screenshots/player-stats.png) | ![Database clean-up](docs/screenshots/database-cleanup.png) |
| ![Comments in the move list](docs/screenshots/inline-comments.png) | ![Guess the move](docs/screenshots/guess-the-move.png) |
| ![Engine annotation](docs/screenshots/annotate.png) | ![Board and pieces](docs/screenshots/appearance.png) |
| ![Tournament crosstable](docs/screenshots/crosstable.png) | ![Game flags](docs/screenshots/flags.png) |
| ![Two engines at once](docs/screenshots/two-engines.png) | ![Novelty finder](docs/screenshots/novelty.png) |
| ![ECO browser](docs/screenshots/eco-browser.png) | ![Bookmarks](docs/screenshots/bookmarks.png) |
| ![Merge games](docs/screenshots/merge-games.png) | ![Tree mask](docs/screenshots/tree-mask.png) |
| ![Engine tournament](docs/screenshots/engine-tournament.png) | ![Chess960](docs/screenshots/chess960.png) |
| ![Opening report](docs/screenshots/opening-report.png) | ![Game exported as a web page](docs/screenshots/export-html.png) |
| ![Correspondence chess](docs/screenshots/correspondence.png) | |

## What it does

- Opens Scid databases and PGN files, and scrolls a list of millions of games smoothly.
- Quick search by player, event, site or date, and sort the list by any column: date, players, ratings, result, opening, length, event, site or round. Click a column heading, or pick from the Sort menu. Each database remembers its sort, and sorting even 50,000 games takes a few milliseconds.
- Game editor with the Lichess board, variations, comments and annotation symbols. Click any comment in the move list to change it there, or right-click a move to add a comment before or after it, mark it ! or ?, promote a variation or delete from there. A Save bar shows above the moves whenever the game has unsaved changes (⌘S saves, ⌘⇧S saves as a new game). ⌘Z and ⌘⇧Z undo and redo any change to the game, up to 200 steps, including a whole engine annotation.
- Opening tree from your own databases, Polyglot opening books, and the Lichess opening explorer.
- UCI engines, with Stockfish built in.
- Command palette (⌘⇧P), go to game (⌘P), dark and light themes.
- **Lichess:** connect your account, pull your games into a database, and pull new ones automatically every 15 minutes.
- **Tournament crosstable** (⌘⇧X, or ▦ under the board): the table of the open game's event, from its database. All-play-all events get the full grid, Swiss events a column per round. Scores, Sonneborn-Berger and FIDE performance ratings are shown, and any result opens its game.
- **Game flags**: Scid's flags (White or Black opening, middlegame, endgame, novelty, tactics, brilliancy, blunder and six custom ones you can name) show in a column of the game list. Right-click a game or press F to set them, or click the chips under the players in the game. Search with `flag:WT` or `noflag:D`, or pick flags in the search form.
- **Two engines at once** (⌘⌥E, or ＋ Second engine in the analysis panel): a second engine analyses the same position under the first. Pick which engine it is, see whether the two agree on the best move, and see its choice as a green arrow on the board.
- **Novelty finder** (⌘⌥N, or ✦ under the board): finds the first move of the game that leads to a position no game in a database reaches, by any move order, and jumps to it. Pick the database, choose whether only older games count, and open the newest game that reached the position before it.
- **ECO browser** (⌘⌥O, Database menu): walks Scid's opening codes from A to E99 with how often each was played in a database, a bar of White wins, draws and Black wins, and White's score. Click down to a code to see its named lines, open one as a game, or show the games in the list. Games without a code get one with a click.
- **Bookmarks** (⌘D to add, ⌘⌥B to list, or ☆ above the moves): keeps a game and the position in it, through variations too, and opens it there again later, opening its database first if it's closed. Games that aren't in a database are kept with the bookmark. Rename and reorder them in the list.
- **Merge games** (⌘⌥M, Game menu): adds another game's moves to the one on the board as a variation, from the last position both games reach, even by another move order. Take the game from another tab, a database or pasted PGN, all of it or only the next few moves. Undo takes it back.
- **Tree mask** (Mask ▾ in the opening tree, or Database > Tree Mask): your own marks on the tree's moves, kept apart from any database. Right-click a move to mark it as yours (★), give it a colour, a symbol or a note, and add a note on the position. Fill it from a game with all its variations, show only your moves, and keep several masks as files.
- **Engine tournament** (Engine > Engine Tournament, ⌘⌥T): a round robin between your engines, or one engine at several Elo levels. Pick games per pair, time per move and where to save the games, then watch each game live with a standings table (points, wins, draws, losses, Sonneborn-Berger). Games end by the rules or are adjudicated the usual way: a side resigns after three of its own evals are 10 pawns down, and long level games are drawn.
- **Chess960** (Game > New Chess960 Game, ⌘⌥R): play, analyse and annotate Fischer Random games. Pick a start by number (0–959) or at random in the position editor, play the engine from a random start, or run an engine tournament where each pairing gets the same start with colours swapped. Castle by moving the king onto its rook; engines are switched to Chess960 mode by themselves. Scid databases can't store Chess960 castling yet, so those games save as PGN files (Game > Save Game as PGN File).
- **Opening and player reports** (Game > Opening Report, ⌘⌥P): everything a database says about the position in front: the opening's name, how often White wins, the average rating, how long wins take, the moves played, results over the years, who plays it on each side, and the strongest, quickest and latest games. Click a game to open it at this position. Save the report as a PDF or a web page, and save a player's stats the same way from Player Stats.
- **Export to web pages and LaTeX** (File > Export Game as Web Page, PDF or LaTeX, and File > Export Database as Web Page or LaTeX): games with their comments, variations and diagrams. Mark a move with the ⊞ button to put a board after it; a game with no marks ends with its final position. The LaTeX file builds with pdflatex and the chessboard package that TeX Live and MiKTeX include.
- **Move sounds**: a knock for each move, a heavier one for captures, two for castling, a bell for check and a chime for mate, in games, Play, puzzles, Guess the Move and engine tournaments. Stepping back stays quiet. Turn them on or off with View > Move Sounds (⌘⌥S), and set the volume in View > Board, Pieces and Sound. The sounds are made by the app itself, so there are no sound files.
- **Correspondence chess** (Engine > Correspondence Chess…, ⌘⌥C): play slow games on ICCF or any other server that speaks Xfcc, or by email with anyone. Get my games fetches every game from every server and lists the ones waiting for your move first, with the time you have left. Make your move on the board, add a note or a draw offer, and send it when you're sure; Analyse opens a copy with the engine, tree and books. For an email game, Send by email opens your mail program with the move and the whole game as PGN, and pasting their answer adds their move. Server passwords stay on your computer, sealed by the system keychain.
- **Board, pieces and sound** (View > Board, Pieces and Sound…): eight board colours and seven piece sets from Lichess, used on every board in the app, and the move sounds.
- **Learn** (⌘⇧K): opening theory from Wikibooks for the position on the board, the Lichess endgame tablebase with practice against perfect play, 35 opening lessons in four families (open games, other answers to 1.e4, queen's pawn openings and flank openings) and 12 endgame lessons, and free books and courses.
- **Game review** (⌘⇧R): review your last games from Lichess or a database with the engine, with accuracy, mistakes by phase and opening, and written feedback on what to work on.
- **Puzzles** (⌘⇧J): puzzles from Lichess online, the free Lichess puzzle set downloaded to your computer, and your own mistakes from game reviews, with hints, a puzzle rating and streaks.
- **Opponent prep** (⌘⇧U): pull any player's games from Lichess or a database and see their opening tree as White and Black, how they score in each opening, and their worst moves in analysed games.
- **Daily training** (⌘⌥D, or Daily training on the start page): a short plan each day, like Lotus Chess. It mixes the opening lines and endgames that are due with a couple of new ones. A new line is shown move by move with arrows and the lesson's explanations, then you play it once from memory; a slip sends it to the end of the day's queue. Endgames are either a line to play (Lucena, Philidor, the rule of the square and more) or a basic mate to give against the engine within a set number of moves. What you know comes back after 1 day, 3 days, then longer and longer. Pick the openings you're learning, as White or Black, from all 35 lessons, set how many new and repeated drills a day you want, and follow your streak and a 12-week calendar. Repertoire positions that are due get a link too.
- **Repertoire trainer** (⌘⇧Y): add your opening lines from any game with the ♜+ button, drill them with spaced repetition, and check your recent games for where you or your opponent left the repertoire.
- **Play the engine** (⌘⇧G): play Stockfish or any engine you added at eight levels, from about 800 to full strength, with or without a clock. Take moves back, resign, and open the finished game to analyse or save it.
- **Search** (⌘⇧F): find games by player, colour, event, site, rating, date, result, opening code and length, or every game that reaches a position (exact, same pawns or same material). The search box takes the same terms, such as `player:carlsen elo:2700 result:1-0 date:2020-`.
- **Board editor** (⌘⇧N): set up any position by dragging pieces on and off the board, pick the side to move, castling rights and en passant, or paste a FEN. Open it as a new game to analyse, or find the games that reach it.
- **Eval graph and saved arrows:** a chart under each game shows who was better move by move, and a click jumps to that move. Evaluate the game scores every move with Stockfish. Arrows and coloured squares you draw (right-drag, with Shift or Alt for other colours) are saved in the PGN as [%cal] and [%csl], so Lichess and ChessBase show them too.
- **Player stats** (⌘⇧A): for your Lichess account or anyone in a database, see the rating over time, results as White and Black, by opening, by opponent strength and by year, a performance rating, recent form and best wins, with a few plain sentences on what stands out.
- **Guess the move** (⌘⇧M): play through a random master game from a database, or the game you have open, as one side. Finding the master's move scores 3; with an engine, another move scores 2 if it is as good and 1 if it is a little worse. A green arrow shows the master's move and a red one yours, and you get a score and a move-by-move table at the end.
- **Database clean-up** (File > Clean Up Database, or the Clean up… button in a game list): find repeated games and delete the extra copies (the one with the most notes is kept), merge player names spelled more than one way, add missing ECO codes, mark games as deleted with the Delete key and remove them for good, and export a database as PGN or as a two-column PDF.
- **Annotate with the engine** (⌘⇧H for the open game, or Engine > Annotate Games…): Stockfish searches every move to a set depth and writes the notes the way Lichess and ChessBase do. Each move gets its score as an [%eval] tag, moves that lose winning chances get ?!, ? or ?? with the better move named ("Mistake. Nf3 was best."), and the engine's line is added as a variation ending in its score and depth. The header gets each side's average centipawn loss (WhiteACPL, BlackACPL), the ECO code and opening name, and the engine used. You can annotate only your own moves, leave opening book moves alone, start from a clean game (clock times are kept), or annotate your last N Lichess games or games from a database into a database. Batches run fast: games are analysed side by side (one engine per two cores, up to four), each game from its last move back to its first as Lichess does, and Stockfish installed on your computer is used in place of the built-in one when you have it.
- **Support** tab for donations.

All the features planned in [docs/PRD.md](docs/PRD.md) are built, apart from an engine options editor and importing broadcasts. The PRD also has the full plan.

## What's new since 0.3.0

These changes come with the next release.

- **Flip any board.** Every board has a ⇅ button at its bottom right corner, and ⌘F works everywhere. In puzzles, daily training, the repertoire trainer, Play and the other trainers, it shows the position from the other side without changing which side you play.
- **Commands in the search bar.** The search bar at the top (⌘P) finds commands as well as games: type "flip" and Board: Flip is the first result. Words like "rotate" find it too, and typing > lists only commands.
- **Scid vs. PC 5.0.** The Scid core is now 5.0's C++. 5.0 kept the same database format, so databases made or changed in Scid vs. PC 5.0 open and save in Scid Studio, and the other way round. It also brings 5.0's faster game reading and compacting, and its fixes for quotes and backslashes in PGN tags.
- **Scrolling in the side panes.** After a game against the engine, the move list no longer shrinks to nothing, and while you play it keeps the newest move in view. Going through a game's moves scrolls only the move list, so the column around it stays where you left it. The Output panel stops jumping to the bottom while you read older lines.

## What's new in 0.3.0

These changes come with version 0.3.0.

- **Daily training** for openings and endgames (⌘⌥D), described above.
- **Scid vs. Mac settings come over by themselves.** On the first start, Scid Studio reads `~/.scidvspc` and adds its UCI engines (with their arguments, folder and options), your recent databases, your opening books and your player names. File > Import Scid vs. Mac Settings does it again at any time and only adds what's new. Xboard engines and programs that no longer exist are left out, and the Output panel says why.
- **The resize cursor can't get stuck any more.** Dragging a divider used to leave the ↔ cursor on and the whole window unclickable when the mouse was let go outside the window. Letting go anywhere, switching windows or the next click now always ends the drag.
- **The move list keeps its room** next to a tall bottom panel, and scrolls instead of being squashed.
- **"Invalid move e8h8" is fixed.** The novelty finder and the opening tree now understand castling written as king takes rook, which the board uses.
- **One broken view can't freeze the app.** If a sidebar view, the bottom panel or a tab runs into an error, only that part shows the problem, with a Try again button, and an error in the background clears the busy indicator and shows a message.
- The board and piece previews open faster.

## Install on a Mac with Homebrew

```sh
brew tap mistborn17/scid-studio-electron https://github.com/mistborn17/scid-studio-electron
brew install --cask scid-studio
```

To update to the latest release:

```sh
brew update
brew upgrade --cask scid-studio
```

The latest version is on the [Releases](https://github.com/mistborn17/scid-studio-electron/releases) page, for Apple silicon and Intel Macs. You can also download the .dmg from there. The app is not signed with an Apple developer certificate yet, so the cask removes macOS's quarantine flag after installing. If you install from the .dmg instead and macOS refuses to open it, right-click the app and choose Open. The release build is ready to sign and notarise once an Apple Developer ID is added; see [docs/SIGNING.md](docs/SIGNING.md).

## Build and run on a Mac

You need Node 20 or newer and Xcode's command line tools (`xcode-select --install`).

```sh
npm install          # also builds the Scid core and copies Stockfish
npm run dev          # run the app with live reload
npm run dist:mac     # build a .dmg in dist/
```

`npm run native` rebuilds just the Scid core (`resources/native/<platform>-<arch>/scidcore.node`).

On Linux, install a C++ compiler and zlib headers first, then use the same commands with `npm run dist:linux`.

## Download stats

Every `brew install` and manual download counts as a download of a release file. The Download stats workflow saves the counts every day on the [stats branch](https://github.com/mistborn17/scid-studio-electron/blob/stats/README.md), with totals for the last 7 and 30 days. GitHub keeps visits and clones for only 14 days, so the workflow saves those too once a token with push access is added as the `TRAFFIC_TOKEN` secret. To see the numbers now, run `npm run downloads`.

## Docs

- [User guide](docs/USER_GUIDE.md): every view, training and all keyboard shortcuts.
- [Your data](docs/DATA.md): where your games, settings and training progress are kept.
- [Architecture](docs/ARCHITECTURE.md), [the C++ core and Node](docs/NATIVE.md), [testing](docs/TESTING.md) and [releasing](docs/RELEASING.md), for working on the code.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Tests

```sh
npm test             # unit tests
npm run coverage     # tests with a coverage report in coverage/
```

[docs/TESTING.md](docs/TESTING.md) explains the test setup and how to run the real app from a script.

## How it's built

- **Main process** (`src/main`): menus, dialogs, settings, UCI engines (live analysis and a second engine for game review), Polyglot books, Lichess, tablebase and Wikibooks requests, game pulling, and the Scid core.
- **Scid core** (`native/`): Scid vs. PC 5.0's C++ compiled into a Node-API module (`native/scidcore.cpp`). Every call runs on a background thread, so the window never waits.
- **How they talk**: the window asks the main process over IPC, and the main process calls the C++ module, which answers with a Promise from a worker thread. [docs/NATIVE.md](docs/NATIVE.md) follows one call from a click to the C++ and back.
- **Renderer** (`src/renderer`): React, [chessground](https://github.com/lichess-org/chessground) for the board and [chessops](https://github.com/niklasf/chessops) for rules and PGN.

## Credits and license

GPL-3.0-or-later. Scid's C++, bundled databases, ECO file and opening books come from [Scid vs. PC](https://scidvspc.sourceforge.net/) (GPL-2.0-or-later). The board and piece set come from Lichess (chessground, GPL-3.0; cburnett pieces, CC BY-SA 3.0). Stockfish is GPL-3.0. Opening theory text comes from Wikibooks (CC BY-SA 4.0) and is credited in the app.
