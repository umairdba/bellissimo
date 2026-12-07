import type { Queryable } from "./db";
import { BookingError } from "./errors";
import { computePricing, loyaltyProgress, type Pricing, type PkgInput, type VoucherInput } from "./pricing";
import { localDate, minutesOf, weekdayOf } from "./time";
import { extraNote, slowHourMatch, type SlowRule } from "./slowhour";

export interface OfferConfig {
  defaultPercent: number; defaultLabel: string; stacking: "best" | "stack";
  loyaltyEnabled: boolean; loyaltyEvery: number; loyaltyPercent: number; advance: number;
}

export async function getOfferConfig(q: Queryable): Promise<OfferConfig> {
  const { rows } = await q.query<{ key: string; value: any }>("SELECT key, value FROM settings WHERE key LIKE 'offers.%' OR key LIKE 'loyalty.%' OR key = 'booking.advance_pkr'");
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    defaultPercent: Number(v["offers.default_percent"] ?? 0), defaultLabel: String(v["offers.default_label"] ?? "Online booking offer"),
    stacking: v["offers.stacking"] === "stack" ? "stack" : "best",
    loyaltyEnabled: v["loyalty.enabled"] !== false, loyaltyEvery: Math.max(1, Number(v["loyalty.every_n_visits"] ?? 10)), loyaltyPercent: Number(v["loyalty.reward_percent"] ?? 0),
    advance: Number(v["booking.advance_pkr"] ?? 500),
  };
}

/** Active quiet-hour rules, or [] when the owner has switched the feature off. */
export async function loadSlowRules(q: Queryable): Promise<SlowRule[]> {
  const on = (await q.query<{ value: any }>("SELECT value FROM settings WHERE key = 'slowhour.enabled'")).rows[0]?.value === true;
  if (!on) return [];
  const { rows } = await q.query<any>("SELECT id, label, days, to_char(from_time,'HH24:MI') AS \"from\", to_char(to_time,'HH24:MI') AS \"to\", percent, service_ids, min_spend_pkr FROM slow_hour_rules WHERE is_active ORDER BY id");
  return rows.map((r) => ({ id: r.id, label: r.label, days: r.days.map(Number), from: r.from, to: r.to, percent: r.percent, serviceIds: r.service_ids, minSpend: r.min_spend_pkr }));
}

export interface VoucherRow {
  id: number; code: string; kind: "percent" | "amount" | "gift"; percent_off: number | null; amount_off: number | null; min_spend_pkr: number;
  max_uses: number | null; starts_on: string | null; ends_on: string | null; is_active: boolean;
}
const LIVE = `(a.status IN ('payment_submitted','confirmed','completed') OR (a.status = 'held' AND a.hold_expires_at > now()))`;

export async function voucherUsage(q: Queryable, voucherId: number, exceptAppointment?: string) {
  const r = (await q.query<{ n: number; used: number }>(
    `SELECT count(*)::int AS n, COALESCE(sum(r.amount_pkr),0)::int AS used FROM voucher_redemptions r JOIN appointments a ON a.id = r.appointment_id
      WHERE r.voucher_id = $1 AND ${LIVE} AND ($2::uuid IS NULL OR a.id <> $2::uuid)`, [voucherId, exceptAppointment ?? null])).rows[0];
  return r;
}

/** Validates a code and returns what the pricing engine needs. Locks the voucher row when `lock` (inside a transaction). */
export async function loadVoucher(q: Queryable, codeRaw: string, opts: { lock?: boolean } = {}): Promise<{ row: VoucherRow; input: VoucherInput }> {
  const code = codeRaw.trim().slice(0, 24);
  if (!/^[A-Za-z0-9-]{3,24}$/.test(code)) throw new BookingError("That voucher code isn't valid.");
  const row = (await q.query<VoucherRow>(`SELECT id, code::text AS code, kind, percent_off, amount_off, min_spend_pkr, max_uses, starts_on::text AS starts_on, ends_on::text AS ends_on, is_active FROM vouchers WHERE code = $1 ${opts.lock ? "FOR UPDATE" : ""}`, [code])).rows[0];
  if (!row || !row.is_active) throw new BookingError("That voucher code isn't valid.");
  const today = localDate(new Date());
  if (row.starts_on && today < row.starts_on) throw new BookingError("That voucher isn't active yet.");
  if (row.ends_on && today > row.ends_on) throw new BookingError("That voucher has expired.");
  const u = await voucherUsage(q, row.id);
  if (row.kind === "gift") {
    if (row.amount_off! - u.used <= 0) throw new BookingError("This gift voucher has been fully used.");
  } else if (row.max_uses !== null && u.n >= row.max_uses) throw new BookingError("That voucher has already been used the maximum number of times.");
  const input: VoucherInput = {
    code: row.code, kind: row.kind, minSpend: row.min_spend_pkr || undefined,
    percent: row.percent_off ?? undefined, amount: row.kind === "gift" ? row.amount_off! - u.used : row.amount_off ?? undefined,
  };
  return { row, input };
}

