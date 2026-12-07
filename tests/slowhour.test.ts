import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { slowHourMatch, type SlowRule } from "../lib/slowhour";
import { computePricing } from "../lib/pricing";
import { pool } from "../lib/db";
import { buildQuote } from "../lib/offers";
import { saveFeatures, saveSlowRule, deleteSlowRule, listSlowRules, tryOnEnabled } from "../lib/admin/features";
import { sql, one, rejects } from "./helpers";

const R = (o: Partial<SlowRule>): SlowRule => ({ id: 1, label: "Quiet", days: [1, 2, 3, 4], from: "11:00", to: "14:00", percent: 15, serviceIds: null, minSpend: 0, ...o });
const svc = [{ id: 1, price: 1000 }, { id: 2, price: 500 }];
const t = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

describe("slow-hour matching (pure)", () => {
  test("applies inside the window, not outside", () => {
    assert.equal(slowHourMatch([R({})], 1, t("11:00"), svc)?.percent, 15);
    assert.equal(slowHourMatch([R({})], 1, t("13:59"), svc)?.percent, 15);
    assert.equal(slowHourMatch([R({})], 1, t("14:00"), svc), null, "end is exclusive");
    assert.equal(slowHourMatch([R({})], 1, t("10:59"), svc), null);
  });
  test("only on the chosen days", () => { assert.equal(slowHourMatch([R({})], 5, t("12:00"), svc), null); assert.equal(slowHourMatch([R({})], 0, t("12:00"), svc), null); assert.ok(slowHourMatch([R({})], 4, t("12:00"), svc)); });
  test("minimum booking and service filter", () => {
    assert.equal(slowHourMatch([R({ minSpend: 2000 })], 1, t("12:00"), svc), null);
    assert.equal(slowHourMatch([R({ serviceIds: [3] })], 1, t("12:00"), svc), null);
    assert.equal(slowHourMatch([R({ serviceIds: [2] })], 1, t("12:00"), svc)?.eligibleTotal, 500);
  });
  test("best of several rules wins", () => {
    const m = slowHourMatch([R({ id: 1, percent: 10 }), R({ id: 2, percent: 20 }), R({ id: 3, percent: 50, days: [6] })], 2, t("12:00"), svc);
    assert.equal(m?.ruleId, 2);
  });
});

describe("slow-hour in the pricing engine", () => {
  const base = { services: svc, stacking: "best" as const, advance: 500 };
  test("percent is taken off only the eligible part", () => {
    const p = computePricing({ ...base, slowHour: { percent: 20, label: "Quiet (20% off)", eligibleTotal: 500 } });
    assert.equal(p.discount, 100); assert.equal(p.total, 1400); assert.equal(p.lines[0].key, "slowhour");
  });
  test("beats a smaller default offer in 'best' mode; both apply when stacking", () => {
    const d = { percent: 10, label: "Default" }, s = { percent: 15, label: "Quiet", eligibleTotal: 1500 };
    assert.equal(computePricing({ ...base, defaultOffer: d, slowHour: s }).lines[0].key, "slowhour");
    const st = computePricing({ ...base, stacking: "stack", defaultOffer: d, slowHour: s });
    assert.deepEqual(st.lines.map((l) => l.key), ["default", "slowhour"]); assert.equal(st.subtotal - st.discount, st.total);
  });
  test("the advance is never discounted away", () => {
    const p = computePricing({ services: [{ id: 1, price: 600 }], stacking: "best", advance: 500, slowHour: { percent: 90, label: "x", eligibleTotal: 600 } });
    assert.equal(p.total, 500); assert.equal(p.payAtSalon, 0);
  });
});

describe("slow-hour with the database", () => {
  const ADMIN = "00000000-0000-4000-8000-0000000000a5";
  let admin = "";
  test("setup + rules are ignored while the feature is off", async () => {
    admin = ADMIN; await sql("INSERT INTO users (id, email, password_hash, role) VALUES ($1,'qa-slow@test','x','admin') ON CONFLICT DO NOTHING", [ADMIN]);
    await saveSlowRule(admin, null, { label: "Quiet", percent: "20", from: "11:00", to: "14:00", allServices: "on", active: "on" }, [1, 2, 3, 4], []);
    const off = await buildQuote(pool, { services: [{ id: 1, price: 1000 }], phone: null, email: null, date: "2027-03-01", time: "12:00" }); // 1 Mar 2027 is a Monday
    assert.ok(!off.pricing.lines.some((l) => l.key === "slowhour"));
  });
  test("applies Monday 12:00, not Monday 15:00, not Sunday; off switch removes it", async () => {
    await saveFeatures(admin, { slowHour: "on", slowHourShow: "on", tryon: undefined });
    await sql("UPDATE settings SET value='0'::jsonb WHERE key='offers.default_percent'");
    const q = (date: string, time: string) => buildQuote(pool, { services: [{ id: 1, price: 1000 }], phone: null, email: null, date, time });
    const mon = await q("2027-03-01", "12:00"); assert.equal(mon.pricing.discount, 200);
    assert.equal((await q("2027-03-01", "15:00")).pricing.discount, 0);
    assert.equal((await q("2027-03-07", "12:00")).pricing.discount, 0, "Sunday");
    assert.equal((await buildQuote(pool, { services: [{ id: 1, price: 1000 }], phone: null, email: null })).pricing.discount, 0, "no time given");
    await saveFeatures(admin, { slowHour: undefined, slowHourShow: "on" });
    assert.equal((await q("2027-03-01", "12:00")).pricing.discount, 0, "feature off");
  });
  test("validation", async () => {
    await rejects(saveSlowRule(admin, null, { label: "x", percent: "0", from: "11:00", to: "14:00", allServices: "on" }, [1], []), /Discount/);
    await rejects(saveSlowRule(admin, null, { label: "x", percent: "10", from: "14:00", to: "11:00", allServices: "on" }, [1], []), /after/);
    await rejects(saveSlowRule(admin, null, { label: "x", percent: "10", from: "11:00", to: "14:00", allServices: "on" }, [], []), /day/);
    await rejects(saveSlowRule(admin, null, { label: "x", percent: "10", from: "11:00", to: "14:00" }, [1], []), /service/);
    await rejects(saveSlowRule(admin, null, { label: "x", percent: "10", from: "11:00", to: "14:00" }, [1], [999999]), /doesn't exist/);
  });
  test("edit, pause and delete", async () => {
    const id = (await listSlowRules())[0].id;
    await saveSlowRule(admin, id, { label: "Edited", percent: "5", from: "10:00", to: "12:00", allServices: "on", active: "off" }, [2], []);
    const r = (await listSlowRules()).find((x) => x.id === id)!; assert.equal(r.label, "Edited"); assert.equal(r.active, false); assert.deepEqual(r.days, [2]);
    await deleteSlowRule(admin, id); assert.equal((await listSlowRules()).length, 0);
    await rejects(deleteSlowRule(admin, id), /not found/);
  });
  test("AI preview is off by default and follows the toggle", async () => {
    assert.equal(await tryOnEnabled(), false);
    await saveFeatures(admin, { tryon: "on" }); assert.equal(await tryOnEnabled(), true);
    await saveFeatures(admin, {}); assert.equal(await tryOnEnabled(), false);
  });
});
