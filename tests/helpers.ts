import { pool } from "../lib/db";

export const sql = <T = any>(q: string, p?: unknown[]) => pool.query<T>(q, p).then((r) => r.rows);
export const one = async <T = any>(q: string, p?: unknown[]) => (await sql<T>(q, p))[0];

/** A local (Asia/Karachi) date N days from today. */
export function dayPlus(n: number): string {
  const d = new Date(Date.now() + n * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(d);
}

export const svcId = async (slug: string) => (await one<{ id: number }>("SELECT id FROM services WHERE slug = $1", [slug])).id;

export const customer = (i = 1) => ({ name: `Test User ${i}`, phone: `0300${String(1000000 + i)}`, email: `t${i}@example.com` });

/** Asserts a promise rejects, optionally matching message or pg code. */
export async function rejects(p: Promise<unknown>, match?: RegExp | string | (new (...a: any[]) => Error)) {
  try { await p; } catch (e: any) {
    if (match instanceof RegExp && !match.test(e.message)) throw new Error(`wrong error: ${e.message}`);
    if (typeof match === "string" && e.code !== match && !(match === "23503" && e.code === "23001")) throw new Error(`wrong code: ${e.code} (${e.message})`);
    if (typeof match === "function" && !(e instanceof match)) throw new Error(`wrong error type: ${e?.constructor?.name}: ${e.message}`);
    return e;
  }
  throw new Error("expected rejection but it resolved");
}

/** Older suites assert list prices, so the default online discount is switched off for them; tests/offers.test.ts turns it on where needed. */
export const discountOff = sql("UPDATE settings SET value = '0'::jsonb WHERE key = 'offers.default_percent'");
