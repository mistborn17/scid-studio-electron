# How the C++ core and the Node code work together

Scid Studio keeps Scid vs. PC's database engine in C++ and runs it inside the Electron main process as a Node-API module. Nothing is rewritten in JavaScript: opening `.si4` databases, searching, the opening tree, importing PGN and ECO lookups all run in Scid's own C++.

This page follows one call from a click in the window down to the C++ and back.

## The picture

```
 Renderer (React, sandboxed)          Main process (Node)                    C++ (scidcore.node)
 ───────────────────────────          ───────────────────                    ───────────────────
 studio.scid.list(slot, …)    ─IPC─▶  ipcMain.handle('scid:list')   ─call─▶  List()  → queues a Worker
   (src/renderer/src/api.ts)          → ScidCore.list()                        returns a Promise at once
                                        (src/main/scidcore.ts)                         │
                                                                               libuv worker thread:
                                                                               lock scidMutex, run Scid
                                                                                       │
 the Promise resolves         ◀─IPC─  the Promise resolves          ◀──────  OnOK(): build the JS
 with { filterCount, text }                                                  object on the main thread
```

There are three hops and three languages of "process":

1. **Renderer to main**: Electron IPC (`ipcRenderer.invoke` and `ipcMain.handle`). The renderer has no Node access, so this is the only way in.
2. **Main to C++**: a plain function call into the loaded `.node` module. It returns a Promise straight away.
3. **C++ to a worker thread**: each call becomes a `Napi::AsyncWorker`, which runs on libuv's thread pool, so neither the main process nor the window waits for Scid.

## 1. The C++ side: `native/scidcore.cpp`

`native/scid/` is Scid vs. PC 4.27's own C++ (index, name base, game file, filters, positions, PGN parser, opening book), left as it is. `native/scidcore.cpp` is the only file written for this app. It replaces Scid's `tkscid.cpp`, the Tcl glue, with Node-API glue for the operations the app needs.

**State.** The C++ keeps the open databases in a map from a slot number to a `Base` (index, name base, game file, filter, sort order and a cache of tree results). JavaScript only ever holds the slot number. The ECO book is a single global `PBook`.

**One function per operation.** `Init` registers the functions JavaScript can call:

| Area | Functions |
|---|---|
| Databases | `open`, `create`, `close`, `bases`, `compact`, `classify` |
| Games | `list`, `filterText`, `game`, `save`, `importFile`, `importText`, `exportPgn`, `setDeleted` |
| Flags | `setFlag`, `gameFlags`, `customFlags`, `setCustomFlag` |
| Analysis | `tree`, `novelty`, `ecoStats`, `ecoLookup`, `loadEco` |
| Maintenance | `cleanupInfo`, `duplicates`, `players`, `renamePlayer` |
| Other | `version` (the only one that answers straight away) |

**How a call runs.** Every function follows the same pattern, here `list`:

```cpp
Napi::Value List(const Napi::CallbackInfo & a) {
    int slot = (int)num(a, 0);                 // 1. read the JS arguments now, on the main thread
    std::string filter = str(a, 1);
    ...
    return run(a.Env(), [=]() -> Job {         // 2. this lambda runs later on a worker thread
        Base * b = getBase(slot);
        uint fc = applyFilter(b, filter);
        std::string text = listGames(b, start, count, sort);
        return [fc, text](Napi::Env env) -> Napi::Value {   // 3. this one runs back on the main thread
            auto o = Napi::Object::New(env);
            o.Set("filterCount", fc);
            o.Set("text", text);
            return o;
        };
    });
}
```

The split matters because JavaScript values may only be touched on the main thread:

- The arguments are copied into plain C++ values (`std::string`, `int`) before the work is queued.
- The worker lambda uses only C++ data and Scid's classes.
- It returns a second lambda (a `Job`) that turns the result into JavaScript objects once the work is done, back on the main thread.

**The worker.** `run()` wraps that in a `Worker`, a subclass of `Napi::AsyncWorker`:

- `Execute()` runs on a libuv thread. It takes `scidMutex`, calls the work and catches any C++ exception.
- `OnOK()` runs on the main thread and resolves the Promise with the `Job`'s result.
- `OnError()` rejects the Promise with the exception's message.

**One call at a time.** Scid's classes are not thread-safe, so a single mutex lets only one call into Scid run at once. Calls still never block the window; they queue up behind each other on the worker threads.

**Errors.** C++ code reports a problem by throwing `std::runtime_error` with a sentence meant for a person, such as "This database is not open." or "A database with this name already exists." That sentence becomes the rejected Promise's message, and the renderer shows it as is.

**Text.** Old databases may store names in Latin-1. `utf8()` turns them into UTF-8 before they reach JavaScript.

