import { pool } from "./db";

/** Public address of the site: SITE_URL env first, then the admin setting, then localhost. */
export async function getSiteUrl(): Promise<string> {
  const env = process.env.SITE_URL?.trim();
  if (env) return env.replace(/\/+$/, "");
  try {
    const v = (await pool.query<{ value: string }>("SELECT value FROM settings WHERE key = 'seo.site_url'")).rows[0]?.value;
    if (v) return String(v).replace(/\/+$/, "");
  } catch { /* fall through */ }
  return "http://localhost:3000";
}
