// Applies pending db/migrations/*.sql to a real PostgreSQL server (tracked in schema_migrations).
//   DATABASE_URL=postgres://... node scripts/migrate.mjs [--seed]
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { Client } = createRequire(import.meta.url)("pg");

const c = new Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
const fresh = !(await c.query("SELECT to_regclass('public.settings') AS t")).rows[0].t;
const done = new Set((await c.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
for (const f of readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(f)) continue;
  console.log("applying", f);
  await c.query(readFileSync(`db/migrations/${f}`, "utf8"));
  await c.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
}
if (fresh && process.argv.includes("--seed")) {
  for (const f of readdirSync("db/seed").filter((f) => f.endsWith(".sql")).sort()) { console.log("seeding", f); await c.query(readFileSync(`db/seed/${f}`, "utf8")); }
}
await c.end();
console.log("done");
