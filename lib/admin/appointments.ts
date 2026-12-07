import { pool, type Queryable } from "../db";
import { BookingError } from "../errors";
import { getAvailability } from "../availability";
import { expireHolds, findOrCreateCustomer, normalisePhone } from "../booking";
import { confirmError, confirmInTx, METHODS } from "../review";
import { atLocal, fmtDate, fmtTime } from "../time";
import { audit, friendly, isDate, text } from "./common";

export const ACTIVE = ["held", "payment_submitted", "confirmed"] as const;

export interface ApptRow {
  id: string; reference: string; status: string; source: string; starts_at: string; ends_at: string; total_pkr: number; advance_pkr: number;
  full_name: string; phone: string; email: string; staff: string; staff_id: number; services: string; notes: string | null;
}
const BASE = `SELECT a.id, a.reference, a.status, a.source, a.starts_at, a.ends_at, a.total_pkr, a.advance_pkr, a.notes, a.staff_id,
    c.full_name, c.phone, c.email, st.display_name AS staff,
    (SELECT string_agg(name_snapshot, ', ' ORDER BY sort_order) FROM appointment_services WHERE appointment_id = a.id) AS services
  FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN staff st ON st.id = a.staff_id`;

export async function listAppointments(f: { from?: string; to?: string; status?: string; q?: string; limit?: number; archived?: boolean }) {
  await expireHolds();
  const where: string[] = [f.archived ? "a.archived_at IS NOT NULL" : "a.archived_at IS NULL"], p: unknown[] = [];
  if (f.from && isDate(f.from)) { p.push(atLocal(f.from, "00:00").toISOString()); where.push(`a.starts_at >= $${p.length}`); }
  if (f.to && isDate(f.to)) { p.push(new Date(atLocal(f.to, "00:00").getTime() + 86_400_000).toISOString()); where.push(`a.starts_at < $${p.length}`); }
  if (f.status && ["held", "payment_submitted", "confirmed", "completed", "cancelled", "rejected", "expired", "no_show"].includes(f.status)) { p.push(f.status); where.push(`a.status = $${p.length}::appointment_status`); }
  const q = (f.q ?? "").trim().slice(0, 80);
  if (q) { p.push(`%${q.replace(/[\\%_]/g, "\\$&")}%`); where.push(`(c.full_name ILIKE $${p.length} OR c.phone ILIKE $${p.length} OR a.reference ILIKE $${p.length} OR c.email::text ILIKE $${p.length})`); }
  p.push(Math.min(f.limit ?? 200, 500));
  return (await pool.query<ApptRow>(`${BASE} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY a.starts_at DESC LIMIT $${p.length}`, p)).rows;
}

export async function getAppointment(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  await expireHolds();
  const a = (await pool.query<ApptRow & { subtotal_pkr: number; discount_lines: { label: string; amount: number }[]; access_token: string; cancel_reason: string | null; hold_expires_at: string | null; customer_id: string; created_at: string }>(
    `${BASE.replace("a.notes,", "a.notes, a.subtotal_pkr, a.discount_lines, a.access_token, a.cancel_reason, a.hold_expires_at, a.customer_id, a.created_at,")} WHERE a.id = $1`, [id])).rows[0];
  if (!a) return null;
  const [services, payments, receipts, history] = await Promise.all([
    pool.query<{ service_id: number; name_snapshot: string; price_pkr: number; duration_min: number }>("SELECT service_id, name_snapshot, price_pkr, duration_min FROM appointment_services WHERE appointment_id = $1 ORDER BY sort_order", [id]),
    pool.query<any>("SELECT id, kind, method, amount_pkr, status, transaction_ref, reject_reason, verified_at FROM payments WHERE appointment_id = $1 ORDER BY created_at", [id]),
    pool.query<{ receipt_no: string; type: string; issued_at: string }>("SELECT receipt_no, type, issued_at FROM receipts WHERE appointment_id = $1 ORDER BY issued_at", [id]),
    pool.query<{ action: string; at: string; diff: any; email: string | null }>("SELECT l.action, l.at, l.diff, u.email FROM audit_log l LEFT JOIN users u ON u.id = l.actor_id WHERE l.entity = 'appointment' AND l.entity_id = $1 ORDER BY l.at DESC", [id]),
  ]);
  return { ...a, serviceRows: services.rows, payments: payments.rows, receipts: receipts.rows, history: history.rows };
}

async function lockActive(q: Queryable, id: string, statuses: readonly string[]) {
  const r = (await q.query<any>(
    `SELECT a.id, a.reference, a.status, a.starts_at, a.ends_at, a.staff_id, a.total_pkr, a.advance_pkr, a.subtotal_pkr, a.discount_lines, c.email, c.full_name, st.display_name AS staff
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN staff st ON st.id = a.staff_id
      WHERE a.id = $1 FOR UPDATE OF a`, [id])).rows[0];
  if (!r) throw new BookingError("Booking not found.");
  if (!statuses.includes(r.status)) throw new BookingError(`This booking is ${String(r.status).replace("_", " ")}, so that action isn't available.`);
  return r;
}
const queueMail = (q: Queryable, id: string, email: string | null, template: string) =>
  email ? q.query("INSERT INTO notifications (appointment_id, channel, recipient, template, status) VALUES ($1,'email',$2,$3,'queued')", [id, email, template]) : Promise.resolve();

