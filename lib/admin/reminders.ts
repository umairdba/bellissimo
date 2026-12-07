import { pool } from "../db";
import { audit } from "./common";
import { fmtTime } from "../time";

export interface ReminderRow { id: string; reference: string; starts_at: string; full_name: string; phone: string; staff: string; services: string; reminder_sent_at: string | null; minutes: number }

export async function getTemplate() {
  const r = await pool.query<{ key: string; value: any }>("SELECT key, value FROM settings WHERE key IN ('reminders.template','reminders.window_minutes','salon.name')");
  const v = Object.fromEntries(r.rows.map((x) => [x.key, x.value]));
  return { template: String(v["reminders.template"] ?? ""), windowMin: Number(v["reminders.window_minutes"] ?? 120), salon: String(v["salon.name"] ?? "Bellissimo Hair Salon") };
}

export function fillTemplate(t: string, a: { name: string; time: string; services: string; reference: string; salon: string }) {
  return t.replace(/\{(name|time|services|reference|salon)\}/g, (_, k: keyof typeof a) => a[k]);
}

/** Confirmed bookings starting from now until the end of tomorrow, with minutes remaining. */
export async function upcomingConfirmed(now = new Date()) {
  const rows = (await pool.query<ReminderRow>(
    `SELECT a.id, a.reference, a.starts_at, c.full_name, c.phone, st.display_name AS staff, a.reminder_sent_at,
            (SELECT string_agg(name_snapshot, ', ' ORDER BY sort_order) FROM appointment_services WHERE appointment_id = a.id) AS services,
            floor(extract(epoch FROM (a.starts_at - $1::timestamptz)) / 60)::int AS minutes
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN staff st ON st.id = a.staff_id
      WHERE a.status = 'confirmed' AND a.starts_at >= $1::timestamptz AND a.starts_at < $1::timestamptz + interval '36 hours'
      ORDER BY a.starts_at`, [now.toISOString()])).rows;
  return rows;
}

export function whatsappLink(phone: string, message: string) {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

export async function reminderView(now = new Date()) {
  const [rows, tpl] = await Promise.all([upcomingConfirmed(now), getTemplate()]);
  const items = rows.map((r) => ({
    ...r, link: whatsappLink(r.phone, fillTemplate(tpl.template, { name: r.full_name.split(" ")[0], time: fmtTime(new Date(r.starts_at)), services: r.services, reference: r.reference, salon: tpl.salon })),
  }));
  return { due: items.filter((i) => !i.reminder_sent_at && i.minutes <= tpl.windowMin), later: items.filter((i) => !i.reminder_sent_at && i.minutes > tpl.windowMin), sent: items.filter((i) => i.reminder_sent_at), windowMin: tpl.windowMin };
}

export async function markReminded(adminId: string, id: string, undo = false) {
  await pool.tx(async (q) => {
    await q.query("UPDATE appointments SET reminder_sent_at = CASE WHEN $2 THEN NULL ELSE now() END WHERE id = $1", [id, undo]);
    await audit(q, adminId, undo ? "reminder.undo" : "reminder.sent", "appointment", id);
  });
}
