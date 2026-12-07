import { pool } from "../db";
import { BookingError } from "../errors";
import { addDays, atLocal, localDate } from "../time";
import { isDate } from "./common";

const D = "(((a.starts_at AT TIME ZONE 'UTC') + interval '5 hours')::date)"; // local (UTC+5) calendar day

export function rangeOf(from?: string, to?: string) {
  const today = localDate(new Date());
  const f = from && isDate(from) ? from : addDays(today, -29);
  const t = to && isDate(to) ? to : today;
  if (t < f) throw new BookingError("The end date must be after the start date.");
  if ((Date.parse(t) - Date.parse(f)) / 86_400_000 > 800) throw new BookingError("Please choose a range of up to two years.");
  return { from: f, to: t };
}

export async function report(fromRaw?: string, toRaw?: string) {
  const { from, to } = rangeOf(fromRaw, toRaw);
  const p = [from, to];
  const W = `${D} BETWEEN $1::date AND $2::date`;
  const [tot, daily, byService, byStylist, cust] = await Promise.all([
    pool.query<any>(`SELECT
        count(*) FILTER (WHERE status IN ('confirmed','completed'))::int AS booked,
        count(*) FILTER (WHERE status = 'completed')::int AS completed,
        count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
        count(*) FILTER (WHERE status = 'no_show')::int AS no_show,
        COALESCE(sum(total_pkr) FILTER (WHERE status = 'completed'), 0)::int AS revenue,
        COALESCE(sum(discount_pkr) FILTER (WHERE status IN ('confirmed','completed')), 0)::int AS discounts,
        COALESCE(sum(advance_pkr) FILTER (WHERE status IN ('confirmed','completed')), 0)::int AS advances,
        count(*) FILTER (WHERE source = 'online' AND status IN ('confirmed','completed'))::int AS online,
        count(*) FILTER (WHERE source = 'admin' AND status IN ('confirmed','completed'))::int AS walkin
      FROM appointments a WHERE ${W}`, p),
    pool.query<{ day: string; n: number; revenue: number }>(`SELECT ${D}::text AS day, count(*)::int AS n, COALESCE(sum(total_pkr),0)::int AS revenue FROM appointments a WHERE ${W} AND status = 'completed' GROUP BY 1 ORDER BY 1`, p),
    pool.query<{ name: string; n: number; revenue: number }>(`SELECT s.name_snapshot AS name, count(*)::int AS n, sum(s.price_pkr)::int AS revenue FROM appointment_services s JOIN appointments a ON a.id = s.appointment_id WHERE ${W} AND a.status = 'completed' GROUP BY 1 ORDER BY n DESC, revenue DESC LIMIT 15`, p),
    pool.query<{ name: string; n: number; revenue: number }>(`SELECT st.display_name AS name, count(*)::int AS n, COALESCE(sum(a.total_pkr),0)::int AS revenue FROM appointments a JOIN staff st ON st.id = a.staff_id WHERE ${W} AND a.status = 'completed' GROUP BY 1 ORDER BY n DESC`, p),
    pool.query<{ customers: number; new_customers: number }>(`
      WITH x AS (SELECT DISTINCT a.customer_id FROM appointments a WHERE ${W} AND a.status = 'completed')
      SELECT (SELECT count(*) FROM x)::int AS customers,
             (SELECT count(*) FROM x WHERE NOT EXISTS (SELECT 1 FROM appointments b WHERE b.customer_id = x.customer_id AND b.status = 'completed' AND b.starts_at < (($1::date)::timestamp - interval '5 hours') AT TIME ZONE 'UTC'))::int AS new_customers`, p),
  ]);
  const t = tot.rows[0];
  return { from, to, totals: t, daily: daily.rows, byService: byService.rows, byStylist: byStylist.rows, customers: cust.rows[0],
    noShowRate: t.completed + t.no_show > 0 ? Math.round((t.no_show / (t.completed + t.no_show)) * 100) : 0,
    avgTicket: t.completed ? Math.round(t.revenue / t.completed) : 0 };
}
export { atLocal };
