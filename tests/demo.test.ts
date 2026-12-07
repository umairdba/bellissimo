import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../lib/db";
import { clearDemo, demoStatus, loadDemo, DEMO_DOMAIN } from "../lib/admin/demo";
import { report } from "../lib/admin/reports";
import { listCustomers } from "../lib/admin/customers";
import { listVouchers } from "../lib/admin/offers";
import { sql, one } from "./helpers";

describe("sample data", () => {
  test("loads ~90 days of consistent, labelled data", async () => {
    await sql("INSERT INTO customers (full_name, phone, email) VALUES ('Real Person', '+923001112233', 'real@example.com')");
    const r = await loadDemo(); assert.ok(r.appointments > 600 && r.customers === 96);
    assert.equal((await demoStatus()).loaded, true);
    const bad = await one<{ n: number }>("SELECT count(*)::int n FROM appointments WHERE subtotal_pkr - discount_pkr <> total_pkr OR advance_pkr > total_pkr");
    assert.equal(bad.n, 0, "price invariants hold for every sample booking");
    const span = await one<{ d: number }>("SELECT (max(starts_at)::date - min(starts_at)::date)::int d FROM appointments");
    assert.ok(span.d >= 85 && span.d <= 100, `spans about 90 days (${span.d})`);
    assert.equal((await one<{ n: number }>("SELECT count(*)::int n FROM appointments a JOIN customers c ON c.id=a.customer_id WHERE c.email::text NOT LIKE '%@" + DEMO_DOMAIN + "'")).n, 0);
    const done = await one<{ n: number }>("SELECT count(*)::int n FROM appointments a WHERE status='completed' AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.appointment_id=a.id AND r.type='final')");
    assert.equal(done.n, 0, "every completed booking has a final receipt");
    assert.ok((await one<{ n: number }>("SELECT count(*)::int n FROM appointments WHERE status='confirmed' AND starts_at > now()")).n > 0, "some upcoming confirmed bookings");
  });
  test("reports, customer filter and vouchers have data to show", async () => {
    const rep = await report(); assert.ok(rep.totals.completed > 0 && rep.totals.revenue > 0 && rep.byService.length > 0 && rep.daily.length > 20);
    const regulars = await listCustomers({ minVisits: "5" as any, sort: "visits" }); assert.ok(regulars.length >= 3 && regulars[0].visits >= regulars[regulars.length - 1].visits);
    const codes = (await listVouchers()).map((v) => v.code); assert.ok(codes.includes("DEMO-EID15") && codes.includes("DEMO-GIFT1000"));
  });
  test("reloading replaces rather than duplicates; clearing removes only sample data", async () => {
    const a = await demoStatus(); await loadDemo(); const b = await demoStatus(); assert.equal(b.customers, a.customers);
    await clearDemo(); assert.equal((await demoStatus()).loaded, false);
    assert.equal((await one<{ n: number }>("SELECT count(*)::int n FROM customers WHERE email::text = 'real@example.com'")).n, 1, "real customer untouched");
    assert.equal((await one<{ n: number }>("SELECT count(*)::int n FROM vouchers WHERE code::text LIKE 'DEMO-%'")).n, 0);
    assert.equal((await one<{ n: number }>("SELECT count(*)::int n FROM service_packages WHERE name LIKE '% (demo)'")).n, 0);
    assert.equal((await one<{ n: number }>("SELECT count(*)::int n FROM appointments")).n, 0);
  });
});
