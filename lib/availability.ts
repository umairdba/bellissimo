import type { Queryable } from "./db";
import { BookingError } from "./errors";
import { addDays, atLocal, hhmmOf, localDate, minutesOf, weekdayOf } from "./time";

export interface Slot { time: string; staffIds: number[] }
export interface BookableService { id: number; name: string; price_pkr: number; duration_min: number }
export interface StaffLite { id: number; name: string }
export interface Availability { slots: Slot[]; durationMin: number; services: BookableService[]; staff: StaffLite[] }

interface Interval { s: number; e: number }
const overlaps = (a: Interval, b: Interval) => a.s < b.e && b.s < a.e;
const dateRe = /^\d{4}-\d{2}-\d{2}$/;

async function settingsMap(q: Queryable, keys: string[]) {
  const { rows } = await q.query<{ key: string; value: any }>("SELECT key, value FROM settings WHERE key = ANY($1)", [keys]);
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, any>;
}

/**
 * Free start times for a set of services on one local date.
 * Inputs are re-validated here; this same function is used again inside the booking transaction,
 * so the UI can never book a time the engine would not offer.
 */
export async function getAvailability(
  q: Queryable,
  p: {
    date: string; serviceIds: number[]; staffId?: number | null; now?: Date;
    /** Staff tools only. Skip the minimum lead time (walk-ins); times in the past are still never offered. */
    ignoreLead?: boolean;
    /** Customer "book right now": use the shorter quick-booking notice (setting booking.quick_lead_min) if it is smaller than the normal minimum notice. */
    quick?: boolean;
    /** Staff tools only. Treat this booking's own slot as free (rescheduling). */
    excludeAppointmentId?: string;
    /** Staff tools only. Use the duration frozen on an existing booking and don't require services to be bookable today. */
    fixedDurationMin?: number;
  },
): Promise<Availability> {
  const now = p.now ?? new Date();
  const ids = [...new Set(p.serviceIds)];
  if (!dateRe.test(p.date)) throw new BookingError("Please choose a valid date.");
  if (ids.length === 0 || ids.length > 12) throw new BookingError("Please choose at least one service.");
  const PG_INT_MAX = 2_147_483_647;
  if (!ids.every((n) => Number.isInteger(n) && n > 0 && n <= PG_INT_MAX)) throw new BookingError("One or more selected services are not available for online booking.");
  if (p.staffId != null && !(Number.isInteger(p.staffId) && p.staffId > 0 && p.staffId <= PG_INT_MAX)) throw new BookingError("That stylist is not available.");

  const lenient = p.fixedDurationMin != null;
  const { rows: services } = await q.query<BookableService>(
    `SELECT id, name, COALESCE(price_pkr, 0) AS price_pkr, duration_min FROM services
      WHERE id = ANY($1) ${lenient ? "" : "AND is_active AND online_bookable AND price_pkr IS NOT NULL"} ORDER BY sort_order, id`,
    [ids],
  );
  if (services.length !== ids.length) throw new BookingError("One or more selected services are not available for online booking.");
  const durationMin = lenient ? p.fixedDurationMin! : services.reduce((n, s) => n + s.duration_min, 0);

  const cfg = await settingsMap(q, ["booking.slot_interval_min", "booking.min_lead_minutes", "booking.quick_lead_min", "booking.max_advance_days", "salon.hours"]);
  const interval: number = cfg["booking.slot_interval_min"] ?? 15;
  const normalLead: number = cfg["booking.min_lead_minutes"] ?? 120;
  const lead: number = p.quick ? Math.min(normalLead, Math.max(30, Number(cfg["booking.quick_lead_min"] ?? 30))) : normalLead;
  const maxDays: number = cfg["booking.max_advance_days"] ?? 30;

  const today = localDate(now);
  if (p.date < today || p.date > addDays(today, maxDays)) return { slots: [], durationMin, services, staff: [] };

  const wd = weekdayOf(p.date);
  const open = cfg["salon.hours"]?.days?.[String(wd)] as [string, string] | undefined;
  if (!open) return { slots: [], durationMin, services, staff: [] };
  const [openMin, closeMin] = [minutesOf(open[0]), minutesOf(open[1])];

  // staff who can perform ALL selected services
  const { rows: staff } = await q.query<StaffLite>(
    `SELECT st.id, st.display_name AS name FROM staff st
      WHERE st.is_active AND ($3::int IS NULL OR st.id = $3)
        AND (SELECT count(*) FROM staff_services ss WHERE ss.staff_id = st.id AND ss.service_id = ANY($1)) = $2
      ORDER BY st.id`,
    [ids, ids.length, p.staffId ?? null],
  );
  if (staff.length === 0) return { slots: [], durationMin, services, staff: [] };
  const staffIds = staff.map((s) => s.id);

  const dayStart = atLocal(p.date, "00:00");
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);

  const [sched, breaks, blocks, appts] = await Promise.all([
    q.query<{ staff_id: number; s: string; e: string }>(
      "SELECT staff_id, start_time::text AS s, end_time::text AS e FROM staff_schedules WHERE weekday = $1 AND staff_id = ANY($2)", [wd, staffIds]),
    q.query<{ staff_id: number; s: string; e: string }>(
      "SELECT staff_id, start_time::text AS s, end_time::text AS e FROM staff_breaks WHERE weekday = $1 AND staff_id = ANY($2)", [wd, staffIds]),
    q.query<{ staff_id: number | null; s: string; e: string }>(
      `SELECT staff_id, lower(period) AS s, upper(period) AS e FROM time_blocks
        WHERE (staff_id IS NULL OR staff_id = ANY($1)) AND period && tstzrange($2::timestamptz, $3::timestamptz)`,
      [staffIds, dayStart.toISOString(), dayEnd.toISOString()]),
    q.query<{ staff_id: number; s: string; e: string }>(
      `SELECT staff_id, starts_at AS s, ends_at AS e FROM appointments
        WHERE staff_id = ANY($1) AND starts_at < $3::timestamptz AND ends_at > $2::timestamptz
          AND ($4::uuid IS NULL OR id <> $4)
          AND (status = 'confirmed' OR (status IN ('held','payment_submitted') AND (hold_expires_at IS NULL OR hold_expires_at > now())))`,
      [staffIds, dayStart.toISOString(), dayEnd.toISOString(), p.excludeAppointmentId ?? null]),
  ]);

  const mins = (hhmm: string) => minutesOf(hhmm.slice(0, 5));
  const ms = (v: unknown) => new Date(v as string).getTime();
  const earliest = now.getTime() + (p.ignoreLead ? 0 : lead) * 60_000;
  const byTime = new Map<number, number[]>();

  for (const st of staff) {
    const busy: Interval[] = [
      ...breaks.rows.filter((b) => b.staff_id === st.id).map((b) => ({ s: atLocal(p.date, b.s.slice(0, 5)).getTime(), e: atLocal(p.date, b.e.slice(0, 5)).getTime() })),
      ...blocks.rows.filter((b) => b.staff_id === null || b.staff_id === st.id).map((b) => ({ s: ms(b.s), e: ms(b.e) })),
      ...appts.rows.filter((a) => a.staff_id === st.id).map((a) => ({ s: ms(a.s), e: ms(a.e) })),
    ];
    for (const w of sched.rows.filter((r) => r.staff_id === st.id)) {
      const from = Math.max(mins(w.s), openMin), to = Math.min(mins(w.e), closeMin);
      const first = Math.ceil(from / interval) * interval;
      for (let t = first; t + durationMin <= to; t += interval) {
        const iv = { s: atLocal(p.date, hhmmOf(t)).getTime(), e: atLocal(p.date, hhmmOf(t + durationMin)).getTime() };
        if (iv.s < earliest) continue;
        if (busy.some((b) => overlaps(iv, b))) continue;
        const list = byTime.get(t) ?? [];
        if (!list.includes(st.id)) list.push(st.id);
        byTime.set(t, list);
      }
    }
  }
  const slots = [...byTime.entries()].sort((a, b) => a[0] - b[0]).map(([t, staffIds]) => ({ time: hhmmOf(t), staffIds }));
  return { slots, durationMin, services, staff };
}
