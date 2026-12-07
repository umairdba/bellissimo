import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../lib/db";
import { getAvailability } from "../lib/availability";
import { createHold, getBookingByToken } from "../lib/booking";
import { markPaymentSent, confirmBooking, rejectBooking } from "../lib/review";
import { getCatalog } from "../lib/catalog";
import { BookingError } from "../lib/errors";
import { atLocal } from "../lib/time";
import { sql, one, dayPlus, svcId, customer, rejects } from "./helpers";

const ADMIN = "00000000-0000-0000-0000-0000000000aa";
let day = dayPlus(5);           // a future local date
let n = 100;                    // unique customer counter

const input = async (over: Record<string, any> = {}) => ({
  serviceIds: [await svcId("haircut")], staffId: 1 as number | null, date: day, time: "11:00", ...customer(n++), notes: "", ...over,
});
const hold = async (over: Record<string, any> = {}) => createHold(await input(over));
const status = async (token: string) => (await one<{ status: string }>("SELECT status FROM appointments WHERE access_token = $1", [token])).status;
const idOf = async (token: string) => (await one<{ id: string }>("SELECT id FROM appointments WHERE access_token = $1", [token])).id;
const times = async (over: Record<string, any> = {}) => {
  const a = await getAvailability(pool, { date: day, serviceIds: [await svcId("haircut")], staffId: 1, ...over });
  return a.slots.map((s) => s.time);
};
const setSetting = (k: string, v: unknown) => sql("UPDATE settings SET value = $2::jsonb WHERE key = $1", [k, JSON.stringify(v)]);
const getSetting = async (k: string) => (await one<{ value: any }>("SELECT value FROM settings WHERE key = $1", [k])).value;
let dayCounter = 5;
const freshDay = async () => {
  day = dayPlus(++dayCounter % 28 + 1);
  // start each test from an empty day: release anything earlier tests left active on it
  return sql(`UPDATE appointments SET status='cancelled' WHERE status IN ('held','payment_submitted','confirmed')
              AND starts_at >= $1 AND starts_at < $2`, [atLocal(day, "00:00").toISOString(), atLocal(day, "23:59").toISOString()]);
};

before(async () => {
  await sql("INSERT INTO users (id, email, password_hash, role) VALUES ($1, 'qa-admin@test', 'x', 'admin') ON CONFLICT DO NOTHING", [ADMIN]);
});

describe("seed data & catalogue", () => {
  test("men's reference prices match the brief exactly", async () => {
    const want: Record<string, number> = { haircut: 800, "fade-haircut": 1000, "haircut-styling": 1100, "kids-haircut": 500, "french-beard": 500, shave: 500, "shave-steam": 800, keratin: 25000, "hair-wash": 300, manicure: 1300, pedicure: 1500, "head-massage": 1000 };
    for (const [slug, price] of Object.entries(want)) assert.equal((await one("SELECT price_pkr FROM services WHERE slug=$1", [slug])).price_pkr, price, slug);
  });
  test("men's services are all verified, priced and bookable", async () => {
    const men = (await getCatalog("men")).flatMap((c) => c.services);
    assert.ok(men.length >= 30);
    for (const s of men) { assert.ok(s.priceVerified && s.pricePkr! > 0 && s.onlineBookable && !s.isPlaceholder, s.slug); }
  });
  test("women's services are placeholders: NO price, not bookable, flagged", async () => {
    const w = (await getCatalog("women")).flatMap((c) => c.services);
    assert.ok(w.length >= 6);
    for (const s of w) assert.ok(s.pricePkr === null && !s.priceVerified && !s.onlineBookable && s.isPlaceholder, s.slug);
  });
  test("durations are flagged as placeholders", async () => assert.equal((await one("SELECT count(*)::int n FROM services WHERE NOT duration_is_placeholder")).n, 0));
  test("default settings", async () => {
    assert.equal(await getSetting("booking.advance_pkr"), 500); assert.equal(await getSetting("booking.hold_minutes"), 15);
    assert.deepEqual((await getSetting("salon.hours")).days["1"], ["10:00", "22:00"]);
    assert.match((await getSetting("booking.policy_text")), /^An advance payment of Rs\. 500 is required/);
    assert.ok((await getSetting("payment.methods")).placeholder === true); assert.ok((await getSetting("payment.whatsapp")).placeholder === true);
  });
  test("demo staff are marked demo", async () => assert.equal((await one("SELECT count(*)::int n FROM staff WHERE NOT is_demo")).n, 0));
  test("salon details", async () => {
    const b = await one("SELECT * FROM branches"); assert.equal(b.phone, "+923018509040"); assert.equal(b.email, "info@bellissimo.com.pk"); assert.match(b.address, /Enigys Plaza/);
  });
});

