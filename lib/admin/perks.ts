import { pool } from "../db";
import { BookingError } from "../errors";
import { audit, bool, friendly, int, isDate, text } from "./common";
import { localDate } from "../time";

const set = (q: any, key: string, value: unknown, by: string) =>
  q.query(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [key, JSON.stringify(value), by]);

const normPhone = (v: unknown) => { const s = String(v ?? "").replace(/[\s()-]/g, ""); return /^\+?[0-9]{10,15}$/.test(s) ? s : null; };

// ---------- switches ----------
export async function getPerkSettings() {
  const { rows } = await pool.query<{ key: string; value: any }>("SELECT key, value FROM settings WHERE key LIKE 'membership.%' OR key LIKE 'birthday.%' OR key LIKE 'waitlist.%'");
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { membership: v["membership.enabled"] !== false, birthday: v["birthday.enabled"] === true, birthdayPercent: Number(v["birthday.percent"] ?? 15), birthdayWindow: Number(v["birthday.window_days"] ?? 7), waitlist: v["waitlist.enabled"] !== false };
}
export async function savePerkSettings(adminId: string, f: Record<string, unknown>) {
  const percent = int(f.birthdayPercent, "Birthday discount", 1, 60), win = int(f.birthdayWindow, "Birthday window", 0, 30);
  await pool.tx(async (q) => {
    await set(q, "membership.enabled", bool(f.membership), adminId); await set(q, "birthday.enabled", bool(f.birthday), adminId);
    await set(q, "birthday.percent", percent, adminId); await set(q, "birthday.window_days", win, adminId); await set(q, "waitlist.enabled", bool(f.waitlist), adminId);
    await audit(q, adminId, "settings.perks", "settings", "perks", { membership: bool(f.membership), birthday: bool(f.birthday), waitlist: bool(f.waitlist) });
  });
}

