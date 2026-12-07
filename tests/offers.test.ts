import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../lib/db";
import { createHold, getBookingByToken } from "../lib/booking";
import { confirmBooking } from "../lib/review";
import { atLocal, localDate } from "../lib/time";
import { computePricing, loyaltyProgress } from "../lib/pricing";
import { buildQuote, listPackages, voucherUsage } from "../lib/offers";
import { saveOfferSettings, savePackage, saveVoucher, listVouchers } from "../lib/admin/offers";
import { cancelAppointment, completeAppointment, listAppointments } from "../lib/admin/appointments";
import { createRequest, submitReview, approvedReviews } from "../lib/customer";
import { decideRequest, listRequests } from "../lib/admin/requests";
import { addManualReview, setReviewStatus, listReviewsAdmin, deleteReview } from "../lib/admin/reviews";
import { listCustomers } from "../lib/admin/customers";
import { report } from "../lib/admin/reports";
import { fillTemplate, markReminded, reminderView } from "../lib/admin/reminders";
import { archiveOld, cutoffFor, deleteOld, preview, restoreArchived } from "../lib/admin/retention";
import { saveStaff } from "../lib/admin/staff";
import { toCsv } from "../lib/csv";
import { BookingError } from "../lib/errors";
import { sql, one, dayPlus, svcId, customer, rejects, discountOff } from "./helpers";

