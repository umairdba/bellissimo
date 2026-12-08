import { pool } from "../db";
import { BookingError } from "../errors";
import { addDays, atLocal, localDate } from "../time";
import { audit, isDate } from "./common";

const TERMINAL = "('completed','cancelled','rejected','expired','no_show')";
export type Preset = "3m" | "6m" | "1y" | "custom";

/** Cut-off date (exclusive) for a preset or a custom date. Never within the last 30 days. */
export function cutoffFor(preset: string, custom?: string): string {
  const today = localDate(new Date());
  let d: string;
  if (preset === "3m") d = addDays(today, -91); else if (preset === "6m") d = addDays(today, -182); else if (preset === "1y") d = addDays(today, -365);
  else if (preset === "custom" && custom && isDate(custom)) d = custom;
  else throw new BookingError("Please choose 3 months, 6 months, 1 year, or a date.");
  if (d > addDays(today, -30)) throw new BookingError("Only records older than 30 days can be archived or deleted.");
  return d;
}
const before = (d: string) => atLocal(d, "00:00").toISOString();

export async function preview(d: string) {
  const b = before(d);
  const r = (await pool.query<any>(
    `SELECT (SELECT count(*) FROM appointments WHERE status IN ${TERMINAL} AND starts_at < $1 AND archived_at IS NULL)::int AS to_archive,
            (SELECT count(*) FROM appointments WHERE status IN ${TERMINAL} AND starts_at < $1)::int AS to_delete,
            (SELECT count(*) FROM appointments WHERE status = 'completed' AND starts_at < $1)::int AS completed,
            (SELECT count(*) FROM contact_messages WHERE handled_at IS NOT NULL AND created_at < $1)::int AS messages,
            (SELECT count(*) FROM customers c WHERE NOT EXISTS (SELECT 1 FROM appointments a WHERE a.customer_id = c.id AND (a.starts_at >= $1 OR a.status NOT IN ${TERMINAL})))::int AS customers`, [b])).rows[0];
  return r as { to_archive: number; to_delete: number; completed: number; messages: number; customers: number };
}

export async function archiveOld(adminId: string, d: string) {
  return pool.tx(async (q) => {
    const r = await q.query<{ id: string }>(`UPDATE appointments SET archived_at = now() WHERE status IN ${TERMINAL} AND starts_at < $1 AND archived_at IS NULL RETURNING id`, [before(d)]);
    await audit(q, adminId, "data.archive", "data", d, { count: r.rows.length });
    return r.rows.length;
  });
}

export async function restoreArchived(adminId: string) {
  return pool.tx(async (q) => {
    const r = await q.query("UPDATE appointments SET archived_at = NULL WHERE archived_at IS NOT NULL RETURNING id");
    await audit(q, adminId, "data.unarchive", "data", "all", { count: r.rows.length });
    return r.rows.length;
  });
}

/** Permanent. Removes finished bookings older than the cut-off with their payments and receipts. Export first. */
export async function deleteOld(adminId: string, d: string, o: { confirm: string; messages: boolean; customers: boolean; exported?: boolean }) {
  if (o.exported === false) throw new BookingError("Tick the box to confirm you have downloaded the CSV backup first.");
  if (o.confirm.trim() !== "DELETE") throw new BookingError('Type DELETE (in capitals) to confirm.');
  const b = before(d);
  return pool.tx(async (q) => {
    const ids = `SELECT id FROM appointments WHERE status IN ${TERMINAL} AND starts_at < $1`;
    await q.query(`DELETE FROM payments WHERE appointment_id IN (${ids})`, [b]);
    await q.query(`DELETE FROM receipts WHERE appointment_id IN (${ids})`, [b]);
    const a = await q.query(`DELETE FROM appointments WHERE status IN ${TERMINAL} AND starts_at < $1 RETURNING id`, [b]);
    let msgs = 0, custs = 0;
    if (o.messages) msgs = (await q.query("DELETE FROM contact_messages WHERE handled_at IS NOT NULL AND created_at < $1 RETURNING id", [b])).rows.length;
    if (o.customers) custs = (await q.query("DELETE FROM customers c WHERE NOT EXISTS (SELECT 1 FROM appointments a WHERE a.customer_id = c.id) RETURNING id")).rows.length;
    await audit(q, adminId, "data.delete", "data", d, { appointments: a.rows.length, messages: msgs, customers: custs });
    return { appointments: a.rows.length, messages: msgs, customers: custs };
  });
}
export { localDate };
