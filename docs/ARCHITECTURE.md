# How Scid Studio is put together

Scid Studio is an Electron app in three layers: the window, the main process and Scid's C++ core. This page says what lives in each layer and how a feature is wired through them. [NATIVE.md](NATIVE.md) covers the link between the main process and the C++ in detail.

```
┌──────────────────────── Window (renderer) ────────────────────────┐
│ React components ── read ──▶ store.ts ◀── change ── *Actions.ts   │
│                                                    │              │
│                                    window.studio (preload bridge) │
└────────────────────────────────────────────────────┼──────────────┘
                                         IPC: invoke and events
┌──────────────────────── Main process (Node) ───────┼──────────────┐
│ menus, dialogs, settings, files, network           │              │
│ uci.ts ── child processes ──▶ Stockfish and other UCI engines     │
│ scidcore.ts ── function calls ──▶ scidcore.node (Scid's C++)       │
└───────────────────────────────────────────────────────────────────┘
```

## The rule that shapes everything

The window does no slow work. Anything that can take longer than a frame (reading a database, running an engine, a network request, writing a file) happens in the main process or the C++ core and comes back as a Promise or an event. The window only draws and reacts. That is why the app doesn't freeze the way the Tk version did.

The window also has no Node access. It runs with `contextIsolation` on and `nodeIntegration` off. It can only call the functions the preload script exposes as `window.studio`.

## Main process: `src/main`

| File | What it does |
|---|---|
| `index.ts` | Starts the app, makes the window, builds the menus and registers every IPC handler |
| `scidcore.ts` | Loads the Scid C++ module and gives it TypeScript types |
| `uci.ts` | Starts UCI engines as child processes, sends positions and parses their output. The built-in Stockfish is a WebAssembly build run as a Node child process |
| `settings.ts` | Reads and writes `settings.json` |
| `paths.ts` | Finds the bundled resources (Scid core, ECO file, books, Stockfish) in development and in the packaged app |
| `polyglot.ts`, `ecobook.ts` | Opening books and the ECO book |
| `lichess.ts`, `lichessSync.ts` | Lichess requests (explorer, tablebase, games) and the 15-minute pull of new games |
| `puzzles.ts`, `repertoire.ts`, `daily.ts`, `mask.ts` | Load and save each feature's data file |
| `scidvspc.ts` | Reads Scid vs. Mac's `~/.scidvspc` settings to bring them over |
| `xfcc.ts` | Correspondence chess servers |
| `gameExport.ts`, `pdf.ts` | Export to web pages, LaTeX and PDF |

The main process talks to the window in two ways:

- **Requests**: the window calls `ipcRenderer.invoke('area:name', …)` and a handler registered with `h('area:name', …)` in `index.ts` answers.
- **Events**: the main process calls `send(channel, …)`. Engine lines (`engine:update`), menu clicks (`command`) and log lines (`log`) arrive this way.

## The bridge: `src/preload/index.ts`

The preload script turns each IPC channel into a plain function and exposes them all as `window.studio`, grouped by area: `studio.scid`, `studio.engine`, `studio.lichess`, `studio.daily`, and so on. `src/renderer/src/api.ts` declares their TypeScript types (`StudioApi`) and exports `studio` for the rest of the window to use.

## The window: `src/renderer/src`

### State: `store.ts`

All UI state is in one plain object (`State`): the open tabs, the active tab, the side bar view, engine output, settings, and a slice for each tool (`puzzle`, `rep`, `daily`, `play`, `setup` and so on). It is a small store of its own, not Redux:

- `getState()` reads it.
- `setState(patch)` replaces the fields in the patch and tells every subscriber.
- `useStore(selector)` is the React hook. A component re-renders only when the part it selected changes.

Each editor tab is a `Tab` with a `kind` (`game`, `list`, `puzzle`, `daily`, `play`, …). A game tab holds its `GameModel`, the cursor (the move on the board) and `rev`, a number that goes up on every edit so that components know to redraw.

### Changes: the actions files