export async function customerLoyalty(q: Queryable, phone: string | null, email: string | null) {
  if (!phone || !email) return { customerId: null as string | null, visits: 0, hasActiveReward: false };
  const c = (await q.query<{ id: string }>("SELECT id FROM customers WHERE phone = $1 AND email = $2 ORDER BY created_at LIMIT 1", [phone, email])).rows[0];
  if (!c) return { customerId: null, visits: 0, hasActiveReward: false };
  const r = (await q.query<{ visits: number; active: boolean }>(
    `SELECT count(*) FILTER (WHERE status = 'completed')::int AS visits,
            bool_or(loyalty_applied AND status IN ('held','payment_submitted','confirmed')) IS TRUE AS active
       FROM appointments WHERE customer_id = $1`, [c.id])).rows[0];
  return { customerId: c.id, visits: r.visits, hasActiveReward: r.active };
}

export async function loadPackage(q: Queryable, id: number): Promise<PkgInput | null> {
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) return null;
  const p = (await q.query<{ id: number; name: string; price_pkr: number }>("SELECT id, name, price_pkr FROM service_packages WHERE id = $1 AND is_active", [id])).rows[0];
  if (!p) return null;
  const items = (await q.query<{ service_id: number }>("SELECT service_id FROM service_package_items WHERE package_id = $1", [id])).rows;
  return { id: p.id, name: p.name, price: p.price_pkr, serviceIds: items.map((x) => x.service_id) };
}

export interface PublicPackage { id: number; name: string; description: string | null; price: number; regular: number; saving: number; duration: number; services: { id: number; name: string; price: number; slug: string }[] }

/** Active packages whose every service is currently bookable online (otherwise the package can't be sold). */
export async function listPackages(q: Queryable): Promise<PublicPackage[]> {
  const { rows } = await q.query<{ pid: number; pname: string; pdesc: string | null; pprice: number; sid: number; sname: string; sprice: number; sslug: string; dur: number; ok: boolean }>(
    `SELECT p.id AS pid, p.name AS pname, p.description AS pdesc, p.price_pkr AS pprice, s.id AS sid, s.name AS sname, COALESCE(s.price_pkr,0) AS sprice, s.slug AS sslug, s.duration_min AS dur,
            (s.is_active AND s.online_bookable AND s.price_pkr IS NOT NULL) AS ok
       FROM service_packages p JOIN service_package_items i ON i.package_id = p.id JOIN services s ON s.id = i.service_id
      WHERE p.is_active ORDER BY p.sort_order, p.id, s.sort_order, s.id`);
  const map = new Map<number, PublicPackage & { ok: boolean }>();
  for (const r of rows) {
    let p = map.get(r.pid);
    if (!p) { p = { id: r.pid, name: r.pname, description: r.pdesc, price: r.pprice, regular: 0, saving: 0, duration: 0, services: [], ok: true }; map.set(r.pid, p); }
    p.services.push({ id: r.sid, name: r.sname, price: r.sprice, slug: r.sslug }); p.regular += r.sprice; p.duration += r.dur; p.ok = p.ok && r.ok;
  }
  return [...map.values()].filter((p) => p.ok && p.services.length >= 2 && p.regular > p.price).map(({ ok, ...p }) => ({ ...p, saving: p.regular - p.price }));
}

export interface Perks { memberPlan: { name: string; percent: number } | null; birthday: { percent: number } | null }

/** Membership and birthday offer for this customer on this date. Both can be switched off by the owner. */
export async function customerPerks(q: Queryable, phone: string | null, email: string | null, date?: string | null): Promise<Perks> {
  const none: Perks = { memberPlan: null, birthday: null };
  if (!phone || !email) return none;
  const c = (await q.query<{ id: string; bd: string | null }>("SELECT id, birthday::text AS bd FROM customers WHERE phone = $1 AND email = $2 ORDER BY created_at LIMIT 1", [phone, email])).rows[0];
  if (!c) return none;
  const st = Object.fromEntries((await q.query<{ key: string; value: any }>("SELECT key, value FROM settings WHERE key LIKE 'membership.%' OR key LIKE 'birthday.%'")).rows.map((r) => [r.key, r.value]));
  const day = date ?? localDate(new Date());
  let memberPlan: Perks["memberPlan"] = null;
  if (st["membership.enabled"] !== false) {
    const m = (await q.query<{ name: string; percent: number }>("SELECT p.name, p.percent FROM memberships m JOIN membership_plans p ON p.id = m.plan_id WHERE m.customer_id = $1 AND m.starts_on <= $2::date AND m.ends_on >= $2::date ORDER BY p.percent DESC LIMIT 1", [c.id, day])).rows[0];
    if (m) memberPlan = { name: m.name, percent: m.percent };
  }
  let birthday: Perks["birthday"] = null;
  const bp = Number(st["birthday.percent"] ?? 0), win = Math.max(0, Number(st["birthday.window_days"] ?? 7));
  if (st["birthday.enabled"] === true && bp > 0 && c.bd) {
    const [, bm, bdd] = c.bd.split("-").map(Number); const y = Number(day.slice(0, 4));
    // distance in days from the booking date to this year's birthday (also checks the neighbouring years for the new-year edge)
    const near = [y - 1, y, y + 1].some((yy) => Math.abs((Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) - Date.UTC(yy, bm - 1, bdd)) / 86_400_000) <= win);
    if (near) {
      const used = (await q.query<{ n: number }>("SELECT count(*)::int n FROM appointments WHERE customer_id = $1 AND status IN ('held','payment_submitted','confirmed','completed') AND discount_lines @> '[{\"key\":\"birthday\"}]'::jsonb AND abs(extract(epoch FROM (starts_at - $2::timestamptz)) / 86400) <= 200", [c.id, day + "T12:00:00+05:00"])).rows[0].n;
      if (used === 0) birthday = { percent: bp };
    }
  }
  return { memberPlan, birthday };
}

