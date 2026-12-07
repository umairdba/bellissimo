import { pool } from "../db";
import { rangeOf } from "./reports";

/** local (UTC+5, Pakistan) calendar day / hour of a timestamp expression */
const day = (c: string) => `(((${c} AT TIME ZONE 'UTC') + interval '5 hours')::date)`;
const hour = (c: string) => `EXTRACT(HOUR FROM ((${c} AT TIME ZONE 'UTC') + interval '5 hours'))::int`;
const dow = (c: string) => `EXTRACT(DOW FROM ((${c} AT TIME ZONE 'UTC') + interval '5 hours'))::int`;

const rows = async <T = any>(sql: string, p: unknown[]) => (await pool.query<T>(sql, p)).rows;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

/**
 * Everything the owner needs to run the salon, computed straight from the records (no stored totals).
 * Revenue = completed services (appointments.total_pkr, after discounts) + retail product sales.
 * Net profit = revenue − commission − recorded expenses (cash view; a product purchase counts when it is recorded as an expense).
 */
export async function insights(fromRaw?: string, toRaw?: string) {
  const { from, to } = rangeOf(fromRaw, toRaw); const p = [from, to];
  const A = `${day("a.starts_at")} BETWEEN $1::date AND $2::date`;
  const done = `a.status = 'completed'`;
  const [svc, prod, exp, comm, daily, weekly, monthly, byService, byStaff, retention, hours, discounts, funnel, inventory, expCat] = await Promise.all([
    rows(`SELECT COALESCE(sum(total_pkr),0)::int revenue, COALESCE(sum(subtotal_pkr),0)::int gross, COALESCE(sum(discount_pkr),0)::int discounts, count(*)::int n FROM appointments a WHERE ${A} AND ${done}`, p),
    rows(`SELECT COALESCE(sum(-m.qty * m.unit_price_pkr),0)::int revenue, COALESCE(sum(-m.qty * pr.cost_pkr),0)::int cost, COALESCE(sum(-m.qty),0)::int units FROM inventory_movements m JOIN products pr ON pr.id = m.product_id WHERE m.reason = 'sale' AND ${day("m.moved_at")} BETWEEN $1::date AND $2::date`, p),
    rows(`SELECT COALESCE(sum(amount_pkr),0)::int total FROM expenses WHERE spent_on BETWEEN $1::date AND $2::date`, p),
    rows(`SELECT COALESCE(sum(round(a.total_pkr * st.commission_pct / 100.0)),0)::int total FROM appointments a JOIN staff st ON st.id = a.staff_id WHERE ${A} AND ${done}`, p),
    rows(`SELECT ${day("a.starts_at")}::text AS day, count(*)::int n, sum(total_pkr)::int revenue FROM appointments a WHERE ${A} AND ${done} GROUP BY 1 ORDER BY 1`, p),
    rows(`SELECT date_trunc('week', ${day("a.starts_at")})::date::text AS week, count(*)::int n, sum(total_pkr)::int revenue FROM appointments a WHERE ${A} AND ${done} GROUP BY 1 ORDER BY 1`, p),
    rows(`SELECT to_char(date_trunc('month', ${day("a.starts_at")}), 'YYYY-MM') AS month, count(*)::int n, sum(total_pkr)::int revenue FROM appointments a WHERE ${A} AND ${done} GROUP BY 1 ORDER BY 1`, p),
    rows(`SELECT s.name_snapshot AS name, count(*)::int n, sum(s.price_pkr)::int revenue FROM appointment_services s JOIN appointments a ON a.id = s.appointment_id WHERE ${A} AND ${done} GROUP BY 1 ORDER BY 3 DESC`, p),
    rows(`SELECT st.display_name AS name, st.commission_pct AS pct, count(*)::int n, COALESCE(sum(a.total_pkr),0)::int revenue, COALESCE(round(sum(a.total_pkr) / NULLIF(count(*),0)),0)::int avg_ticket,
                 COALESCE(sum(round(a.total_pkr * st.commission_pct / 100.0)),0)::int commission,
                 (SELECT count(*) FROM appointments b WHERE b.staff_id = st.id AND b.status = 'no_show' AND ${day("b.starts_at").replace(/a\./g, "b.")} BETWEEN $1::date AND $2::date)::int no_shows
            FROM appointments a JOIN staff st ON st.id = a.staff_id WHERE ${A} AND ${done} GROUP BY st.id, st.display_name, st.commission_pct ORDER BY 4 DESC`, p),
    rows(`WITH v AS (SELECT a.customer_id, count(*)::int visits FROM appointments a WHERE ${A} AND ${done} GROUP BY 1),
               ever AS (SELECT v.customer_id, v.visits, (c.created_at >= (($1::date)::timestamp - interval '5 hours') AT TIME ZONE 'UTC') AS is_new FROM v JOIN customers c ON c.id = v.customer_id)
          SELECT count(*)::int customers, count(*) FILTER (WHERE is_new)::int new_customers, count(*) FILTER (WHERE NOT is_new)::int returning_customers,
                 count(*) FILTER (WHERE visits >= 2 OR NOT is_new)::int repeat_customers FROM ever`, p),
    rows(`SELECT ${dow("a.starts_at")} AS dow, ${hour("a.starts_at")} AS hour, count(*)::int n, COALESCE(sum(a.total_pkr) FILTER (WHERE ${done}),0)::int revenue
            FROM appointments a WHERE ${A} AND a.status IN ('completed','confirmed','no_show') GROUP BY 1, 2`, p),
    rows(`SELECT l->>'key' AS kind, count(DISTINCT a.id)::int bookings, sum((l->>'amount')::int)::int given, sum(a.total_pkr)::int revenue
            FROM appointments a, jsonb_array_elements(a.discount_lines) l WHERE ${A} AND ${done} GROUP BY 1 ORDER BY 3 DESC`, p),
    rows(`SELECT count(*)::int total, count(*) FILTER (WHERE status IN ('confirmed','completed','no_show'))::int honoured, count(*) FILTER (WHERE status = 'completed')::int completed,
                 count(*) FILTER (WHERE status = 'cancelled')::int cancelled, count(*) FILTER (WHERE status = 'no_show')::int no_show, count(*) FILTER (WHERE status IN ('expired','rejected'))::int lost,
                 count(*) FILTER (WHERE source = 'online')::int online, count(*) FILTER (WHERE source = 'online' AND status IN ('confirmed','completed','no_show'))::int online_ok,
                 count(*) FILTER (WHERE source = 'admin')::int walkin
            FROM appointments a WHERE ${A} AND status NOT IN ('held')`, p),
    rows(`SELECT pr.id, pr.name, pr.kind, pr.stock, pr.reorder_level, pr.price_pkr, pr.cost_pkr,
                 COALESCE(sum(-m.qty) FILTER (WHERE m.reason = 'sale' AND ${day("m.moved_at")} BETWEEN $1::date AND $2::date),0)::int sold,
                 COALESCE(sum(-m.qty * m.unit_price_pkr) FILTER (WHERE m.reason = 'sale' AND ${day("m.moved_at")} BETWEEN $1::date AND $2::date),0)::int revenue,
                 COALESCE(sum(-m.qty) FILTER (WHERE m.reason = 'usage' AND ${day("m.moved_at")} BETWEEN $1::date AND $2::date),0)::int used
            FROM products pr LEFT JOIN inventory_movements m ON m.product_id = pr.id WHERE pr.is_active GROUP BY pr.id ORDER BY revenue DESC, used DESC, pr.name`, p),
    rows(`SELECT category, sum(amount_pkr)::int total FROM expenses WHERE spent_on BETWEEN $1::date AND $2::date GROUP BY 1 ORDER BY 2 DESC`, p),
  ]);
  const membershipRevenue = (await rows(`SELECT COALESCE(sum(paid_pkr),0)::int AS total FROM memberships WHERE starts_on BETWEEN $1::date AND $2::date`, p))[0].total as number;
  const serviceRevenue = svc[0].revenue, productRevenue = prod[0].revenue, revenue = serviceRevenue + productRevenue + membershipRevenue;
  const expenses = exp[0].total, commission = comm[0].total, net = revenue - commission - expenses;
  const f = funnel[0], r = retention[0];
  // hours grid: weekday x hour
  const grid: Record<string, number> = {}; const byHour: Record<number, { n: number; revenue: number }> = {};
  for (const h of hours) { grid[`${h.dow}-${h.hour}`] = h.n; const b = byHour[h.hour] ?? { n: 0, revenue: 0 }; b.n += h.n; b.revenue += h.revenue; byHour[h.hour] = b; }
  const hourList = Object.entries(byHour).map(([h, v]) => ({ hour: +h, ...v })).sort((a, b) => a.hour - b.hour);
  const ranked = [...hourList].sort((a, b) => b.n - a.n);
  const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1);
  return {
    from, to, days,
    money: { serviceRevenue, productRevenue, membershipRevenue, revenue, gross: svc[0].gross, discounts: svc[0].discounts, commission, expenses, net, productCost: prod[0].cost, productUnits: prod[0].units, marginPct: pct(net, revenue) },
    visits: svc[0].n, avgTicket: svc[0].n ? Math.round(serviceRevenue / svc[0].n) : 0, avgPerDay: Math.round(revenue / days),
    daily, weekly, monthly, byService, byStaff, expenseByCategory: expCat,
    customers: { ...r, repeatRatePct: pct(r.repeat_customers, r.customers), newPct: pct(r.new_customers, r.customers) },
    grid, hourList, peak: ranked.slice(0, 3), slow: ranked.filter((h) => h.n > 0).slice(-3).reverse(),
    discounts: discounts,
    funnel: { ...f, cancelRatePct: pct(f.cancelled, f.honoured + f.cancelled), noShowRatePct: pct(f.no_show, f.honoured), onlineConversionPct: pct(f.online_ok, f.online) },
    inventory: inventory, lowStock: inventory.filter((i) => i.stock <= i.reorder_level),
  };
}
export type Insights = Awaited<ReturnType<typeof insights>>;
