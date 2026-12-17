# Testing Scid Studio

There are three levels of checks: the type checker, the unit tests, and the app itself run from a script.

## Running the checks

```sh
npm run typecheck    # TypeScript, the whole project
npm test             # every unit test, about 15 seconds
npm run coverage     # the tests again, with a coverage report in coverage/
npx vitest run test/renderer/daily.test.tsx   # one file
npx vitest           # watch mode: reruns tests as you save
```

GitHub runs `npm run typecheck` and `npm run coverage` on every push to main and every pull request (`.github/workflows/ci.yml`). The coverage run fails if coverage of `src/` drops below 95% of lines, statements and functions, or 90% of branches. The release workflow runs `npm test` again before it builds.

## The two test projects

`vitest.config.mts` splits the tests in two.

### Main process: `test/main`

These run in Node.

- `electron-mock.ts` stands in for the parts of Electron the main process uses: `app` (with a fresh temporary `userData` folder), `BrowserWindow`, `ipcMain`, dialogs, `safeStorage` and `net`. Tests call IPC handlers directly and check what was sent to the window.
- `scidcore.test.ts` loads the real Scid C++ module from `resources/native/`, so `npm install` (or `npm run native`) has to have built it. It opens `test/fixtures/sample.pgn`, makes databases in a temporary folder, and checks lists, searches, saving, the tree and the other calls.
- `uci.test.ts` runs `test/fixtures/fake-engine.js`, a tiny script that speaks UCI, as a real child process, so starting, parsing and stopping engines are checked without Stockfish.

### Window: `test/renderer`

These run in jsdom, a browser stand-in, with [Testing Library](https://testing-library.com/) for React.

- `setup.ts` runs before every file. It installs a fake `window.studio` and resets the store to its first state before each test, so tests don't affect each other.
- `fake-studio.ts` is the fake `window.studio`: every call the window can make to the main process, answered with test data. When you add a call to the preload bridge, add it here too.
- `cg-mock.ts` replaces chessground, which needs a real layout to draw. It records what the components asked of the board (FEN, orientation, arrows, legal moves), so tests can check those.

jsdom has no layout, so sizes and scroll positions are always 0. Tests that depend on them set `clientHeight`, `scrollHeight` or `getBoundingClientRect` on the element by hand; `scroll.test.tsx` shows how.

Most window tests follow one pattern: render the editor or call an action, then check the store and the screen.

```tsx
it('shows the move on request and counts it as a slip', async () => {
  await Dy.openDaily()
  Dy.startDrill('italian:white')
  Dy.recall()
  Dy.showMove()
  expect(getState().daily).toMatchObject({ status: 'wrong', hint: 'e2e4', mistakes: 1 })
  Dy.dailyMove('e2', 'e4')
  expect(getState().daily).toMatchObject({ ply: 1, status: 'them' })
})
```

## Running the real app from a script

Unit tests can't show how the app looks or whether scrolling works. For that, the app can run itself from a script and take screenshots. This is a development aid and does nothing unless the `STUDIO_SHOT` variable is set.

```sh
npm run build
STUDIO_SHOT=/tmp/shot.png STUDIO_SCRIPT=steps.js npx electron .
```

`steps.js` holds steps separated by a line `// ---`. Each step is JavaScript run in the window, and after each one the app saves `/tmp/shot-0.png`, `/tmp/shot-1.png` and so on, then quits after the last. A step that returns a string has it printed as `result <n> <text>`. `window.__studio` gives steps the store (`getState`, `setState`), `runCommand` and the actions modules (`A` for `actions.ts`, `Dy` for daily training, `Pl` for Play and so on; `src/renderer/src/main.tsx` lists them).

```js
(async () => { await window.__studio.Dy.openDaily(); return 'opened' })()
// ---
(async () => { const e = document.querySelector('.puzzle-side'); return JSON.stringify({ height: e.clientHeight, content: e.scrollHeight }) })()
```

A step that returns `WHEEL x y deltaY` then scrolls with a real mouse wheel at that point in the window, which is how scrolling bugs are checked.

| Variable | What it does |
|---|---|
| `STUDIO_SHOT` | Where to save the screenshots; turns the script runner on |
| `STUDIO_SCRIPT` | The steps file; without it, one screenshot of the start screen |
| `STUDIO_DELAY` | Milliseconds to wait after the window loads, 2500 by default |
| `STUDIO_WAIT` | Milliseconds to wait after each step, 1200 by default |
| `STUDIO_SAVE_DIR` | Answers every save dialog with this folder, so scripts can test exports |

Two more variables help both tests and scripts:

- `HOME=/tmp/somewhere` starts the app with no settings and no Scid vs. Mac folder, like a first run, on Linux.
- `SCID_NATIVE=/path/to/scidcore.node` loads the Scid core from another place.

On a Linux machine with no screen, run the app inside `xvfb-run -a -s "-screen 0 1440x900x24"` and add `--no-sandbox`.