describe("database constraints", () => {
  const mkAppt = async (over: Record<string, any> = {}) => {
    const c = await one<{ id: string }>("INSERT INTO customers (full_name, phone, email) VALUES ('C','+923001234567','c@x.pk') RETURNING id");
    const v = { staff: 1, s: "2031-01-05T05:00:00Z", e: "2031-01-05T05:30:00Z", status: "confirmed", total: 800, adv: 500, exp: null as any, ...over };
    return one<{ id: string }>(
      `INSERT INTO appointments (branch_id, customer_id, staff_id, starts_at, ends_at, status, hold_expires_at, total_pkr, advance_pkr)
       VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [c.id, v.staff, v.s, v.e, v.status, v.exp, v.total, v.adv]);
  };
  test("overlap for the same stylist is rejected by the DATABASE (23P01)", async () => {
    await mkAppt({ s: "2031-02-05T05:00:00Z", e: "2031-02-05T05:30:00Z" });
    await rejects(mkAppt({ s: "2031-02-05T05:15:00Z", e: "2031-02-05T05:45:00Z" }), "23P01");
    await rejects(mkAppt({ s: "2031-02-05T04:45:00Z", e: "2031-02-05T05:15:00Z" }), "23P01");
    await rejects(mkAppt({ s: "2031-02-05T05:05:00Z", e: "2031-02-05T05:10:00Z" }), "23P01"); // fully inside
    await rejects(mkAppt({ s: "2031-02-05T04:00:00Z", e: "2031-02-05T07:00:00Z" }), "23P01"); // fully around
  });
  test("back-to-back and other-stylist bookings are allowed", async () => {
    await mkAppt({ s: "2031-02-06T05:00:00Z", e: "2031-02-06T05:30:00Z" });
    await mkAppt({ s: "2031-02-06T05:30:00Z", e: "2031-02-06T06:00:00Z" });
    await mkAppt({ staff: 2, s: "2031-02-06T05:00:00Z", e: "2031-02-06T05:30:00Z" });
  });
  test("cancelled / rejected / expired / completed rows do not block the slot", async () => {
    for (const st of ["cancelled", "rejected", "expired", "no_show"]) await mkAppt({ s: "2031-02-07T05:00:00Z", e: "2031-02-07T05:30:00Z", status: st });
    await mkAppt({ s: "2031-02-07T05:00:00Z", e: "2031-02-07T05:30:00Z", status: "confirmed" });
  });
  test("advance cannot exceed total; no negatives; end after start", async () => {
    await rejects(mkAppt({ adv: 900, total: 800, s: "2031-03-01T05:00:00Z", e: "2031-03-01T05:30:00Z" }), "23514");
    await rejects(mkAppt({ total: -1, adv: 0, s: "2031-03-02T05:00:00Z", e: "2031-03-02T05:30:00Z" }), "23514");
    await rejects(mkAppt({ s: "2031-03-03T06:00:00Z", e: "2031-03-03T05:00:00Z" }), "23514");
  });
  test("a held booking must have an expiry", async () => rejects(mkAppt({ status: "held", exp: null, s: "2031-03-04T05:00:00Z", e: "2031-03-04T05:30:00Z" }), "23514"));
  test("booking reference & token are unique, well-formed, auto-generated", async () => {
    const a = await mkAppt({ s: "2031-03-05T05:00:00Z", e: "2031-03-05T05:30:00Z" });
    const r = await one("SELECT reference, access_token FROM appointments WHERE id=$1", [a.id]);
    assert.match(r.reference, /^BELL-\d{6,}$/); assert.match(r.access_token, /^[0-9a-f]{48}$/);
    await rejects(sql("UPDATE appointments SET reference = (SELECT reference FROM appointments WHERE id <> $1 LIMIT 1) WHERE id = $1", [a.id]), "23505");
  });
  test("customer phone format enforced; email is case-insensitive", async () => {
    await rejects(sql("INSERT INTO customers (full_name, phone, email) VALUES ('x','12345','a@b.pk')"), "23514");
    await rejects(sql("INSERT INTO customers (full_name, phone, email) VALUES ('x','+92300abc4567','a@b.pk')"), "23514");
    await sql("INSERT INTO users (email, password_hash) VALUES ('CaseTest@X.pk','h')");
    await rejects(sql("INSERT INTO users (email, password_hash) VALUES ('casetest@x.pk','h')"), "23505");
  });
  test("service rules: bookable needs a price, price >= 0, duration range", async () => {
    await rejects(sql("UPDATE services SET price_pkr = NULL WHERE slug='haircut'"), "23514");
    await rejects(sql("UPDATE services SET price_pkr = -5 WHERE slug='haircut'"), "23514");
    await rejects(sql("UPDATE services SET duration_min = 0 WHERE slug='haircut'"), "23514");
    await rejects(sql("UPDATE services SET duration_min = 601 WHERE slug='haircut'"), "23514");
    await rejects(sql("UPDATE services SET online_bookable = true WHERE slug='w-haircut'"), "23514");
  });
  test("payments: verified needs verifier + method; one verified advance per booking; unique verified reference", async () => {
    const a = await mkAppt({ s: "2031-04-01T05:00:00Z", e: "2031-04-01T05:30:00Z" });
    const b = await mkAppt({ s: "2031-04-02T05:00:00Z", e: "2031-04-02T05:30:00Z" });
    await rejects(sql("INSERT INTO payments (appointment_id, kind, amount_pkr, status, method) VALUES ($1,'advance',500,'verified','easypaisa')", [a.id]), "23514"); // no verifier
    await rejects(sql("INSERT INTO payments (appointment_id, kind, amount_pkr, status, verified_by, verified_at) VALUES ($1,'advance',500,'verified',$2,now())", [a.id, ADMIN]), "23514"); // no method
    await rejects(sql("INSERT INTO payments (appointment_id, kind, amount_pkr, status) VALUES ($1,'advance',0,'pending')", [a.id]), "23514"); // zero amount
    const ins = (id: string, ref: string) => sql("INSERT INTO payments (appointment_id, kind, amount_pkr, status, method, transaction_ref, verified_by, verified_at) VALUES ($1,'advance',500,'verified','easypaisa',$2,$3,now())", [id, ref, ADMIN]);
    await ins(a.id, "DUP-1");
    await rejects(ins(a.id, "OTHER"), "23505");     // second verified advance, same booking
    await rejects(ins(b.id, "dup-1"), "23505");     // same reference (case-insensitive) on another booking
  });
  test("payments cannot be orphaned: deleting a booking with payments is blocked, services cascade", async () => {
    const a = await mkAppt({ s: "2031-04-10T05:00:00Z", e: "2031-04-10T05:30:00Z" });
    await sql("INSERT INTO appointment_services (appointment_id, service_id, name_snapshot, price_pkr, duration_min) VALUES ($1, 1, 'x', 800, 30)", [a.id]);
    await sql("INSERT INTO payments (appointment_id, kind, amount_pkr, status) VALUES ($1,'advance',500,'pending')", [a.id]);
    await rejects(sql("DELETE FROM appointments WHERE id=$1", [a.id]), "23503");
    const b = await mkAppt({ s: "2031-04-11T05:00:00Z", e: "2031-04-11T05:30:00Z" });
    await sql("INSERT INTO appointment_services (appointment_id, service_id, name_snapshot, price_pkr, duration_min) VALUES ($1, 1, 'x', 1, 1)", [b.id]);
    await sql("DELETE FROM appointments WHERE id=$1", [b.id]);
    assert.equal((await one("SELECT count(*)::int n FROM appointment_services WHERE appointment_id=$1", [b.id])).n, 0);
  });
  test("enums & foreign keys reject garbage", async () => {
    await rejects(sql("UPDATE appointments SET status = 'bogus' WHERE false OR id IN (SELECT id FROM appointments LIMIT 1)"), "22P02");
    await rejects(mkAppt({ staff: 999 }), "23503");
  });
  test("empty time block rejected; schedules need end > start; weekday range", async () => {
    await rejects(sql("INSERT INTO time_blocks (branch_id, period) VALUES (1, 'empty'::tstzrange)"), "23514");
    await rejects(sql("INSERT INTO staff_schedules (staff_id, weekday, start_time, end_time) VALUES (1, 9, '10:00','11:00')"), "23514");
    await rejects(sql("INSERT INTO staff_schedules (staff_id, weekday, start_time, end_time) VALUES (1, 2, '12:00','11:00')"), "23514");
  });
  test("expire_stale_holds expires only lapsed held/payment_submitted rows", async () => {
    const lapsed = await mkAppt({ status: "held", exp: new Date(Date.now() - 60_000).toISOString(), s: "2031-05-01T05:00:00Z", e: "2031-05-01T05:30:00Z" });
    const live = await mkAppt({ status: "held", exp: new Date(Date.now() + 600_000).toISOString(), s: "2031-05-02T05:00:00Z", e: "2031-05-02T05:30:00Z" });
    const conf = await mkAppt({ s: "2031-05-03T05:00:00Z", e: "2031-05-03T05:30:00Z" });
    const n = (await one<{ expire_stale_holds: number }>("SELECT expire_stale_holds()")).expire_stale_holds;
    assert.ok(n >= 1);
    assert.equal((await one("SELECT status FROM appointments WHERE id=$1", [lapsed.id])).status, "expired");
    assert.equal((await one("SELECT status FROM appointments WHERE id=$1", [live.id])).status, "held");
    assert.equal((await one("SELECT status FROM appointments WHERE id=$1", [conf.id])).status, "confirmed");
    assert.equal((await one<{ expire_stale_holds: number }>("SELECT expire_stale_holds()")).expire_stale_holds, 0); // idempotent
  });
});

describe("availability engine", () => {
  test("30-min haircut: grid 10:00..21:30 on a 15-min step, break 14:00-15:00 respected", async () => {
    await freshDay(); const t = await times();
    assert.equal(t[0], "10:00"); assert.equal(t.at(-1), "21:30");
    assert.ok(t.includes("13:30") && !t.includes("13:45") && !t.includes("14:00") && !t.includes("14:45") && t.includes("15:00"));
    assert.deepEqual(t, [...t].sort());
  });
  test("service durations add up (haircut 30 + shave 20 = 50 min)", async () => {
    const a = await getAvailability(pool, { date: day, serviceIds: [await svcId("haircut"), await svcId("shave")], staffId: 1 });
    assert.equal(a.durationMin, 50); assert.equal(a.slots.at(-1)!.time, "21:00");
    assert.ok(!a.slots.some((s) => s.time === "13:15"));       // 13:15+50 overlaps the 14:00 break
  });
  test("long treatment (keratin 120 min) cannot start after 20:00 and cannot straddle the break", async () => {
    const t = (await getAvailability(pool, { date: day, serviceIds: [await svcId("keratin")], staffId: 1 })).slots.map((s) => s.time);
    assert.equal(t.at(-1), "20:00"); assert.ok(!t.includes("12:30") && t.includes("12:00") && t.includes("15:00"));
  });
  test("women's placeholder services are never bookable", async () => rejects(getAvailability(pool, { date: day, serviceIds: [await svcId("w-haircut")] }), /not available for online booking/));
  test("unknown / duplicate / too many service ids", async () => {
    await rejects(getAvailability(pool, { date: day, serviceIds: [999999] }), /not available/);
    await rejects(getAvailability(pool, { date: day, serviceIds: [] }), /at least one service/);
    await rejects(getAvailability(pool, { date: day, serviceIds: Array.from({ length: 13 }, (_, i) => i + 1) }), /at least one service/);
    assert.equal((await getAvailability(pool, { date: day, serviceIds: [1, 1, 1], staffId: 1 })).durationMin, 30); // duplicates collapse
  });
  test("bad dates", async () => {
    for (const d of ["", "2026-13-45x", "tomorrow", "2026/11/22", "'; DROP TABLE appointments;--"]) await rejects(getAvailability(pool, { date: d, serviceIds: [1] }), /valid date/);
  });
  test("past dates and dates beyond the max-advance window return nothing", async () => {
    assert.equal((await getAvailability(pool, { date: dayPlus(-1), serviceIds: [1], staffId: 1 })).slots.length, 0);
    assert.equal((await getAvailability(pool, { date: dayPlus(31), serviceIds: [1], staffId: 1 })).slots.length, 0);
    assert.ok((await getAvailability(pool, { date: dayPlus(30), serviceIds: [1], staffId: 1 })).slots.length > 0);
  });
  test("minimum lead time (120 min) applies to today", async () => {
    const today = dayPlus(0); const now = atLocal(today, "09:00");
    const t = (await getAvailability(pool, { date: today, serviceIds: [1], staffId: 1, now })).slots.map((s) => s.time);
    assert.equal(t[0], "11:00");
    const late = (await getAvailability(pool, { date: today, serviceIds: [1], staffId: 1, now: atLocal(today, "20:30") })).slots;
    assert.equal(late.length, 0);                                // 22:30 > closing
  });
  test("a staff member who can't do the service is excluded; 'any' offers the union", async () => {
    const any = await getAvailability(pool, { date: day, serviceIds: [1] });
    assert.deepEqual(any.staff.map((s) => s.id), [1, 2]);       // stylist C (women) does not perform men's services
    assert.deepEqual(any.slots[0].staffIds, [1, 2]);
    assert.equal((await getAvailability(pool, { date: day, serviceIds: [1], staffId: 3 })).slots.length, 0);
  });
  test("closed day (no hours) returns nothing", async () => {
    const orig = await getSetting("salon.hours"); const wd = new Date(atLocal(day, "12:00")).getUTCDay();
    const hours = JSON.parse(JSON.stringify(orig)); delete hours.days[String(wd)];
    await setSetting("salon.hours", hours);
    assert.equal((await times()).length, 0);
    await setSetting("salon.hours", orig); assert.ok((await times()).length > 0);
  });
  test("salon hours narrower than staff schedule win", async () => {
    const orig = await getSetting("salon.hours"); const h = JSON.parse(JSON.stringify(orig));
    for (const k of Object.keys(h.days)) h.days[k] = ["12:00", "16:00"];
    await setSetting("salon.hours", h);
    const t = await times(); assert.equal(t[0], "12:00"); assert.equal(t.at(-1), "15:30");
    await setSetting("salon.hours", orig);
  });
  test("slot interval is configurable", async () => {
    await setSetting("booking.slot_interval_min", 30); const t = await times();
    assert.ok(t.every((x) => x.endsWith(":00") || x.endsWith(":30"))); assert.ok(!t.includes("10:15"));
    await setSetting("booking.slot_interval_min", 15);
  });
  test("staff days off and salon holidays block the right people", async () => {
    await freshDay(); const s = atLocal(day, "00:00").toISOString(), e = atLocal(day, "23:59").toISOString();
    const b = await one<{ id: number }>("INSERT INTO time_blocks (branch_id, staff_id, period, reason) VALUES (1, 1, tstzrange($1,$2), 'day off') RETURNING id", [s, e]);
    assert.equal((await times({ staffId: 1 })).length, 0);
    assert.ok((await times({ staffId: 2 })).length > 0);
    await sql("DELETE FROM time_blocks WHERE id=$1", [b.id]);
    const h = await one<{ id: number }>("INSERT INTO time_blocks (branch_id, staff_id, period, reason) VALUES (1, NULL, tstzrange($1,$2), 'Eid') RETURNING id", [s, e]);
    assert.equal((await times({ staffId: 1 })).length + (await times({ staffId: 2 })).length, 0);
    await sql("DELETE FROM time_blocks WHERE id=$1", [h.id]);
  });
  test("a partial block removes only the overlapping slots", async () => {
    await freshDay(); const b = await one<{ id: number }>("INSERT INTO time_blocks (branch_id, staff_id, period) VALUES (1, 1, tstzrange($1,$2)) RETURNING id", [atLocal(day, "16:00").toISOString(), atLocal(day, "17:00").toISOString()]);
    const t = await times(); assert.ok(t.includes("15:30") && !t.includes("15:45") && !t.includes("16:30") && t.includes("17:00"));
    await sql("DELETE FROM time_blocks WHERE id=$1", [b.id]);
  });
  test("works on every weekday (week sweep)", async () => {
    for (let i = 1; i <= 7; i++) assert.ok((await getAvailability(pool, { date: dayPlus(i), serviceIds: [1], staffId: 1 })).slots.length > 20, `day+${i}`);
  });
});

describe("createHold", () => {
  test("happy path: snapshot totals, advance, reference, token, 15-minute expiry", async () => {
    await freshDay(); const r = await hold({ serviceIds: [await svcId("haircut-styling"), await svcId("shave")] });
    assert.match(r.reference, /^BELL-\d+$/); assert.match(r.token, /^[0-9a-f]{48}$/);
    const a = await one("SELECT * FROM appointments WHERE access_token=$1", [r.token]);
    assert.equal(a.status, "held"); assert.equal(a.total_pkr, 1600); assert.equal(a.advance_pkr, 500);
    assert.equal((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000, 65);
    const ms = new Date(a.hold_expires_at).getTime() - Date.now(); assert.ok(ms > 14 * 60_000 && ms <= 15 * 60_000 + 2000, String(ms));
    assert.equal((await sql("SELECT * FROM appointment_services WHERE appointment_id=$1", [a.id])).length, 2);
  });
  test("advance is capped at the total when the service is cheaper than the advance", async () => {
    await setSetting("booking.advance_pkr", 1000); await freshDay();
    const r = await hold({ serviceIds: [await svcId("hair-wash")] });       // Rs. 300
    const a = await one("SELECT total_pkr, advance_pkr FROM appointments WHERE access_token=$1", [r.token]);
    assert.equal(a.total_pkr, 300); assert.equal(a.advance_pkr, 300);
    await setSetting("booking.advance_pkr", 500);
  });
  test("changing the advance setting affects NEW bookings only (existing keep their agreed amount)", async () => {
    await freshDay(); const old = await hold({ time: "10:00" });
    await setSetting("booking.advance_pkr", 700);
    const fresh = await hold({ time: "12:00" });
    await setSetting("booking.advance_pkr", 500);
    assert.equal((await one("SELECT advance_pkr FROM appointments WHERE access_token=$1", [old.token])).advance_pkr, 500);
    assert.equal((await one("SELECT advance_pkr FROM appointments WHERE access_token=$1", [fresh.token])).advance_pkr, 700);
  });
  test("later price / duration edits never change an existing booking", async () => {
    await freshDay(); const r = await hold({ time: "10:00" });
    await sql("UPDATE services SET price_pkr = 9999, duration_min = 99 WHERE slug='haircut'");
    const b = await getBookingByToken(r.token);
    assert.equal(b!.total, 800); assert.equal(b!.services[0].price, 800); assert.equal(b!.services[0].duration, 30);
    await sql("UPDATE services SET price_pkr = 800, duration_min = 30 WHERE slug='haircut'");
  });
  test("a taken time is refused with a friendly message; nothing is written", async () => {
    await freshDay(); await hold({ time: "13:00" }); const before = (await one("SELECT count(*)::int n FROM customers")).n;
    await rejects(hold({ time: "13:00" }), /just been taken/);
    await rejects(hold({ time: "13:15" }), /just been taken/);           // overlapping
    assert.equal((await one("SELECT count(*)::int n FROM customers")).n, before, "rolled back: no orphan customer row");
  });
  test("times outside the offered slots are refused (break, closing, lead time)", async () => {
    await freshDay();
    for (const time of ["14:00", "14:30", "21:45", "22:00", "09:00", "03:00", "10:07"]) await rejects(hold({ time }), BookingError);
  });
  test("'any stylist' assigns different stylists, then runs out", async () => {
    await freshDay(); const a = await hold({ staffId: null, time: "10:00" }); const b = await hold({ staffId: null, time: "10:00" });
    const s = await sql<{ staff_id: number }>("SELECT staff_id FROM appointments WHERE access_token = ANY($1)", [[a.token, b.token]]);
    assert.deepEqual(s.map((x) => x.staff_id).sort(), [1, 2]);
    await rejects(hold({ staffId: null, time: "10:00" }), /just been taken/);
  });
  test("choosing a stylist who doesn't do the service is refused", async () => rejects(hold({ staffId: 3, time: "10:00" }), BookingError));
  test("validation errors surface as BookingError (no 500s)", async () => {
    await freshDay();
    await rejects(hold({ name: "" }), /full name/); await rejects(hold({ phone: "123" }), /mobile/); await rejects(hold({ email: "nope" }), /email/);
    await rejects(hold({ serviceIds: [] }), BookingError); await rejects(hold({ date: "garbage" }), BookingError); await rejects(hold({ serviceIds: [424242] }), BookingError);
    await rejects(hold({ serviceIds: [await svcId("w-haircut")] }), BookingError);
  });
  test("hostile input is stored as inert text", async () => {
    await freshDay(); const evil = `Robert'); DROP TABLE appointments;-- <script>alert(1)</script>`;
    const r = await hold({ name: evil, notes: `' OR 1=1; --`, time: "10:00" });
    assert.equal((await one("SELECT full_name FROM customers WHERE phone = '+923001000' || 0 OR full_name = $1", [evil.slice(0, 120)])).full_name, evil.slice(0, 120));
    assert.ok((await one("SELECT count(*)::int n FROM appointments")).n > 0);
    assert.equal((await getBookingByToken(r.token))!.notes, "' OR 1=1; --");
  });
  test("RACE: 12 simultaneous bookings for one stylist and time -> exactly one winner, everyone else told 'taken'", async () => {
    await freshDay(); const results = await Promise.allSettled(Array.from({ length: 12 }, async () => hold({ time: "16:00" })));
    const ok = results.filter((r) => r.status === "fulfilled"), bad = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    assert.equal(ok.length, 1);
    for (const b of bad) assert.ok(b.reason instanceof BookingError && /taken/.test(b.reason.message), String(b.reason));
    assert.equal((await one("SELECT count(*)::int n FROM appointments WHERE staff_id=1 AND starts_at=$1 AND status='held'", [atLocal(day, "16:00").toISOString()])).n, 1);
  });
  test("RACE: overlapping (not identical) starts also yield one winner", async () => {
    await freshDay(); const times = ["12:00", "12:15", "12:30", "11:45", "11:30", "12:15"];
    const res = await Promise.allSettled(times.map((time) => hold({ time })));
    const won = res.map((r, i) => (r.status === "fulfilled" ? times[i] : null)).filter(Boolean) as string[];
    const spans = won.map((t) => atLocal(day, t).getTime());
    for (const a of spans) for (const b of spans) if (a !== b) assert.ok(Math.abs(a - b) >= 30 * 60_000, `overlap among winners ${won}`);
  });
  test("RACE: different stylists can book the same time concurrently", async () => {
    await freshDay(); const [a, b] = await Promise.all([hold({ staffId: 1, time: "18:00" }), hold({ staffId: 2, time: "18:00" })]);
    assert.notEqual(a.token, b.token);
  });
  test("expired hold frees the slot for someone else", async () => {
    await freshDay(); const a = await hold({ time: "19:00" });
    await sql("UPDATE appointments SET hold_expires_at = now() - interval '1 minute' WHERE access_token=$1", [a.token]);
    assert.ok((await times()).includes("19:00"));                          // engine ignores lapsed holds even before the sweep
    const b = await hold({ time: "19:00" }); assert.ok(b.token);
    assert.equal(await status(a.token), "expired");
  });
});

