// Writes Casks/scid-studio.rb for a release: node scripts/update-cask.mjs <version> <arm64.dmg> <x64.dmg>
import { createHash } from 'crypto'
import { readFileSync, writeFileSync } from 'fs'

const [version, arm, intel] = process.argv.slice(2)
if (!/^\d+\.\d+\.\d+/.test(version ?? '') || !arm || !intel) {
  console.error('usage: update-cask.mjs <version> <arm64.dmg> <x64.dmg>')
  process.exit(1)
}
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
const file = new URL('../Casks/scid-studio.rb', import.meta.url)
const cask = readFileSync(file, 'utf8')
  .replace(/version "[^"]*"/, `version "${version}"`)
  .replace(/sha256 [^\n]*(\n\s+intel:[^\n]*)?/, `sha256 arm:   "${sha(arm)}",\n         intel: "${sha(intel)}"`)
writeFileSync(file, cask)
console.log(cask)
