# Scid Studio user guide

This guide covers the window, how to find things, and every view and shortcut. Shortcuts are written for a Mac. On Linux and Windows, use Ctrl in place of ⌘, and Alt in place of ⌥.

## The window

Scid Studio works like VS Code: one window with five parts.

- **Activity bar** (far left): switches the side bar between Databases, Opening Tree, Lichess, Learn, Opening Books and Engines. The buttons at the bottom open Support, the Command Palette and the light or dark theme.
- **Side bar**: the view you picked in the activity bar. ⌘B shows or hides it.
- **Editor area** (middle): tabs for games, game lists and tools such as Puzzles or Daily training. A single click on a game opens it in a preview tab, shown in italics, which the next game replaces. Double-click a game, or change it, to keep its tab open.
- **Panel** (bottom): Analysis, with the engine's lines, and Output, with messages from the app. ⌘J shows or hides it.
- **Status bar** (bottom line): the Scid core version, whether the game is saved, the engine that's running and whose move it is.

Drag the edge between any two parts to resize it. The sizes are kept for next time.

## Finding anything

- **Search bar** at the top (⌘P): type a player, event or site to find games in the open databases. It finds commands as well: type "flip" and Board: Flip comes first. Start with > to list commands only.
- **Command Palette** (⌘⇧P): every command in the app, with its shortcut.
- **Menus**: every command is in the menu bar too.

## Databases

Open the Databases view (⌘⇧D).

- **Open** a Scid database (.si4) with ⌘O, or a PGN file with ⌘⇧O. A PGN file opens as a database in memory, so changes to it are saved by exporting.
- **New** makes an empty .si4 database. **Import PGN** adds a PGN file's games to the open database.
- The **Clipbase** is always open. It is a scratch database in memory that empties when you quit.
- The databases that were open when you quit open again next time.
- **Scid vs. Mac**: Settings: Import Scid vs. Mac Settings brings over the engines, databases and opening books from `~/.scidvspc`. On first run it does this by itself.

### The game list

- Type in the filter box to filter by player, event, site or date.
- Click a column header to sort. The sort is kept for each database.
- Press Delete on a selected game to mark it deleted, and again to bring it back. It stays in the list, greyed out, until Database: Clean Up removes it for good.
- Right-click a game to set its flags.
- **Search** (⌘⇧F) finds games by players, ratings, dates, result, ECO and flags, or by the position on the board.
- **Clean up** finds repeated games, fixes spellings of player names and fills in missing opening codes.
- **Export** writes the games, or only the filtered ones, as PGN, PDF, a web page or LaTeX.
- **Browse Openings by ECO Code** (⌘⌥O) shows how each opening scores in the database.

## The game editor

| Key | What it does |
|---|---|
| ← → | Back and forward one move |
| Home, End | Start and end of the game |
| ↑ ↓ | Switch between the moves played from the same position (the main line and its variations) |
| Space | Start or stop the engine |
| F or ⌘F | Flip the board |
| Delete | Delete the moves from here |
| ⌘Z, ⌘⇧Z | Undo and redo |
| ⌘S, ⌘⇧S | Save, and save as a new game |
| ⌘D | Bookmark this position |
| ⌘⇧C, ⌘⇧V | Copy the FEN, paste a FEN or PGN |

- Play a move on the board to add it. A move that differs from the game's next move starts a variation.
- Right-click a move in the move list to mark it good or a mistake, promote its variation, delete from there or delete its comment.
- The toolbar under the move list sets !, ?, !!, ??, !? and ?! and has buttons for the other game tools.
- Right-click and drag on the board to draw arrows and circles. They are saved in the PGN in the format Lichess and ChessBase read.
- The graph under the moves shows the evaluation through the game once it has been analysed. Click it to jump to a move.
- Game details, under the comment box, edits the players, event, date and the other headers.

Other game tools:

- **Annotate This Game** (⌘⇧H): the engine checks every move, marks mistakes and adds the better line.
- **Find Novelty** (⌘⌥N): finds the first move that no game in a database reaches.
- **Merge Game** (⌘⌥M): adds another game's moves as variations.
- **Tournament Crosstable** (⌘⇧X): the crosstable for the game's event.
- **Opening Report** (⌘⌥P): a printable report on the position from any database.
- **New Chess960 Game** (⌘⌥R).
- **Set Up a Position** (⌘⇧N): place pieces by hand, with side to move and castling rights.

## Opening study