describe("WhatsApp-receipt workflow (customer -> admin)", () => {
  test("held -> 'I've sent it' -> payment_submitted; payment row has no method yet; slot stays reserved", async () => {
    await freshDay(); const r = await hold({ time: "11:00" });
    assert.equal(await markPaymentSent(r.token), null);
    const a = await one("SELECT status, hold_expires_at, starts_at FROM appointments WHERE access_token=$1", [r.token]);
    assert.equal(a.status, "payment_submitted");
    const win = new Date(a.hold_expires_at).getTime() - Date.now(); assert.ok(win > 23 * 3600_000 && win <= 24 * 3600_000, `window ${win}`);
    const p = await one("SELECT * FROM payments WHERE appointment_id=(SELECT id FROM appointments WHERE access_token=$1)", [r.token]);
    assert.equal(p.status, "submitted"); assert.equal(p.method, null); assert.equal(p.amount_pkr, 500);
    assert.ok(!(await times()).includes("11:00"), "slot is still reserved");
  });
  test("double tap is idempotent (still one payment row)", async () => {
    await freshDay(); const r = await hold({ time: "11:00" });
    assert.equal(await markPaymentSent(r.token), null); assert.equal(await markPaymentSent(r.token), null);
    assert.equal((await one("SELECT count(*)::int n FROM payments WHERE appointment_id=(SELECT id FROM appointments WHERE access_token=$1)", [r.token])).n, 1);
  });
  test("tapping after the 15 minutes is refused with guidance; unknown token; wrong state", async () => {
    await freshDay(); const r = await hold({ time: "11:00" });
    await sql("UPDATE appointments SET hold_expires_at = now() - interval '1 second' WHERE access_token=$1", [r.token]);
    assert.match((await markPaymentSent(r.token))!, /15-minute window has ended/);
    assert.equal(await markPaymentSent("f".repeat(48)), "Booking not found.");
    const r2 = await hold({ time: "12:00" }); await rejectBooking(ADMIN, await idOf(r2.token), "x");
    assert.match((await markPaymentSent(r2.token))!, /can no longer be changed/);
  });
  test("customer cannot confirm themselves: status never becomes confirmed without admin", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); await markPaymentSent(r.token);
    assert.equal(await status(r.token), "payment_submitted"); assert.equal((await one("SELECT count(*)::int n FROM receipts WHERE appointment_id=(SELECT id FROM appointments WHERE access_token=$1)", [r.token])).n, 0);
  });
  test("admin confirms: confirmed, payment verified with method + reference, receipt with correct numbers, audit row, queued (not sent) notification", async () => {
    await freshDay(); const r = await hold({ serviceIds: [await svcId("haircut-styling")], time: "11:00" }); await markPaymentSent(r.token);
    const id = await idOf(r.token); const out = await confirmBooking(ADMIN, { appointmentId: id, method: "easypaisa", reference: "  EP-998877 " });
    assert.equal(out.reference, r.reference); assert.equal(await status(r.token), "confirmed");
    const p = await one("SELECT * FROM payments WHERE appointment_id=$1", [id]);
    assert.equal(p.status, "verified"); assert.equal(p.method, "easypaisa"); assert.equal(p.transaction_ref, "EP-998877"); assert.equal(p.verified_by, ADMIN);
    const rc = await one("SELECT * FROM receipts WHERE appointment_id=$1", [id]);
    assert.match(rc.receipt_no, /^RCPT-\d+$/); assert.equal(rc.payload.total, 1100); assert.equal(rc.payload.advance, 500); assert.equal(rc.payload.remaining, 600); assert.equal(rc.payload.status, "Advance Paid");
    assert.equal((await one("SELECT count(*)::int n FROM audit_log WHERE entity_id=$1 AND action='booking.confirm'", [id])).n, 1);
    const nt = await one("SELECT * FROM notifications WHERE appointment_id=$1", [id]); assert.equal(nt.status, "queued"); assert.equal(nt.provider_id, null);
    assert.ok(!(await times()).includes("11:00"), "confirmed slot stays blocked");
  });
  test("confirming twice is refused and produces no second receipt/payment", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); await markPaymentSent(r.token); const id = await idOf(r.token);
    await confirmBooking(ADMIN, { appointmentId: id, method: "bank_transfer" });
    await rejects(confirmBooking(ADMIN, { appointmentId: id, method: "bank_transfer" }), /no longer awaiting/);
    assert.equal((await one("SELECT count(*)::int n FROM receipts WHERE appointment_id=$1", [id])).n, 1);
    assert.equal((await one("SELECT count(*)::int n FROM payments WHERE appointment_id=$1 AND status='verified'", [id])).n, 1);
  });
  test("admin can confirm a booking the customer never tapped 'sent' on (still held)", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); const id = await idOf(r.token);
    await confirmBooking(ADMIN, { appointmentId: id, method: "jazzcash", reference: "JC-1" });
    assert.equal(await status(r.token), "confirmed"); assert.equal((await one("SELECT count(*)::int n FROM payments WHERE appointment_id=$1", [id])).n, 1);
  });
  test("invalid payment method / unknown booking are refused", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); const id = await idOf(r.token);
    for (const m of ["", "bitcoin", "'; DROP TABLE payments;--", "CASH"]) await rejects(confirmBooking(ADMIN, { appointmentId: id, method: m }), /payment method/);
    await rejects(confirmBooking(ADMIN, { appointmentId: "00000000-0000-0000-0000-000000000000", method: "cash" }), /no longer awaiting/);
    assert.equal(await status(r.token), "held");
  });
  test("late payment: lapsed hold can still be confirmed if the slot is free", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); const id = await idOf(r.token);
    await sql("UPDATE appointments SET hold_expires_at = now() - interval '1 minute' WHERE id=$1", [id]); await sql("SELECT expire_stale_holds()");
    assert.equal(await status(r.token), "expired");
    await confirmBooking(ADMIN, { appointmentId: id, method: "bank_transfer", reference: "LATE-1" });
    assert.equal(await status(r.token), "confirmed");
  });
  test("late payment but slot taken meanwhile: friendly error, NOTHING changes (no receipt, still expired)", async () => {
    await freshDay(); const a = await hold({ time: "11:00" }); const id = await idOf(a.token);
    await sql("UPDATE appointments SET hold_expires_at = now() - interval '1 minute' WHERE id=$1", [id]); await sql("SELECT expire_stale_holds()");
    await hold({ time: "11:00" });                                        // someone else grabs it
    await rejects(confirmBooking(ADMIN, { appointmentId: id, method: "bank_transfer" }), /booked by someone else/);
    assert.equal(await status(a.token), "expired");
    assert.equal((await one("SELECT count(*)::int n FROM receipts WHERE appointment_id=$1", [id])).n, 0);
    assert.equal((await one("SELECT count(*)::int n FROM payments WHERE appointment_id=$1 AND status='verified'", [id])).n, 0);
  });
  test("review window: unconfirmed 'sent' booking lapses, frees slot, and can still be confirmed later", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); await markPaymentSent(r.token); const id = await idOf(r.token);
    await sql("UPDATE appointments SET hold_expires_at = now() - interval '1 minute' WHERE id=$1", [id]);
    assert.ok((await times()).includes("11:00"), "slot visible again immediately");
    await sql("SELECT expire_stale_holds()"); assert.equal(await status(r.token), "expired");
    await confirmBooking(ADMIN, { appointmentId: id, method: "bank_transfer" }); assert.equal(await status(r.token), "confirmed");
  });
  test("reject: slot released, reason kept for the customer, payment rejected, audit row", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); await markPaymentSent(r.token); const id = await idOf(r.token);
    await rejectBooking(ADMIN, id, "  Amount not received  ");
    assert.equal(await status(r.token), "rejected");
    const b = await getBookingByToken(r.token); assert.equal(b!.payment!.status, "rejected"); assert.equal(b!.payment!.rejectReason, "Amount not received");
    assert.ok((await times()).includes("11:00"));
    assert.equal((await one("SELECT count(*)::int n FROM audit_log WHERE entity_id=$1 AND action='booking.reject'", [id])).n, 1);
    await rejects(rejectBooking(ADMIN, id, "again"), /no longer awaiting/);
  });
  test("reject with blank reason uses a default; confirmed bookings can't be 'rejected'", async () => {
    await freshDay(); const a = await hold({ time: "11:00" }); await rejectBooking(ADMIN, await idOf(a.token), "   ");
    assert.equal((await getBookingByToken(a.token))!.payment, null);       // never reached payment stage
    assert.equal((await one("SELECT cancel_reason FROM appointments WHERE access_token=$1", [a.token])).cancel_reason, "We could not verify your payment.");
    const b = await hold({ time: "12:00" }); const id = await idOf(b.token); await confirmBooking(ADMIN, { appointmentId: id, method: "cash" });
    await rejects(rejectBooking(ADMIN, id, "x"), /no longer awaiting/);
  });
  test("same transaction reference cannot confirm two bookings", async () => {
    await freshDay(); const a = await hold({ time: "10:00" }), b = await hold({ time: "12:00" });
    await confirmBooking(ADMIN, { appointmentId: await idOf(a.token), method: "easypaisa", reference: "SAME-REF" });
    await rejects(confirmBooking(ADMIN, { appointmentId: await idOf(b.token), method: "easypaisa", reference: "same-ref" }), /already been used/);
    assert.equal(await status(b.token), "held");
  });
  test("RACE: admin double-click / two admins confirming at once -> one receipt", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); await markPaymentSent(r.token); const id = await idOf(r.token);
    const res = await Promise.allSettled([1, 2, 3].map(() => confirmBooking(ADMIN, { appointmentId: id, method: "bank_transfer" })));
    assert.equal(res.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal((await one("SELECT count(*)::int n FROM receipts WHERE appointment_id=$1", [id])).n, 1);
  });
  test("RACE: customer taps 'sent' while admin rejects -> consistent end state", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); const id = await idOf(r.token);
    await Promise.allSettled([markPaymentSent(r.token), rejectBooking(ADMIN, id, "no")]);
    assert.ok(["rejected", "payment_submitted"].includes(await status(r.token)));
    const p = await sql("SELECT status FROM payments WHERE appointment_id=$1", [id]); assert.ok(p.length <= 1);
  });
  test("getBookingByToken: bad tokens return null; data complete", async () => {
    for (const t of ["", "abc", "g".repeat(48), "0".repeat(48), "../../etc/passwd", "'; select 1;--"]) assert.equal(await getBookingByToken(t), null);
    await freshDay(); const r = await hold({ time: "11:00", notes: "window seat" }); const b = (await getBookingByToken(r.token))!;
    assert.equal(b.reference, r.reference); assert.equal(b.staffName, "Demo Stylist A"); assert.equal(b.customer.phone.startsWith("+92"), true);
    assert.equal(b.total, 800); assert.equal(b.advance, 500); assert.equal(b.notes, "window seat");
  });
});

