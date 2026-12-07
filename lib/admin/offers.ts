import { randomBytes } from "node:crypto";
import { pool } from "../db";
import { BookingError } from "../errors";
import { voucherUsage } from "../offers";
import { audit, bool, friendly, int, isDate, text } from "./common";

const set = (q: any, key: string, value: unknown, by: string) =>
  q.query(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [key, JSON.stringify(value), by]);

/** Default discount, stacking, loyalty card, self-service window, Google review link, reminder text. */
export async function saveOfferSettings(adminId: string, f: Record<string, unknown>) {
  const pct = int(f.defaultPercent, "Default discount", 0, 90);
  const label = text(f.defaultLabel, 60) || "Online booking offer";
  const stacking = f.stacking === "stack" ? "stack" : "best";
  const every = int(f.every, "Loyalty visit count", 2, 100);
  const reward = int(f.reward, "Loyalty reward", 1, 100);
  const cutoff = int(f.cutoff, "Change window (hours)", 0, 168);
  const window = int(f.window, "Reminder window (minutes)", 15, 1440);
  const template = text(f.template, 500);
  if (template.length < 10) throw new BookingError("Please enter the reminder message.");
  const g = text(f.google, 300);
  if (g && !/^https:\/\/\S+$/.test(g)) throw new BookingError("The Google review link must be a full https:// link.");
  await pool.tx(async (q) => {
    await set(q, "offers.default_percent", pct, adminId); await set(q, "offers.default_label", label, adminId); await set(q, "offers.stacking", stacking, adminId);
    await set(q, "loyalty.enabled", bool(f.loyaltyOn), adminId); await set(q, "loyalty.every_n_visits", every, adminId); await set(q, "loyalty.reward_percent", reward, adminId);
    await set(q, "selfservice.cutoff_hours", cutoff, adminId); await set(q, "reminders.window_minutes", window, adminId); await set(q, "reminders.template", template, adminId);
    await set(q, "google.review_url", g || null, adminId);
    await audit(q, adminId, "settings.offers", "settings", "offers", { pct, stacking, every, reward, loyalty: bool(f.loyaltyOn) });
  });
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = (prefix: string) => `${prefix}-${[...randomBytes(6)].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("")}`;

export async function saveVoucher(adminId: string, id: number | null, f: Record<string, unknown>): Promise<number> {
  const kind = String(f.kind);
  if (!["percent", "amount", "gift"].includes(kind)) throw new BookingError("Please choose a voucher type.");
  let code = text(f.code, 24).toUpperCase().replace(/\s+/g, "");
  if (!code) { if (id) throw new BookingError("Please enter a code."); code = makeCode(kind === "gift" ? "GIFT" : "OFF"); }
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) throw new BookingError("Codes use letters, numbers and dashes only (3 to 24 characters).");
  const percent = kind === "percent" ? int(f.percent, "Percent off", 1, 100) : null;
  const amount = kind !== "percent" ? int(f.amount, kind === "gift" ? "Gift value" : "Amount off", 1, 1_000_000) : null;
  const minSpend = f.minSpend === "" || f.minSpend === undefined ? 0 : int(f.minSpend, "Minimum spend", 0, 1_000_000);
  const maxUses = kind === "gift" || f.maxUses === "" || f.maxUses === undefined ? null : int(f.maxUses, "Maximum uses", 1, 100_000);
  const starts = text(f.startsOn, 10) || null, ends = text(f.endsOn, 10) || null;
  if ((starts && !isDate(starts)) || (ends && !isDate(ends))) throw new BookingError("Please enter valid dates.");
  if (starts && ends && ends < starts) throw new BookingError("The end date must be after the start date.");
  const active = f.active === undefined ? true : bool(f.active);
  try {
    return await pool.tx(async (q) => {
      let vid = id;
      const vals = [code, kind, percent, amount, minSpend, maxUses, starts, ends, active, text(f.note, 200) || null, text(f.buyer, 80) || null, text(f.recipient, 80) || null];
      if (id === null) {
        vid = (await q.query<{ id: number }>(`INSERT INTO vouchers (code, kind, percent_off, amount_off, min_spend_pkr, max_uses, starts_on, ends_on, is_active, note, buyer_name, recipient_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, vals)).rows[0].id;
      } else {
        const used = await voucherUsage(q, id);
        const cur = (await q.query<{ kind: string }>("SELECT kind FROM vouchers WHERE id = $1", [id])).rows[0];
        if (!cur) throw new BookingError("Voucher not found.");
        if (cur.kind !== kind && used.n > 0) throw new BookingError("This voucher has already been used, so its type can't change. Create a new one instead.");
        await q.query(`UPDATE vouchers SET code=$1, kind=$2, percent_off=$3, amount_off=$4, min_spend_pkr=$5, max_uses=$6, starts_on=$7, ends_on=$8, is_active=$9, note=$10, buyer_name=$11, recipient_name=$12 WHERE id=$13`, [...vals, id]);
      }
      await audit(q, adminId, id === null ? "voucher.create" : "voucher.update", "voucher", vid!, { code, kind, percent, amount, active });
      return vid!;
    });
  } catch (e) { friendly(e); }
}

export async function listVouchers() {
  const rows = (await pool.query<any>(`SELECT id, code::text AS code, kind, percent_off, amount_off, min_spend_pkr, max_uses, starts_on::text AS starts_on, ends_on::text AS ends_on, is_active, note, buyer_name, recipient_name FROM vouchers ORDER BY created_at DESC LIMIT 300`)).rows;
  for (const r of rows) { const u = await voucherUsage(pool, r.id); r.uses = u.n; r.used = u.used; r.balance = r.kind === "gift" ? r.amount_off - u.used : null; }
  return rows as { id: number; code: string; kind: "percent" | "amount" | "gift"; percent_off: number | null; amount_off: number | null; min_spend_pkr: number; max_uses: number | null; starts_on: string | null; ends_on: string | null; is_active: boolean; note: string | null; buyer_name: string | null; recipient_name: string | null; uses: number; used: number; balance: number | null }[];
}

export async function getVoucher(id: number) { return (await listVouchers()).find((v) => v.id === id) ?? null; }

export async function savePackage(adminId: string, id: number | null, f: { name: unknown; description?: unknown; price: unknown; active?: unknown; sortOrder?: unknown; serviceIds: unknown[] }): Promise<number> {
  const name = text(f.name, 80);
  if (name.length < 2) throw new BookingError("Please name the package.");
  const price = int(f.price, "Package price", 1, 1_000_000);
  const ids = [...new Set(f.serviceIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (ids.length < 2) throw new BookingError("A package needs at least two services.");
  const active = f.active === undefined ? true : bool(f.active);
  try {
    return await pool.tx(async (q) => {
      const svc = (await q.query<{ id: number; price_pkr: number | null }>("SELECT id, price_pkr FROM services WHERE id = ANY($1::int[])", [ids])).rows;
      if (svc.length !== ids.length) throw new BookingError("One of the chosen services no longer exists.");
      if (svc.some((s) => s.price_pkr === null)) throw new BookingError("Every service in a package needs a price first.");
      const regular = svc.reduce((n, s) => n + (s.price_pkr ?? 0), 0);
      if (price >= regular) throw new BookingError(`The package price must be lower than the services added together (Rs. ${regular.toLocaleString("en-PK")}).`);
      let pid = id;
      const sort = f.sortOrder === undefined || f.sortOrder === "" ? 0 : int(f.sortOrder, "Order", 0, 999);
      if (id === null) pid = (await q.query<{ id: number }>("INSERT INTO service_packages (name, description, price_pkr, is_active, sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING id", [name, text(f.description, 300) || null, price, active, sort])).rows[0].id;
      else {
        const r = await q.query("UPDATE service_packages SET name=$1, description=$2, price_pkr=$3, is_active=$4, sort_order=$5 WHERE id=$6", [name, text(f.description, 300) || null, price, active, sort, id]);
        if ((r as any).rowCount === 0 && !(await q.query("SELECT 1 FROM service_packages WHERE id = $1", [id])).rows[0]) throw new BookingError("Package not found.");
        await q.query("DELETE FROM service_package_items WHERE package_id = $1", [id]);
      }
      for (const s of ids) await q.query("INSERT INTO service_package_items (package_id, service_id) VALUES ($1,$2)", [pid, s]);
      await audit(q, adminId, id === null ? "package.create" : "package.update", "package", pid!, { name, price, regular, services: ids.length, active });
      return pid!;
    });
  } catch (e) { friendly(e); }
}

export async function listPackagesAdmin() {
  const pk = (await pool.query<any>("SELECT id, name, description, price_pkr, is_active, sort_order FROM service_packages ORDER BY sort_order, id")).rows;
  const items = (await pool.query<{ package_id: number; service_id: number; name: string; price_pkr: number | null }>(
    "SELECT i.package_id, i.service_id, s.name, s.price_pkr FROM service_package_items i JOIN services s ON s.id = i.service_id ORDER BY s.sort_order, s.id")).rows;
  return pk.map((p) => { const its = items.filter((i) => i.package_id === p.id); return { ...p, items: its, regular: its.reduce((n, i) => n + (i.price_pkr ?? 0), 0) } as { id: number; name: string; description: string | null; price_pkr: number; is_active: boolean; sort_order: number; items: typeof its; regular: number }; });
}