- **Opening Tree** (⌘⇧T): the moves played from this position in the open database, with results, ratings and years. A tree mask adds your own marks and notes to moves.
- **Lichess** (⌘⇧L): the Lichess opening explorer, from Masters games or Lichess games.
- **Opening Books** (⌘⇧B): moves from Polyglot .bin books. Scid's books are added on first run, and Books: Add Opening Book adds more.
- **Learn** (⌘⇧K): opening theory from Wikibooks for the position on the board, endgame tablebase answers, and lessons on openings and endgames.

## Engines

- The **Engines** view (⌘⇧E) lists your engines. A built-in Stockfish works with nothing installed. Engines from Homebrew and Scid vs. Mac are found by themselves, and Engine: Add Engine adds any UCI engine.
- ⌘E or Space starts and stops analysis of the board on screen, in any tab. The lines show in the panel and the best move as an arrow.
- ⌘⌥E starts a second engine beside the first.
- **Tournament Between Engines** (⌘⌥T) plays engines against each other.

## Training

- **Daily training** (⌘⌥D): a short session each day like Lotus Chess. New opening lines and endgames are shown once, then you play them from memory. Lines you know come back at longer and longer gaps. Pick your courses and how many new lines and reviews you want each day.
- **Puzzles** (⌘⇧J): puzzles from the Lichess puzzle set by theme and rating. Puzzles: Practise My Mistakes uses positions from your own reviewed games.
- **Repertoire** (⌘⇧Y): save your own opening lines from a game, then drill them. Repertoire: Add Moves Up to Here adds the line for the side at the bottom of the board.
- **Play the Engine** (⌘⇧G): play at a chosen level, with or without a clock.
- **Guess the Move** (⌘⇧M): play through a master game and guess each move.
- **Endgame practice**: Endgame: Practise This Position Against the Tablebase plays perfect defence against you.
- **Correspondence Chess** (⌘⌥C): play ICCF games over Xfcc, or games by email.

## Lichess and your own games

- Connect your Lichess account in the Lichess view with a personal access token, which is stored encrypted. Then **Lichess: Pull New Games Now** imports your newest games. Once connected, new games are pulled every 15 minutes.
- **Review My Recent Games** (⌘⇧R): reviews your last games from Lichess or a database, with accuracy, mistakes by phase and opening, and written feedback.
- **Player Stats** (⌘⇧A): rating over time, results by opening and colour, and recent form.
- **Opponent Prep** (⌘⇧U): pulls an opponent's Lichess games and shows what they play and where they go wrong.

## Preferences

- **Board, Pieces and Sound**: board colours, piece sets and sound volume.
- **Move sounds** (⌘⌥S) on or off.
- **Light or dark theme**: the button at the bottom of the activity bar.

## All shortcuts

| Shortcut | Command |
|---|---|
| ⌘P | Search games and commands |
| ⌘⇧P | Command Palette |
| ⌘N | New game |
| ⌘O, ⌘⇧O | Open a database, open a PGN file |
| ⌘S, ⌘⇧S | Save, save as new game |
| ⌘W | Close tab |
| ⌘Z, ⌘⇧Z | Undo, redo |
| ⌘F | Flip the board |
| ⌘D | Bookmark this position |
| ⌘E | Start or stop the engine |
| ⌘B, ⌘J | Side bar, panel |
| ⌘⇧B | Opening Books |
| ⌘⇧C, ⌘⇧V | Copy FEN, paste FEN or PGN |
| ⌘⇧D | Databases |
| ⌘⇧E | Engines |
| ⌘⇧F | Search games |
| ⌘⇧G | Play the Engine |
| ⌘⇧H | Annotate this game |
| ⌘⇧J | Puzzles |
| ⌘⇧K | Learn |
| ⌘⇧L | Lichess |
| ⌘⇧M | Guess the Move |
| ⌘⇧N | Set up a position |
| ⌘⇧R | Review my recent games |
| ⌘⇧T | Opening Tree |
| ⌘⇧A | Player Stats |
| ⌘⇧U | Opponent Prep |
| ⌘⇧X | Tournament crosstable |
| ⌘⇧Y | Repertoire |
| ⌘⌥B | Bookmarks |
| ⌘⌥C | Correspondence chess |
| ⌘⌥D | Daily training |
| ⌘⌥E | Second engine |
| ⌘⌥M | Merge another game into this one |
| ⌘⌥N | Find novelty |
| ⌘⌥O | Browse openings by ECO code |
| ⌘⌥P | Opening report |
| ⌘⌥R | New Chess960 game |
| ⌘⌥S | Move sounds on or off |
| ⌘⌥T | Tournament between engines |

Where your games, settings and training progress are kept is in [DATA.md](DATA.md).
