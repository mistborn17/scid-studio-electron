// Writes src/renderer/src/pieces.css: one rule per piece for each set in assets/pieces.
// The chosen set is a class on <body>, such as pieces-merida.
import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = 'src/renderer/src/assets/pieces'
const ROLES = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' }
const COLORS = { w: 'white', b: 'black' }
let css = '/* Written by scripts/piece-css.mjs. Do not edit. */\n'
for (const set of readdirSync(dir).filter((f) => statSync(join(dir, f)).isDirectory()).sort()) {
  for (const [c, color] of Object.entries(COLORS)) {
    for (const [r, role] of Object.entries(ROLES)) {
      css += `body.pieces-${set} piece.${role}.${color} { background-image: url('./assets/pieces/${set}/${c}${r}.svg'); }\n`
    }
  }
}
writeFileSync('src/renderer/src/pieces.css', css)
