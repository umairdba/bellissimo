import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../lib/db";
import { loadDemo, clearDemo } from "../lib/admin/demo";
import { insights } from "../lib/admin/insights";
import { addExpense, dailySummary, deleteExpense, lowStock, listProducts, moveStock, saveProduct, winBack } from "../lib/admin/business";
import { sql, one, rejects } from "./helpers";
import { addDays, localDate } from "../lib/time";

const ADMIN = "00000000-0000-0000-0000-0000000000aa";
before(async () => { await sql("INSERT INTO users (id, email, password_hash, role) VALUES ($1,'qa-admin@test','x','admin') ON CONFLICT DO NOTHING", [ADMIN]); });
const today = localDate(new Date());

describe("business insights are computed from the records", () => {
  test("sample data: every headline number matches the underlying rows", async () => {
    await loadDemo();
    const from = addDays(today, -89), to = today; const i = await insights(from, to);
    const D = "(((a.starts_at AT TIME ZONE 'UTC') + interval '5 hours')::date)";
    const svc = await one<{ r: number; n: number; d: number }>(`SELECT COALESCE(sum(total_pkr),0)::int r, count(*)::int n, COALESCE(sum(discount_pkr),0)::int d FROM appointments a WHERE status='completed' AND ${D} BETWEEN $1 AND $2`, [from, to]);
    assert.equal(i.money.serviceRevenue, svc.r); assert.equal(i.visits, svc.n); assert.equal(i.money.discounts, svc.d);
    const prod = await one<{ r: number }>("SELECT COALESCE(sum(-qty*unit_price_pkr),0)::int r FROM inventory_movements WHERE reason='sale' AND (((moved_at AT TIME ZONE 'UTC') + interval '5 hours')::date) BETWEEN $1 AND $2", [from, to]);
    assert.equal(i.money.productRevenue, prod.r);
    const exp = await one<{ r: number }>("SELECT COALESCE(sum(amount_pkr),0)::int r FROM expenses WHERE spent_on BETWEEN $1 AND $2", [from, to]);
    assert.equal(i.money.expenses, exp.r);
    assert.equal(i.money.net, i.money.revenue - i.money.commission - i.money.expenses);
    assert.equal(i.byStaff.reduce((n, s) => n + s.revenue, 0), svc.r, "staff revenue adds up to service revenue");
    assert.equal(i.byStaff.reduce((n, s) => n + s.commission, 0), i.money.commission);
    assert.equal(i.daily.reduce((n, d) => n + d.revenue, 0), svc.r); assert.equal(i.weekly.reduce((n, d) => n + d.revenue, 0), svc.r); assert.equal(i.monthly.reduce((n, d) => n + d.revenue, 0), svc.r);
    assert.equal(i.byService.reduce((n, s) => n + s.revenue, 0), i.money.gross, "service lines add up to the price before discounts");
  });
  test("gross - discounts = revenue, and funnel counts add up", async () => {
    const i = await insights(addDays(today, -89), today);
    assert.equal(i.money.gross - i.money.discounts, i.money.serviceRevenue);
    assert.equal(i.funnel.completed, i.visits); assert.ok(i.funnel.honoured >= i.funnel.completed + i.funnel.no_show);
    assert.ok(i.customers.new_customers + i.customers.returning_customers === i.customers.customers);
    assert.ok(i.peak.length === 3 && i.peak[0].n >= i.peak[2].n);
    assert.ok(i.discounts.some((d) => d.kind === "slowhour"));
  });
  test("sample business looks healthy but not unrealistic", async () => {
    const i = await insights(addDays(today, -89), today);
    assert.ok(i.money.marginPct > 5 && i.money.marginPct < 40, `margin ${i.money.marginPct}`);
    assert.ok(i.customers.new_customers > 10, "new clients appear over the 90 days");
  });
  test("an empty period is fine", async () => { const i = await insights("2001-01-01", "2001-01-31"); assert.equal(i.money.revenue, 0); assert.equal(i.visits, 0); });
  test("win-back lists lapsed regulars only, with a WhatsApp link", async () => {
    const w = await winBack(30); assert.ok(w.length > 0);
    for (const r of w) { assert.ok(r.visits >= 2); assert.ok(Date.now() - +new Date(r.last_visit) > 30 * 86_400_000); assert.match(r.link, /^https:\/\/wa\.me\/\d+\?text=/); }
    assert.ok((await winBack(60)).length <= w.length);
  });
  test("daily summary agrees with the day's records", async () => {
    const s = await dailySummary(addDays(today, -3)); const x = await one<{ r: number }>("SELECT COALESCE(sum(total_pkr),0)::int r FROM appointments a WHERE status='completed' AND (((a.starts_at AT TIME ZONE 'UTC') + interval '5 hours')::date) = $1", [addDays(today, -3)]);
    assert.equal(s.revenue, x.r + s.productRevenue); assert.match(s.text, /Revenue: Rs\./);
  });
});

