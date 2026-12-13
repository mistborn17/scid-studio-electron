import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { bookLookup, closeBook } from '../../src/main/polyglot'

const START = '463b96181691fc9c'

function entry(key: bigint, move: number, weight: number) {
  const b = Buffer.alloc(16)
  b.writeBigUInt64BE(key, 0); b.writeUInt16BE(move, 8); b.writeUInt16BE(weight, 10); b.writeUInt32BE(7, 12)
  return b
}

describe('bookLookup', () => {
  it('finds every move for the start position in a real book', async () => {
    const path = join(process.cwd(), 'resources/books/Elo2400.bin')
    const moves = await bookLookup(path, START)
    expect(moves.length).toBeGreaterThan(2)
    expect(moves.every((m) => m.weight >= 0)).toBe(true)
    expect(await bookLookup(path, START)).toEqual(moves) // reuses the open file
    await closeBook(path)
    await closeBook(path)
  })

  it('reads runs longer than one chunk and stops at the next key', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'book-'))
    const path = join(dir, 'b.bin')
    const parts = [entry(1n, 1, 1)]
    for (let i = 0; i < 70; i++) parts.push(entry(5n, i, i))
    parts.push(entry(9n, 3, 3))
    writeFileSync(path, Buffer.concat(parts))
    expect((await bookLookup(path, '5')).length).toBe(70)
    expect(await bookLookup(path, '9')).toEqual([{ move: 3, weight: 3, learn: 7 }])
    expect(await bookLookup(path, '4')).toEqual([])
    expect(await bookLookup(path, 'ff')).toEqual([])
    await closeBook(path)
  })
})