## 2. Building and loading the module

`npm run native` runs `scripts/build-native.sh`, which compiles `scidcore.cpp` (C++17) and Scid's sources (C++11) with the system compiler and links them, with zlib, into:

```
resources/native/<platform>-<arch>/scidcore.node
```

It runs after `npm install` too. Node-API is ABI-stable, so one build works with every Electron version and there is no `electron-rebuild` step. On macOS the release workflow also builds an Intel copy on Apple silicon with `ARCH=x86_64 ARCH_DIR=x64 npm run native`. electron-builder copies `resources/` into the app, so a packaged app carries the module for its own platform.

`src/main/scidcore.ts` loads it. `ScidCore.start()`:

1. finds the file (`nativePath()`, or the `SCID_NATIVE` environment variable for tests),
2. loads it with `process.dlopen`,
3. reads the ECO book (`resources/scid.eco`),
4. creates the in-memory Clipbase.

If the file is missing, `start()` records a readable error ("The Scid core is missing … Run npm run native") that the app shows instead of crashing.

`ScidCore` is a thin typed layer. The `Native` interface in that file describes every C++ function with TypeScript types, and the class adds a few things the C++ doesn't do:

- A `.pgn` file opens as an in-memory database: it calls `create(path, true)` and then `importFile`.
- It marks the Clipbase and keeps it from being closed.
- `ecoLookup` splits the C++'s `"B90\tSicilian: Najdorf"` strings into `{ eco, name }`.

## 3. Main process to window: IPC

`src/main/index.ts` creates one `ScidCore` and registers an IPC handler for each operation:

```ts
const h = (ch: string, fn: (...a: any[]) => unknown) => ipcMain.handle(ch, (_e, ...a) => fn(...a))
h('scid:list', (slot, filter, start, count, sort) => scid.list(slot, filter, start, count, sort))
```

Each handler returns the C++ Promise, and Electron sends its result to the window when it resolves.

`src/preload/index.ts` turns those channels back into functions and exposes them as `window.studio`, with `contextBridge`:

```ts
const inv = (ch: string) => (...args: unknown[]) => ipcRenderer.invoke(ch, ...args)
scid: { list: inv('scid:list'), game: inv('scid:game'), ... }
```

`src/renderer/src/api.ts` gives `window.studio` its TypeScript type and exports it as `studio`. React code then writes `await studio.scid.list(slot, filter, 1, 200)`.

## 4. What crosses the boundary

The values are plain data. Electron's IPC copies them with the structured clone algorithm, so no C++ object or pointer ever leaves the main process.

- **Databases** are slot numbers. `open` and `create` answer `{ slot, name, file, numGames, filterCount, readOnly, memoryOnly }`.
- **Games** go both ways as PGN text. `game(slot, n)` returns `{ number, pgn }`, and `save(slot, n, pgn)` parses the PGN with Scid's own parser. The window keeps its game tree in chessops and never sees Scid's `Game` class.
- **Game lists** come back as one string, one game per line, with tab-separated fields: number, White, Black, result, date, event, moves, White Elo, Black Elo, ECO, site, round, Scid's own flags field, then the flag letters. `parseRows` in `GameListEditor.tsx` splits them. One string is much cheaper to build and copy than thousands of small objects, and the list only asks for 200 rows at a time.
- **Positions** go in as FEN plus a list of UCI moves (`tree`, `novelty`). Castling arrives in chessops' king-onto-rook form (`e1h1`), and the C++'s `readUci` accepts both that and `e1g1`.
- **Errors** reach the window as a rejected Promise. Electron puts "Error invoking remote method 'scid:…': Error:" in front of the message, and `errText()` in `actions.ts` strips it off, so the person sees only Scid's sentence.

## 5. A contrast: chess engines

Engines such as Stockfish don't use this path. `src/main/uci.ts` starts each engine as a separate child process and talks to it over stdin and stdout with the UCI protocol. Results stream back to the window as IPC events while the engine thinks. A crashed or hung engine can be killed without touching anything else. The Scid core can't be killed that way, because it runs inside the main process, so it is kept to short, bounded calls.

## Adding a new call

1. Write the work in `native/scidcore.cpp` as a `run(...)` lambda, following an existing function, and register it in `Init`.
2. Run `npm run native`.
3. Add it to the `Native` interface and the `ScidCore` class in `src/main/scidcore.ts`.
4. Add an `h('scid:…')` handler in `src/main/index.ts` and an `inv('scid:…')` entry in `src/preload/index.ts`.
5. Add the type in `src/renderer/src/api.ts` and a fake in `test/renderer/fake-studio.ts`, so the renderer tests can run without the module.