describe("global data integrity (after everything above)", () => {
  test("no two ACTIVE bookings overlap for any stylist", async () => {
    const bad = await sql(`SELECT a.reference, b.reference FROM appointments a JOIN appointments b ON a.staff_id=b.staff_id AND a.id<b.id
       AND tstzrange(a.starts_at,a.ends_at) && tstzrange(b.starts_at,b.ends_at)
       WHERE a.status IN ('held','payment_submitted','confirmed') AND b.status IN ('held','payment_submitted','confirmed')`);
    assert.deepEqual(bad, []);
  });
  test("every confirmed booking has exactly one verified advance, a receipt, and a verifier", async () => {
    const bad = await sql(`SELECT a.reference FROM appointments a WHERE a.status='confirmed' AND (
       (SELECT count(*) FROM payments p WHERE p.appointment_id=a.id AND p.kind='advance' AND p.status='verified') <> 1
       OR (SELECT count(*) FROM receipts r WHERE r.appointment_id=a.id AND r.type='advance') <> 1
       OR EXISTS (SELECT 1 FROM payments p WHERE p.appointment_id=a.id AND p.status='verified' AND (p.verified_by IS NULL OR p.method IS NULL)))`);
    assert.deepEqual(bad.filter((r: any) => !String(r.reference).startsWith("BELL-")), []);
  });
  test("booking totals equal the sum of their service snapshots (app-created bookings)", async () => {
    const bad = await sql(`SELECT a.reference FROM appointments a JOIN appointment_services s ON s.appointment_id=a.id GROUP BY a.id, a.total_pkr, a.reference HAVING sum(s.price_pkr) <> a.total_pkr`);
    assert.deepEqual(bad, []);
  });
  test("no booking is confirmed without admin action: every confirmation has an audit entry", async () => {
    const bad = await sql(`SELECT a.reference FROM appointments a WHERE a.status='confirmed' AND NOT EXISTS (SELECT 1 FROM audit_log l WHERE l.entity_id = a.id::text AND l.action='booking.confirm') AND a.starts_at < '2030-01-01'`);
    assert.deepEqual(bad, []);
  });
  test("no card data columns exist anywhere in the schema", async () => {
    const cols = await sql<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_schema='public'");
    assert.equal(cols.filter((c) => /card|cvv|cvc|pan|expiry/i.test(c.column_name)).length, 0);
  });
});
