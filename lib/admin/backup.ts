import { pool } from "../db";
import { localDate } from "../time";

const SECRET = /password|token|secret|hash/i;

/** Every table of the salon's data as plain JSON. Password and secret columns are never included. */
export async function buildBackup(now = new Date()) {
  const tables = (await pool.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE '\\_%' AND table_name NOT IN ('schema_migrations', 'migrations') ORDER BY table_name")).rows.map((r) => r.table_name);
  const out: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const cols = (await pool.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position", [t])).rows.map((c) => c.column_name).filter((c) => !SECRET.test(c));
    if (cols.length === 0) continue;
    const rows = (await pool.query(`SELECT ${cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(", ")} FROM "${t.replace(/"/g, '""')}"`)).rows;
    // binary columns (staff photos) are written as base64 text so the file stays plain JSON
    for (const r of rows as Record<string, unknown>[]) for (const k of Object.keys(r)) if (r[k] instanceof Uint8Array) r[k] = Buffer.from(r[k] as Uint8Array).toString("base64");
    out[t] = rows; counts[t] = rows.length;
  }
  return { app: "Bellissimo", exportedAt: now.toISOString(), exportedOn: localDate(now), note: "Passwords and secrets are not included.", counts, tables: out };
}