/** Cancel an upcoming booking. `refund` marks a verified advance as refunded (the money itself is returned by you outside the system). */
export async function cancelAppointment(adminId: string, id: string, reasonRaw: string, refund = false) {
  const reason = text(reasonRaw, 300) || "Cancelled by the salon.";
  await pool.tx(async (q) => {
    const a = await lockActive(q, id, ACTIVE);
    await q.query("UPDATE appointments SET status = 'cancelled', cancel_reason = $2, hold_expires_at = NULL WHERE id = $1", [id, reason]);
    await q.query("UPDATE payments SET status = 'rejected', reject_reason = $2, verified_by = $3, verified_at = now() WHERE appointment_id = $1 AND status IN ('pending','submitted')", [id, reason, adminId]);
    if (refund) await q.query("UPDATE payments SET status = 'refunded' WHERE appointment_id = $1 AND kind = 'advance' AND status = 'verified'", [id]);
    await queueMail(q, id, a.email, "booking_cancelled");
    await audit(q, adminId, "booking.cancel", "appointment", id, { reference: a.reference, reason, refund, from: a.status });
  });
}

export async function markNoShow(adminId: string, id: string) {
  await pool.tx(async (q) => {
    const a = await lockActive(q, id, ["confirmed"]);
    await q.query("UPDATE appointments SET status = 'no_show' WHERE id = $1", [id]);
    await audit(q, adminId, "booking.no_show", "appointment", id, { reference: a.reference });
  });
}

/** Service delivered: collect the balance, issue the final receipt, close the booking. */
export async function completeAppointment(adminId: string, id: string, f: { method?: string; reference?: string | null }) {
  await pool.tx(async (q) => {
    const a = await lockActive(q, id, ["confirmed"]);
    const balance = a.total_pkr - a.advance_pkr;
    let method: string | null = null; const ref = (f.reference ?? "").trim().slice(0, 60) || null;
    if (balance > 0) {
      if (!(METHODS as readonly string[]).includes(String(f.method))) throw new BookingError("Please choose how the balance was paid.");
      method = String(f.method);
      await q.query("INSERT INTO payments (appointment_id, kind, method, amount_pkr, status, transaction_ref, submitted_at, verified_by, verified_at) VALUES ($1,'balance',$2::payment_method,$3,'verified',$4,now(),$5,now())", [id, method, balance, ref, adminId]);
    }
    const svc = await q.query<{ name_snapshot: string; price_pkr: number }>("SELECT name_snapshot, price_pkr FROM appointment_services WHERE appointment_id = $1 ORDER BY sort_order", [id]);
    const start = new Date(a.starts_at);
    await q.query("INSERT INTO receipts (appointment_id, type, payload) VALUES ($1,'final',$2::jsonb)", [id, JSON.stringify({
      reference: a.reference, customer: a.full_name, staff: a.staff, services: svc.rows.map((x) => ({ name: x.name_snapshot, price: x.price_pkr })),
      date: fmtDate(start), time: fmtTime(start), subtotal: a.subtotal_pkr, discounts: a.discount_lines ?? [], total: a.total_pkr, advance: a.advance_pkr, remaining: 0, balancePaid: balance, method, transactionRef: ref, status: "Paid in full",
    })]);
    await q.query("UPDATE appointments SET status = 'completed' WHERE id = $1", [id]);
    await audit(q, adminId, "booking.complete", "appointment", id, { reference: a.reference, balance, method });
  });
}

export async function rescheduleAppointment(adminId: string, id: string, f: { date: string; time: string; staffId: number | null }) {
  if (!isDate(f.date) || !/^\d{2}:\d{2}$/.test(f.time)) throw new BookingError("Please choose a date and time.");
  try {
    await pool.tx(async (q) => {
      await q.query("SELECT expire_stale_holds()");
      const a = await lockActive(q, id, ACTIVE);
      const ids = (await q.query<{ service_id: number }>("SELECT service_id FROM appointment_services WHERE appointment_id = $1", [id])).rows.map((r) => r.service_id);
      const dur = Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60_000);
      const staffId = f.staffId ?? a.staff_id;
      const av = await getAvailability(q, { date: f.date, serviceIds: ids, staffId, ignoreLead: true, excludeAppointmentId: id, fixedDurationMin: dur });
      const slot = av.slots.find((s) => s.time === f.time);
      if (!slot || !slot.staffIds.includes(staffId)) throw new BookingError("That stylist isn't free at that time. Pick one of the offered times.");
      const start = atLocal(f.date, f.time), end = new Date(start.getTime() + dur * 60_000);
      await q.query("UPDATE appointments SET starts_at = $2, ends_at = $3, staff_id = $4 WHERE id = $1", [id, start.toISOString(), end.toISOString(), staffId]);
      await queueMail(q, id, a.email, "booking_rescheduled");
      await audit(q, adminId, "booking.reschedule", "appointment", id, { reference: a.reference, from: a.starts_at, to: start.toISOString(), staffFrom: a.staff_id, staffTo: staffId });
    });
  } catch (e) { friendly(e); }
}

