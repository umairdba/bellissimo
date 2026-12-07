import { pool } from "../db";

export interface CustomerFilter { q?: string; minVisits?: number; maxVisits?: number; lapsedDays?: number; sort?: "recent" | "visits" | "spent" }
export interface CustomerRow { id: string; full_name: string; phone: string; email: string; visits: number; upcoming: number; spent: number; last_visit: string | null; first_visit: string | null }

export async function listCustomers(qraw: string | CustomerFilter, limit = 300) {
  const f: CustomerFilter = typeof qraw === "string" ? { q: qraw } : qraw;
  const q = (f.q ?? "").trim().slice(0, 80);
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const num = (n: unknown, max: number) => (Number.isInteger(Number(n)) && n !== "" && n !== undefined && n !== null && Number(n) >= 0 ? Math.min(Number(n), max) : null);
  const minV = num(f.minVisits, 100000), maxV = num(f.maxVisits, 100000), lapsed = num(f.lapsedDays, 3650);
  const order = f.sort === "visits" ? "visits DESC, spent DESC" : f.sort === "spent" ? "spent DESC, visits DESC" : "max(a.starts_at) DESC NULLS LAST, c.created_at DESC";
  return (await pool.query<CustomerRow>(
    `SELECT c.id, c.full_name, c.phone, c.email,
            count(a.id) FILTER (WHERE a.status = 'completed')::int AS visits,
            count(a.id) FILTER (WHERE a.status IN ('held','payment_submitted','confirmed') AND a.starts_at > now())::int AS upcoming,
            COALESCE(sum(a.total_pkr) FILTER (WHERE a.status = 'completed'), 0)::int AS spent,
            max(a.starts_at) FILTER (WHERE a.status = 'completed') AS last_visit,
            min(a.starts_at) FILTER (WHERE a.status = 'completed') AS first_visit
       FROM customers c LEFT JOIN appointments a ON a.customer_id = c.id
      WHERE ($1 = '' OR c.full_name ILIKE $2 OR c.phone ILIKE $2 OR c.email::text ILIKE $2)
      GROUP BY c.id
     HAVING ($3::int IS NULL OR count(a.id) FILTER (WHERE a.status = 'completed') >= $3)
        AND ($4::int IS NULL OR count(a.id) FILTER (WHERE a.status = 'completed') <= $4)
        AND ($5::int IS NULL OR (count(a.id) FILTER (WHERE a.status = 'completed') > 0
                                 AND max(a.starts_at) FILTER (WHERE a.status = 'completed') < now() - make_interval(days => $5::int)))
      ORDER BY ${order} LIMIT ${Math.min(limit, 5000)}`, [q, like, minV, maxV, lapsed])).rows;
}

export async function getCustomer(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const c = (await pool.query<{ id: string; full_name: string; phone: string; email: string; created_at: string }>("SELECT id, full_name, phone, email, created_at FROM customers WHERE id = $1", [id])).rows[0];
  if (!c) return null;
  const appts = await pool.query<{ id: string; reference: string; status: string; starts_at: string; total_pkr: number; services: string }>(
    `SELECT a.id, a.reference, a.status, a.starts_at, a.total_pkr,
            (SELECT string_agg(name_snapshot, ', ' ORDER BY sort_order) FROM appointment_services WHERE appointment_id = a.id) AS services
       FROM appointments a WHERE a.customer_id = $1 ORDER BY a.starts_at DESC`, [id]);
  return { ...c, appointments: appts.rows };
}
