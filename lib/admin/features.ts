import { pool } from "../db";
import { BookingError } from "../errors";
import { audit, bool, friendly, hhmm, int, text } from "./common";
import { minutesOf } from "../time";
import { EMPTY_BANNER, type Banner } from "../openstatus";

const set = (q: any, key: string, value: unknown, by: string) =>
  q.query(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [key, JSON.stringify(value), by]);

export async function getFeatures() {
  const { rows } = await pool.query<{ key: string; value: any }>("SELECT key, value FROM settings WHERE key LIKE 'features.%' OR key LIKE 'slowhour.%'");
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { styleFinder: v["features.style_finder"] === true, tryon: v["features.tryon_enabled"] === true, slowHour: v["slowhour.enabled"] === true, slowHourShow: v["slowhour.show_on_site"] !== false };
}

/** Is the AI "See it on me" preview switched on by the owner? Cheap read used by the page and the API. */
/** Is the "Find your style" page switched on by the owner? Off by default. */
export async function styleFinderEnabled(): Promise<boolean> {
  const r = await pool.query<{ value: any }>("SELECT value FROM settings WHERE key = 'features.style_finder'");
  return r.rows[0]?.value === true;
}

export async function tryOnEnabled(): Promise<boolean> {
  const r = await pool.query<{ value: any }>("SELECT value FROM settings WHERE key = 'features.tryon_enabled'");
  return r.rows[0]?.value === true;
}

export async function saveFeatures(adminId: string, f: Record<string, unknown>) {
  await pool.tx(async (q) => {
    await set(q, "features.style_finder", bool(f.styleFinder), adminId);
    await set(q, "features.tryon_enabled", bool(f.tryon), adminId);
    await set(q, "slowhour.enabled", bool(f.slowHour), adminId);
    await set(q, "slowhour.show_on_site", bool(f.slowHourShow), adminId);
    await audit(q, adminId, "settings.features", "settings", "features", { tryon: bool(f.tryon), slowHour: bool(f.slowHour) });
  });
}

export interface SlowRuleRow { id: number; label: string; days: number[]; from: string; to: string; percent: number; serviceIds: number[] | null; minSpend: number; active: boolean; demo: boolean }
export async function listSlowRules(): Promise<SlowRuleRow[]> {
  const { rows } = await pool.query<any>("SELECT id, label, days, to_char(from_time,'HH24:MI') AS \"from\", to_char(to_time,'HH24:MI') AS \"to\", percent, service_ids, min_spend_pkr, is_active, is_demo FROM slow_hour_rules ORDER BY id");
  return rows.map((r) => ({ id: r.id, label: r.label, days: r.days.map(Number).sort(), from: r.from, to: r.to, percent: r.percent, serviceIds: r.service_ids, minSpend: r.min_spend_pkr, active: r.is_active, demo: r.is_demo }));
}

export async function saveSlowRule(adminId: string, id: number | null, f: Record<string, unknown>, days: number[], serviceIds: number[]) {
  const label = text(f.label, 60) || "Quiet-hour offer";
  const percent = int(f.percent, "Discount", 1, 90);
  const from = hhmm(f.from, "Start time"), to = hhmm(f.to, "End time");
  if (minutesOf(to) <= minutesOf(from)) throw new BookingError("The end time must be after the start time.");
  const d = [...new Set(days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
  if (d.length === 0) throw new BookingError("Choose at least one day.");
  const minSpend = f.minSpend === "" || f.minSpend == null ? 0 : int(f.minSpend, "Minimum booking", 0, 1_000_000);
  const ids = [...new Set(serviceIds.filter((n) => Number.isInteger(n) && n > 0 && n < 2_147_483_647))];
  if (!bool(f.allServices) && ids.length === 0) throw new BookingError("Choose at least one service, or tick “All services”.");
  const svc = bool(f.allServices) ? null : ids;
  try {
    return await pool.tx(async (q) => {
      if (svc) { const n = (await q.query<{ n: number }>("SELECT count(*)::int n FROM services WHERE id = ANY($1::int[])", [svc])).rows[0].n; if (n !== svc.length) throw new BookingError("One of the chosen services doesn't exist."); }
      const active = bool(f.active);
      let rid = id;
      if (id) {
        const r = await q.query("UPDATE slow_hour_rules SET label=$2, days=$3::smallint[], from_time=$4, to_time=$5, percent=$6, service_ids=$7::int[], min_spend_pkr=$8, is_active=$9 WHERE id=$1 RETURNING id", [id, label, d, from, to, percent, svc, minSpend, active]);
        if (r.rows.length === 0) throw new BookingError("That rule was not found.");
      } else {
        rid = (await q.query<{ id: number }>("INSERT INTO slow_hour_rules (label, days, from_time, to_time, percent, service_ids, min_spend_pkr, is_active) VALUES ($1,$2::smallint[],$3,$4,$5,$6::int[],$7,$8) RETURNING id", [label, d, from, to, percent, svc, minSpend, active])).rows[0].id;
      }
      await audit(q, adminId, id ? "slowhour.update" : "slowhour.create", "slow_hour_rule", rid!, { percent, days: d, from, to });
      return rid!;
    });
  } catch (e) { friendly(e); }
}

export async function deleteSlowRule(adminId: string, id: number) {
  await pool.tx(async (q) => {
    const r = await q.query("DELETE FROM slow_hour_rules WHERE id = $1 RETURNING id", [id]);
    if (r.rows.length === 0) throw new BookingError("That rule was not found.");
    await audit(q, adminId, "slowhour.delete", "slow_hour_rule", id);
  });
}

export async function getBanner(): Promise<Banner> {
  const r = await pool.query<{ value: any }>("SELECT value FROM settings WHERE key = 'site.banner'");
  const v = r.rows[0]?.value;
  return v && typeof v === "object" ? { ...EMPTY_BANNER, ...v } : EMPTY_BANNER;
}

export async function saveBanner(adminId: string, f: Record<string, unknown>) {
  const enabled = bool(f.enabled);
  const txt = text(f.text, 140);
  const link = text(f.link, 200);
  const from = text(f.from, 10), to = text(f.to, 10);
  if (enabled && !txt) throw new BookingError("Write the banner message, or switch the banner off.");
  if (link && !/^(\/[A-Za-z0-9\-_/?=&#.%]*|https?:\/\/[^\s]+)$/.test(link)) throw new BookingError("The link should start with / (a page on this site) or https://.");
  const ok = (d: string) => !d || /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!ok(from) || !ok(to)) throw new BookingError("Use real dates for the start and end.");
  if (from && to && to < from) throw new BookingError("The end date must be on or after the start date.");
  await pool.tx(async (q) => {
    await set(q, "site.banner", { enabled, text: txt, link, from, to } satisfies Banner, adminId);
    await audit(q, adminId, "settings.banner", "settings", "site.banner", { enabled, text: txt });
  });
}
