export type Pt = readonly [number, number];

/** Polygon/polyline `points` from coordinate pairs, rounded so server and client render identical strings. */
export function pts(list: readonly Pt[]): string {
  return list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

/** Deterministic PRNG (mulberry32): the same art on the server and in the browser. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A dot-matrix bitmap: rows of "#" (ink), "b" (blue) and "." (off). */
export function bitmap(rows: readonly string[]) {
  const out: { x: number; y: number; t: "ink" | "blue" }[] = [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === "#") out.push({ x, y, t: "ink" });
    else if (ch === "b") out.push({ x, y, t: "blue" });
  }));
  return out;
}
