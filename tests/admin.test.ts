import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../lib/db";
import { getAvailability } from "../lib/availability";
import { createHold, getBookingByToken } from "../lib/booking";
import { markPaymentSent, confirmBooking } from "../lib/review";
import { BookingError } from "../lib/errors";
import { atLocal, localDate } from "../lib/time";
import { hashPassword, verifyPassword } from "../lib/auth";
import { saveBookingRules, saveHours, savePayments, saveProfile } from "../lib/admin/settings";
import { saveCategory, saveService } from "../lib/admin/catalog";
import { addTimeOff, removeTimeOff, saveSchedule, saveStaff } from "../lib/admin/staff";
import { cancelAppointment, completeAppointment, createManualBooking, getAppointment, listAppointments, markNoShow, messagesAdmin, rescheduleAppointment, setMessageHandled } from "../lib/admin/appointments";
import { getCustomer, listCustomers } from "../lib/admin/customers";
import { dashboard } from "../lib/admin/dashboard";
import { changePassword, createStaffLogin, setLoginActive } from "../lib/admin/users";
import { sql, one, dayPlus, svcId, customer, rejects } from "./helpers";

const ADMIN = "00000000-0000-0000-0000-0000000000aa";
let n = 500, dayCounter = 2, day = dayPlus(2);
const freshDay = async () => {
  day = dayPlus((++dayCounter % 27) + 2);
  await sql(`UPDATE appointments SET status='cancelled' WHERE status IN ('held','payment_submitted','confirmed') AND starts_at >= $1 AND starts_at < $2`, [atLocal(day, "00:00").toISOString(), atLocal(day, "23:59").toISOString()]);
  await sql("DELETE FROM time_blocks WHERE period && tstzrange($1::timestamptz, $2::timestamptz)", [atLocal(day, "00:00").toISOString(), atLocal(day, "23:59").toISOString()]);
};
const hold = async (over: Record<string, any> = {}) => createHold({ serviceIds: [await svcId("haircut")], staffId: 1, date: day, time: "11:00", ...customer(n++), notes: "", ...over });
const idOf = async (token: string) => (await one<{ id: string }>("SELECT id FROM appointments WHERE access_token=$1", [token])).id;
const status = async (id: string) => (await one<{ status: string }>("SELECT status FROM appointments WHERE id=$1", [id])).status;
const confirmed = async (over: Record<string, any> = {}) => { const r = await hold(over); const id = await idOf(r.token); await confirmBooking(ADMIN, { appointmentId: id, method: "cash" }); return { ...r, id }; };
const times = async (over: Record<string, any> = {}) => (await getAvailability(pool, { date: day, serviceIds: [await svcId("haircut")], staffId: 1, ...over })).slots.map((s) => s.time);
const setting = async (k: string) => (await one<{ value: any }>("SELECT value FROM settings WHERE key=$1", [k])).value;
const audited = async (action: string) => (await one<{ n: number }>("SELECT count(*)::int n FROM audit_log WHERE action=$1", [action])).n;
const manual = (over: Record<string, any> = {}) => createManualBooking(ADMIN, { serviceIds: [1], staffId: 1, date: day, time: "12:00", name: "Walk In", phone: `0311${1000000 + n++}`, email: "", advanceReceived: false, ...over } as any);
const svcInput = (over: Record<string, any> = {}) => ({ categoryId: 1, name: "QA Service", price: 700, duration: 30, bookable: "on", priceVerified: "on", durationConfirmed: "on", ...over });

before(async () => { await sql("INSERT INTO users (id, email, password_hash, role) VALUES ($1,'qa-admin@test','x','admin') ON CONFLICT DO NOTHING", [ADMIN]); });