describe("expenses and stock", () => {
  test("add / remove an expense, with validation", async () => {
    await clearDemo();
    await addExpense(ADMIN, { date: today, category: "rent", amount: "50000", description: "Rent" });
    assert.equal((await one<{ n: number }>("SELECT count(*)::int n FROM expenses")).n, 1);
    await rejects(addExpense(ADMIN, { date: "2099-01-01", category: "rent", amount: "5" }), /future/);
    await rejects(addExpense(ADMIN, { date: today, category: "bogus", amount: "5" }), /category/);
    await rejects(addExpense(ADMIN, { date: today, category: "rent", amount: "-5" }), /Amount/);
    await rejects(addExpense(ADMIN, { date: today, category: "rent", amount: "abc" }), /Amount/);
    const id = (await one<{ id: number }>("SELECT id FROM expenses")).id; await deleteExpense(ADMIN, id);
    assert.equal((await one<{ n: number }>("SELECT count(*)::int n FROM expenses")).n, 0); await rejects(deleteExpense(ADMIN, id), /not found/);
  });
  test("stock movements keep the count right and never go negative", async () => {
    await saveProduct(ADMIN, null, { name: "Test Serum", kind: "retail", price: "1500", cost: "900", reorder: "3" });
    const p = (await listProducts()).find((x) => x.name === "Test Serum")!; assert.equal(p.stock, 0);
    await rejects(moveStock(ADMIN, { productId: String(p.id), reason: "sale", qty: "1" }), /in stock/);
    await moveStock(ADMIN, { productId: String(p.id), reason: "purchase", qty: "5", asExpense: "on" });
    assert.equal((await one<{ s: number }>("SELECT stock s FROM products WHERE id=$1", [p.id])).s, 5);
    assert.equal((await one<{ n: number; s: number }>("SELECT count(*)::int n, sum(amount_pkr)::int s FROM expenses WHERE category='products'")).s, 4500, "purchase recorded as an expense at cost");
    await moveStock(ADMIN, { productId: String(p.id), reason: "sale", qty: "3" });
    const sale = await one<{ qty: number; price: number }>("SELECT qty, unit_price_pkr price FROM inventory_movements WHERE reason='sale'"); assert.deepEqual([sale.qty, sale.price], [-3, 1500]);
    assert.ok((await lowStock()).some((x) => x.id === p.id), "2 left, warns at 3");
    await rejects(moveStock(ADMIN, { productId: String(p.id), reason: "usage", qty: "9" }), /in stock/);
    await moveStock(ADMIN, { productId: String(p.id), reason: "adjustment", qty: "-1" }); assert.equal((await one<{ s: number }>("SELECT stock s FROM products WHERE id=$1", [p.id])).s, 1);
    await saveProduct(ADMIN, null, { name: "Colour Tube", kind: "salon_use", cost: "600", reorder: "2" });
    const u = (await listProducts()).find((x) => x.name === "Colour Tube")!; await moveStock(ADMIN, { productId: String(u.id), reason: "purchase", qty: "2" });
    await rejects(moveStock(ADMIN, { productId: String(u.id), reason: "sale", qty: "1" }), /not for sale/);
  });
});
