// Copies the Stockfish 19 "lite" WebAssembly build (GPL-3) from node_modules into
// resources/stockfish, so the app has an engine even when none is installed.
import { copyFileSync, mkdirSync, existsSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'stockfish')
const out = join(root, 'resources', 'stockfish')
if (!existsSync(src)) {
  console.log('stockfish package not installed; skipping the built-in engine')
  process.exit(0)
}
mkdirSync(out, { recursive: true })
for (const f of ['bin/stockfish-19-lite.js', 'bin/stockfish-19-lite.wasm', 'Copying.txt']) {
  copyFileSync(join(src, f), join(out, f.replace('bin/', '')))
}
console.log('Copied the built-in Stockfish to resources/stockfish')