describe("settings", () => {
  test("salon profile saves to branch + settings and is audited", async () => {
    await saveProfile(ADMIN, { tagline: "Beauty Meets Excellence", address: "Shop 1, Test Plaza, Islamabad", phone: "0301 8509041", email: "Hello@Bellissimo.com.pk", facebook: "https://www.facebook.com/bellissimo.pakistan", instagram: "" });
    const b = await one("SELECT * FROM branches"); assert.equal(b.phone, "+923018509041"); assert.equal(b.email, "hello@bellissimo.com.pk"); assert.match(b.address, /Test Plaza/);
    assert.equal((await setting("salon.social")).instagram, undefined); assert.ok(await audited("settings.profile") >= 1);
  });
  test("profile validation", async () => {
    const ok = { tagline: "T tag", address: "Some long address 1", phone: "03000000001", email: "a@b.pk" };
    await rejects(saveProfile(ADMIN, { ...ok, phone: "123" }), /phone/); await rejects(saveProfile(ADMIN, { ...ok, email: "nope" }), /email/);
    await rejects(saveProfile(ADMIN, { ...ok, address: "x" }), /address/); await rejects(saveProfile(ADMIN, { ...ok, tagline: "" }), /tagline/);
    await rejects(saveProfile(ADMIN, { ...ok, facebook: "http://evil.com/x" }), /https/); await rejects(saveProfile(ADMIN, { ...ok, instagram: "https://evil.com/x" }), /https/);
    await rejects(saveProfile(ADMIN, { ...ok, facebook: "javascript:alert(1)" }), /https/);
  });
  test("opening hours: saved, drive availability, validated", async () => {
    await freshDay(); const orig = await setting("salon.hours"); const wd = new Date(atLocal(day, "12:00")).getUTCDay();
    const f: Record<string, string> = {}; for (let d = 0; d < 7; d++) { f[`open_${d}`] = "on"; f[`from_${d}`] = "12:00"; f[`to_${d}`] = "16:00"; }
    await saveHours(ADMIN, f); const t = await times(); assert.equal(t[0], "12:00"); assert.equal(t.at(-1), "15:30"); assert.equal((await setting("salon.hours")).verified, true);
    delete f[`open_${wd}`]; await saveHours(ADMIN, f); assert.equal((await times()).length, 0, "closed weekday has no slots");
    await rejects(saveHours(ADMIN, { ...f, from_1: "16:00", to_1: "12:00" }), /after opening/); await rejects(saveHours(ADMIN, { ...f, from_1: "25:00" }), /time/);
    await rejects(saveHours(ADMIN, {}), /At least one day/);
    await sql("UPDATE settings SET value=$1::jsonb WHERE key='salon.hours'", [JSON.stringify(orig)]);
  });
  test("booking rules: bounds and interval", async () => {
    const ok = { advance: "500", hold: "15", review: "24", interval: "15", lead: "120", maxDays: "30", policy: "An advance payment of Rs. 500 is required." };
    for (const [k, v, m] of [["advance", "0", /Advance/], ["advance", "100001", /Advance/], ["advance", "abc", /whole number/], ["advance", "5.5", /whole number/], ["hold", "4", /Payment window/], ["review", "0", /Review/], ["interval", "7", /spacing/], ["lead", "-1", /notice/], ["maxDays", "366", /ahead/], ["policy", "short", /policy/]] as const)
      await rejects(saveBookingRules(ADMIN, { ...ok, [k]: v }), m as RegExp);
    await saveBookingRules(ADMIN, ok);
  });
  test("changing the advance rewrites the quoted figure in the policy text (unless the policy was edited) and applies to new bookings only", async () => {
    await freshDay(); const base = { hold: "15", review: "24", interval: "15", lead: "120", maxDays: "30" };
    const policy = await setting("booking.policy_text");
    await saveBookingRules(ADMIN, { ...base, advance: "500", policy });
    const before = await hold({ time: "10:00" });
    await saveBookingRules(ADMIN, { ...base, advance: "750", policy });
    assert.match(await setting("booking.policy_text"), /Rs\. 750 is required/);
    const after = await hold({ time: "13:00" });
    assert.equal((await one("SELECT advance_pkr FROM appointments WHERE access_token=$1", [before.token])).advance_pkr, 500);
    assert.equal((await one("SELECT advance_pkr FROM appointments WHERE access_token=$1", [after.token])).advance_pkr, 750);
    await saveBookingRules(ADMIN, { ...base, advance: "600", policy: "Custom wording: pay the advance. Thanks." });
    await saveBookingRules(ADMIN, { ...base, advance: "500", policy: "Custom wording: pay the advance. Thanks." });
    assert.equal(await setting("booking.policy_text"), "Custom wording: pay the advance. Thanks.");
    await saveBookingRules(ADMIN, { ...base, advance: "500", policy });
  });
  test("slot interval, lead and window are honoured by the availability engine", async () => {
    await freshDay(); const base = { advance: "500", hold: "15", review: "24", lead: "120", maxDays: "30", policy: "An advance payment of Rs. 500 is required." };
    await saveBookingRules(ADMIN, { ...base, interval: "30" }); assert.ok(!(await times()).includes("10:15"));
    await saveBookingRules(ADMIN, { ...base, interval: "15", maxDays: "3" });
    assert.equal((await getAvailability(pool, { date: dayPlus(5), serviceIds: [1], staffId: 1 })).slots.length, 0);
    await saveBookingRules(ADMIN, { ...base, interval: "15" });
  });
  test("payment details: validation, normalisation, placeholder cleared", async () => {
    const ok = { whatsapp: "0300 0000001", bank_on: "on", bank_name: "HBL", bank_title: "Bellissimo Hair Salon", bank_iban: "pk36 sucm 0000 0012 3456 7890", ep_on: "on", ep_number: "0300 1234567", ep_title: "Bellissimo" };
    await rejects(savePayments(ADMIN, { ...ok, bank_on: undefined, ep_on: undefined }), /at least one/i);
    await rejects(savePayments(ADMIN, { ...ok, bank_iban: "12" }), /IBAN/); await rejects(savePayments(ADMIN, { ...ok, bank_name: "" }), /bank name/);
    await rejects(savePayments(ADMIN, { ...ok, ep_number: "999" }), /Easypaisa/); await rejects(savePayments(ADMIN, { ...ok, jc_on: "on" }), /JazzCash/); await rejects(savePayments(ADMIN, { ...ok, whatsapp: "abc" }), /WhatsApp/);
    await savePayments(ADMIN, { ...ok, jc_on: "on", jc_number: "+92 321 7654321", jc_title: "Bellissimo" });
    const pm = await setting("payment.methods"), wa = await setting("payment.whatsapp");
    assert.equal(pm.placeholder, false); assert.equal(pm.bank_transfer.iban, "PK36SUCM0000001234567890"); assert.equal(pm.easypaisa.number, "03001234567"); assert.equal(pm.jazzcash.number, "03217654321"); assert.equal(pm.jazzcash.enabled, true);
    assert.deepEqual(wa, { number: "923000000001", placeholder: false });
    const log = await one("SELECT diff FROM audit_log WHERE action='settings.payments' ORDER BY id DESC LIMIT 1"); assert.ok(!JSON.stringify(log.diff).includes("SUCM"), "account numbers are not written to the audit log");
  });
});

