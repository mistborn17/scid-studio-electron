# Where Scid Studio keeps your data

Scid Studio keeps your games in the database files you open, and everything else in one app folder.

## Your games

Your games live in your own Scid databases (`.si4`, with its `.sn4` and `.sg4` files beside it) and PGN files, wherever you keep them. Scid Studio reads and writes them in place, in the same format as Scid vs. Mac, so both apps can open the same files. That holds for Scid vs. PC 4.x and 5.0, which use the same format.

- A **PGN file** opens as a database in memory. Changes to it stay in memory until you export the games, or save a game to a `.si4` database.
- The **Clipbase** is a database in memory only. It empties when you quit.
- **Lichess games** you pull go into a database you choose. The suggested one is `Documents/Scid Studio/Lichess <username>.si4`.
- **Annotated games** from Annotate Games are saved into the database picked under "Save into".
- **Games against the engine** stay in the Play tab until you choose Open as a game and save it.

## The app folder

Settings, training progress and other data go in the app folder:

| System | Folder |
|---|---|
| macOS | `~/Library/Application Support/Scid Studio` |
| Linux | `~/.config/Scid Studio` |
| Windows | `%APPDATA%\Scid Studio` |

What's in it:

| File | What it holds |
|---|---|
| `settings.json` | Your engines, opening books, the databases you had open and recently opened, theme, board and pieces, panel sizes, list sort orders, bookmarks, Lichess settings, puzzle rating and streak, sound, correspondence servers and the names you play under |
| `daily.json` | Daily training: your courses, daily limits, each line's next review date and how well you know it, and your days and streak |
| `repertoire.json` | Your repertoire lines and how well you know each move |
| `puzzles/lichess.tsv` | The Lichess puzzles you downloaded |
| `puzzles/mine.json` | Puzzles made from mistakes in your reviewed games |
| `tree-mask.json` | The tree mask, unless you saved one somewhere else |

Electron keeps its own cache files in the same folder. They are safe to delete.

## Passwords and tokens

Your Lichess token and correspondence server passwords are kept in `settings.json`, encrypted with your system's keychain (the macOS Keychain, or the Linux or Windows equivalent) through Electron's safeStorage. On a system with no keychain they are kept unencrypted, so keep that folder private.

## What Scid Studio reads but never changes

- **Scid vs. Mac's settings** in `~/.scidvspc`: engines, recent databases, opening books and your player names. They are copied once into `settings.json` on first run, or when you choose Settings: Import Scid vs. Mac Settings. Scid vs. Mac's own files are never changed.
- **The bundled files** inside the app: Scid's sample databases, its ECO file, its opening books and Stockfish.

## Backing up and moving to another computer

1. Quit Scid Studio.
2. Copy your database files and the app folder above.
3. On the new computer, put the app folder in the same place for that system.

Paths to databases, books and engines are stored as full paths. If they differ on the new computer, open the databases again from their new place, and add the engines and books again from the Engines and Opening Books views.

## Starting over

Quit Scid Studio and delete the app folder. Your database files are not touched. The next start is like a first run, and it brings over Scid vs. Mac's settings again if it finds them.
