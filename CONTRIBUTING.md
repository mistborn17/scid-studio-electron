# Contributing to Scid Studio

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug or asking for a feature

Open an issue on GitHub. For a bug, say what you did, what you expected and what happened, and include your macOS (or Linux or Windows) version and the app version from the About box. A small PGN or a screenshot helps a lot.

Check [docs/PRD.md](docs/PRD.md) first: it lists what is done, what is in progress and what is planned.

## Getting set up

You need Node 20 or newer and a C++ compiler. On a Mac, run `xcode-select --install`. On Linux, install `g++` and the zlib headers (`zlib1g-dev` on Debian and Ubuntu).

```sh
git clone https://github.com/mistborn17/scid-studio-electron.git
cd scid-studio-electron
npm install          # builds the Scid core and copies Stockfish
npm run dev          # runs the app with live reload
```

## Where things are

| Folder | What's in it |
|---|---|
| `src/main` | Electron main process: windows, menus, settings, engines, books, Lichess, puzzles |
| `src/preload` | The `window.studio` bridge between the window and the main process |
| `src/renderer/src` | The React app: `App.tsx`, `actions.ts`, `store.ts`, `components/`, `views/`, `lib/` |
| `native` | Scid's C++ core and the Node-API wrapper `scidcore.cpp` |
| `scripts` | Native build, Stockfish copy, Homebrew cask update |
| `test` | Vitest tests for the main process and the renderer |
| `docs` | The user guide, architecture, testing, releasing and other docs ([docs/README.md](docs/README.md)), the PRD and screenshots |
| `Casks` | The Homebrew cask |

The window never talks to Node directly. To add something that needs the main process:

1. Add the function in `src/main` and register it with `h('area:name', …)` in `src/main/index.ts`.
2. Expose it in `src/preload/index.ts`.
3. Add its type to `StudioApi` in `src/renderer/src/api.ts`.
4. Add a fake for it in `test/renderer/fake-studio.ts`.

UI state lives in `store.ts`; anything that changes it goes in `actions.ts` or one of the other actions files, so components stay small. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) walks through the layers and one feature from end to end, and [docs/NATIVE.md](docs/NATIVE.md) covers adding a call to the Scid core.

## Before you open a pull request

```sh
npm run typecheck
npm test
npm run coverage     # keep coverage of our own code at about 95%
```

- Add tests for new code. [docs/TESTING.md](docs/TESTING.md) explains the fakes and how to check a change in the running app. Main-process code uses the Electron stand-in in `test/main/electron-mock.ts`; renderer code uses `test/renderer/fake-studio.ts` and Testing Library.
- Keep the app quick: no work on the window's thread that can take more than a frame. Heavy work goes in the Scid core or the main process.
- Write UI text in plain, everyday English.
- Don't change the vendored Scid C++ in `native/` unless you have to; if you do, say why in the pull request.
- Keep pull requests to one change each, and describe what a user would see before and after.

## Licence

Scid Studio is GPL-3.0-or-later. By sending a pull request you agree that your change is released under the same licence.
