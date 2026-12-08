import { pool } from "../db";
import { BookingError } from "../errors";
import { normalisePhone } from "../booking";
import { audit, bool, friendly, hhmm, int, text } from "./common";
import { minutesOf } from "../time";

const set = (q: any, key: string, value: unknown, by: string) =>
  q.query(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [key, JSON.stringify(value), by]);
const url = (v: unknown, host: RegExp, label: string) => {
  const s = text(v, 200); if (!s) return undefined;
  if (!/^https:\/\//.test(s) || !host.test(s)) throw new BookingError(`${label} must be a full https:// link.`);
  return s;
};

export async function saveProfile(adminId: string, f: Record<string, unknown>) {
  const tagline = text(f.tagline, 120), address = text(f.address, 300), email = text(f.email, 160).toLowerCase();
  const phone = normalisePhone(String(f.phone ?? ""));
  if (tagline.length < 2) throw new BookingError("Please enter the tagline.");
  if (address.length < 8) throw new BookingError("Please enter the full address.");
  if (!phone) throw new BookingError("Please enter a valid salon phone number.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BookingError("Please enter a valid salon email.");
  const social = { facebook: url(f.facebook, /facebook\.com/i, "Facebook"), instagram: url(f.instagram, /instagram\.com/i, "Instagram") };
  try {
    await pool.tx(async (q) => {
      await set(q, "salon.tagline", tagline, adminId); await set(q, "salon.social", social, adminId);
      await q.query("UPDATE branches SET address = $1, phone = $2, email = $3 WHERE id = (SELECT min(id) FROM branches WHERE is_active)", [address, phone, email]);
      await audit(q, adminId, "settings.profile", "settings", "salon", { tagline, address, phone, email, social });
    });
  } catch (e) { friendly(e); }
}

/** days: weekday ("0".."6", Sunday=0) -> [open, close] or absent when closed. */
export async function saveHours(adminId: string, f: Record<string, unknown>) {
  const days: Record<string, [string, string]> = {};
  for (let d = 0; d < 7; d++) {
    if (!bool(f[`open_${d}`])) continue;
    const a = hhmm(f[`from_${d}`], "Opening time"), b = hhmm(f[`to_${d}`], "Closing time");
    if (minutesOf(b) <= minutesOf(a)) throw new BookingError("Closing time must be after opening time.");
    days[String(d)] = [a, b];
  }
  if (Object.keys(days).length === 0) throw new BookingError("At least one day must be open.");
  await pool.tx(async (q) => { await set(q, "salon.hours", { verified: true, days }, adminId); await audit(q, adminId, "settings.hours", "settings", "salon.hours", { days }); });
}

export async function saveBookingRules(adminId: string, f: Record<string, unknown>) {
  const advance = int(f.advance, "Advance amount", 1, 100_000);
  const hold = int(f.hold, "Payment window (minutes)", 5, 120);
  const review = int(f.review, "Review time (hours)", 1, 168);
  const interval = int(f.interval, "Time-slot spacing", 5, 120);
  if (![5, 10, 15, 20, 30, 45, 60, 120].includes(interval)) throw new BookingError("Time-slot spacing must be 5, 10, 15, 20, 30, 45 or 60 minutes.");
  const lead = int(f.lead, "Minimum notice (minutes)", 0, 2880);
  const quickLead = int(f.quickLead ?? 30, "Right-now notice (minutes)", 30, 240); // never under 30: the stylist needs time to prepare
  const maxDays = int(f.maxDays, "Book how many days ahead", 1, 365);
  let policy = text(f.policy, 1000);
  if (policy.length < 10) throw new BookingError("Please enter the booking policy text.");
  await pool.tx(async (q) => {
    const old = Number((await q.query<{ value: number }>("SELECT value FROM settings WHERE key = 'booking.advance_pkr'")).rows[0]?.value ?? advance);
    const oldPolicy = (await q.query<{ value: string }>("SELECT value FROM settings WHERE key = 'booking.policy_text'")).rows[0]?.value ?? "";
    // keep the policy sentence honest: if it quoted the old advance and the admin didn't touch it, update the figure
    if (old !== advance && policy === oldPolicy && policy.includes(`Rs. ${old}`)) policy = policy.split(`Rs. ${old}`).join(`Rs. ${advance}`);
    await set(q, "booking.advance_pkr", advance, adminId); await set(q, "booking.hold_minutes", hold, adminId); await set(q, "booking.review_hours", review, adminId);
    await set(q, "booking.slot_interval_min", interval, adminId); await set(q, "booking.min_lead_minutes", lead, adminId); await set(q, "booking.max_advance_days", maxDays, adminId); await set(q, "booking.quick_lead_min", quickLead, adminId);
    await set(q, "booking.policy_text", policy, adminId);
    await audit(q, adminId, "settings.booking", "settings", "booking", { advance, hold, review, interval, lead, maxDays, advanceBefore: old });
  });
}

export async function savePayments(adminId: string, f: Record<string, unknown>) {
  const bank = { enabled: bool(f.bank_on), bank: text(f.bank_name, 80), account_title: text(f.bank_title, 80), iban: text(f.bank_iban, 40).replace(/\s+/g, "").toUpperCase() };
  const easy = { enabled: bool(f.ep_on), number: text(f.ep_number, 20), account_title: text(f.ep_title, 80) };
  const jazz = { enabled: bool(f.jc_on), number: text(f.jc_number, 20), account_title: text(f.jc_title, 80) };
  if (!bank.enabled && !easy.enabled && !jazz.enabled) throw new BookingError("Enable at least one payment method.");
  if (bank.enabled && (!bank.bank || !bank.account_title || !/^[A-Z0-9]{8,34}$/.test(bank.iban))) throw new BookingError("Bank transfer needs the bank name, account title and a valid IBAN / account number.");
  for (const [w, label] of [[easy, "Easypaisa"], [jazz, "JazzCash"]] as const) {
    if (!w.enabled) continue;
    const n = normalisePhone(w.number);
    if (!n || !w.account_title) throw new BookingError(`${label} needs a valid mobile number and the account title.`);
    w.number = "0" + n.slice(3); // stored as 03XXXXXXXXX
  }
  const wa = normalisePhone(String(f.whatsapp ?? ""));
  if (!wa) throw new BookingError("Please enter a valid WhatsApp number, e.g. 0300 0000001.");
  await pool.tx(async (q) => {
    await set(q, "payment.methods", { placeholder: false, bank_transfer: bank, easypaisa: easy, jazzcash: jazz }, adminId);
    await set(q, "payment.whatsapp", { number: wa.slice(1), placeholder: false }, adminId);
    await audit(q, adminId, "settings.payments", "settings", "payment", { bank: bank.enabled, easypaisa: easy.enabled, jazzcash: jazz.enabled, whatsapp: wa.slice(1) });
  });
}

export async function readAll() {
  const [s, b] = await Promise.all([
    pool.query<{ key: string; value: any }>("SELECT key, value FROM settings"),
    pool.query<{ address: string; phone: string; email: string }>("SELECT address, phone, email FROM branches WHERE is_active ORDER BY id LIMIT 1"),
  ]);
  return { v: Object.fromEntries(s.rows.map((r) => [r.key, r.value])) as Record<string, any>, branch: b.rows[0] };
}