describe("services & categories", () => {
  test("add a women's service with staff assignment: it becomes bookable for exactly that stylist", async () => {
    await freshDay(); const wc = (await one("SELECT id FROM service_categories WHERE audience='women' LIMIT 1")).id;
    const id = await saveService(ADMIN, null, svcInput({ categoryId: wc, name: "Blow Dry QA", price: 2500, duration: 45, staffIds: [3] }));
    const s = await one("SELECT * FROM services WHERE id=$1", [id]); assert.equal(s.slug, "blow-dry-qa"); assert.equal(s.price_pkr, 2500); assert.equal(s.price_verified, true); assert.equal(s.duration_is_placeholder, false); assert.equal(s.is_placeholder, false);
    const av = await getAvailability(pool, { date: day, serviceIds: [id] }); assert.deepEqual(av.staff.map((x) => x.id), [3]); assert.equal(av.durationMin, 45);
    const r = await createHold({ serviceIds: [id], staffId: 3, date: day, time: "11:00", ...customer(n++) }); assert.ok(r.token);
    assert.equal((await one("SELECT total_pkr FROM appointments WHERE access_token=$1", [r.token])).total_pkr, 2500);
  });
  test("slug collisions get a suffix", async () => {
    const a = await saveService(ADMIN, null, svcInput({ name: "Twin Name" })), b = await saveService(ADMIN, null, svcInput({ name: "Twin Name" }));
    assert.deepEqual([(await one("SELECT slug FROM services WHERE id=$1", [a])).slug, (await one("SELECT slug FROM services WHERE id=$1", [b])).slug], ["twin-name", "twin-name-2"]);
  });
  test("pricing rules: bookable needs a price > 0; no negatives; ranges; unknown category", async () => {
    await rejects(saveService(ADMIN, null, svcInput({ price: "" })), /price above zero/); await rejects(saveService(ADMIN, null, svcInput({ price: 0 })), /price above zero/);
    await rejects(saveService(ADMIN, null, svcInput({ price: -5 })), /Price/); await rejects(saveService(ADMIN, null, svcInput({ price: "12.5" })), /whole number/);
    await rejects(saveService(ADMIN, null, svcInput({ duration: 2 })), /Duration/); await rejects(saveService(ADMIN, null, svcInput({ duration: 601 })), /Duration/);
    await rejects(saveService(ADMIN, null, svcInput({ name: " " })), /name/); await rejects(saveService(ADMIN, null, svcInput({ categoryId: 99999 })), /category/i);
    await rejects(saveService(ADMIN, null, svcInput({ categoryId: "x" })), /Category/);
    await saveService(ADMIN, null, svcInput({ name: "No price yet", price: "", bookable: undefined, priceVerified: "on" }));
    assert.equal((await one("SELECT price_verified, price_pkr FROM services WHERE name='No price yet'")).price_verified, false, "no price can never be 'verified'");
  });
  test("editing: flags, price and duration change; existing bookings keep their frozen values", async () => {
    await freshDay(); const id = await saveService(ADMIN, null, svcInput({ name: "Edit Me", price: 900, duration: 30, staffIds: [1] }));
    const r = await createHold({ serviceIds: [id], staffId: 1, date: day, time: "11:00", ...customer(n++) });
    await saveService(ADMIN, id, svcInput({ name: "Edit Me", price: 1200, duration: 60, bookable: undefined, active: "on" }));
    const s = await one("SELECT * FROM services WHERE id=$1", [id]); assert.equal(s.price_pkr, 1200); assert.equal(s.online_bookable, false);
    await rejects(getAvailability(pool, { date: day, serviceIds: [id] }), /not available/);
    const b = (await getBookingByToken(r.token))!; assert.equal(b.total, 900); assert.equal(b.services[0].duration, 30);
  });
  test("hiding a service removes it from the public catalogue; staff assignments replace, never duplicate", async () => {
    const id = await saveService(ADMIN, null, svcInput({ name: "Hide Me", staffIds: [1, 2] }));
    await saveService(ADMIN, id, svcInput({ name: "Hide Me", active: "off", staffIds: [2] }));
    assert.equal((await one("SELECT is_active FROM services WHERE id=$1", [id])).is_active, false);
    assert.deepEqual((await sql("SELECT staff_id FROM staff_services WHERE service_id=$1", [id])).map((r: any) => r.staff_id), [2]);
    const { getCatalog } = await import("../lib/catalog"); assert.ok(!(await getCatalog("men")).flatMap((c) => c.services).some((s) => s.id === id));
    await saveService(ADMIN, id, svcInput({ name: "Hide Me", staffIds: undefined })); assert.equal((await sql("SELECT 1 FROM staff_services WHERE service_id=$1", [id])).length, 1, "omitted staffIds leaves assignments alone");
  });
  test("hostile service text is stored verbatim (escaped at render time)", async () => {
    const id = await saveService(ADMIN, null, svcInput({ name: `<img src=x onerror=alert(1)>'; DROP TABLE services;--`, description: "<script>1</script>" }));
    assert.match((await one("SELECT name FROM services WHERE id=$1", [id])).name, /^<img src=x/); assert.ok((await one("SELECT count(*)::int n FROM services")).n > 10);
  });
  test("categories: create, rename, hide, validation", async () => {
    const id = await saveCategory(ADMIN, null, { audience: "men", name: "QA Category", sortOrder: 99 }); assert.equal((await one("SELECT slug FROM service_categories WHERE id=$1", [id])).slug, "qa-category");
    await saveCategory(ADMIN, id, { audience: "unisex", name: "QA Renamed", active: "off" }); const c = await one("SELECT * FROM service_categories WHERE id=$1", [id]); assert.equal(c.name, "QA Renamed"); assert.equal(c.is_active, false); assert.equal(c.audience, "unisex");
    await rejects(saveCategory(ADMIN, null, { audience: "aliens", name: "X Y" }), /men, women or unisex/); await rejects(saveCategory(ADMIN, null, { audience: "men", name: "" }), /name/);
  });
  test("every change is in the audit log", async () => { assert.ok(await audited("service.create") >= 3); assert.ok(await audited("service.update") >= 2); assert.ok(await audited("category.create") >= 1); });
});

