/**
 * Runs `count` jobs on `workers` workers at once. Each worker takes the next job as soon as it
 * is free, and results come back in job order. The first error stops the pool.
 */
export async function runPool<T>(count: number, workers: number, job: (i: number, worker: number) => Promise<T>): Promise<T[]> {
  const out: T[] = new Array(count)
  let next = 0
  let failed = false
  const loop = async (w: number) => {
    while (!failed && next < count) {
      const i = next++
      try { out[i] = await job(i, w) } catch (e) { failed = true; throw e }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(workers, count)) }, (_, w) => loop(w)))
  return out
}

/**
 * The order to search a game's positions in: from the last back to the first. The engine keeps
 * what it learned about later positions in its hash, so the earlier ones finish sooner, the way
 * Lichess's server analysis and ChessBase run through a game.
 */
export function backwards(n: number): number[] {
  return Array.from({ length: n }, (_, i) => n - 1 - i)
}
