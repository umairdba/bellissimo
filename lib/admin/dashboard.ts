import { pool } from "../db";
import { expireHolds } from "../booking";
import { addDays, atLocal, localDate } from "../time";
import { dailySummary, lowStock, winBack } from "./business";

export async function dashboard(now = new Date()) {
  await expireHolds();
  const today = localDate(now);
  const [d0, d1] = [atLocal(today, "00:00").toISOString(), atLocal(addDays(today, 1), "00:00").toISOString()];
  const week = atLocal(addDays(today, 8), "00:00").toISOString();
  const monthStart = atLocal(today.slice(0, 8) + "01", "00:00").toISOString();
  const one = async <T>(sql: string, p: unknown[] = []) => (await pool.query<any>(sql, p)).rows[0] as T;
  const [counts, month, todayRows, msgs, extra] = await Promise.all([
    one<{ review: number; held: number; upcoming: number; today: number }>(
      `SELECT count(*) FILTER (WHERE status = 'payment_submitted')::int AS review,
              count(*) FILTER (WHERE status = 'held')::int AS held,
              count(*) FILTER (WHERE status = 'confirmed' AND starts_at >= $1 AND starts_at < $3)::int AS upcoming,
              count(*) FILTER (WHERE status IN ('confirmed','completed') AND starts_at >= $1 AND starts_at < $2)::int AS today
         FROM appointments`, [d0, d1, week]),
    one<{ bookings: number; advance: number; completed: number; revenue: number; cancelled: number; no_show: number }>(
      `SELECT (SELECT count(*) FROM appointments WHERE status IN ('confirmed','completed') AND starts_at >= $1 AND starts_at < $2)::int AS bookings,
              (SELECT COALESCE(sum(amount_pkr),0) FROM payments WHERE status = 'verified' AND verified_at >= $1 AND verified_at < $2)::int AS advance,
              (SELECT count(*) FROM appointments WHERE status = 'completed' AND starts_at >= $1 AND starts_at < $2)::int AS completed,
              (SELECT COALESCE(sum(total_pkr),0) FROM appointments WHERE status = 'completed' AND starts_at >= $1 AND starts_at < $2)::int AS revenue,
              (SELECT count(*) FROM appointments WHERE status = 'cancelled' AND starts_at >= $1 AND starts_at < $2)::int AS cancelled,
              (SELECT count(*) FROM appointments WHERE status = 'no_show' AND starts_at >= $1 AND starts_at < $2)::int AS no_show`,
      [monthStart, atLocal(addDays(today.slice(0, 8) + "01", 32).slice(0, 8) + "01", "00:00").toISOString()]),
    pool.query<any>(
      `SELECT a.id, a.reference, a.status, a.starts_at, a.total_pkr, c.full_name, st.display_name AS staff,
              (SELECT string_agg(name_snapshot, ', ' ORDER BY sort_order) FROM appointment_services WHERE appointment_id = a.id) AS services
         FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN staff st ON st.id = a.staff_id
        WHERE a.status IN ('confirmed','completed','no_show') AND a.starts_at >= $1 AND a.starts_at < $2 ORDER BY a.starts_at`, [d0, d1]),
    one<{ n: number }>("SELECT count(*)::int AS n FROM contact_messages WHERE handled_at IS NULL"),
    one<{ r: number; v: number; due: number }>(`SELECT (SELECT count(*) FROM reschedule_requests WHERE status = 'pending')::int AS r, (SELECT count(*) FROM reviews WHERE status = 'pending')::int AS v,
      (SELECT count(*) FROM appointments WHERE status = 'confirmed' AND reminder_sent_at IS NULL AND starts_at >= now() AND starts_at < now() + interval '2 hours')::int AS due`),
  ]);
  const [summary, low, wb] = await Promise.all([dailySummary(today), lowStock(), winBack(60, now)]);
  return { today, summary, lowStock: low, winBackCount: wb.length, counts, month, todayRows: todayRows.rows, unreadMessages: msgs.n, requests: extra.r, reviewsPending: extra.v, remindersDue: extra.due };
}
