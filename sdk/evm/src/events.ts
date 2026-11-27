// Paged event lookups. HSK RPCs refuse eth_getLogs ranges above 100,000 blocks, so a lookup "from the deployment block"
// breaks once a deployment is a few days old (~2.3 days at 2 s blocks). Every such lookup goes through here.

/**
 * Calls `fetch(from, to)` over [from, to] in windows of at most `chunk` blocks, oldest first, and concatenates the results.
 * With `stopOnFirst`, returns as soon as a window yields anything (for "find the one log" lookups).
 */
export async function eventsInChunks<T>(
  fetch: (from: bigint, to: bigint) => Promise<T[]>,
  opts: { from: bigint; to: bigint; chunk: number; stopOnFirst?: boolean },
): Promise<T[]> {
  if (opts.chunk < 1) throw new Error("chunk must be >= 1");
  const step = BigInt(opts.chunk);
  const out: T[] = [];
  for (let from = opts.from; from <= opts.to; from += step) {
    const to = from + step - 1n > opts.to ? opts.to : from + step - 1n;
    const logs = await fetch(from, to);
    out.push(...logs);
    if (opts.stopOnFirst && logs.length) break;
  }
  return out;
}