export interface Quote {
  pricing: Pricing; notes: string[]; voucherId: number | null; loyaltyApplied: boolean;
  loyalty: { visits: number; every: number; stamps: number; untilReward: number; nextIsReward: boolean } | null;
}

/**
 * Everything the customer is shown, and everything createHold stores, comes from this one function.
 * Voucher problems throw a BookingError the wizard shows beside the voucher field.
 */
export async function buildQuote(q: Queryable, i: {
  services: { id: number; price: number }[]; packageId?: number | null; voucherCode?: string | null; phone: string | null; email: string | null; lock?: boolean;
  /** local date (YYYY-MM-DD) and time (HH:MM) of the chosen slot; without them no quiet-hour offer is applied */
  date?: string | null; time?: string | null;
}): Promise<Quote> {
  const cfg = await getOfferConfig(q);
  const slow = i.date && i.time ? slowHourMatch(await loadSlowRules(q), weekdayOf(i.date), minutesOf(i.time), i.services) : null;
  if (slow) { const n = extraNote(slow.percent, cfg.defaultPercent, cfg.stacking); if (n) slow.label = `${slow.label.replace(/ \(\d+% off\)$/, "")} (${slow.percent}% off: ${n})`; }
  const perks = await customerPerks(q, i.phone, i.email, i.date);
  const [pkg, v, loy] = await Promise.all([
    i.packageId ? loadPackage(q, i.packageId) : Promise.resolve(null),
    i.voucherCode?.trim() ? loadVoucher(q, i.voucherCode, { lock: i.lock }) : Promise.resolve(null),
    cfg.loyaltyEnabled ? customerLoyalty(q, i.phone, i.email) : Promise.resolve(null),
  ]);
  const prog = loy ? loyaltyProgress(loy.visits, cfg.loyaltyEvery) : null;
  const rewardNow = !!(loy && prog && prog.nextIsReward && !loy.hasActiveReward && cfg.loyaltyPercent > 0);
  const pricing = computePricing({
    services: i.services, pkg, stacking: cfg.stacking, advance: cfg.advance, voucher: v?.input ?? null,
    defaultOffer: cfg.defaultPercent > 0 ? { percent: cfg.defaultPercent, label: `${cfg.defaultLabel} (${cfg.defaultPercent}% off)` } : null,
    slowHour: slow,
    member: perks.memberPlan ? { percent: perks.memberPlan.percent, label: `${perks.memberPlan.name} member (${perks.memberPlan.percent}% off)` } : null,
    birthday: perks.birthday ? { percent: perks.birthday.percent, label: `Birthday gift (${perks.birthday.percent}% off)` } : null,
    loyalty: rewardNow ? { percent: cfg.loyaltyPercent, label: `Loyalty reward · visit ${loy!.visits + 1} (${cfg.loyaltyPercent}% off)` } : null,
  });
  const notes: string[] = [];
  if (v && !pricing.lines.some((l) => l.key === "voucher")) notes.push(`Voucher ${v.row.code} wasn't used: ${cfg.stacking === "best" ? "another offer gives you a bigger saving (only the best offer applies)" : "the advance can't be discounted"}. It stays valid for next time.`);
  if (loy && prog?.nextIsReward && loy.hasActiveReward) notes.push("Your loyalty reward is already used on another upcoming booking.");
  return {
    pricing, notes, voucherId: pricing.lines.some((l) => l.key === "voucher") ? v!.row.id : null,
    loyaltyApplied: pricing.lines.some((l) => l.key === "loyalty"),
    loyalty: loy && prog ? { visits: loy.visits, every: prog.every, stamps: prog.stamps, untilReward: prog.untilReward, nextIsReward: rewardNow } : null,
  };
}