describe("staff & availability", () => {
  test("new stylist gets the salon's weekly hours, assigned services, and appears in availability", async () => {
    await freshDay(); const id = await saveStaff(ADMIN, null, { displayName: "Test Stylist D", audience: "men", serviceIds: [1, 2] });
    assert.equal((await sql("SELECT 1 FROM staff_schedules WHERE staff_id=$1", [id])).length, 7);
    const av = await getAvailability(pool, { date: day, serviceIds: [1] }); assert.ok(av.staff.some((s) => s.id === id));
    await saveStaff(ADMIN, id, { displayName: "Test Stylist D", audience: "men", active: "off", serviceIds: [1, 2] });
    assert.ok(!(await getAvailability(pool, { date: day, serviceIds: [1] })).staff.some((s) => s.id === id), "inactive stylist is not offered");
  });
  test("staff validation", async () => { await rejects(saveStaff(ADMIN, null, { displayName: "", audience: "men" }), /name/); await rejects(saveStaff(ADMIN, null, { displayName: "Valid Name", audience: "x" }), /serves/); await rejects(saveStaff(ADMIN, 99999, { displayName: "Valid Name", audience: "men" }), /not found/); });
  test("weekly schedule + breaks drive availability", async () => {
    await freshDay(); const id = await saveStaff(ADMIN, null, { displayName: "Schedule Tester", audience: "men", serviceIds: [1] });
    const wd = new Date(atLocal(day, "12:00")).getUTCDay(); const f: Record<string, string> = {};
    for (let d = 0; d < 7; d++) { f[`work_${d}`] = "on"; f[`from_${d}`] = "11:00"; f[`to_${d}`] = "17:00"; f[`break_${d}`] = "on"; f[`bfrom_${d}`] = "13:00"; f[`bto_${d}`] = "14:00"; }
    await saveSchedule(ADMIN, id, f); const t = await times({ staffId: id });
    assert.equal(t[0], "11:00"); assert.equal(t.at(-1), "16:30"); assert.ok(!t.includes("13:00") && !t.includes("13:45") && t.includes("12:30") && t.includes("14:00"));
    delete f[`work_${wd}`]; await saveSchedule(ADMIN, id, f); assert.equal((await times({ staffId: id })).length, 0, "day not worked");
    const o = wd === 1 ? 2 : 1; // a day that is still worked, whatever weekday the test runs on
    await rejects(saveSchedule(ADMIN, id, { ...f, [`to_${o}`]: "10:00" }), /End time/); await rejects(saveSchedule(ADMIN, id, { ...f, [`bfrom_${o}`]: "09:00" }), /break must sit/); await rejects(saveSchedule(ADMIN, id, { ...f, [`bto_${o}`]: "18:00" }), /break must sit/);
    await rejects(saveSchedule(ADMIN, 99999, f), /not found/);
    assert.equal((await sql("SELECT 1 FROM staff_schedules WHERE staff_id=$1", [id])).length, 6);
  });
  test("a failed schedule save leaves the old schedule untouched (atomic)", async () => {
    const id = (await one("SELECT id FROM staff WHERE display_name='Schedule Tester'")).id; const before = (await sql("SELECT 1 FROM staff_schedules WHERE staff_id=$1", [id])).length;
    await rejects(saveSchedule(ADMIN, id, { work_1: "on", from_1: "10:00", to_1: "09:00" }), /End time/); assert.equal((await sql("SELECT 1 FROM staff_schedules WHERE staff_id=$1", [id])).length, before);
  });
  test("days off: single stylist, whole salon, partial hours, conflicts are reported, removal restores", async () => {
    await freshDay(); const b = await confirmed({ time: "12:00" });
    const off = await addTimeOff(ADMIN, { staffId: 1, from: day, to: day, reason: "Leave" }); assert.equal(off.conflicts, 1); assert.equal((await times()).length, 0); assert.ok((await times({ staffId: 2 })).length > 0);
    await removeTimeOff(ADMIN, off.id); assert.ok((await times()).includes("16:00"));
    const hol = await addTimeOff(ADMIN, { staffId: null, from: day, to: day, reason: "Eid" }); assert.equal((await times({ staffId: 2 })).length, 0); await removeTimeOff(ADMIN, hol.id);
    const part = await addTimeOff(ADMIN, { staffId: 2, from: day, to: day, startTime: "16:00", endTime: "18:00" }); assert.equal(part.conflicts, 0);
    const t = await times({ staffId: 2 }); assert.ok(t.includes("15:30") && !t.includes("16:00") && !t.includes("17:45") && t.includes("18:00")); await removeTimeOff(ADMIN, part.id);
    const multi = await addTimeOff(ADMIN, { staffId: 2, from: day, to: dayPlusOf(day, 2) }); assert.equal((await getAvailability(pool, { date: dayPlusOf(day, 2), serviceIds: [1], staffId: 2 })).slots.length, 0); await removeTimeOff(ADMIN, multi.id);
    assert.equal(await status(b.id), "confirmed", "existing booking untouched");
  });
  test("time-off validation", async () => {
    await freshDay();
    await rejects(addTimeOff(ADMIN, { staffId: 1, from: "garbage", to: day }), /valid dates/); await rejects(addTimeOff(ADMIN, { staffId: 1, from: day, to: dayPlusOf(day, -1) }), /before/);
    await rejects(addTimeOff(ADMIN, { staffId: 1, from: day, to: day, startTime: "18:00", endTime: "17:00" }), /after the start/); await rejects(addTimeOff(ADMIN, { staffId: 9999, from: day, to: day }), /not found/);
  });
});
function dayPlusOf(d: string, k: number) { return localDate(new Date(atLocal(d, "12:00").getTime() + k * 86_400_000)); }

