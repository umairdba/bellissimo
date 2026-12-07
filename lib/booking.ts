import { pool, type Queryable } from "./db";
import { getAvailability } from "./availability";
import { BookingError } from "./errors";
import { atLocal, localDate } from "./time";
import { buildQuote } from "./offers";
import type { DiscountLine } from "./pricing";

export interface HoldInput {
  serviceIds: number[];
  staffId: number | null;
  quick?: boolean; // chosen through "book right now" (shorter notice)
  date: string;   // local YYYY-MM-DD
  time: string;   // local HH:MM
  name: string;
  phone: string;
  email: string;
  notes?: string;
  packageId?: number | null;
  voucher?: string | null;
}

/** Normalise Pakistani mobile formats to +923XXXXXXXXX. Returns null if invalid. */
export function normalisePhone(raw: string): string | null {
  const d = raw.replace(/[\s\-().]/g, "");
  let n: string | null = null;
  if (/^\+?92\d{10}$/.test(d)) n = "+" + d.replace(/^\+/, "");
  else if (/^0\d{10}$/.test(d)) n = "+92" + d.slice(1);
  else if (/^\+\d{10,15}$/.test(d)) n = d;
  return n;
}

const clean = (s: string, max: number) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);

export function validateHold(i: HoldInput) {
  const name = clean(i.name, 120);
  const email = clean(i.email, 160).toLowerCase();
  const phone = normalisePhone(i.phone);
  if (name.length < 2) throw new BookingError("Please enter your full name.");
  if (!phone) throw new BookingError("Please enter a valid mobile number, e.g. 0300 0000001.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BookingError("Please enter a valid email address.");
  if (!/^\d{2}:\d{2}$/.test(i.time)) throw new BookingError("Please choose a time.");
  return { name, email, phone, notes: clean(i.notes ?? "", 500) || null };
}

/** Releases holds whose timer ran out. Safe to call any time. */
export const expireHolds = (q: Queryable = pool) => q.query("SELECT expire_stale_holds()");

/** One customer record per person: same mobile number + email = same customer (name is refreshed to the latest spelling). */
export async function findOrCreateCustomer(q: Queryable, v: { name: string; phone: string; email: string }): Promise<string> {
  const found = await q.query<{ id: string }>("SELECT id FROM customers WHERE phone = $1 AND email = $2 ORDER BY created_at LIMIT 1", [v.phone, v.email]);
  if (found.rows[0]) {
    await q.query("UPDATE customers SET full_name = $2 WHERE id = $1 AND full_name <> $2", [found.rows[0].id, v.name]);
    return found.rows[0].id;
  }
  return (await q.query<{ id: string }>("INSERT INTO customers (full_name, phone, email) VALUES ($1, $2, $3) RETURNING id", [v.name, v.phone, v.email])).rows[0].id;
}

/**
 * Create a temporary reservation (status 'held'). Everything that matters is recomputed on the server:
 * services, prices, durations, the advance amount, and slot validity. The DB exclusion constraint is the final guard.
 */
export async function createHold(input: HoldInput): Promise<{ token: string; reference: string }> {
  const v = validateHold(input);
  try {
    return await pool.tx(async (q) => {
      await expireHolds(q);
      const av = await getAvailability(q, { date: input.date, serviceIds: input.serviceIds, staffId: input.staffId, quick: input.quick === true });
      const slot = av.slots.find((s) => s.time === input.time);
      if (!slot) throw new BookingError("Sorry, that time has just been taken. Please choose another.");

      const staffId = input.staffId ?? slot.staffIds[0];
      if (!slot.staffIds.includes(staffId)) throw new BookingError("That stylist is not available at this time.");

      const startsAt = atLocal(input.date, input.time);
      const endsAt = new Date(startsAt.getTime() + av.durationMin * 60_000);
      const subtotal = av.services.reduce((n, s) => n + s.price_pkr, 0);
      if (subtotal <= 0) throw new BookingError("These services cannot be booked online. Please call the salon.");

      const holdMin = Number((await q.query<{ value: number }>("SELECT value FROM settings WHERE key = 'booking.hold_minutes'")).rows[0]?.value ?? 15);
      // discounts, voucher, package and loyalty are all decided here, on the server (the voucher row is locked so a single-use code can't be used twice at once)
      const quote = await buildQuote(q, { services: av.services.map((s) => ({ id: s.id, price: s.price_pkr })), packageId: input.packageId ?? null, voucherCode: input.voucher ?? null, phone: v.phone, email: v.email, lock: true, date: input.date, time: input.time });
      const { total, advance, discount, lines } = { ...quote.pricing, lines: quote.pricing.lines };

      const customerId = await findOrCreateCustomer(q, v);
      const { rows: a } = await q.query<{ id: string; reference: string; access_token: string }>(
        `INSERT INTO appointments (branch_id, customer_id, staff_id, starts_at, ends_at, status, hold_expires_at, total_pkr, advance_pkr, notes, subtotal_pkr, discount_pkr, discount_lines, loyalty_applied)
         VALUES ((SELECT branch_id FROM staff WHERE id = $3), $1, $2 ::int, $4, $5, 'held', now() + make_interval(mins => $6), $7, $8, $9, $10, $11, $12::jsonb, $13)
         RETURNING id, reference, access_token`,
        [customerId, staffId, staffId, startsAt.toISOString(), endsAt.toISOString(), holdMin, total, advance, v.notes, subtotal, discount, JSON.stringify(lines), quote.loyaltyApplied],
      );
      let order = 0;
      for (const s of av.services) {
        await q.query(
          `INSERT INTO appointment_services (appointment_id, service_id, name_snapshot, price_pkr, duration_min, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)`, [a[0].id, s.id, s.name, s.price_pkr, s.duration_min, order++]);
      }
      if (quote.voucherId) {
        const vl = lines.find((l) => l.key === "voucher")!;
        await q.query("INSERT INTO voucher_redemptions (appointment_id, voucher_id, customer_id, amount_pkr) VALUES ($1,$2,$3,$4)", [a[0].id, quote.voucherId, customerId, vl.amount]);
      }
      return { token: a[0].access_token, reference: a[0].reference };
    });
  } catch (e: any) {
    if (e?.code === "23P01") throw new BookingError("Sorry, that time has just been taken. Please choose another.");
    throw e;
  }
}

export interface BookingView {
  id: string; reference: string; status: string; startsAt: Date; endsAt: Date;
  holdExpiresAt: Date | null; total: number; advance: number; notes: string | null;
  subtotal: number; discountLines: DiscountLine[]; staffId: number; customerId: string; hasReview: boolean; pendingRequest: { kind: string; status: string } | null;
  customer: { name: string; phone: string; email: string };
  staffName: string;
  services: { id: number; name: string; price: number; duration: number }[];
  payment: { id: string; status: string; method: string; transactionRef: string | null; rejectReason: string | null } | null;
  receiptNo: string | null;
  hasFinalReceipt: boolean;
}

export async function getBookingByToken(token: string): Promise<BookingView | null> {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  await expireHolds();
  const { rows } = await pool.query<any>(
    `SELECT a.id, a.reference, a.status, a.starts_at, a.ends_at, a.hold_expires_at, a.total_pkr, a.advance_pkr, a.notes, a.subtotal_pkr, a.discount_lines, a.staff_id, a.customer_id,
            c.full_name, c.phone, c.email, st.display_name AS staff_name
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN staff st ON st.id = a.staff_id
      WHERE a.access_token = $1`, [token]);
  const a = rows[0];
  if (!a) return null;
  const [svc, pay, rc, extra] = await Promise.all([
    pool.query<any>("SELECT service_id, name_snapshot, price_pkr, duration_min FROM appointment_services WHERE appointment_id = $1 ORDER BY sort_order", [a.id]),
    pool.query<any>("SELECT id, status, method, transaction_ref, reject_reason FROM payments WHERE appointment_id = $1 AND kind = 'advance' ORDER BY created_at DESC LIMIT 1", [a.id]),
    pool.query<any>("SELECT receipt_no, type FROM receipts WHERE appointment_id = $1", [a.id]),
    pool.query<any>("SELECT (SELECT count(*) FROM reviews WHERE appointment_id = $1)::int AS reviews, (SELECT kind || '|' || status FROM reschedule_requests WHERE appointment_id = $1 ORDER BY created_at DESC LIMIT 1) AS req", [a.id]),
  ]);
  const p = pay.rows[0];
  return {
    id: a.id, reference: a.reference, status: a.status,
    startsAt: new Date(a.starts_at), endsAt: new Date(a.ends_at),
    holdExpiresAt: a.hold_expires_at ? new Date(a.hold_expires_at) : null,
    total: a.total_pkr, advance: a.advance_pkr, notes: a.notes,
    subtotal: a.subtotal_pkr, discountLines: a.discount_lines ?? [], staffId: a.staff_id, customerId: a.customer_id,
    hasReview: extra.rows[0].reviews > 0,
    pendingRequest: extra.rows[0].req ? { kind: extra.rows[0].req.split("|")[0], status: extra.rows[0].req.split("|")[1] } : null,
    customer: { name: a.full_name, phone: a.phone, email: a.email },
    staffName: a.staff_name,
    services: svc.rows.map((s: any) => ({ id: s.service_id, name: s.name_snapshot, price: s.price_pkr, duration: s.duration_min })),
    payment: p ? { id: p.id, status: p.status, method: p.method, transactionRef: p.transaction_ref, rejectReason: p.reject_reason } : null,
    receiptNo: rc.rows.find((r: any) => r.type === 'advance')?.receipt_no ?? null,
    hasFinalReceipt: rc.rows.some((r: any) => r.type === 'final'),
  };
}