export interface ManualInput {
  serviceIds: number[]; staffId: number | null; date: string; time: string; name: string; phone: string; email?: string; notes?: string;
  advanceReceived: boolean; method?: string; reference?: string;
}

/** A booking taken by staff (walk-in / phone). Skips the online lead time. If the advance was collected it is verified straight away. */
export async function createManualBooking(adminId: string, i: ManualInput): Promise<{ id: string; reference: string; token: string }> {
  const name = text(i.name, 120), email = text(i.email, 160).toLowerCase(), phone = normalisePhone(i.phone);
  if (name.length < 2) throw new BookingError("Please enter the customer's name.");
  if (!phone) throw new BookingError("Please enter a valid mobile number.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BookingError("That email address doesn't look right. Leave it blank if you don't have one.");
  if (!/^\d{2}:\d{2}$/.test(i.time) || !isDate(i.date)) throw new BookingError("Please choose a date and time.");
  if (i.advanceReceived && !(METHODS as readonly string[]).includes(String(i.method))) throw new BookingError("Please choose how the advance was paid.");
  try {
    return await pool.tx(async (q) => {
      await q.query("SELECT expire_stale_holds()");
      const av = await getAvailability(q, { date: i.date, serviceIds: i.serviceIds, staffId: i.staffId, ignoreLead: true });
      const slot = av.slots.find((s) => s.time === i.time);
      if (!slot) throw new BookingError("That time isn't free any more. Please pick another.");
      const staffId = i.staffId ?? slot.staffIds[0];
      if (!slot.staffIds.includes(staffId)) throw new BookingError("That stylist isn't free at this time.");
      const total = av.services.reduce((n, s) => n + s.price_pkr, 0);
      const adv = Number((await q.query<{ value: number }>("SELECT value FROM settings WHERE key = 'booking.advance_pkr'")).rows[0]?.value ?? 500);
      const advance = i.advanceReceived ? Math.min(adv, total) : 0;
      const start = atLocal(i.date, i.time), end = new Date(start.getTime() + av.durationMin * 60_000);
      const cid = await findOrCreateCustomer(q, { name, phone, email });
      const a = (await q.query<{ id: string; reference: string; access_token: string }>(
        `INSERT INTO appointments (branch_id, customer_id, staff_id, starts_at, ends_at, status, hold_expires_at, total_pkr, advance_pkr, notes, source)
         VALUES ((SELECT branch_id FROM staff WHERE id = $1), $2, $1, $3, $4, $5::appointment_status, $6, $7, $8, $9, 'admin') RETURNING id, reference, access_token`,
        [staffId, cid, start.toISOString(), end.toISOString(), i.advanceReceived ? "held" : "confirmed", i.advanceReceived ? new Date(Date.now() + 300_000).toISOString() : null, total, advance, text(i.notes, 500) || null])).rows[0];
      let order = 0;
      for (const s of av.services) await q.query("INSERT INTO appointment_services (appointment_id, service_id, name_snapshot, price_pkr, duration_min, sort_order) VALUES ($1,$2,$3,$4,$5,$6)", [a.id, s.id, s.name, s.price_pkr, s.duration_min, order++]);
      if (i.advanceReceived) await confirmInTx(q, adminId, { appointmentId: a.id, method: String(i.method), reference: i.reference });
      await audit(q, adminId, "booking.create_manual", "appointment", a.id, { reference: a.reference, advanceReceived: i.advanceReceived, total });
      return { id: a.id, reference: a.reference, token: a.access_token };
    });
  } catch (e) { try { confirmError(e); } catch (m) { friendly(m); } }
}

export async function messagesAdmin(kind: "all" | "bridal" | "contact" = "all") {
  return (await pool.query<{ id: number; full_name: string; email: string | null; phone: string | null; message: string; created_at: string; handled_at: string | null; kind: "contact" | "bridal"; details: { date?: string; party?: number } | null }>(
    "SELECT id, full_name, email, phone, message, created_at, handled_at, kind, details FROM contact_messages WHERE ($1 = 'all' OR kind = $1) ORDER BY handled_at IS NOT NULL, created_at DESC LIMIT 200", [kind])).rows;
}
export async function setMessageHandled(adminId: string, id: number, handled: boolean) {
  await pool.tx(async (q) => {
    await q.query("UPDATE contact_messages SET handled_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE id = $1", [id, handled]);
    await audit(q, adminId, handled ? "message.handled" : "message.reopened", "contact_message", id);
  });
}
