import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../lib/db";
import { computePricing } from "../lib/pricing";
import { buildQuote } from "../lib/offers";
import { getPerkSettings, joinWaitlist, listWaitlist, savePerkSettings, savePlan, sellMembership, setBirthday, setWaitStatus, upcomingBirthdays, listMembers } from "../lib/admin/perks";
import { loadDemo, clearDemo } from "../lib/admin/demo";
import { insights } from "../lib/admin/insights";
import { sql, one, rejects, svcId } from "./helpers";
import { addDays, localDate } from "../lib/time";

const ADMIN = "00000000-0000-0000-0000-0000000000aa";
const today = localDate(new Date());
before(async () => {
  await sql("INSERT INTO users (id, email, password_hash, role) VALUES ($1,'qa-admin@test','x','admin') ON CONFLICT DO NOTHING", [ADMIN]);
  await sql("UPDATE settings SET value = '0'::jsonb WHERE key = 'offers.default_percent'");
  await sql("INSERT INTO customers (full_name, phone, email) VALUES ('Perk Tester', '+923005550101', 'perk@example.com')");
});
const svcs = [{ id: 1, price: 2000 }];
const base = { services: svcs, stacking: "best" as const, advance: 500 };

describe("membership & birthday pricing (pure)", () => {
  test("member discount applies, never below the advance", () => {
    const p = computePricing({ ...base, member: { percent: 15, label: "Gold" } });
    assert.equal(p.discount, 300); assert.equal(p.total, 1700); assert.equal(p.lines[0].key, "member");
    const tiny = computePricing({ services: [{ id: 1, price: 600 }], stacking: "best", advance: 500, member: { percent: 60, label: "x" } });
    assert.ok(tiny.total >= 500);
  });
  test("best-offer mode picks the biggest of member / birthday / default; stack mode combines", () => {
    const best = computePricing({ ...base, defaultOffer: { percent: 10, label: "d" }, member: { percent: 15, label: "m" }, birthday: { percent: 20, label: "b" } });
    assert.deepEqual(best.lines.map((l) => l.key), ["birthday"]); assert.equal(best.discount, 400);
    const st = computePricing({ ...base, stacking: "stack", defaultOffer: { percent: 10, label: "d" }, member: { percent: 15, label: "m" } });
    assert.deepEqual(st.lines.map((l) => l.key), ["default", "member"]); assert.equal(st.discount, 200 + 270);
    assert.equal(st.subtotal - st.discount, st.total);
  });
});

describe("memberships", () => {
  test("plan validation and sale to an existing customer, with renewal adding time", async () => {
    await rejects(savePlan(ADMIN, null, { name: "", percent: 10, price: 1000, months: 3 }), /name/i);
    await rejects(savePlan(ADMIN, null, { name: "Bad", percent: 99, price: 1000, months: 3 }), /between/);
    await savePlan(ADMIN, null, { name: "QA Gold", percent: 15, price: 3000, months: 3, active: "on" });
    const planId = (await one<{ id: number }>("SELECT id FROM membership_plans WHERE name='QA Gold'")).id;
    await rejects(sellMembership(ADMIN, { phone: "03009999999", planId }), /No customer/);
    await rejects(sellMembership(ADMIN, { phone: "abc", planId }), /phone/i);
    await sellMembership(ADMIN, { phone: "+923005550101", planId });
    const m1 = (await listMembers()).find((m) => m.phone === "+923005550101")!; assert.equal(m1.paid_pkr, 3000); assert.equal(m1.active, true);
    await sellMembership(ADMIN, { phone: "+923005550101", planId, paid: "2500" });
    const ms = (await listMembers()).filter((m) => m.phone === "+923005550101").sort((a, b) => a.starts_on.localeCompare(b.starts_on));
    assert.equal(ms.length, 2); assert.equal(ms[1].starts_on, ms[0].ends_on, "renewal starts when the first ends");
  });
  test("a member gets the discount in a real quote; strangers and switched-off clubs do not", async () => {
    const sid = await svcId("haircut");
    const price = (await one<{ p: number }>("SELECT price_pkr p FROM services WHERE id=$1", [sid])).p;
    const mk = (phone: string, email: string) => buildQuote(pool, { services: [{ id: sid, price }], phone, email, date: addDays(today, 1), time: "12:00" });
    const q = await mk("+923005550101", "perk@example.com");
    assert.ok(q.pricing.lines.some((l) => l.key === "member"), JSON.stringify(q.pricing.lines));
    assert.equal(q.pricing.subtotal - q.pricing.discount, q.pricing.total);
    assert.ok(!(await mk("+923009998877", "nobody@example.com")).pricing.lines.some((l) => l.key === "member"));
    await savePerkSettings(ADMIN, { membership: "", birthday: "", waitlist: "on", birthdayPercent: 15, birthdayWindow: 7 });
    assert.ok(!(await mk("+923005550101", "perk@example.com")).pricing.lines.some((l) => l.key === "member"), "switch-off means off");
    await savePerkSettings(ADMIN, { membership: "on", birthday: "", waitlist: "on", birthdayPercent: 15, birthdayWindow: 7 });
  });
});

