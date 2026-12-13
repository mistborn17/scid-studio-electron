import { open, FileHandle, stat } from 'fs/promises'

export interface RawBookEntry { move: number; weight: number; learn: number }

const ENTRY = 16
const handles = new Map<string, { fh: FileHandle; count: number }>()

async function getBook(path: string) {
  let h = handles.get(path)
  if (!h) {
    const st = await stat(path)
    const fh = await open(path, 'r')
    h = { fh, count: Math.floor(st.size / ENTRY) }
    handles.set(path, h)
  }
  return h
}

/** Binary-search a Polyglot .bin book for every entry with this key (hex string). */
export async function bookLookup(path: string, keyHex: string): Promise<RawBookEntry[]> {
  const { fh, count } = await getBook(path)
  const key = BigInt('0x' + keyHex)
  const buf = Buffer.alloc(ENTRY)
  const read = async (i: number) => { await fh.read(buf, 0, ENTRY, i * ENTRY); return buf.readBigUInt64BE(0) }
  let lo = 0, hi = count
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if ((await read(mid)) < key) lo = mid + 1
    else hi = mid
  }
  const out: RawBookEntry[] = []
  const chunk = Buffer.alloc(ENTRY * 64)
  for (let i = lo; i < count; ) {
    const n = Math.min(64, count - i)
    await fh.read(chunk, 0, n * ENTRY, i * ENTRY)
    let done = false
    for (let j = 0; j < n; j++) {
      const off = j * ENTRY
      if (chunk.readBigUInt64BE(off) !== key) { done = true; break }
      out.push({ move: chunk.readUInt16BE(off + 8), weight: chunk.readUInt16BE(off + 10), learn: chunk.readUInt32BE(off + 12) })
    }
    if (done) break
    i += n
  }
  return out
}

export async function closeBook(path: string) {
  const h = handles.get(path)
  if (h) { await h.fh.close(); handles.delete(path) }
}