describe("appointments: cancel / no-show / complete", () => {
  test("cancel frees the slot, records reason, rejects open payments, audits, queues email", async () => {
    await freshDay(); const r = await hold({ time: "11:00" }); const id = await idOf(r.token); await markPaymentSent(r.token);
    await cancelAppointment(ADMIN, id, "  Customer called  "); assert.equal(await status(id), "cancelled");
    const a = await one("SELECT cancel_reason, hold_expires_at FROM appointments WHERE id=$1", [id]); assert.equal(a.cancel_reason, "Customer called"); assert.equal(a.hold_expires_at, null);
    assert.equal((await one("SELECT status FROM payments WHERE appointment_id=$1", [id])).status, "rejected"); assert.ok((await times()).includes("11:00"));
    assert.equal((await one("SELECT count(*)::int n FROM notifications WHERE appointment_id=$1 AND template='booking_cancelled'", [id])).n, 1);
    await rejects(cancelAppointment(ADMIN, id, "again"), /cancelled/); await rejects(cancelAppointment(ADMIN, "00000000-0000-0000-0000-000000000000", "x"), /not found/);
  });
  test("cancel confirmed booking with refund marks the advance refunded; without refund it stays verified", async () => {
    await freshDay(); const a = await confirmed({ time: "10:00" }), b = await confirmed({ time: "12:00" });
    await cancelAppointment(ADMIN, a.id, "", true); await cancelAppointment(ADMIN, b.id, "x", false);
    assert.equal((await one("SELECT status FROM payments WHERE appointment_id=$1", [a.id])).status, "refunded"); assert.equal((await one("SELECT status FROM payments WHERE appointment_id=$1", [b.id])).status, "verified");
    assert.equal((await one("SELECT cancel_reason FROM appointments WHERE id=$1", [a.id])).cancel_reason, "Cancelled by the salon.");
  });
  test("no-show only from confirmed; slot not blocked afterwards", async () => {
    await freshDay(); const a = await confirmed({ time: "11:00" }); await markNoShow(ADMIN, a.id); assert.equal(await status(a.id), "no_show");
    await rejects(markNoShow(ADMIN, a.id), /no show/); const h = await hold({ time: "13:00" }); await rejects(markNoShow(ADMIN, await idOf(h.token)), /held/);
  });
  test("complete: balance recorded, final receipt with correct figures, double-complete refused", async () => {
    await freshDay(); const a = await confirmed({ serviceIds: [await svcId("haircut-styling")], time: "11:00" });
    await rejects(completeAppointment(ADMIN, a.id, {}), /how the balance/); await rejects(completeAppointment(ADMIN, a.id, { method: "bitcoin" }), /how the balance/);
    await completeAppointment(ADMIN, a.id, { method: "easypaisa", reference: "EP-FINAL-1" }); assert.equal(await status(a.id), "completed");
    const p = await one("SELECT * FROM payments WHERE appointment_id=$1 AND kind='balance'", [a.id]); assert.equal(p.amount_pkr, 600); assert.equal(p.status, "verified"); assert.equal(p.method, "easypaisa"); assert.equal(p.verified_by, ADMIN);
    const r = await one("SELECT payload FROM receipts WHERE appointment_id=$1 AND type='final'", [a.id]); assert.equal(r.payload.total, 1100); assert.equal(r.payload.advance, 500); assert.equal(r.payload.balancePaid, 600); assert.equal(r.payload.remaining, 0); assert.equal(r.payload.status, "Paid in full");
    await rejects(completeAppointment(ADMIN, a.id, { method: "cash" }), /completed/);
    assert.equal((await getBookingByToken(a.token))!.hasFinalReceipt, true);
  });
  test("complete when nothing is left to pay needs no method and records no balance payment", async () => {
    await freshDay(); const m = await manual({ time: "11:00", advanceReceived: true, method: "cash", serviceIds: [await svcId("hair-wash")] }); // Rs. 300 < advance → fully prepaid
    assert.equal((await one("SELECT total_pkr - advance_pkr AS r FROM appointments WHERE id=$1", [m.id])).r, 0);
    await completeAppointment(ADMIN, m.id, {}); assert.equal((await sql("SELECT 1 FROM payments WHERE appointment_id=$1 AND kind='balance'", [m.id])).length, 0);
  });
});

