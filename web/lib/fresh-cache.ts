/**
 * Per-instance cache that never serves a value older than `ttlMs`. Concurrent callers for the same key share one load;
 * a failed load is not cached. Unlike stale-while-revalidate, the first request after a quiet period waits for fresh
 * data instead of getting the copy from the previous visit (the explorer showed 48-minute-old activity that way).
 */
export function freshCache<T>(ttlMs: number, now: () => number = Date.now) {
  const done = new Map<string, { at: number; value: T }>();
  const inflight = new Map<string, Promise<T>>();
  return async function get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = done.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const running = inflight.get(key);
    if (running) return running;
    const p = load()
      .then((value) => {
        done.set(key, { at: now(), value });
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  };
}