// ---------- membership plans ----------
export interface PlanRow { id: number; name: string; description: string | null; percent: number; price: number; months: number; active: boolean; demo: boolean; members: number }
export async function listPlans(): Promise<PlanRow[]> {
  const { rows } = await pool.query<any>(`SELECT p.id, p.name, p.description, p.percent, p.price_pkr, p.months, p.is_active, p.is_demo,
      (SELECT count(*)::int FROM memberships m WHERE m.plan_id = p.id AND m.ends_on >= current_date AND m.starts_on <= current_date) AS members FROM membership_plans p ORDER BY p.is_active DESC, p.price_pkr, p.id`);
  return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, percent: r.percent, price: r.price_pkr, months: r.months, active: r.is_active, demo: r.is_demo, members: r.members }));
}
export async function savePlan(adminId: string, id: number | null, f: Record<string, unknown>) {
  const name = text(f.name, 60); if (!name) throw new BookingError("Give the plan a name.");
  const percent = int(f.percent, "Discount", 1, 60), price = int(f.price, "Price", 0, 1_000_000), months = int(f.months, "Months", 1, 36);
  const description = text(f.description, 240) || null, active = bool(f.active);
  try {
    await pool.tx(async (q) => {
      let rid = id;
      if (id) { const r = await q.query("UPDATE membership_plans SET name=$2, description=$3, percent=$4, price_pkr=$5, months=$6, is_active=$7 WHERE id=$1 RETURNING id", [id, name, description, percent, price, months, active]); if (!r.rows.length) throw new BookingError("That plan was not found."); }
      else rid = (await q.query<{ id: number }>("INSERT INTO membership_plans (name, description, percent, price_pkr, months, is_active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [name, description, percent, price, months, active])).rows[0].id;
      await audit(q, adminId, id ? "plan.update" : "plan.create", "membership_plan", rid!, { name, percent, price, months });
    });
  } catch (e) { friendly(e); }
}

/** Sells a membership to an existing customer found by phone. Starts today, or when the current one ends (so renewals add on). */
export async function sellMembership(adminId: string, f: Record<string, unknown>, today = localDate(new Date())) {
  const phone = normPhone(f.phone); if (!phone) throw new BookingError("Enter the customer's phone number.");
  const planId = int(f.planId, "Plan", 1, 2_147_483_647);
  return pool.tx(async (q) => {
    const plan = (await q.query<{ id: number; name: string; price_pkr: number; months: number; is_active: boolean }>("SELECT id, name, price_pkr, months, is_active FROM membership_plans WHERE id = $1", [planId])).rows[0];
    if (!plan || !plan.is_active) throw new BookingError("That plan isn't available.");
    const cs = (await q.query<{ id: string; full_name: string }>("SELECT id, full_name FROM customers WHERE phone = $1 ORDER BY created_at", [phone])).rows;
    if (cs.length === 0) throw new BookingError("No customer has that phone number yet. They need one booking (or a walk-in entry) first.");
    const c = cs[0];
    const paid = f.paid === "" || f.paid == null ? plan.price_pkr : int(f.paid, "Amount paid", 0, 1_000_000);
    const cur = (await q.query<{ e: string | null }>("SELECT max(ends_on)::text e FROM memberships WHERE customer_id = $1 AND plan_id = $2 AND ends_on >= $3::date", [c.id, plan.id, today])).rows[0].e;
    const start = cur && cur > today ? cur : today;
    await q.query("INSERT INTO memberships (customer_id, plan_id, starts_on, ends_on, paid_pkr) VALUES ($1,$2,$3::date,($3::date + ($4 || ' months')::interval)::date,$5)", [c.id, plan.id, start, plan.months, paid]);
    await audit(q, adminId, "membership.sell", "customer", c.id, { plan: plan.name, paid });
    return { name: c.full_name, plan: plan.name };
  });
}
export async function listMembers() {
  const { rows } = await pool.query<any>(`SELECT m.id, c.full_name, c.phone, p.name AS plan, p.percent, m.starts_on::text AS starts_on, m.ends_on::text AS ends_on, m.paid_pkr, (m.ends_on >= current_date AND m.starts_on <= current_date) AS active, m.is_demo
      FROM memberships m JOIN customers c ON c.id = m.customer_id JOIN membership_plans p ON p.id = m.plan_id ORDER BY m.ends_on DESC, m.id DESC LIMIT 200`);
  return rows as { id: number; full_name: string; phone: string; plan: string; percent: number; starts_on: string; ends_on: string; paid_pkr: number; active: boolean; is_demo: boolean }[];
}

// ---------- birthdays ----------
export async function setBirthday(adminId: string, phoneRaw: unknown, date: unknown) {
  const phone = normPhone(phoneRaw); if (!phone) throw new BookingError("Enter the customer's phone number.");
  const d = String(date ?? "").trim();
  if (d && (!isDate(d) || d > localDate(new Date()))) throw new BookingError("Enter the birthday as a date in the past.");
  return pool.tx(async (q) => {
    const r = await q.query("UPDATE customers SET birthday = $2::date WHERE phone = $1 RETURNING id", [phone, d || null]);
    if (r.rows.length === 0) throw new BookingError("No customer has that phone number.");
    await audit(q, adminId, "customer.birthday", "customer", (r.rows[0] as { id: string }).id, { set: !!d });
    return r.rows.length;
  });
}
/** Customers whose birthday falls in the next `days` days (month and day only). */
export async function upcomingBirthdays(days = 14, today = localDate(new Date())) {
  const { rows } = await pool.query<{ id: string; full_name: string; phone: string; bd: string; in_days: number }>(
    `SELECT id, full_name, phone, birthday::text AS bd,
            ((make_date(extract(year FROM $1::date)::int + CASE WHEN make_date(extract(year FROM $1::date)::int, extract(month FROM birthday)::int, LEAST(extract(day FROM birthday)::int, 28)) < $1::date THEN 1 ELSE 0 END, extract(month FROM birthday)::int, LEAST(extract(day FROM birthday)::int, 28))) - $1::date) AS in_days
       FROM customers WHERE birthday IS NOT NULL ORDER BY in_days, full_name`, [today]);
  return rows.filter((r) => r.in_days <= days);
}

// ---------- waitlist ----------
export interface WaitRow { id: number; full_name: string; phone: string; service: string | null; want_date: string; from: string | null; to: string | null; note: string | null; status: string; created_at: string; demo: boolean }
export async function joinWaitlist(f: Record<string, unknown>, today = localDate(new Date())) {
  const on = (await pool.query<{ value: any }>("SELECT value FROM settings WHERE key = 'waitlist.enabled'")).rows[0]?.value !== false;
  if (!on) throw new BookingError("The waiting list isn't open right now.");
  const name = text(f.name, 80); if (name.length < 2) throw new BookingError("Please enter your name.");
  const phone = normPhone(f.phone); if (!phone) throw new BookingError("Please enter a valid mobile number, for example 03001234567.");
  const date = String(f.date ?? ""); if (!isDate(date) || date < today) throw new BookingError("Choose a date that hasn't passed.");
  const sid = Number(f.serviceId); if (!Number.isInteger(sid) || sid <= 0) throw new BookingError("Choose a service.");
  const from = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(f.from ?? "")) ? String(f.from) : null, to = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(f.to ?? "")) ? String(f.to) : null;
  if (from && to && to <= from) throw new BookingError("The latest time must be after the earliest time.");
  const note = text(f.note, 200) || null;
  return pool.tx(async (q) => {
    if ((await q.query("SELECT 1 FROM services WHERE id = $1 AND is_active AND online_bookable", [sid])).rows.length === 0) throw new BookingError("That service can't be requested online.");
    if ((await q.query<{ n: number }>("SELECT count(*)::int n FROM waitlist WHERE phone = $1 AND status = 'waiting'", [phone])).rows[0].n >= 3) throw new BookingError("You're already on the waiting list three times. We'll message you when a time opens.");
    return (await q.query<{ id: number }>("INSERT INTO waitlist (full_name, phone, service_id, want_date, from_time, to_time, note) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id", [name, phone, sid, date, from, to, note])).rows[0].id;
  });
}
export async function listWaitlist(status: string = "waiting"): Promise<WaitRow[]> {
  const { rows } = await pool.query<any>(`SELECT w.id, w.full_name, w.phone, s.name AS service, w.want_date::text AS want_date, to_char(w.from_time,'HH24:MI') AS "from", to_char(w.to_time,'HH24:MI') AS "to", w.note, w.status, w.created_at::text AS created_at, w.is_demo
      FROM waitlist w LEFT JOIN services s ON s.id = w.service_id WHERE ($1 = 'all' OR w.status = $1) ORDER BY w.want_date, w.created_at LIMIT 300`, [status]);
  return rows.map((r) => ({ ...r, demo: r.is_demo }));
}
export async function setWaitStatus(adminId: string, id: number, status: string) {
  if (!["waiting", "notified", "booked", "cancelled"].includes(status)) throw new BookingError("Unknown status.");
  await pool.tx(async (q) => {
    const r = await q.query("UPDATE waitlist SET status = $2 WHERE id = $1 RETURNING id", [id, status]);
    if (r.rows.length === 0) throw new BookingError("That request was not found.");
    await audit(q, adminId, "waitlist.status", "waitlist", id, { status });
  });
}
export async function waitingCount() { return (await pool.query<{ n: number }>("SELECT count(*)::int n FROM waitlist WHERE status = 'waiting' AND want_date >= current_date")).rows[0].n; }