const ADMIN = "00000000-0000-0000-0000-0000000000bb";
let n = 9000, dayCounter = 4, day = dayPlus(4);
const freshDay = async () => {
  day = dayPlus((++dayCounter % 26) + 3);
  await sql(`UPDATE appointments SET status='cancelled' WHERE status IN ('held','payment_submitted','confirmed') AND starts_at >= $1 AND starts_at < $2`, [atLocal(day, "00:00").toISOString(), atLocal(day, "23:59").toISOString()]);
};
const set = (k: string, v: unknown) => sql("INSERT INTO settings (key, value) VALUES ($1,$2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [k, JSON.stringify(v)]);
const idOf = async (token: string) => (await one<{ id: string }>("SELECT id FROM appointments WHERE access_token=$1", [token])).id;
const price = async (slug: string) => (await one<{ price_pkr: number }>("SELECT price_pkr FROM services WHERE slug=$1", [slug])).price_pkr;
let slotNo = 0;
// start times 90 min apart that avoid the seeded 14:00–15:00 break, so consecutive holds in one test never overlap
const TIMES = ["10:00", "11:30", "15:00", "16:30", "18:00", "19:30"];
const nextTime = () => TIMES[slotNo++ % TIMES.length];
const hold = async (over: Record<string, any> = {}) => createHold({ serviceIds: [await svcId("haircut")], staffId: 1, date: day, time: nextTime(), ...customer(n++), notes: "", ...over });
const confirmed = async (over: Record<string, any> = {}) => { const r = await hold(over); const id = await idOf(r.token); await confirmBooking(ADMIN, { appointmentId: id, method: "cash" }); return { ...r, id }; };
const row = (id: string) => one<any>("SELECT * FROM appointments WHERE id=$1", [id]);
const vcode = () => `T${n++}`;

before(async () => {
  await discountOff;
  await sql("INSERT INTO users (id, email, password_hash, role) VALUES ($1,'qa-offers@test','x','admin') ON CONFLICT DO NOTHING", [ADMIN]);
  await set("loyalty.enabled", false);
});

describe("pricing engine (pure)", () => {
  const svc = [{ id: 1, price: 1000 }, { id: 2, price: 500 }];
  const base = { services: svc, stacking: "best" as const, advance: 500 };
  test("no offers: total = subtotal, advance capped by subtotal", () => {
    const p = computePricing(base); assert.deepEqual([p.subtotal, p.discount, p.total, p.advance, p.payAtSalon], [1500, 0, 1500, 500, 1000]);
    assert.equal(computePricing({ ...base, services: [{ id: 1, price: 300 }] }).advance, 300);
  });
  test("percent discount rounds down; invariant subtotal - discount = total", () => {
    const p = computePricing({ ...base, services: [{ id: 1, price: 999 }], defaultOffer: { percent: 10, label: "x" } });
    assert.equal(p.discount, 99); assert.equal(p.total, 900); assert.equal(p.subtotal - p.discount, p.total);
  });
  test("best mode picks only the largest saving; ties keep package > voucher > loyalty > default", () => {
    const p = computePricing({ ...base, defaultOffer: { percent: 10, label: "def" }, loyalty: { percent: 20, label: "loy" }, voucher: { code: "V", kind: "amount", amount: 100 } });
    assert.equal(p.lines.length, 1); assert.equal(p.lines[0].key, "loyalty"); assert.equal(p.discount, 300);
    const tie = computePricing({ ...base, defaultOffer: { percent: 10, label: "def" }, voucher: { code: "V", kind: "amount", amount: 150 } });
    assert.equal(tie.lines[0].key, "voucher");
  });
  test("stack mode applies package, then default %, loyalty %, voucher on what is left", () => {
    const p = computePricing({ ...base, stacking: "stack", pkg: { id: 9, name: "Set", price: 1200, serviceIds: [1, 2] }, defaultOffer: { percent: 10, label: "def" }, voucher: { code: "V", kind: "amount", amount: 50 } });
    assert.deepEqual(p.lines.map((l) => [l.key, l.amount]), [["package", 300], ["default", 120], ["voucher", 50]]); assert.equal(p.total, 1030); assert.equal(p.packageId, 9);
  });
  test("package only applies when every service is in the booking", () => {
    const p = computePricing({ ...base, pkg: { id: 9, name: "Set", price: 1000, serviceIds: [1, 2, 3] } }); assert.equal(p.discount, 0); assert.equal(p.packageId, null);
    assert.equal(computePricing({ ...base, pkg: { id: 9, name: "Set", price: 1600, serviceIds: [1, 2] } }).discount, 0, "a package dearer than the parts gives nothing");
  });
  test("the advance is never discounted away (gift voucher larger than the booking)", () => {
    const p = computePricing({ ...base, voucher: { code: "G", kind: "gift", amount: 5000 } });
    assert.equal(p.total, 500); assert.equal(p.advance, 500); assert.equal(p.payAtSalon, 0); assert.equal(p.discount, 1000);
    const s = computePricing({ ...base, stacking: "stack", defaultOffer: { percent: 90, label: "d" }, loyalty: { percent: 90, label: "l" }, voucher: { code: "G", kind: "gift", amount: 5000 } });
    assert.ok(s.total >= 500 && s.total === s.subtotal - s.discount);
  });
  test("voucher minimum spend", () => { assert.throws(() => computePricing({ ...base, voucher: { code: "V", kind: "percent", percent: 10, minSpend: 5000 } }), BookingError); });
  test("loyalty stamp maths", () => {
    assert.deepEqual(loyaltyProgress(9, 10), { stamps: 9, every: 10, untilReward: 1, nextIsReward: true });
    assert.equal(loyaltyProgress(0, 10).nextIsReward, false); assert.equal(loyaltyProgress(19, 10).nextIsReward, true); assert.equal(loyaltyProgress(14, 15).nextIsReward, true);
  });
});

describe("default discount, vouchers and gift vouchers on real bookings", () => {
  test("default 10%: snapshot stored, receipt payload carries the discount", async () => {
    await freshDay(); await set("offers.default_percent", 10);
    const r = await hold(); const a = await row(await idOf(r.token)); const p = await price("haircut");
    assert.equal(a.subtotal_pkr, p); assert.equal(a.discount_pkr, Math.floor(p * 0.1)); assert.equal(a.total_pkr, p - a.discount_pkr); assert.equal(a.subtotal_pkr - a.discount_pkr, a.total_pkr);
    assert.equal(a.discount_lines.length, 1); assert.match(a.discount_lines[0].label, /10% off/);
    await confirmBooking(ADMIN, { appointmentId: a.id, method: "cash" });
    const rc = await one<any>("SELECT payload FROM receipts WHERE appointment_id=$1", [a.id]); assert.equal(rc.payload.subtotal, p); assert.equal(rc.payload.discounts.length, 1);
    const v = await getBookingByToken(r.token); assert.equal(v!.subtotal, p); assert.equal(v!.discountLines.length, 1);
    await set("offers.default_percent", 0);
  });
  test("percent voucher: code is case-insensitive, recorded, and beats a smaller default in best mode", async () => {
    await freshDay(); await set("offers.default_percent", 10);
    const code = vcode(); await saveVoucher(ADMIN, null, { kind: "percent", code, percent: "25" });
    const r = await hold({ voucher: code.toLowerCase() }); const a = await row(await idOf(r.token)); const p = await price("haircut");
    assert.equal(a.discount_pkr, Math.floor(p * 0.25)); assert.equal(a.discount_lines[0].code, code);
    assert.equal((await one<any>("SELECT count(*)::int n FROM voucher_redemptions WHERE appointment_id=$1", [a.id])).n, 1);
    await set("offers.default_percent", 0);
  });
  test("a voucher that is not the best offer is not used up (note shown, no redemption)", async () => {
    await freshDay(); await set("offers.default_percent", 50);
    const code = vcode(); const v = await saveVoucher(ADMIN, null, { kind: "percent", code, percent: "10", maxUses: "1" });
    const q = await buildQuote(pool, { services: [{ id: 1, price: 1000 }], voucherCode: code, phone: null, email: null });
    assert.ok(q.notes.some((x) => /wasn't used/.test(x))); assert.equal(q.voucherId, null);
    await hold({ voucher: code }); assert.equal((await voucherUsage(pool, v)).n, 0);
    await set("offers.default_percent", 0);
  });
  test("stack mode combines default and voucher", async () => {
    await freshDay(); await set("offers.default_percent", 10); await set("offers.stacking", "stack");
    const code = vcode(); await saveVoucher(ADMIN, null, { kind: "amount", code, amount: "100" });
    const r = await hold({ voucher: code }); const a = await row(await idOf(r.token)); const p = await price("haircut");
    const d = Math.floor(p * 0.1); assert.equal(a.discount_pkr, d + 100); assert.equal(a.discount_lines.length, 2);
    await set("offers.default_percent", 0); await set("offers.stacking", "best");
  });
  test("single-use voucher: second booking refused; cancelling the first frees it", async () => {
    await freshDay(); const code = vcode(); await saveVoucher(ADMIN, null, { kind: "percent", code, percent: "20", maxUses: "1" });
    const first = await hold({ voucher: code });
    await rejects(hold({ voucher: code }), /maximum number of times/);
    await cancelAppointment(ADMIN, await idOf(first.token), "test");
    await hold({ voucher: code }); // works again
  });
  test("expired hold releases the voucher too", async () => {
    await freshDay(); const code = vcode(); await saveVoucher(ADMIN, null, { kind: "percent", code, percent: "20", maxUses: "1" });
    const first = await hold({ voucher: code }); await sql("UPDATE appointments SET hold_expires_at = now() - interval '1 minute' WHERE access_token=$1", [first.token]);
    await hold({ voucher: code });
  });
  test("gift voucher: balance is consumed by bookings and shown in admin", async () => {
    await freshDay(); const code = vcode(); const id = await saveVoucher(ADMIN, null, { kind: "gift", code, amount: "700", buyer: "A", recipient: "B" });
    const p = await price("haircut"); const r = await hold({ voucher: code }); const a = await row(await idOf(r.token));
    const used = a.discount_pkr; assert.ok(used > 0 && used <= 700);
    const v = (await listVouchers()).find((x) => x.id === id)!; assert.equal(v.balance, 700 - used); assert.equal(v.uses, 1);
    assert.ok(a.total_pkr >= a.advance_pkr && a.total_pkr <= p);
  });
  test("bad codes are refused with friendly messages", async () => {
    await freshDay();
    await rejects(hold({ voucher: "NOPE-NOPE" }), /isn't valid/); await rejects(hold({ voucher: "<script>" }), /isn't valid/);
    const off = vcode(); await saveVoucher(ADMIN, null, { kind: "percent", code: off, percent: "10", active: "off" }); await rejects(hold({ voucher: off }), /isn't valid/);
    const old = vcode(); await saveVoucher(ADMIN, null, { kind: "percent", code: old, percent: "10", startsOn: "2020-01-01", endsOn: "2020-02-01" }); await rejects(hold({ voucher: old }), /expired/);
    const fut = vcode(); await saveVoucher(ADMIN, null, { kind: "percent", code: fut, percent: "10", startsOn: dayPlus(40) }); await rejects(hold({ voucher: fut }), /isn't active yet/);
    const min = vcode(); await saveVoucher(ADMIN, null, { kind: "percent", code: min, percent: "10", minSpend: "99999" }); await rejects(hold({ voucher: min }), /at least/);
    assert.equal((await one<any>("SELECT count(*)::int n FROM appointments WHERE status='held' AND starts_at >= $1 AND starts_at < $2", [atLocal(day, "00:00").toISOString(), atLocal(day, "23:59").toISOString()])).n, 0, "nothing written by failed holds");
  });
  test("voucher admin validation", async () => {
    await rejects(saveVoucher(ADMIN, null, { kind: "percent", percent: "0" }), /Percent/); await rejects(saveVoucher(ADMIN, null, { kind: "percent", percent: "101" }), /Percent/);
    await rejects(saveVoucher(ADMIN, null, { kind: "amount", amount: "abc" }), /whole number/); await rejects(saveVoucher(ADMIN, null, { kind: "x" }), /type/);
    await rejects(saveVoucher(ADMIN, null, { kind: "percent", percent: "5", code: "a b!" }), /letters/); await rejects(saveVoucher(ADMIN, null, { kind: "percent", percent: "5", startsOn: "2026-05-02", endsOn: "2026-05-01" }), /end date/);
    const code = vcode(); await saveVoucher(ADMIN, null, { kind: "percent", percent: "5", code }); await rejects(saveVoucher(ADMIN, null, { kind: "percent", percent: "5", code }), /already in use/);
    const g = await saveVoucher(ADMIN, null, { kind: "gift", amount: "1000" }); assert.match((await listVouchers()).find((v) => v.id === g)!.code, /^GIFT-[A-Z0-9]{6}$/);
  });
  test("offer settings validation and persistence", async () => {
    const ok = { defaultPercent: "10", defaultLabel: "Online offer", stacking: "best", loyaltyOn: "on", every: "15", reward: "20", cutoff: "24", window: "120", template: "Hello {name} at {time}", google: "" };
    await rejects(saveOfferSettings(ADMIN, { ...ok, defaultPercent: "95" }), /between/); await rejects(saveOfferSettings(ADMIN, { ...ok, every: "1" }), /between/);
    await rejects(saveOfferSettings(ADMIN, { ...ok, google: "http://x" }), /https/); await rejects(saveOfferSettings(ADMIN, { ...ok, template: "hi" }), /reminder message/);
    await saveOfferSettings(ADMIN, ok); assert.equal((await one<any>("SELECT value FROM settings WHERE key='loyalty.every_n_visits'")).value, 15);
    await set("offers.default_percent", 0); await set("loyalty.enabled", false);
  });
});

describe("packages", () => {
  let pkgId = 0;
  test("create, validation, and public listing", async () => {
    const [a, b] = [await svcId("haircut"), await svcId("shave")]; const regular = (await price("haircut")) + (await price("shave"));
    await rejects(savePackage(ADMIN, null, { name: "Solo", price: 100, serviceIds: [a] }), /at least two/);
    await rejects(savePackage(ADMIN, null, { name: "Dear", price: regular, serviceIds: [a, b] }), /lower than/);
    await rejects(savePackage(ADMIN, null, { name: "", price: 100, serviceIds: [a, b] }), /name/);
    pkgId = await savePackage(ADMIN, null, { name: "Groom Set", description: "Cut + shave", price: regular - 150, serviceIds: [a, b] });
    const l = (await listPackages(pool)).find((p) => p.id === pkgId)!; assert.equal(l.saving, 150); assert.equal(l.regular, regular); assert.equal(l.services.length, 2);
  });
  test("package booked through createHold applies once, only with all services; inactive package ignored", async () => {
    await freshDay(); const ids = [await svcId("haircut"), await svcId("shave")]; const regular = (await price("haircut")) + (await price("shave"));
    const r = await hold({ serviceIds: ids, packageId: pkgId }); const a = await row(await idOf(r.token));
    assert.equal(a.subtotal_pkr, regular); assert.equal(a.discount_pkr, 150); assert.equal(a.total_pkr, regular - 150); assert.equal(a.discount_lines[0].key, "package");
    const partial = await hold({ serviceIds: [ids[0]], packageId: pkgId }); assert.equal((await row(await idOf(partial.token))).discount_pkr, 0);
    await sql("UPDATE service_packages SET is_active = false WHERE id=$1", [pkgId]);
    const off = await hold({ serviceIds: ids, packageId: pkgId }); assert.equal((await row(await idOf(off.token))).discount_pkr, 0);
    assert.equal((await listPackages(pool)).some((p) => p.id === pkgId), false);
  });
  test("a package disappears from the public list when one of its services stops being bookable", async () => {
    await sql("UPDATE service_packages SET is_active = true WHERE id=$1", [pkgId]); assert.ok((await listPackages(pool)).some((p) => p.id === pkgId));
    await sql("UPDATE services SET online_bookable = false WHERE slug='shave'"); assert.equal((await listPackages(pool)).some((p) => p.id === pkgId), false);
    await sql("UPDATE services SET online_bookable = true WHERE slug='shave'");
  });
});

describe("loyalty stamp card", () => {
  test("every Nth completed visit earns the reward; N is configurable; only one reward booking at a time", async () => {
    await set("loyalty.enabled", true); await set("loyalty.every_n_visits", 3); await set("loyalty.reward_percent", 50);
    const who = customer(n++); let a;
    for (let i = 0; i < 2; i++) { await freshDay(); const r = await confirmed({ ...who }); a = await row(r.id); assert.equal(a.loyalty_applied, false, `visit ${i + 1} has no reward`); await completeAppointment(ADMIN, r.id, { method: "cash" }); }
    await freshDay(); const third = await hold({ ...who }); const t = await row(await idOf(third.token)); const p = await price("haircut");
    assert.equal(t.loyalty_applied, true); assert.equal(t.discount_pkr, Math.min(Math.floor(p * 0.5), p - 500), "reward is capped so the Rs. 500 advance is still paid"); assert.match(t.discount_lines[0].label, /Loyalty reward/);
    const again = await hold({ ...who }); assert.equal((await row(await idOf(again.token))).loyalty_applied, false, "no second reward while one is pending");
    await cancelAppointment(ADMIN, t.id, "x"); await cancelAppointment(ADMIN, await idOf(again.token), "x");
    const q = await buildQuote(pool, { services: [{ id: 1, price: 1000 }], phone: (await one<any>("SELECT phone FROM customers WHERE email=$1", [who.email])).phone, email: who.email });
    assert.equal(q.loyalty!.visits, 2); assert.equal(q.loyalty!.nextIsReward, true);
    await set("loyalty.enabled", false);
  });
  test("a stranger (unknown phone/email) has no stamps", async () => {
    await set("loyalty.enabled", true); const q = await buildQuote(pool, { services: [{ id: 1, price: 1000 }], phone: "+923330000000", email: "nobody@example.com" });
    assert.equal(q.loyalty!.visits, 0); assert.equal(q.loyaltyApplied, false); await set("loyalty.enabled", false);
  });
});

describe("customer self-service requests", () => {
  test("cancel request: needs a confirmed booking, respects the cutoff, one pending at a time, admin approves", async () => {
    await freshDay(); const held = await hold(); await rejects(createRequest(held.token, { kind: "cancel" }), /confirmed/);
    const c = await confirmed(); await createRequest(c.token, { kind: "cancel", note: "Sick" });
    await rejects(createRequest(c.token, { kind: "cancel" }), /already have a request/);
    assert.equal((await row(c.id)).status, "confirmed", "nothing changes until approved");
    const req = (await listRequests(true)).find((r) => r.appointment_id === c.id)!; assert.equal(req.kind, "cancel"); assert.equal(req.note, "Sick");
    await decideRequest(ADMIN, req.id, true, "ok", true);
    assert.equal((await row(c.id)).status, "cancelled"); assert.equal((await one<any>("SELECT status FROM payments WHERE appointment_id=$1 AND kind='advance'", [c.id])).status, "refunded");
    await rejects(decideRequest(ADMIN, req.id, true, ""), /already been answered/);
  });
  test("inside the cutoff window customers must call", async () => {
    await freshDay(); const c = await confirmed(); await set("selfservice.cutoff_hours", 24 * 40);
    await rejects(createRequest(c.token, { kind: "cancel" }), /hours before/); await set("selfservice.cutoff_hours", 24);
  });
  test("reschedule request: only offered free times; approval moves the booking; decline changes nothing", async () => {
    await freshDay(); const c = await confirmed({ time: "12:00" }); const target = dayPlus(((dayCounter + 5) % 26) + 3);
    await rejects(createRequest(c.token, { kind: "reschedule", date: target, time: "03:00" }), /isn't available/); await rejects(createRequest(c.token, { kind: "reschedule" }), /choose a new date/);
    await createRequest(c.token, { kind: "reschedule", date: target, time: "15:00", note: "work" });
    const req = (await listRequests(true)).find((r) => r.appointment_id === c.id)!;
    await decideRequest(ADMIN, req.id, true, "");
    const a = await row(c.id); assert.equal(localDate(new Date(a.starts_at)), target); assert.equal(new Date(a.starts_at).toISOString(), atLocal(target, "15:00").toISOString());
    await createRequest(c.token, { kind: "reschedule", date: target, time: "16:00" }); const r2 = (await listRequests(true)).find((r) => r.appointment_id === c.id)!;
    await decideRequest(ADMIN, r2.id, false, "Sorry, fully booked"); assert.equal(new Date((await row(c.id)).starts_at).toISOString(), atLocal(target, "15:00").toISOString());
    assert.equal((await listRequests()).find((r) => r.id === r2.id)!.status, "declined");
    assert.equal((await getBookingByToken(c.token))!.pendingRequest!.status, "declined");
  });
  test("bad tokens and kinds", async () => { await rejects(createRequest("nope", { kind: "cancel" }), /not found/); await rejects(createRequest("a".repeat(48), { kind: "cancel" }), /not found/); await rejects(createRequest("a".repeat(48), { kind: "x" as any }), /Unknown|not found/); });
});

describe("reviews and testimonials", () => {
  test("only completed visits can be reviewed, once; hidden until published", async () => {
    await freshDay(); const c = await confirmed();
    await rejects(submitReview(c.token, { rating: 5, comment: "great", name: "Ali" }), /after it has been completed/);
    await completeAppointment(ADMIN, c.id, { method: "cash" });
    await rejects(submitReview(c.token, { rating: 0, comment: "", name: "Ali" }), /rating/); await rejects(submitReview(c.token, { rating: 6, comment: "", name: "Ali" }), /rating/); await rejects(submitReview(c.token, { rating: 5, comment: "", name: " " }), /name/);
    await submitReview(c.token, { rating: 5, comment: "Great cut <b>x</b>", name: "Ali" }); await rejects(submitReview(c.token, { rating: 4, comment: "", name: "Ali" }), /already reviewed/);
    assert.equal((await approvedReviews()).reviews.some((r) => r.name === "Ali"), false);
    const rv = (await listReviewsAdmin()).find((r) => r.display_name === "Ali")!; assert.equal(rv.status, "pending");
    await setReviewStatus(ADMIN, rv.id, "approved"); const pub = await approvedReviews(); assert.ok(pub.reviews.some((r) => r.name === "Ali")); assert.ok(pub.count >= 1);
    await setReviewStatus(ADMIN, rv.id, "hidden"); assert.equal((await approvedReviews()).reviews.some((r) => r.name === "Ali"), false);
    await rejects(setReviewStatus(ADMIN, rv.id, "weird"), /Unknown/); await rejects(setReviewStatus(ADMIN, 999999, "approved"), /not found/);
    assert.equal((await getBookingByToken(c.token))!.hasReview, true);
  });
  test("manual testimonials publish immediately; averages; per-stylist; delete", async () => {
    const before = await approvedReviews(); await addManualReview(ADMIN, { name: "Sara", rating: "4", comment: "Lovely", staffId: "1" });
    await rejects(addManualReview(ADMIN, { name: "", rating: "4" }), /name/); await rejects(addManualReview(ADMIN, { name: "X", rating: "9" }), /between/);
    const after = await approvedReviews(); assert.equal(after.count, before.count + 1);
    assert.equal((await approvedReviews(50, 1)).reviews.every((r) => r.staff !== null), true);
    const r = (await listReviewsAdmin()).find((x) => x.display_name === "Sara")!; assert.equal(r.source, "manual"); await deleteReview(ADMIN, r.id); assert.equal((await approvedReviews()).count, before.count);
  });
});

describe("stylist profiles", () => {
  test("slug is generated; profile fields validated and saved", async () => {
    const id = await saveStaff(ADMIN, null, { displayName: "Test Stylist", audience: "men", years: "7", specialties: "Fades", photoUrl: "https://example.com/a.jpg" });
    const s = await one<any>("SELECT slug::text AS slug, years_experience, specialties, photo_url FROM staff WHERE id=$1", [id]); assert.match(s.slug, /^test-stylist-\d+$/); assert.equal(s.years_experience, 7);
    await rejects(saveStaff(ADMIN, id, { displayName: "Test Stylist", audience: "men", years: "99" }), /Years/); await rejects(saveStaff(ADMIN, id, { displayName: "Test Stylist", audience: "men", years: "x" }), /Years/);
    await rejects(saveStaff(ADMIN, id, { displayName: "Test Stylist", audience: "men", photoUrl: "http://x" }), /https/);
    assert.ok((await sql("SELECT slug FROM staff WHERE slug IS NULL")).length === 0, "every stylist has a slug");
  });
});

describe("reports, customer visit filter, CSV", () => {
  test("report totals add up for a known set of visits", async () => {
    await freshDay(); const who = customer(n++); const ids: string[] = [];
    for (let i = 0; i < 2; i++) { const c = await confirmed({ ...who, time: `1${i}:00` }); await completeAppointment(ADMIN, c.id, { method: "cash" }); ids.push(c.id); }
    const noshow = await confirmed({ time: "15:00" }); await sql("UPDATE appointments SET status='no_show' WHERE id=$1", [noshow.id]);
    const r = await report(day, day); const p = await price("haircut");
    assert.equal(r.totals.completed, 2); assert.equal(r.totals.revenue, 2 * p); assert.equal(r.totals.no_show, 1); assert.equal(r.noShowRate, 33); assert.equal(r.avgTicket, p);
    assert.equal(r.daily.length, 1); assert.equal(r.daily[0].day, day); assert.ok(r.byService.some((s) => s.name === "Haircut" || s.n >= 2)); assert.ok(r.customers.customers >= 1);
  });
  test("range validation", async () => { await rejects(report("2026-05-10", "2026-05-01"), /after the start/); await rejects(report("2020-01-01", "2026-12-31"), /two years/); assert.ok((await report()).from); });
  test("customer filter by number of visits, lapsed days, search and sort", async () => {
    await freshDay(); const regular = customer(n++), once = customer(n++);
    for (let i = 0; i < 3; i++) { const c = await confirmed({ ...regular, time: `1${i}:00` }); await completeAppointment(ADMIN, c.id, { method: "cash" }); }
    const c1 = await confirmed({ ...once, time: "16:00" }); await completeAppointment(ADMIN, c1.id, { method: "cash" });
    assert.ok((await listCustomers({ minVisits: 3 as any })).some((c) => c.email === regular.email)); assert.ok(!(await listCustomers({ minVisits: 3 as any })).some((c) => c.email === once.email));
    const ones = await listCustomers({ minVisits: 1 as any, maxVisits: 1 as any }); assert.ok(ones.some((c) => c.email === once.email) && !ones.some((c) => c.email === regular.email));
    assert.equal((await listCustomers({ q: regular.email, sort: "visits" }))[0].visits, 3);
    assert.ok(!(await listCustomers({ lapsedDays: 30 as any })).some((c) => c.email === regular.email), "visited in the future-dated test data, so not lapsed");
    await sql("UPDATE appointments SET starts_at = starts_at - interval '120 days', ends_at = ends_at - interval '120 days' WHERE customer_id = (SELECT id FROM customers WHERE email=$1)", [once.email]);
    assert.ok((await listCustomers({ lapsedDays: 60 as any })).some((c) => c.email === once.email), "last completed visit 120 days ago = lapsed 60");
    const sorted = await listCustomers({ sort: "visits" }); for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i - 1].visits >= sorted[i].visits);
    assert.equal((await listCustomers({ minVisits: "abc" as any })).length, (await listCustomers({})).length, "junk filter values are ignored");
  });
  test("CSV escapes quotes/commas and neutralises spreadsheet formulas", () => {
    const c = toCsv(["a", "b"], [["=SUM(1)", 'He said "hi", ok'], ["+1", "@x"], ["plain", null]]);
    assert.ok(c.includes("'=SUM(1)")); assert.ok(c.includes('"He said ""hi"", ok"')); assert.ok(c.includes("'+1")); assert.ok(c.includes("'@x")); assert.ok(c.startsWith("﻿a,b"));
  });
});

describe("reminders", () => {
  test("template fill; due list; mark/undo", async () => {
    assert.equal(fillTemplate("Hi {name} {time} {x}", { name: "Ali", time: "5 PM", services: "", reference: "", salon: "" }), "Hi Ali 5 PM {x}");
    await set("reminders.template", "Assalam o Alaikum {name}, reminder from {salon}: {services} at {time}. Booking {reference}.");
    await freshDay(); const c = await confirmed({ ...customer(n++), time: "11:00" });
    const soon = new Date(atLocal(day, "11:00").getTime() - 30 * 60_000);
    let v = await reminderView(soon); const it = v.due.find((x) => x.id === c.id)!; assert.ok(it, "booking 30 min away is due"); assert.ok(it.minutes <= 30 && it.minutes >= 29);
    assert.match(decodeURIComponent(it.link), /^https:\/\/wa\.me\/92\d{10}\?text=Assalam o Alaikum/); assert.match(decodeURIComponent(it.link), /BELL-\d+/);
    const far = new Date(atLocal(day, "11:00").getTime() - 5 * 3_600_000); assert.ok((await reminderView(far)).later.some((x) => x.id === c.id));
    await markReminded(ADMIN, c.id); v = await reminderView(soon); assert.ok(!v.due.some((x) => x.id === c.id)); assert.ok(v.sent.some((x) => x.id === c.id));
    await markReminded(ADMIN, c.id, true); assert.ok((await reminderView(soon)).due.some((x) => x.id === c.id));
    await cancelAppointment(ADMIN, c.id, "x"); assert.ok(!(await reminderView(soon)).due.some((x) => x.id === c.id), "cancelled bookings are never reminded");
  });
});

describe("archive & delete", () => {
  test("cut-off presets and the 30-day safety rule", () => {
    assert.ok(cutoffFor("3m") < cutoffFor("1y") === false); assert.ok(cutoffFor("1y") < cutoffFor("6m") && cutoffFor("6m") < cutoffFor("3m"));
    assert.throws(() => cutoffFor("custom", dayPlus(-5)), /30 days/); assert.throws(() => cutoffFor("custom", "garbage"), BookingError); assert.throws(() => cutoffFor("nope"), BookingError);
    assert.equal(cutoffFor("custom", "2025-01-15"), "2025-01-15");
  });
  test("preview, archive (hidden but restorable), delete needs DELETE, removes payments + receipts, spares active bookings", async () => {
    await freshDay();
    const old = await confirmed({ ...customer(n++), time: "10:00" }); await completeAppointment(ADMIN, old.id, { method: "cash" });
    const oldCancelled = await hold({ time: "11:00" }); await cancelAppointment(ADMIN, await idOf(oldCancelled.token), "x");
    const live = await confirmed({ time: "12:00" });
    const back = (d: number) => `starts_at = starts_at - interval '${d} days', ends_at = ends_at - interval '${d} days'`;
    await sql(`UPDATE appointments SET ${back(400)} WHERE id IN ($1,$2)`, [old.id, await idOf(oldCancelled.token)]);
    const cut = cutoffFor("1y"); const pv = await preview(cut); assert.ok(pv.to_delete >= 2 && pv.completed >= 1);
    assert.ok((await listAppointments({ q: old.token ? undefined : undefined, limit: 500 })).some((a) => a.id === old.id));
    assert.ok((await archiveOld(ADMIN, cut)) >= 2);
    assert.ok(!(await listAppointments({ limit: 500 })).some((a) => a.id === old.id), "archived rows leave the default list");
    assert.ok((await listAppointments({ archived: true, limit: 500 })).some((a) => a.id === old.id));
    assert.equal((await row(live.id)).archived_at, null);
    assert.ok((await restoreArchived(ADMIN)) >= 2); assert.ok((await listAppointments({ limit: 500 })).some((a) => a.id === old.id));
    await rejects(deleteOld(ADMIN, cut, { confirm: "delete", messages: false, customers: false }), /Type DELETE/); await rejects(deleteOld(ADMIN, cut, { confirm: "", messages: false, customers: false }), /Type DELETE/);
    assert.ok(await row(old.id));
    const r = await deleteOld(ADMIN, cut, { confirm: "DELETE", messages: true, customers: false });
    assert.ok(r.appointments >= 2); assert.equal(await row(old.id), undefined);
    assert.equal((await one<any>("SELECT count(*)::int n FROM payments WHERE appointment_id=$1", [old.id])).n, 0); assert.equal((await one<any>("SELECT count(*)::int n FROM receipts WHERE appointment_id=$1", [old.id])).n, 0);
    assert.ok(await row(live.id), "a live booking is untouched"); assert.equal((await row(live.id)).status, "confirmed");
    assert.ok((await one<any>("SELECT count(*)::int n FROM audit_log WHERE action='data.delete'")).n >= 1);
  });
  test("deleting old bookings keeps reviews (appointment link set null)", async () => {
    await freshDay(); const c = await confirmed({ time: "13:00" }); await completeAppointment(ADMIN, c.id, { method: "cash" }); await submitReview(c.token, { rating: 5, comment: "keep me", name: "Keeper" });
    await sql("UPDATE appointments SET starts_at = starts_at - interval '500 days', ends_at = ends_at - interval '500 days' WHERE id=$1", [c.id]);
    await deleteOld(ADMIN, cutoffFor("1y"), { confirm: "DELETE", messages: false, customers: true });
    const rv = await one<any>("SELECT appointment_id, display_name FROM reviews WHERE display_name='Keeper'"); assert.ok(rv); assert.equal(rv.appointment_id, null);
  });
});