Components don't change state themselves. They call functions in the actions files, which do the work, call `studio.*` when they need the main process, and then call `setState`:

| File | Area |
|---|---|
| `actions.ts` | Databases, games, moves and navigation, saving, engines, tabs and the side bar |
| `dailyActions.ts`, `puzzleActions.ts`, `repActions.ts`, `playActions.ts`, `guessActions.ts` | The trainers |
| `annotateActions.ts`, `reportActions.ts`, `statsActions.ts`, `prepActions.ts` | Engine annotation, reports, stats and opponent prep |
| `cleanupActions.ts`, `mergeActions.ts`, `noveltyActions.ts`, `crosstableActions.ts`, `ecoActions.ts`, `flagActions.ts`, `bookmarkActions.ts`, `maskActions.ts` | Database and game tools |
| `tournamentActions.ts`, `corrActions.ts`, `setupActions.ts` | Engine tournaments, correspondence chess, the board editor |
| `history.ts` | Undo and redo for game tabs |

### Logic with no UI: `lib/`

`lib/` holds pure functions with no React and no `studio` calls, so they are easy to test: the game tree (`game.ts`, built on [chessops](https://github.com/niklasf/chessops)), PGN annotations, search queries, the spaced-repetition schedules (`repertoire.ts`, `daily.ts`), review and annotation maths, crosstables, Chess960, reports and formatting.

`GameModel` in `lib/game.ts` is the game as a tree of `MoveNode`s, each with its move, FEN, comments and NAGs. It reads and writes PGN. The Scid core never sees it: games go to and from the core as PGN text.

### What you see: `components/` and `views/`

- `App.tsx` lays out the workbench (activity bar, side bar, tabs, panel, status bar) and picks the editor for the active tab by its `kind`. It also handles the keys that the menus don't own.
- `components/` has one editor per tab kind (`GameEditor`, `GameListEditor`, `DailyEditor`, `PlayEditor`, …) and shared pieces such as `Board` (chessground), `Notation`, `EvalBar`, `Panel` and `CommandPalette`.
- `views/` has the side bar views: Databases, Opening Tree, Lichess, Learn, Opening Books and Engines.
- `styles.css` holds all the styling, with CSS variables for the light and dark themes.

### Commands: `commands.ts`

Every action a person can trigger is a command with an id, a label and a shortcut. The command palette and the search bar list them. Menu items in the main process send the command's id to the window (the `command` event), and `runCommand(id)` runs it. So a menu item, a shortcut and a palette entry always do the same thing.

## Engines

Engines are separate programs, not part of the main process. `uci.ts` starts each one as a child process and talks to it in UCI over stdin and stdout. While an engine thinks, its lines stream to the window as `engine:update` events. `analysisFen()` in `store.ts` decides which board the engine follows: the puzzle, guess-the-move or repertoire board when that tab is in front, and otherwise the game in focus. Play the Engine, annotation, review and engine tournaments start their own engines in the same way.

## Following one feature through: Daily training

1. **Data**: `lib/daily.ts` defines the drills, the cards and the review schedule, as pure functions.
2. **Storage**: `src/main/daily.ts` reads and writes `daily.json`. `index.ts` registers `daily:load` and `daily:save`, the preload exposes them as `studio.daily.load` and `studio.daily.save`, and `api.ts` types them.
3. **State**: `store.ts` has a `daily` slice and a `DailyTab` kind.
4. **Changes**: `dailyActions.ts` opens the tab, plans the session, checks each move and saves progress.
5. **Screen**: `components/DailyEditor.tsx` draws the board and the side pane from the `daily` slice.
6. **Ways in**: a command in `commands.ts` (⌘⌥D), a menu item in `index.ts`, and a link on the welcome tab.
7. **Tests**: `test/renderer/daily.test.tsx` covers the schedule and a whole session.

A new feature usually touches the same places in the same order.

## Packaging

`electron-vite` builds the three parts into `out/`, and `electron-builder` packages them with `resources/` (the Scid core, the ECO file, books, sample databases and Stockfish). How releases are made is in [RELEASING.md](RELEASING.md).
