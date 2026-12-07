import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Database access.
 *  - DATABASE_URL set   -> a real PostgreSQL server (production / staging).
 *  - DATABASE_URL unset -> embedded PostgreSQL (PGlite) stored in ./.data/pglite.
 *    Zero installs for local development. It is real Postgres (same SQL, same constraints);
 *    on first start it applies db/migrations/*.sql and db/seed/*.sql automatically.
 */
export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}
export interface Db extends Queryable {
  /** Run fn inside one transaction (COMMIT on success, ROLLBACK on throw). */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
}

const root = /*turbopackIgnore: true*/ process.cwd();
const sqlFiles = (dir: string) =>
  readdirSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ root, dir)).filter((f) => f.endsWith(".sql")).sort()
    .map((f) => readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ root, dir, f), "utf8"));

async function createPg(): Promise<Db> {
  const { Pool } = await import("pg");
  const pg = new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL_MAX ?? 5), idleTimeoutMillis: 30_000 });
  return {
    query: (sql, params) => pg.query(sql, params as never) as never,
    async tx(fn) {
      const c = await pg.connect();
      try {
        await c.query("BEGIN");
        const r = await fn({ query: (sql, params) => c.query(sql, params as never) as never });
        await c.query("COMMIT");
        return r;
      } catch (e) {
        await c.query("ROLLBACK").catch(() => {});
        throw e;
      } finally { c.release(); }
    },
  };
}

async function createEmbedded(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const { citext } = await import("@electric-sql/pglite/contrib/citext");
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");

  const dir = path.join(process.env.DATA_DIR ?? path.join(root, ".data"), "pglite");
  mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir, { extensions: { btree_gist, citext, pgcrypto } });
  await db.waitReady;

  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const fresh = !(await db.query<{ ok: boolean }>("SELECT to_regclass('public.settings') IS NOT NULL AS ok")).rows[0].ok;
  const files = readdirSync(path.join(root, "db/migrations")).filter((f) => f.endsWith(".sql")).sort();
  const done = new Set((await db.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));

  // databases created before migrations were tracked already contain 001 and 002
  if (!fresh && done.size === 0) for (const f of files.filter((f) => f < "003")) { await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]); done.add(f); }

  for (const f of files) {
    if (done.has(f)) continue;
    console.log(`[db] applying ${f}`);
    await db.exec(readFileSync(path.join(root, "db/migrations", f), "utf8"));
    await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
  }
  if (fresh) {
    for (const sql of sqlFiles("db/seed")) await db.exec(sql);
    console.log("[db] embedded database created and seeded.");
  }
  return {
    query: (sql, params) => db.query(sql, params) as never,
    tx: (fn) => db.transaction((t) => fn({ query: (sql, params) => t.query(sql, params) as never })),
  };
}

const g = globalThis as unknown as { __db?: Promise<Db> };
const get = () => (g.__db ??= process.env.DATABASE_URL ? createPg() : createEmbedded());

export const pool: Db = {
  query: async (sql, params) => (await get()).query(sql, params) as never,
  tx: async (fn) => (await get()).tx(fn),
};
