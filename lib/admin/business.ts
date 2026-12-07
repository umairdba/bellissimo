import { pool } from "../db";
import { BookingError } from "../errors";
import { addDays, localDate } from "../time";
import { audit, friendly, int, isDate, text } from "./common";
import { whatsappLink } from "./reminders";

export const EXPENSE_CATEGORIES = ["rent", "salaries", "utilities", "products", "marketing", "maintenance", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

// ---------- expenses ----------
export async function listExpenses(from: string, to: string) {
  return (await pool.query<{ id: number; spent_on: string; category: string; description: string; amount_pkr: number; is_demo: boolean }>(
    "SELECT id, spent_on::text, category, description, amount_pkr, is_demo FROM expenses WHERE spent_on BETWEEN $1::date AND $2::date ORDER BY spent_on DESC, id DESC LIMIT 300", [from, to])).rows;
}
export async function addExpense(adminId: string, f: Record<string, unknown>) {
  const date = String(f.date ?? ""); if (!isDate(date)) throw new BookingError("Please choose a date.");
  if (date > addDays(localDate(new Date()), 1)) throw new BookingError("An expense can't be dated in the future.");
  const cat = String(f.category ?? ""); if (!(EXPENSE_CATEGORIES as readonly string[]).includes(cat)) throw new BookingError("Please choose a category.");
  const amount = int(f.amount, "Amount", 1, 50_000_000);
  return pool.tx(async (q) => {
    const id = (await q.query<{ id: number }>("INSERT INTO expenses (spent_on, category, description, amount_pkr) VALUES ($1,$2,$3,$4) RETURNING id", [date, cat, text(f.description, 200), amount])).rows[0].id;
    await audit(q, adminId, "expense.add", "expense", id, { date, cat, amount });
  });
}
export async function deleteExpense(adminId: string, id: number) {
  await pool.tx(async (q) => {
    const r = await q.query("DELETE FROM expenses WHERE id = $1 RETURNING id", [id]);
    if (!r.rows.length) throw new BookingError("That expense was not found.");
    await audit(q, adminId, "expense.delete", "expense", id);
  });
}

// ---------- products & stock ----------
export async function listProducts() {
  return (await pool.query<{ id: number; name: string; kind: string; price_pkr: number; cost_pkr: number; stock: number; reorder_level: number; is_active: boolean; is_demo: boolean }>(
    "SELECT id, name, kind, price_pkr, cost_pkr, stock, reorder_level, is_active, is_demo FROM products ORDER BY is_active DESC, (stock <= reorder_level) DESC, name")).rows;
}
export async function saveProduct(adminId: string, id: number | null, f: Record<string, unknown>) {
  const name = text(f.name, 80); if (name.length < 2) throw new BookingError("Please enter the product name.");
  const kind = f.kind === "salon_use" ? "salon_use" : "retail";
  const price = kind === "retail" ? int(f.price || 0, "Selling price", 0, 1_000_000) : 0, cost = int(f.cost || 0, "Buying cost", 0, 1_000_000), reorder = int(f.reorder || 0, "Low-stock level", 0, 10_000);
  const active = f.active === "on" || f.active === true;
  try {
    await pool.tx(async (q) => {
      if (id) {
        const r = await q.query("UPDATE products SET name=$2, kind=$3, price_pkr=$4, cost_pkr=$5, reorder_level=$6, is_active=$7 WHERE id=$1 RETURNING id", [id, name, kind, price, cost, reorder, active]);
        if (!r.rows.length) throw new BookingError("That product was not found.");
      } else id = (await q.query<{ id: number }>("INSERT INTO products (name, kind, price_pkr, cost_pkr, reorder_level) VALUES ($1,$2,$3,$4,$5) RETURNING id", [name, kind, price, cost, reorder])).rows[0].id;
      await audit(q, adminId, "product.save", "product", id!, { name });
    });
  } catch (e) { friendly(e); }
}

/** Stock in (a purchase, optionally recorded as an expense), a retail sale, salon use, or a count correction. Stock never goes below zero. */
export async function moveStock(adminId: string, f: Record<string, unknown>) {
  const pid = int(f.productId, "Product", 1, 1_000_000_000);
  const reason = String(f.reason ?? ""); if (!["purchase", "sale", "usage", "adjustment"].includes(reason)) throw new BookingError("Please choose what happened.");
  const qty = int(f.qty, "Quantity", reason === "adjustment" ? -100_000 : 1, 100_000); if (qty === 0) throw new BookingError("Quantity can't be zero.");
  const signed = reason === "purchase" ? qty : reason === "adjustment" ? qty : -qty;
  await pool.tx(async (q) => {
    const p = (await q.query<{ id: number; name: string; kind: string; price_pkr: number; cost_pkr: number; stock: number }>("SELECT id, name, kind, price_pkr, cost_pkr, stock FROM products WHERE id = $1 FOR UPDATE", [pid])).rows[0];
    if (!p) throw new BookingError("That product was not found.");
    if (reason === "sale" && p.kind !== "retail") throw new BookingError("This product is for salon use, not for sale.");
    if (p.stock + signed < 0) throw new BookingError(`Only ${p.stock} in stock.`);
    await q.query("UPDATE products SET stock = stock + $2 WHERE id = $1", [pid, signed]);
    await q.query("INSERT INTO inventory_movements (product_id, qty, reason, unit_price_pkr, note) VALUES ($1,$2,$3,$4,$5)", [pid, signed, reason, reason === "sale" ? p.price_pkr : null, text(f.note, 120) || null]);
    if (reason === "purchase" && (f.asExpense === "on" || f.asExpense === true) && p.cost_pkr > 0)
      await q.query("INSERT INTO expenses (spent_on, category, description, amount_pkr) VALUES ($1,'products',$2,$3)", [localDate(new Date()), `Stock purchase: ${p.name} ×${qty}`, qty * p.cost_pkr]);
    await audit(q, adminId, "stock." + reason, "product", pid, { qty: signed });
  });
}

export async function lowStock() {
  return (await pool.query<{ id: number; name: string; stock: number; reorder_level: number }>(
    "SELECT id, name, stock, reorder_level FROM products WHERE is_active AND stock <= reorder_level ORDER BY stock, name")).rows;
}

// ---------- win-back: clients who haven't been in for a while ----------
export async function winBack(days = 60, now = new Date()) {
  const cutoff = new Date(+now - days * 86_400_000).toISOString();
  const [rows, tpl] = await Promise.all([
    pool.query<{ id: string; full_name: string; phone: string; visits: number; last_visit: string; spent: number; favourite: string | null }>(
      `SELECT c.id, c.full_name, c.phone, count(*)::int AS visits, max(a.starts_at) AS last_visit, COALESCE(sum(a.total_pkr),0)::int AS spent,
              (SELECT s.name_snapshot FROM appointment_services s JOIN appointments b ON b.id = s.appointment_id WHERE b.customer_id = c.id AND b.status = 'completed' GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1) AS favourite
         FROM customers c JOIN appointments a ON a.customer_id = c.id AND a.status = 'completed'
        WHERE NOT EXISTS (SELECT 1 FROM appointments f WHERE f.customer_id = c.id AND f.status IN ('confirmed','payment_submitted','held') AND f.starts_at >= $2::timestamptz)
        GROUP BY c.id HAVING max(a.starts_at) < $1::timestamptz AND count(*) >= 2 ORDER BY spent DESC LIMIT 100`, [cutoff, now.toISOString()]),
    pool.query<{ key: string; value: any }>("SELECT key, value FROM settings WHERE key IN ('salon.name','winback.template')"),
  ]);
  const v = Object.fromEntries(tpl.rows.map((r) => [r.key, r.value]));
  const salon = String(v["salon.name"] ?? "our salon");
  const template = String(v["winback.template"] ?? "Assalam o Alaikum {name}! It's been a while since your last visit to {salon}. We'd love to see you again{service}. Book online anytime. See you soon!");
  return rows.rows.map((r) => ({ ...r, link: whatsappLink(r.phone, template.replace("{name}", r.full_name.split(" ")[0]).replace("{salon}", salon).replace("{service}", r.favourite ? ` for your ${r.favourite.toLowerCase()}` : "")) }));
}

// ---------- owner's daily summary ----------
export async function dailySummary(day = localDate(new Date())) {
  const one = async (sql: string, p: unknown[]) => (await pool.query<any>(sql, p)).rows[0];
  const D = "(((starts_at AT TIME ZONE 'UTC') + interval '5 hours')::date)";
  const a = await one(`SELECT count(*) FILTER (WHERE status = 'completed')::int AS completed, count(*) FILTER (WHERE status IN ('confirmed'))::int AS still_to_come,
      count(*) FILTER (WHERE status = 'no_show')::int AS no_show, count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
      COALESCE(sum(total_pkr) FILTER (WHERE status = 'completed'),0)::int AS revenue, COALESCE(sum(discount_pkr) FILTER (WHERE status = 'completed'),0)::int AS discounts,
      count(*) FILTER (WHERE status = 'completed' AND source = 'admin')::int AS walkins FROM appointments WHERE ${D} = $1::date`, [day]);
  const pr = await one("SELECT COALESCE(sum(-qty * unit_price_pkr),0)::int AS revenue FROM inventory_movements WHERE reason = 'sale' AND (((moved_at AT TIME ZONE 'UTC') + interval '5 hours')::date) = $1::date", [day]);
  const ex = await one("SELECT COALESCE(sum(amount_pkr),0)::int AS total FROM expenses WHERE spent_on = $1::date", [day]);
  const top = (await pool.query<{ name: string; n: number }>(`SELECT st.display_name AS name, count(*)::int n FROM appointments a JOIN staff st ON st.id = a.staff_id WHERE ${D.replace("starts_at", "a.starts_at")} = $1::date AND a.status = 'completed' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 1`, [day])).rows[0] ?? null;
  const salon = (await pool.query<{ value: any }>("SELECT value FROM settings WHERE key = 'salon.name'")).rows[0]?.value ?? "Salon";
  const revenue = a.revenue + pr.revenue;
  const lines = [`${salon} — ${day}`, `Revenue: Rs. ${revenue.toLocaleString("en-PK")} (services ${a.revenue.toLocaleString("en-PK")}, products ${pr.revenue.toLocaleString("en-PK")})`,
    `Visits completed: ${a.completed} (${a.walkins} walk-in)`, `Still to come: ${a.still_to_come} · No-shows: ${a.no_show} · Cancelled: ${a.cancelled}`,
    `Discounts given: Rs. ${a.discounts.toLocaleString("en-PK")}`, `Expenses today: Rs. ${ex.total.toLocaleString("en-PK")}`, ...(top ? [`Busiest stylist: ${top.name} (${top.n})`] : [])];
  return { ...a, day, serviceRevenue: a.revenue, revenue, productRevenue: pr.revenue, expenses: ex.total, top, text: lines.join("\n") };
}
