import { pool } from "../db";
import { BookingError } from "../errors";
import { audit, int, text } from "./common";

export async function listReviewsAdmin() {
  return (await pool.query<{ id: number; display_name: string; rating: number; comment: string | null; status: string; source: string; created_at: string; staff: string | null; reference: string | null }>(
    `SELECT r.id, r.display_name, r.rating, r.comment, r.status, r.source, r.created_at, s.display_name AS staff, a.reference
       FROM reviews r LEFT JOIN staff s ON s.id = r.staff_id LEFT JOIN appointments a ON a.id = r.appointment_id
      ORDER BY (r.status = 'pending') DESC, r.created_at DESC LIMIT 300`)).rows;
}
export const pendingReviewCount = async () => (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM reviews WHERE status = 'pending'")).rows[0].n;

export async function setReviewStatus(adminId: string, id: number, status: string) {
  if (!["approved", "hidden", "pending"].includes(status)) throw new BookingError("Unknown status.");
  await pool.tx(async (q) => {
    const r = await q.query("UPDATE reviews SET status = $2 WHERE id = $1 RETURNING id", [id, status]);
    if (!r.rows[0]) throw new BookingError("Review not found.");
    await audit(q, adminId, `review.${status}`, "review", id);
  });
}
export async function deleteReview(adminId: string, id: number) {
  await pool.tx(async (q) => { await q.query("DELETE FROM reviews WHERE id = $1", [id]); await audit(q, adminId, "review.delete", "review", id); });
}
/** A real testimonial the salon already has (e.g. from Google or a card). Shown immediately. */
export async function addManualReview(adminId: string, f: Record<string, unknown>) {
  const name = text(f.name, 60);
  if (!name) throw new BookingError("Please enter the name to show.");
  const rating = int(f.rating, "Rating", 1, 5);
  const comment = text(f.comment, 800) || null;
  const staffId = f.staffId ? Number(f.staffId) : null;
  await pool.tx(async (q) => {
    const id = (await q.query<{ id: number }>("INSERT INTO reviews (display_name, rating, comment, staff_id, source, status) VALUES ($1,$2,$3,$4,'manual','approved') RETURNING id", [name, rating, comment, staffId])).rows[0].id;
    await audit(q, adminId, "review.manual", "review", id, { name, rating });
  });
}
