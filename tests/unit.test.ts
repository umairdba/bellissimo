import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { pkr, duration, to12h, prettyPhone } from "../lib/format";
import { localDate, atLocal, weekdayOf, addDays, minutesOf, hhmmOf, fmtDate, fmtTime } from "../lib/time";
import { normalisePhone, validateHold } from "../lib/booking";
import { hashPassword, verifyPassword } from "../lib/auth";
import { limited, isBlocked, recordFailure, clearFailures } from "../lib/ratelimit";

describe("format", () => {
  test("pkr", () => { assert.equal(pkr(800), "Rs. 800"); assert.equal(pkr(25000), "Rs. 25,000"); assert.equal(pkr(0), "Rs. 0"); });
  test("duration", () => {
    assert.equal(duration(30), "30 min"); assert.equal(duration(60), "1 h"); assert.equal(duration(90), "1 h 30 min"); assert.equal(duration(120), "2 h"); assert.equal(duration(5), "5 min");
  });
  test("to12h", () => {
    assert.equal(to12h("00:00"), "12:00 AM"); assert.equal(to12h("10:00"), "10:00 AM"); assert.equal(to12h("12:00"), "12:00 PM");
    assert.equal(to12h("12:30"), "12:30 PM"); assert.equal(to12h("13:05"), "1:05 PM"); assert.equal(to12h("22:00"), "10:00 PM"); assert.equal(to12h("23:59"), "11:59 PM");
  });
  test("prettyPhone", () => { assert.equal(prettyPhone("+923000000001"), "+92 300 0000001"); assert.equal(prettyPhone("0301"), "0301"); });
});

describe("time (Asia/Karachi)", () => {
  test("localDate rolls over at 19:00 UTC", () => {
    assert.equal(localDate(new Date("2026-03-10T18:59:00Z")), "2026-03-10");
    assert.equal(localDate(new Date("2026-03-10T19:00:00Z")), "2026-03-11");
  });
  test("atLocal", () => { assert.equal(atLocal("2026-12-01", "10:00").toISOString(), "2026-12-01T05:00:00.000Z"); assert.equal(atLocal("2026-12-01", "00:30").toISOString(), "2026-11-30T19:30:00.000Z"); });
  test("weekdayOf (0=Sun)", () => { assert.equal(weekdayOf("2026-11-22"), 0); assert.equal(weekdayOf("2026-11-23"), 1); assert.equal(weekdayOf("2026-11-28"), 6); });
  test("addDays across month/year/leap", () => {
    assert.equal(addDays("2026-11-30", 1), "2026-12-01"); assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2028-02-28", 1), "2028-02-29"); assert.equal(addDays("2026-03-01", -1), "2026-02-28"); assert.equal(addDays("2026-11-20", 30), "2026-12-20");
  });
  test("minutes helpers", () => { assert.equal(minutesOf("10:15"), 615); assert.equal(hhmmOf(615), "10:15"); assert.equal(hhmmOf(1320), "22:00"); });
  test("display formatting is Pakistan time", () => {
    const d = atLocal("2026-11-22", "23:30");
    assert.match(fmtDate(d), /22 November 2026/); assert.match(fmtTime(d), /11:30\s?PM/);
  });
});

describe("phone normalisation", () => {
  const ok: [string, string][] = [["03000000001", "+923000000001"], ["0300 0000001", "+923000000001"], ["0300-0000001", "+923000000001"], ["+92 300 0000001", "+923000000001"],
    ["923000000001", "+923000000001"], ["+923000000001", "+923000000001"], ["(0300) 000-0001", "+923000000001"], ["+447911123456", "+447911123456"]];
  for (const [i, o] of ok) test(`accepts ${i}`, () => assert.equal(normalisePhone(i), o));
  for (const bad of ["", "abc", "0301", "300000000", "0300000000112", "+92", "0300-00000XX", "<script>", "'; DROP TABLE x;--", "٠٣٠٠٠٠٠٠٠٠١"])
    test(`rejects ${JSON.stringify(bad)}`, () => assert.equal(normalisePhone(bad), null));
});