describe("appointments: reschedule", () => {
  test("move to a free time (same duration, price unchanged, audited, email queued)", async () => {
    await freshDay(); const a = await confirmed({ time: "11:00" });
    await rescheduleAppointment(ADMIN, a.id, { date: day, time: "17:00", staffId: null });
    const r = await one("SELECT starts_at, ends_at, total_pkr, status FROM appointments WHERE id=$1", [a.id]); assert.equal(new Date(r.starts_at).toISOString(), atLocal(day, "17:00").toISOString()); assert.equal((new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60000, 30); assert.equal(r.total_pkr, 800); assert.equal(r.status, "confirmed");
    assert.ok((await times()).includes("11:00") && !(await times()).includes("17:00")); assert.equal((await one("SELECT count(*)::int n FROM notifications WHERE appointment_id=$1 AND template='booking_rescheduled'", [a.id])).n, 1); assert.ok(await audited("booking.reschedule") >= 1);
  });
  test("overlapping its OWN old slot is allowed; another booking's slot is refused", async () => {
    await freshDay(); const a = await confirmed({ time: "11:00" }); const other = await confirmed({ time: "13:00" });
    await rescheduleAppointment(ADMIN, a.id, { date: day, time: "11:15", staffId: null });
    await rejects(rescheduleAppointment(ADMIN, a.id, { date: day, time: "13:15", staffId: null }), /isn't free/); await rejects(rescheduleAppointment(ADMIN, a.id, { date: day, time: "13:00", staffId: 1 }), /isn't free/);
    assert.equal(await status(other.id), "confirmed");
  });
  test("switch stylist; refused if that stylist is busy, off, on break, or past closing", async () => {
    await freshDay(); const a = await confirmed({ time: "11:00" }); await confirmed({ time: "11:00", staffId: 2 });
    await rejects(rescheduleAppointment(ADMIN, a.id, { date: day, time: "11:00", staffId: 2 }), /isn't free/);
    await rescheduleAppointment(ADMIN, a.id, { date: day, time: "12:00", staffId: 2 }); assert.equal((await one("SELECT staff_id FROM appointments WHERE id=$1", [a.id])).staff_id, 2);
    await rejects(rescheduleAppointment(ADMIN, a.id, { date: day, time: "14:00", staffId: null }), /isn't free/);   // break
    await rejects(rescheduleAppointment(ADMIN, a.id, { date: day, time: "21:45", staffId: null }), /isn't free/);   // past closing
    await rejects(rescheduleAppointment(ADMIN, a.id, { date: day, time: "12:00", staffId: 3 }), /isn't free/);      // stylist C doesn't do men's services
  });
  test("validation; cannot move cancelled/completed bookings; works after the service was deactivated", async () => {
    await freshDay(); const a = await confirmed({ time: "11:00" });
    await rejects(rescheduleAppointment(ADMIN, a.id, { date: "bad", time: "11:00", staffId: null }), /choose a date/); await rejects(rescheduleAppointment(ADMIN, a.id, { date: day, time: "", staffId: null }), /choose a date/);
    await rejects(rescheduleAppointment(ADMIN, a.id, { date: dayPlus(-3), time: "11:00", staffId: null }), /isn't free/);
    await sql("UPDATE services SET is_active=false WHERE slug='haircut'"); await rescheduleAppointment(ADMIN, a.id, { date: day, time: "12:00", staffId: null }); await sql("UPDATE services SET is_active=true WHERE slug='haircut'");
    await cancelAppointment(ADMIN, a.id, "x"); await rejects(rescheduleAppointment(ADMIN, a.id, { date: day, time: "15:00", staffId: null }), /cancelled/);
  });
  test("RACE: two reschedules into the same slot -> one wins", async () => {
    await freshDay(); const a = await confirmed({ time: "10:00" }), b = await confirmed({ time: "12:00" });
    const res = await Promise.allSettled([rescheduleAppointment(ADMIN, a.id, { date: day, time: "18:00", staffId: 1 }), rescheduleAppointment(ADMIN, b.id, { date: day, time: "18:00", staffId: 1 })]);
    assert.equal(res.filter((r) => r.status === "fulfilled").length, 1);
  });
});

describe("walk-in / phone bookings", () => {
  test("no advance: confirmed immediately, source=admin, advance 0, no payment/receipt, no email queued when email is blank", async () => {
    await freshDay(); const m = await manual({ time: "12:00" });
    const a = await one("SELECT status, source, advance_pkr, total_pkr FROM appointments WHERE id=$1", [m.id]); assert.deepEqual({ ...a }, { status: "confirmed", source: "admin", advance_pkr: 0, total_pkr: 800 });
    assert.equal((await sql("SELECT 1 FROM payments WHERE appointment_id=$1", [m.id])).length, 0); assert.equal((await sql("SELECT 1 FROM notifications WHERE appointment_id=$1", [m.id])).length, 0);
    assert.ok(!(await times()).includes("12:00")); assert.equal((await getBookingByToken(m.token))!.status, "confirmed");
  });
  test("advance already received: verified payment with method, advance receipt, confirmed in one step", async () => {
    await freshDay(); const m = await manual({ time: "13:00", advanceReceived: true, method: "bank_transfer", reference: "BT-9", email: "w@x.pk" });
    const a = await one("SELECT status, advance_pkr FROM appointments WHERE id=$1", [m.id]); assert.equal(a.status, "confirmed"); assert.equal(a.advance_pkr, 500);
    const p = await one("SELECT status, method, transaction_ref, verified_by FROM payments WHERE appointment_id=$1", [m.id]); assert.deepEqual({ ...p }, { status: "verified", method: "bank_transfer", transaction_ref: "BT-9", verified_by: ADMIN });
    assert.equal((await sql("SELECT 1 FROM receipts WHERE appointment_id=$1 AND type='advance'", [m.id])).length, 1); assert.equal((await sql("SELECT 1 FROM notifications WHERE appointment_id=$1", [m.id])).length, 1);
    await rejects(manual({ time: "15:00", advanceReceived: true, method: "bitcoin" }), /how the advance/);
  });
  test("a failure rolls everything back (duplicate transaction ID leaves no booking behind)", async () => {
    await freshDay(); const before = (await one("SELECT count(*)::int n FROM appointments")).n; const customers = (await one("SELECT count(*)::int n FROM customers")).n;
    await manual({ time: "10:00", advanceReceived: true, method: "easypaisa", reference: "DUP-TID" });
    await rejects(manual({ time: "11:00", advanceReceived: true, method: "easypaisa", reference: "dup-tid" }), /already been used/);
    assert.equal((await one("SELECT count(*)::int n FROM appointments")).n, before + 1); assert.equal((await one("SELECT count(*)::int n FROM customers")).n, customers + 1);
  });
  test("ignores minimum notice but never offers the past", async () => {
    const today = localDate(new Date()); const now = atLocal(today, "09:00");
    const walk = (await getAvailability(pool, { date: today, serviceIds: [1], staffId: 1, now, ignoreLead: true })).slots.map((s) => s.time);
    const online = (await getAvailability(pool, { date: today, serviceIds: [1], staffId: 1, now })).slots.map((s) => s.time);
    assert.equal(walk[0], "09:00" < "10:00" ? "10:00" : walk[0]); assert.equal(online[0], "11:00");
    const mid = atLocal(today, "15:20"); assert.equal((await getAvailability(pool, { date: today, serviceIds: [1], staffId: 1, now: mid, ignoreLead: true })).slots[0].time, "15:30");
  });
  test("validation and conflicts", async () => {
    await freshDay(); await manual({ time: "12:00" });
    await rejects(manual({ time: "12:00" }), /isn't free/); await rejects(manual({ time: "12:15" }), /isn't free/);
    await rejects(manual({ name: "" }), /name/); await rejects(manual({ phone: "12" }), /mobile/); await rejects(manual({ email: "bad" }), /email/); await rejects(manual({ serviceIds: [] }), /at least one service/);
    await rejects(manual({ serviceIds: [await svcId("w-haircut")] }), /not available/); await rejects(manual({ time: "" }), /choose a date/);
    const m = await manual({ time: "16:00", name: `<b>x</b>'); DROP TABLE appointments;--`, notes: "<script>" }); assert.ok(m.id);
  });
  test("RACE: staff booking vs online hold for the same slot -> exactly one wins", async () => {
    await freshDay(); const res = await Promise.allSettled([manual({ time: "19:00" }), hold({ time: "19:00" }), manual({ time: "19:00" })]);
    assert.equal(res.filter((r) => r.status === "fulfilled").length, 1);
  });
  test("same mobile + email = one customer record (name refreshed); different email = separate", async () => {
    await freshDay(); const phone = "0322 9990001"; await manual({ time: "10:00", phone, email: "same@x.pk", name: "Old Name" }); await manual({ time: "12:00", phone, email: "same@x.pk", name: "New Name" }); await manual({ time: "16:00", phone, email: "other@x.pk", name: "New Name" });
    const rows = await sql("SELECT full_name, email FROM customers WHERE phone='+923229990001'"); assert.equal(rows.length, 2); assert.ok(rows.some((r: any) => r.email === "same@x.pk" && r.full_name === "New Name"));
    const c = await listCustomers("9990001"); assert.equal(c.length, 2);
  });
});

describe("lists, customers, dashboard, messages", () => {
  test("listAppointments: filters by date, status, text; wildcards are literal", async () => {
    await freshDay(); const a = await confirmed({ time: "11:00", name: "Zed Filterable", phone: "0333 1112223" }); await hold({ time: "13:00" });
    const f = atLocal(day, "00:00"); const d = day;
    assert.ok((await listAppointments({ from: d, to: d })).some((r) => r.id === a.id)); assert.ok(!(await listAppointments({ from: dayPlusOf(d, 1), to: dayPlusOf(d, 1) })).some((r) => r.id === a.id));
    assert.deepEqual((await listAppointments({ from: d, to: d, status: "confirmed" })).map((r) => r.id).includes(a.id), true);
    assert.ok((await listAppointments({ q: "Filterable" })).some((r) => r.id === a.id)); assert.ok((await listAppointments({ q: "1112223" })).some((r) => r.id === a.id)); assert.ok((await listAppointments({ q: a.reference.toLowerCase() })).some((r) => r.id === a.id));
    assert.equal((await listAppointments({ q: "%" })).length, 0); assert.equal((await listAppointments({ q: "_" })).length, 0); assert.equal((await listAppointments({ q: "'; DROP TABLE appointments;--" })).length, 0);
    assert.ok((await listAppointments({ status: "bogus" as any })).length >= 1, "unknown status filter is ignored, not an error"); void f;
  });
  test("getAppointment: full detail, bad ids", async () => {
    await freshDay(); const a = await confirmed({ time: "11:00" }); const d = (await getAppointment(a.id))!;
    assert.equal(d.serviceRows.length, 1); assert.equal(d.payments.length, 1); assert.equal(d.receipts.length, 1); assert.ok(d.history.some((h) => h.action === "booking.confirm")); assert.equal(await getAppointment("nope"), null); assert.equal(await getAppointment("00000000-0000-0000-0000-000000000000"), null);
  });
  test("customer list/detail counts visits, spend, upcoming", async () => {
    await freshDay(); const a = await confirmed({ time: "11:00", name: "Loyal Customer", phone: "0344 5556667" }); await completeAppointment(ADMIN, a.id, { method: "cash" });
    const row = (await listCustomers("Loyal"))[0]; assert.equal(row.visits, 1); assert.equal(row.spent, 800);
    const cid = (await one("SELECT customer_id FROM appointments WHERE id=$1", [a.id])).customer_id; const c = (await getCustomer(cid))!; assert.equal(c.appointments.length, 1); assert.equal(await getCustomer("garbage"), null);
    assert.equal((await listCustomers("zzzz-nobody")).length, 0); assert.equal((await listCustomers("%")).length, 0);
  });
  test("dashboard figures", async () => {
    const today = localDate(new Date()); const c = await one<{ id: string }>("INSERT INTO customers (full_name, phone, email) VALUES ('Dash','+923001112222','d@x.pk') RETURNING id");
    await sql("INSERT INTO appointments (branch_id, customer_id, staff_id, starts_at, ends_at, status, total_pkr, advance_pkr) VALUES (1,$1,1,$2,$3,'confirmed',900,500)", [c.id, atLocal(today, "23:00").toISOString(), atLocal(today, "23:30").toISOString()]);
    const before = await dashboard(); const r = await hold({ time: "11:00" }); await markPaymentSent(r.token); const after = await dashboard();
    assert.equal(after.counts.review, before.counts.review + 1); assert.ok(after.counts.today >= 1); assert.ok(after.todayRows.some((x: any) => x.full_name === "Dash")); assert.ok(typeof after.month.advance === "number");
    await sql("INSERT INTO contact_messages (full_name, phone, message) VALUES ('A','0300','hi')"); assert.ok((await dashboard()).unreadMessages >= 1);
  });
  test("contact messages can be handled and reopened", async () => {
    const m = (await messagesAdmin()).find((x) => !x.handled_at)!; await setMessageHandled(ADMIN, m.id, true); assert.ok((await messagesAdmin()).find((x) => x.id === m.id)!.handled_at);
    await setMessageHandled(ADMIN, m.id, false); assert.equal((await messagesAdmin()).find((x) => x.id === m.id)!.handled_at, null);
  });
});

describe("logins & passwords", () => {
  const login = async (email: string, role = "admin") => (await one<{ id: string }>("INSERT INTO users (email, password_hash, role) VALUES ($1,$2,$3::user_role) RETURNING id", [email, hashPassword("Correct-Horse-9"), role])).id;
  test("change password: checks current, match, strength, difference; takes effect", async () => {
    const id = await login("passwordtester@test.pk");
    await rejects(changePassword(id, "wrong", "Another-Pass-12", "Another-Pass-12"), /current password is incorrect/); await rejects(changePassword(id, "Correct-Horse-9", "Another-Pass-12", "different"), /don't match/);
    await rejects(changePassword(id, "Correct-Horse-9", "short", "short"), /at least 10/); await rejects(changePassword(id, "Correct-Horse-9", "xx-passwordtester-xx", "xx-passwordtester-xx"), /email/i); await rejects(changePassword(id, "Correct-Horse-9", "aaaaaaaaaaaa", "aaaaaaaaaaaa"), /easy to guess/);
    await rejects(changePassword(id, "Correct-Horse-9", "Correct-Horse-9", "Correct-Horse-9"), /different/);
    await changePassword(id, "Correct-Horse-9", "Another-Pass-12", "Another-Pass-12");
    const h = (await one("SELECT password_hash FROM users WHERE id=$1", [id])).password_hash; assert.ok(verifyPassword("Another-Pass-12", h)); assert.ok(!verifyPassword("Correct-Horse-9", h)); assert.ok(!h.includes("Another")); assert.ok(await audited("user.password_change") >= 1);
    assert.ok(!JSON.stringify(await sql("SELECT diff FROM audit_log")).includes("Another-Pass"), "passwords never reach the audit log");
  });
  test("create login: validation, duplicates (case-insensitive), roles", async () => {
    await createStaffLogin(ADMIN, { email: "Manager@Test.pk", password: "Strong-Pass-123", role: "manager" });
    assert.equal((await one("SELECT role FROM users WHERE email='manager@test.pk'")).role, "manager");
    await rejects(createStaffLogin(ADMIN, { email: "manager@test.pk", password: "Strong-Pass-123", role: "manager" }), /already exists/); await rejects(createStaffLogin(ADMIN, { email: "bad", password: "Strong-Pass-123", role: "manager" }), /email/);
    await rejects(createStaffLogin(ADMIN, { email: "x@test.pk", password: "short", role: "manager" }), /10/); await rejects(createStaffLogin(ADMIN, { email: "x@test.pk", password: "Strong-Pass-123", role: "customer" }), /role/); await rejects(createStaffLogin(ADMIN, { email: "x@test.pk", password: "Strong-Pass-123", role: "superuser" }), /role/);
  });
  test("deactivate/reactivate: not yourself, not the last admin", async () => {
    await sql("UPDATE users SET is_active=false WHERE role='admin' AND id <> $1", [ADMIN]);
    await rejects(setLoginActive(ADMIN, ADMIN, false), /your own login/);
    const other = await login("second-admin@test.pk"); await setLoginActive(ADMIN, other, false); assert.equal((await one("SELECT is_active FROM users WHERE id=$1", [other])).is_active, false);
    await setLoginActive(ADMIN, other, true);
    await setLoginActive(other, ADMIN, false); await rejects(setLoginActive(ADMIN, other, false), /At least one active admin|own login/);
    await setLoginActive(other, ADMIN, true); await rejects(setLoginActive(ADMIN, "00000000-0000-0000-0000-000000000000", false), /not found/);
  });
});

describe("security hardening (migration 016)", () => {
  test("a read-only viewer login can be created, listed and deactivated", async () => {
    await createStaffLogin(ADMIN, { email: "viewer-qa@test.pk", password: "Viewer-Pass-2026", role: "viewer" });
    assert.equal((await one<{ role: string }>("SELECT role FROM users WHERE email='viewer-qa@test.pk'")).role, "viewer");
    await rejects(createStaffLogin(ADMIN, { email: "x-qa@test.pk", password: "Viewer-Pass-2026", role: "superuser" }), /Choose a role/);
  });
  test("changing a password stamps password_changed_at (old sessions stop working)", async () => {
    const id = (await one<{ id: string }>("SELECT id FROM users WHERE email='viewer-qa@test.pk'")).id;
    assert.equal((await one<{ p: any }>("SELECT password_changed_at p FROM users WHERE id=$1", [id])).p, null);
    await changePassword(id, "Viewer-Pass-2026", "Another-Pass-2027", "Another-Pass-2027");
    assert.ok((await one<{ p: any }>("SELECT password_changed_at p FROM users WHERE id=$1", [id])).p);
  });
  test("a booking whose time has passed cannot be confirmed", async () => {
    await freshDay(); const r = await hold({ time: "15:00" }); const id = await idOf(r.token);
    await sql("UPDATE appointments SET starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' WHERE id=$1", [id]);
    await rejects(confirmBooking(ADMIN, { appointmentId: id, method: "cash" }), /already passed/);
  });
  test("database rate limiter blocks after the maximum and failure counters clear", async () => {
    const { dbLimited, dbBlocked, dbRecordFailure, dbClear } = await import("../lib/ratelimit");
    const k = `t:${Date.now()}`;
    const out: boolean[] = []; for (let i = 0; i < 4; i++) out.push(await dbLimited(k, 3, 60_000));
    assert.deepEqual(out, [false, false, false, true]);
    const f = `f:${Date.now()}`;
    assert.equal(await dbBlocked(f, 2, 60_000), false); await dbRecordFailure(f); await dbRecordFailure(f);
    assert.equal(await dbBlocked(f, 2, 60_000), true); await dbClear(f); assert.equal(await dbBlocked(f, 2, 60_000), false);
  });
  test("quick-booking notice cannot be set under 30 minutes", async () => {
    await rejects(saveBookingRules(ADMIN, { advance: "500", hold: "15", review: "24", interval: "15", lead: "120", maxDays: "30", quickLead: "10", policy: "An advance payment of Rs. 500 is required." }), /Right-now/);
  });
});
