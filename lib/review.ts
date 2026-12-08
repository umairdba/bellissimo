import { pool, type Queryable } from "./db";
import { BookingError } from "./errors";
import { fmtDate, fmtTime } from "./time";

export const METHODS = ["bank_transfer", "easypaisa", "jazzcash", "cash"] as const;

/**
 * Customer says they sent their receipt on WhatsApp: held -> payment_submitted.
 * The slot stays reserved for booking.review_hours (capped at the appointment start) while an admin verifies.
 * Returns an error message, or null on success. Idempotent for a double tap.
 */
export async function markPaymentSent(token: string): Promise<string | null> {
  return pool.tx(async (q) => {
    await q.query("SELECT expire_stale_holds()");
    const { rows } = await q.query<{ id: string; status: string; advance_pkr: number }>(
      "SELECT id, status, advance_pkr FROM appointments WHERE access_token = $1 FOR UPDATE", [token]);
    const a = rows[0];
    if (!a) return "Booking not found.";
    if (a.status === "payment_submitted") return null;
    if (a.status === "expired") return "Your 15-minute window has ended and the time slot was released. Please make a new booking, or WhatsApp us if you have already paid.";
    if (a.status !== "held") return "This booking can no longer be changed.";
    const { rows: cfg } = await q.query<{ value: number }>("SELECT value FROM settings WHERE key = 'booking.review_hours'");
    const hours = Number(cfg[0]?.value ?? 24);
    await q.query(
      "UPDATE appointments SET status = 'payment_submitted', hold_expires_at = LEAST(now() + make_interval(hours => $2), starts_at) WHERE id = $1", [a.id, hours]);
    await q.query("INSERT INTO payments (appointment_id, kind, amount_pkr, status, submitted_at) VALUES ($1, 'advance', $2, 'submitted', now())", [a.id, a.advance_pkr]);
    return null;
  });
}

export interface ConfirmInput { appointmentId: string; method: string; reference?: string | null }

/** Core of "advance received" inside an existing transaction (also used by staff-made bookings). */
export async function confirmInTx(q: Queryable, adminId: string, input: ConfirmInput): Promise<{ reference: string }> {
  if (!(METHODS as readonly string[]).includes(input.method)) throw new BookingError("Please choose the payment method.");
  const ref = (input.reference ?? "").trim().slice(0, 60) || null;
  const { rows } = await q.query<any>(
    `SELECT a.id, a.reference, a.status, a.starts_at, a.total_pkr, a.advance_pkr, a.subtotal_pkr, a.discount_lines, c.full_name, c.email, st.display_name AS staff
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN staff st ON st.id = a.staff_id
      WHERE a.id = $1 AND a.status IN ('held','payment_submitted','expired') FOR UPDATE OF a`, [input.appointmentId]);
  const r = rows[0];
  if (!r) throw new BookingError("This booking is no longer awaiting confirmation.");
  if (new Date(r.starts_at).getTime() < Date.now()) throw new BookingError("This appointment time has already passed, so it can't be confirmed. Reject it, or book a new time with the customer.");
  const pay = await q.query<{ id: string }>("SELECT id FROM payments WHERE appointment_id = $1 AND kind = 'advance' AND status = 'submitted' LIMIT 1", [r.id]);
  let paymentId = pay.rows[0]?.id;
  if (!paymentId) {
    paymentId = (await q.query<{ id: string }>(
      "INSERT INTO payments (appointment_id, kind, amount_pkr, status, submitted_at) VALUES ($1, 'advance', $2, 'submitted', now()) RETURNING id", [r.id, r.advance_pkr])).rows[0].id;
  }
  // If the hold had lapsed and someone else took the slot, this UPDATE violates the exclusion constraint (23P01).
  await q.query("UPDATE appointments SET status = 'confirmed', hold_expires_at = NULL WHERE id = $1", [r.id]);
  await q.query("UPDATE payments SET status = 'verified', method = $2, transaction_ref = $3, verified_by = $4, verified_at = now() WHERE id = $1", [paymentId, input.method, ref, adminId]);
  const svc = await q.query<{ name_snapshot: string; price_pkr: number }>(
    "SELECT name_snapshot, price_pkr FROM appointment_services WHERE appointment_id = $1 ORDER BY sort_order", [r.id]);
  const start = new Date(r.starts_at);
  const payload = {
    reference: r.reference, customer: r.full_name, staff: r.staff,
    services: svc.rows.map((x) => ({ name: x.name_snapshot, price: x.price_pkr })),
    date: fmtDate(start), time: fmtTime(start),
    subtotal: r.subtotal_pkr, discounts: r.discount_lines ?? [],
    total: r.total_pkr, advance: r.advance_pkr, remaining: r.total_pkr - r.advance_pkr,
    method: input.method, transactionRef: ref, status: "Advance Paid",
  };
  await q.query("INSERT INTO receipts (appointment_id, type, payload) VALUES ($1, 'advance', $2::jsonb)", [r.id, JSON.stringify(payload)]);
  // Queued only. Nothing is marked sent until an email provider accepts it.
  if (r.email) await q.query("INSERT INTO notifications (appointment_id, channel, recipient, template, status) VALUES ($1, 'email', $2, 'booking_confirmed', 'queued')", [r.id, r.email]);
  await q.query("INSERT INTO audit_log (actor_id, action, entity, entity_id, diff) VALUES ($1, 'booking.confirm', 'appointment', $2, $3::jsonb)",
    [adminId, r.id, JSON.stringify({ reference: r.reference, amount: r.advance_pkr, method: input.method, ref, from: r.status })]);
  return { reference: r.reference as string };
}

/** Maps constraint violations raised while confirming to messages an admin can act on. */
export function confirmError(e: any): never {
  if (e instanceof BookingError) throw e;
  if (e?.code === "23P01") throw new BookingError("That time slot has since been booked by someone else, so this booking can't be confirmed. Please contact the customer to rebook.");
  if (e?.code === "23505") throw new BookingError("This transaction reference has already been used to confirm another booking.");
  throw e;
}

/** Admin confirms the advance was received: appointment -> confirmed, payment -> verified, receipt issued. One transaction. */
export async function confirmBooking(adminId: string, input: ConfirmInput): Promise<{ reference: string }> {
  try { return await pool.tx((q) => confirmInTx(q, adminId, input)); } catch (e) { confirmError(e); }
}

/** Admin rejects (payment not found / wrong amount): slot released, reason stored for the customer. */
export async function rejectBooking(adminId: string, appointmentId: string, reasonRaw: string): Promise<void> {
  const reason = reasonRaw.trim().slice(0, 300) || "We could not verify your payment.";
  await pool.tx(async (q) => {
    const { rows } = await q.query<{ id: string; reference: string }>(
      "SELECT id, reference FROM appointments WHERE id = $1 AND status IN ('held','payment_submitted') FOR UPDATE", [appointmentId]);
    if (!rows[0]) throw new BookingError("This booking is no longer awaiting confirmation.");
    await q.query("UPDATE payments SET status = 'rejected', reject_reason = $2, verified_by = $3, verified_at = now() WHERE appointment_id = $1 AND status = 'submitted'", [appointmentId, reason, adminId]);
    await q.query("UPDATE appointments SET status = 'rejected', cancel_reason = $2, hold_expires_at = NULL WHERE id = $1", [appointmentId, reason]);
    await q.query("INSERT INTO audit_log (actor_id, action, entity, entity_id, diff) VALUES ($1, 'booking.reject', 'appointment', $2, $3::jsonb)",
      [adminId, appointmentId, JSON.stringify({ reference: rows[0].reference, reason })]);
  });
}
