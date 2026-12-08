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

// ---------------------------------------------------------------------------------------------
// Database-backed limits. These work across serverless instances (Vercel) and restarts, unlike the
// in-memory helpers above, so they are used for the abuse-sensitive paths: sign-in and booking/payment actions.
// ---------------------------------------------------------------------------------------------
import { pool } from "./db";

const prune = () => { if (Math.random() < 0.02) pool.query("DELETE FROM rate_hits WHERE at < now() - interval '2 days'").catch(() => {}); };

/** Counts this call and returns true when more than `max` calls were made with this key inside the window. */
export async function dbLimited(key: string, max: number, windowMs: number): Promise<boolean> {
  try {
    const { rows } = await pool.query<{ n: number }>(
      `WITH ins AS (INSERT INTO rate_hits (key) VALUES ($1))
       SELECT count(*)::int AS n FROM rate_hits WHERE key = $1 AND at > now() - ($2 || ' milliseconds')::interval`, [key.slice(0, 200), String(windowMs)]);
    prune();
    return rows[0].n + 1 > max;
  } catch (e) { console.error("[ratelimit]", e); return limited(key, max, windowMs); } // never lock customers out because the limiter table is unavailable
}

/** Failure-only counters for sign-in (a correct password is never blocked by earlier typos). */
export async function dbBlocked(key: string, max: number, windowMs: number): Promise<boolean> {
  try {
    const { rows } = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM rate_hits WHERE key = $1 AND at > now() - ($2 || ' milliseconds')::interval", [key.slice(0, 200), String(windowMs)]);
    return rows[0].n >= max;
  } catch { return isBlocked(key, max); }
}
export async function dbRecordFailure(key: string) { try { await pool.query("INSERT INTO rate_hits (key) VALUES ($1)", [key.slice(0, 200)]); prune(); } catch { recordFailure(key, 600_000); } }
export async function dbClear(key: string) { try { await pool.query("DELETE FROM rate_hits WHERE key = $1", [key.slice(0, 200)]); } catch { clearFailures(key); } }