describe("validateHold", () => {
  const base = { serviceIds: [1], staffId: null, date: "2026-12-01", time: "10:00", name: "Ali Khan", phone: "03000000001", email: "ali@example.com" };
  test("valid", () => { const v = validateHold(base); assert.equal(v.phone, "+923000000001"); assert.equal(v.email, "ali@example.com"); assert.equal(v.notes, null); });
  test("email lowercased + trimmed", () => assert.equal(validateHold({ ...base, email: "  ALI@Example.COM " }).email, "ali@example.com"));
  test("unicode / Urdu names allowed", () => assert.equal(validateHold({ ...base, name: "علی خان" }).name, "علی خان"));
  test("name too short", () => assert.throws(() => validateHold({ ...base, name: "A" }), /full name/));
  test("blank name", () => assert.throws(() => validateHold({ ...base, name: "   " }), /full name/));
  test("bad phone", () => assert.throws(() => validateHold({ ...base, phone: "12345" }), /mobile/));
  for (const e of ["a@b", "a b@c.com", "@c.com", "a@@c.com", "plain", ""]) test(`bad email ${JSON.stringify(e)}`, () => assert.throws(() => validateHold({ ...base, email: e }), /email/));
  test("bad time", () => assert.throws(() => validateHold({ ...base, time: "9am" }), /time/));
  test("long name truncated to 120", () => assert.equal(validateHold({ ...base, name: "x".repeat(500) }).name.length, 120));
  test("notes truncated to 500 and control chars stripped", () => { const n = validateHold({ ...base, notes: "a\u0000b" + "z".repeat(600) }).notes!; assert.equal(n.length, 500); assert.ok(!n.includes("\u0000")); });
  test("html in name is kept as text (escaped at render)", () => assert.equal(validateHold({ ...base, name: "<b>Ali</b>" }).name, "<b>Ali</b>"));
});

describe("passwords", () => {
  test("hash verifies", () => { const h = hashPassword("Correct-Horse-9"); assert.ok(verifyPassword("Correct-Horse-9", h)); });
  test("wrong password fails", () => assert.equal(verifyPassword("nope", hashPassword("Correct-Horse-9")), false));
  test("salted: same password -> different hashes", () => assert.notEqual(hashPassword("x"), hashPassword("x")));
  test("never stores plaintext", () => assert.ok(!hashPassword("Correct-Horse-9").includes("Correct")));
  for (const bad of ["", "plain", "scrypt$", "scrypt$00$00", "md5$aa$bb", "scrypt$zz$zz"]) test(`malformed hash ${JSON.stringify(bad)} never verifies`, () => assert.equal(verifyPassword("x", bad), false));
});

describe("rate limiter", () => {
  test("allows up to max then blocks, per key", () => {
    const k = "t:" + Math.random();
    for (let i = 0; i < 3; i++) assert.equal(limited(k, 3, 60_000), false);
    assert.equal(limited(k, 3, 60_000), true); assert.equal(limited("other:" + k, 3, 60_000), false);
  });
  test("window resets", async () => { const k = "w:" + Math.random(); limited(k, 1, 20); assert.equal(limited(k, 1, 20), true); await new Promise((r) => setTimeout(r, 40)); assert.equal(limited(k, 1, 20), false); });
});

describe("failure-only limiter (sign-in)", () => {
  test("blocks after N failures, successes (clear) reset it, keys are independent", () => {
    const k = "f:" + Math.random();
    for (let i = 0; i < 7; i++) { assert.equal(isBlocked(k, 8), false); recordFailure(k, 60_000); }
    assert.equal(isBlocked(k, 8), false); recordFailure(k, 60_000); assert.equal(isBlocked(k, 8), true); assert.equal(isBlocked("x" + k, 8), false);
    clearFailures(k); assert.equal(isBlocked(k, 8), false);
  });
  test("peeking never counts as an attempt", () => { const k = "p:" + Math.random(); for (let i = 0; i < 50; i++) assert.equal(isBlocked(k, 1), false); });
  test("block expires with the window", async () => { const k = "e:" + Math.random(); recordFailure(k, 20); recordFailure(k, 20); assert.equal(isBlocked(k, 2), true); await new Promise((r) => setTimeout(r, 40)); assert.equal(isBlocked(k, 2), false); });
});