describe("birthday gift", () => {
  test("only inside the window and only when switched on", async () => {
    const sid = await svcId("haircut"); const price = (await one<{ p: number }>("SELECT price_pkr p FROM services WHERE id=$1", [sid])).p;
    const quote = (date: string) => buildQuote(pool, { services: [{ id: sid, price }], phone: "+923005550101", email: "perk@example.com", date, time: "12:00" });
    await rejects(setBirthday(ADMIN, "+923005550101", "2999-01-01"), /past/);
    await rejects(setBirthday(ADMIN, "+923000000000", "1990-05-05"), /No customer/);
    const d = new Date(addDays(today, 3) + "T00:00:00Z"); const bd = `1990-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    await setBirthday(ADMIN, "+923005550101", bd);
    assert.ok(!(await quote(addDays(today, 3))).pricing.lines.some((l) => l.key === "birthday"), "off by default");
    await savePerkSettings(ADMIN, { membership: "", birthday: "on", waitlist: "on", birthdayPercent: 25, birthdayWindow: 7 });
    assert.equal((await quote(addDays(today, 3))).pricing.lines[0].key, "birthday");
    assert.equal((await quote(addDays(today, 9))).pricing.lines[0].key, "birthday", "within 7 days after");
    assert.ok(!(await quote(addDays(today, 40))).pricing.lines.some((l) => l.key === "birthday"), "outside the window");
    assert.ok((await upcomingBirthdays(14)).some((b) => b.phone === "+923005550101" && b.in_days === 3));
    await setBirthday(ADMIN, "+923005550101", ""); assert.ok(!(await quote(addDays(today, 3))).pricing.lines.some((l) => l.key === "birthday"), "cleared");
    await savePerkSettings(ADMIN, { membership: "on", birthday: "", waitlist: "on", birthdayPercent: 15, birthdayWindow: 7 });
    assert.equal((await getPerkSettings()).birthday, false);
  });
});

describe("waiting list", () => {
  test("validation, limit of three, admin status changes, and switch-off", async () => {
    const sid = await svcId("haircut"); const ok = { name: "Waiter One", phone: "03007770001", serviceId: sid, date: addDays(today, 2), from: "17:00", to: "20:00", note: "evening" };
    await rejects(joinWaitlist({ ...ok, name: "" }), /name/i);
    await rejects(joinWaitlist({ ...ok, phone: "123" }), /mobile/i);
    await rejects(joinWaitlist({ ...ok, date: addDays(today, -1) }), /date/i);
    await rejects(joinWaitlist({ ...ok, serviceId: 999999 }), /service/i);
    await rejects(joinWaitlist({ ...ok, from: "20:00", to: "17:00" }), /after/);
    const id = await joinWaitlist(ok); assert.ok(id > 0);
    await joinWaitlist(ok); await joinWaitlist(ok); await rejects(joinWaitlist(ok), /three times/);
    const rows = await listWaitlist("waiting"); assert.ok(rows.some((r) => r.id === id && r.phone === "03007770001"));
    await setWaitStatus(ADMIN, id, "notified"); assert.equal((await listWaitlist("notified")).filter((r) => r.id === id).length, 1);
    await rejects(setWaitStatus(ADMIN, id, "nope"), /status/i); await rejects(setWaitStatus(ADMIN, 999999, "booked"), /not found/);
    await savePerkSettings(ADMIN, { membership: "on", birthday: "", waitlist: "", birthdayPercent: 15, birthdayWindow: 7 });
    await rejects(joinWaitlist({ ...ok, phone: "03007770002" }), /isn't open/);
    await savePerkSettings(ADMIN, { membership: "on", birthday: "", waitlist: "on", birthdayPercent: 15, birthdayWindow: 7 });
  });
});

describe("sample data includes the club, and the money still adds up", () => {
  test("members, birthdays, waitlist; membership sales counted in revenue; clear removes them", async () => {
    await loadDemo();
    assert.ok((await one<{ n: number }>("SELECT count(*)::int n FROM memberships WHERE is_demo")).n >= 10);
    assert.ok((await one<{ n: number }>("SELECT count(*)::int n FROM customers WHERE birthday IS NOT NULL AND email::text LIKE '%@demo.bellissimo.test'")).n >= 20);
    assert.ok((await one<{ n: number }>("SELECT count(*)::int n FROM waitlist WHERE is_demo")).n >= 5);
    assert.ok((await one<{ n: number }>("SELECT count(*)::int n FROM appointments WHERE discount_lines @> '[{\"key\":\"member\"}]'::jsonb")).n > 0, "members got their discount on real demo bookings");
    const bad = await one<{ n: number }>("SELECT count(*)::int n FROM appointments WHERE subtotal_pkr - discount_pkr <> total_pkr"); assert.equal(bad.n, 0);
    const from = addDays(today, -89); const i = await insights(from, today);
    const ms = await one<{ s: number }>("SELECT COALESCE(sum(paid_pkr),0)::int s FROM memberships WHERE starts_on BETWEEN $1 AND $2", [from, today]);
    assert.equal(i.money.membershipRevenue, ms.s); assert.equal(i.money.revenue, i.money.serviceRevenue + i.money.productRevenue + ms.s);
    assert.equal(i.money.net, i.money.revenue - i.money.commission - i.money.expenses);
    await clearDemo();
    for (const t of ["memberships WHERE is_demo", "membership_plans WHERE is_demo", "waitlist WHERE is_demo"]) assert.equal((await one<{ n: number }>(`SELECT count(*)::int n FROM ${t}`)).n, 0, t);
    assert.ok((await listMembers()).some((m) => m.phone === "+923005550101"), "real members are untouched");
  });
});
