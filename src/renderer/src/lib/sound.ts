import { positionFromFen } from './game'

/**
 * Move sounds, made on the fly with the Web Audio API, so there are no sound files to ship:
 * a wooden knock for a move, a heavier one for a capture, two knocks for castling, a bell
 * for check and a falling chime for mate.
 */

export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'mate'
export const SOUND_KINDS: SoundKind[] = ['move', 'capture', 'castle', 'check', 'mate']

const board = (fen: string) => {
  const sq = new Map<string, string>()
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch)
      else { sq.set('abcdefgh'[f] + (8 - r), ch); f++ }
    }
  })
  return sq
}

/** Which sound a move makes, from the positions before and after it and the move as "e2e4". */
export function moveSound(before: string, after: string, uci?: string): SoundKind {
  try {
    const pos = positionFromFen(after)
    if (pos.isCheckmate()) return 'mate'
    if (pos.isCheck()) return 'check'
  } catch { /* a position the rules can't read still makes a sound */ }
  const b = board(before)
  const a = board(after)
  if (a.size < b.size) return 'capture'
  if (uci && uci.length >= 4) {
    const from = uci.slice(0, 2), to = uci.slice(2, 4)
    const piece = b.get(from)
    const target = b.get(to)
    const sameSide = (x?: string) => !!x && !!piece && (x === x.toUpperCase()) === (piece === piece.toUpperCase())
    if (piece?.toLowerCase() === 'k' && (Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) > 1 || (target?.toLowerCase() === 'r' && sameSide(target)))) return 'castle'
  }
  return 'move'
}

type Ctx = AudioContext
let ctx: Ctx | null = null
let noise: AudioBuffer | null = null
let last = 0

function audio(): Ctx | null {
  if (ctx) return ctx
  const C = (window as any).AudioContext ?? (window as any).webkitAudioContext
  if (!C) return null
  ctx = new C() as Ctx
  const n = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate)
  const d = n.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  noise = n
  return ctx
}

/** A short knock: a burst of noise through a band-pass filter, dying away fast. */
function knock(c: Ctx, at: number, freq: number, gain: number, dur: number) {
  const src = c.createBufferSource()
  src.buffer = noise
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = 2.5
  const g = c.createGain()
  g.gain.setValueAtTime(gain, at)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  src.connect(f).connect(g).connect(c.destination)
  src.start(at)
  src.stop(at + dur + 0.02)
}

/** A soft bell: a sine that fades out. */
function tone(c: Ctx, at: number, freq: number, gain: number, dur: number) {
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.value = freq
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(gain, at + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(c.destination)
  o.start(at)
  o.stop(at + dur + 0.02)
}

/** Plays a move sound at `volume` (0 to 1). Sounds closer together than 40 ms are skipped, so scrolling through a game stays quiet. Returns whether it played. */
export function playSound(kind: SoundKind, volume = 0.6, now = Date.now()): boolean {
  if (volume <= 0 || now - last < 40) return false
  const c = audio()
  if (!c) return false
  last = now
  if (c.state === 'suspended') void c.resume()
  const t = c.currentTime + 0.005
  const v = Math.min(1, volume)
  if (kind === 'move') knock(c, t, 1400, 0.9 * v, 0.07)
  else if (kind === 'capture') { knock(c, t, 900, 1.2 * v, 0.1); knock(c, t + 0.035, 1600, 0.6 * v, 0.06) }
  else if (kind === 'castle') { knock(c, t, 1400, 0.9 * v, 0.07); knock(c, t + 0.11, 1200, 0.8 * v, 0.07) }
  else if (kind === 'check') { knock(c, t, 1400, 0.8 * v, 0.07); tone(c, t + 0.02, 1318.5, 0.25 * v, 0.35) }
  else { knock(c, t, 900, 1.1 * v, 0.1); tone(c, t + 0.05, 784, 0.25 * v, 0.5); tone(c, t + 0.25, 523.25, 0.25 * v, 0.8) }
  return true
}

/** For tests: forget the audio context. */
export function resetSound() { ctx = null; noise = null; last = 0 }
