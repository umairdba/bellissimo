/** Small in-memory fixed-window limiter (per process). Replace with Redis/edge limiter when scaling out. */
const hits = new Map<string, { n: number; reset: number }>();

export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowMs }); return false; }
  h.n++;
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  return h.n > max;
}

/** Failure-only limiter (for sign-in): successful attempts don't count, and a success clears the counter. */
export const isBlocked = (key: string, max: number): boolean => { const h = hits.get(key); return !!h && h.reset >= Date.now() && h.n >= max; };
export function recordFailure(key: string, windowMs: number) {
  const now = Date.now(); const h = hits.get(key);
  if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs }); else h.n++;
}
export const clearFailures = (key: string) => { hits.delete(key); };
