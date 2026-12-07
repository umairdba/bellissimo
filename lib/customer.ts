import { pool } from "./db";
import { BookingError } from "./errors";
import { getAvailability } from "./availability";
import { atLocal, localDate } from "./time";

const clean = (s: string, max: number) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);
const TOKEN = /^[0-9a-f]{48}$/;

export async function selfServiceCutoffHours() {
  return Number((await pool.query<{ value: number }>("SELECT value FROM settings WHERE key = 'selfservice.cutoff_hours'")).rows[0]?.value ?? 24);
}

/** Customer asks to cancel or move a confirmed booking. The salon approves it (nothing changes until then). */
export async function createRequest(token: string, f: { kind: "cancel" | "reschedule"; date?: string; time?: string; note?: string }) {
  if (!TOKEN.test(token)) throw new BookingError("Booking not found.");
  if (f.kind !== "cancel" && f.kind !== "reschedule") throw new BookingError("Unknown request.");
  const cutoff = await selfServiceCutoffHours();
  await pool.tx(async (q) => {
    const a = (await q.query<any>("SELECT id, status, starts_at, ends_at, staff_id FROM appointments WHERE access_token = $1 FOR UPDATE", [token])).rows[0];
    if (!a) throw new BookingError("Booking not found.");
    if (a.status !== "confirmed") throw new BookingError("Only confirmed bookings can be changed here. Please call the salon.");
    if (new Date(a.starts_at).getTime() - Date.now() < cutoff * 3_600_000)
      throw new BookingError(`Changes can be requested up to ${cutoff} hours before your appointment. Please call the salon.`);
    if ((await q.query("SELECT 1 FROM reschedule_requests WHERE appointment_id = $1 AND status = 'pending'", [a.id])).rows[0])
      throw new BookingError("You already have a request waiting for the salon to answer.");
    let start: string | null = null;
    if (f.kind === "reschedule") {
      if (!f.date || !/^\d{4}-\d{2}-\d{2}$/.test(f.date) || !/^\d{2}:\d{2}$/.test(f.time ?? "")) throw new BookingError("Please choose a new date and time.");
      const ids = (await q.query<{ service_id: number }>("SELECT service_id FROM appointment_services WHERE appointment_id = $1", [a.id])).rows.map((r) => r.service_id);
      const dur = Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60_000);
      await q.query("SELECT expire_stale_holds()");
      const av = await getAvailability(q, { date: f.date, serviceIds: ids, staffId: a.staff_id, excludeAppointmentId: a.id, fixedDurationMin: dur });
      if (!av.slots.some((s) => s.time === f.time)) throw new BookingError("That time isn't available. Please pick one of the offered times.");
      start = atLocal(f.date, f.time!).toISOString();
    }
    await q.query("INSERT INTO reschedule_requests (appointment_id, kind, requested_start, note) VALUES ($1,$2,$3,$4)", [a.id, f.kind, start, clean(f.note ?? "", 300) || null]);
  });
}

/** One review per completed booking, held for the salon to approve before it appears publicly. */
export async function submitReview(token: string, f: { rating: number; comment: string; name: string }) {
  if (!TOKEN.test(token)) throw new BookingError("Booking not found.");
  const rating = Number(f.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new BookingError("Please choose a rating from 1 to 5.");
  const comment = clean(f.comment ?? "", 800) || null;
  const name = clean(f.name ?? "", 60);
  if (name.length < 1) throw new BookingError("Please enter the name to show with your review.");
  await pool.tx(async (q) => {
    const a = (await q.query<any>("SELECT id, status, customer_id, staff_id FROM appointments WHERE access_token = $1 FOR UPDATE", [token])).rows[0];
    if (!a) throw new BookingError("Booking not found.");
    if (a.status !== "completed") throw new BookingError("You can review a visit after it has been completed.");
    if ((await q.query("SELECT 1 FROM reviews WHERE appointment_id = $1", [a.id])).rows[0]) throw new BookingError("You have already reviewed this visit. Thank you!");
    await q.query("INSERT INTO reviews (appointment_id, customer_id, staff_id, display_name, rating, comment) VALUES ($1,$2,$3,$4,$5,$6)", [a.id, a.customer_id, a.staff_id, name, rating, comment]);
  });
}

export interface PublicReview { id: number; name: string; rating: number; comment: string | null; staff: string | null; at: string }
export async function approvedReviews(limit = 50, staffId?: number): Promise<{ reviews: PublicReview[]; count: number; average: number }> {
  const args: unknown[] = staffId ? [staffId] : [];
  const where = `r.status = 'approved'${staffId ? " AND r.staff_id = $1" : ""}`;
  const [rows, agg] = await Promise.all([
    pool.query<any>(`SELECT r.id, r.display_name, r.rating, r.comment, r.created_at, s.display_name AS staff FROM reviews r LEFT JOIN staff s ON s.id = r.staff_id WHERE ${where} ORDER BY r.created_at DESC LIMIT ${Math.min(limit, 200)}`, args),
    pool.query<{ n: number; avg: number | null }>(`SELECT count(*)::int AS n, avg(rating)::float AS avg FROM reviews r WHERE ${where}`, args),
  ]);
  return { reviews: rows.rows.map((r: any) => ({ id: r.id, name: r.display_name, rating: r.rating, comment: r.comment, staff: r.staff, at: r.created_at })), count: agg.rows[0].n, average: Math.round((agg.rows[0].avg ?? 0) * 10) / 10 };
}
export { localDate };
