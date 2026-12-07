import { pool } from "../db";
import { BookingError } from "../errors";
import { localDate } from "../time";
import { cancelAppointment, rescheduleAppointment } from "./appointments";
import { audit, text } from "./common";

export interface RequestRow { id: number; kind: "cancel" | "reschedule"; status: string; note: string | null; admin_note: string | null; created_at: string; requested_start: string | null;
  appointment_id: string; reference: string; starts_at: string; status_appt: string; full_name: string; phone: string; services: string; advance_pkr: number }

export async function listRequests(pendingOnly = false) {
  return (await pool.query<RequestRow>(
    `SELECT r.id, r.kind, r.status, r.note, r.admin_note, r.created_at, r.requested_start, a.id AS appointment_id, a.reference, a.starts_at, a.status AS status_appt, a.advance_pkr,
            c.full_name, c.phone, (SELECT string_agg(name_snapshot, ', ' ORDER BY sort_order) FROM appointment_services WHERE appointment_id = a.id) AS services
       FROM reschedule_requests r JOIN appointments a ON a.id = r.appointment_id JOIN customers c ON c.id = a.customer_id
      ${pendingOnly ? "WHERE r.status = 'pending'" : ""} ORDER BY (r.status = 'pending') DESC, r.created_at DESC LIMIT 200`)).rows;
}
export const pendingRequestCount = async () => (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM reschedule_requests WHERE status = 'pending'")).rows[0].n;

const localHHMM = (d: Date) => new Date(d.getTime() + 5 * 3_600_000).toISOString().slice(11, 16);

/** Approve = actually do it (move or cancel the booking), then close the request. If the move fails the request stays pending. */
export async function decideRequest(adminId: string, id: number, approve: boolean, noteRaw: string, refund = false) {
  const r = (await pool.query<any>("SELECT id, appointment_id, kind, status, requested_start FROM reschedule_requests WHERE id = $1", [id])).rows[0];
  if (!r) throw new BookingError("Request not found.");
  if (r.status !== "pending") throw new BookingError("This request has already been answered.");
  const note = text(noteRaw, 300) || null;
  if (approve) {
    if (r.kind === "cancel") await cancelAppointment(adminId, r.appointment_id, "Cancelled at the customer's request.", refund);
    else {
      const start = new Date(r.requested_start);
      await rescheduleAppointment(adminId, r.appointment_id, { date: localDate(start), time: localHHMM(start), staffId: null });
    }
  }
  await pool.tx(async (q) => {
    await q.query("UPDATE reschedule_requests SET status = $2, decided_at = now(), admin_note = $3 WHERE id = $1 AND status = 'pending'", [id, approve ? "approved" : "declined", note]);
    await audit(q, adminId, approve ? "request.approve" : "request.decline", "appointment", r.appointment_id, { kind: r.kind, note });
  });
}
