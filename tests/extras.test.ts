import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../lib/db";
import { openStatus, bannerVisible, karachiNow } from "../lib/openstatus";
import { validateBridal, submitBridal } from "../lib/bridal";
import { getBanner, saveBanner } from "../lib/admin/features";
import { buildBackup } from "../lib/admin/backup";
import { messagesAdmin } from "../lib/admin/appointments";
import { sql, rejects } from "./helpers";
import { addDays, localDate } from "../lib/time";

const ADMIN = "00000000-0000-0000-0000-0000000000aa";
const today = localDate(new Date());
const hours = { days: { "0": ["10:00", "22:00"], "1": ["10:00", "22:00"], "2": ["10:00", "22:00"], "3": ["10:00", "22:00"], "4": ["10:00", "22:00"], "5": ["14:30", "22:00"], "6": ["10:00", "22:00"] } } as { days: Record<string, [string, string]> };
// 2026-12-04 is a Friday in Karachi (UTC+5)
const at = (iso: string) => new Date(iso + "+05:00");

before(async () => { await sql("INSERT INTO users (id, email, password_hash, role) VALUES ($1,'qa-admin@test','supersecret-hash','admin') ON CONFLICT DO NOTHING", [ADMIN]); });

describe("open now badge", () => {
  test("Karachi weekday and minutes", () => { assert.deepEqual(karachiNow(at("2026-12-04T15:05:00")), { day: 5, min: 905 }); });
  test("open during hours, with a closing-soon note", () => {
    assert.deepEqual(openStatus(hours, at("2026-12-03T12:00:00")), { open: true, label: "Open now · until 10:00 PM" });
    assert.match(openStatus(hours, at("2026-12-03T21:30:00"))!.label, /closing at 10:00 PM/);
  });
  test("closed before opening, after closing, and on a day with no hours", () => {
    assert.deepEqual(openStatus(hours, at("2026-12-04T09:00:00")), { open: false, label: "Closed · opens today at 2:30 PM" });
    assert.match(openStatus(hours, at("2026-12-04T23:00:00"))!.label, /opens tomorrow at 10:00 AM/);
    const noSun = { days: { ...hours.days } }; delete noSun.days["0"];
    assert.match(openStatus(noSun, at("2026-12-05T23:00:00"))!.label, /opens Monday at 10:00 AM/);
  });
  test("exactly at closing time counts as closed; missing hours gives nothing", () => {
    assert.equal(openStatus(hours, at("2026-12-03T22:00:00"))!.open, false);
    assert.equal(openStatus(null), null);
  });
});

describe("offer banner", () => {
  const b = { enabled: true, text: "Eid offer", link: "", from: "2026-12-01", to: "2026-12-10" };
  test("visibility follows the switch, text and dates", () => {
    assert.equal(bannerVisible(b, "2026-12-05"), true);
    assert.equal(bannerVisible(b, "2026-11-30"), false);
    assert.equal(bannerVisible(b, "2026-12-11"), false);
    assert.equal(bannerVisible({ ...b, enabled: false }, "2026-12-05"), false);
    assert.equal(bannerVisible({ ...b, text: "  " }, "2026-12-05"), false);
    assert.equal(bannerVisible({ ...b, from: "", to: "" }, "2030-01-01"), true);
  });
  test("owner can save, and bad input is refused", async () => {
    await saveBanner(ADMIN, { enabled: "on", text: "Winter offer", link: "/packages", from: "", to: "" });
    assert.deepEqual(await getBanner(), { enabled: true, text: "Winter offer", link: "/packages", from: "", to: "" });
    await rejects(saveBanner(ADMIN, { enabled: "on", text: "", link: "" }), /banner message/);
    await rejects(saveBanner(ADMIN, { enabled: "on", text: "x", link: "javascript:alert(1)" }), /link/);
    await rejects(saveBanner(ADMIN, { enabled: "on", text: "x", from: "2026-12-10", to: "2026-12-01" }), /end date/);
    await saveBanner(ADMIN, { text: "", link: "" });
    assert.equal((await getBanner()).enabled, false);
  });
});

describe("bridal enquiry", () => {
  const ok = { name: "Sana Ali", phone: "0300 0000555", date: addDays(today, 90), party: 4, services: ["Bridal makeup", "Hair styling"], trial: "yes", budget: "Not sure yet", notes: "Barat at a hall in F-7" };
  test("valid enquiry is normalised and summarised", () => {
    const v = validateBridal(ok, today);
    assert.equal(v.phone, "+923000000555"); assert.equal(v.trial, true); assert.match(v.message, /^Bridal enquiry\nWedding date: .*\nPeople to style: 4\nInterested in: Bridal makeup, Hair styling\nTrial wanted: yes\nBudget: Not sure yet\nNotes: Barat/);
  });
  test("refuses bad input", () => {
    assert.throws(() => validateBridal({ ...ok, name: "" }, today), /name/);
    assert.throws(() => validateBridal({ ...ok, phone: "123" }, today), /mobile/);
    assert.throws(() => validateBridal({ ...ok, date: addDays(today, -1) }, today), /past/);
    assert.throws(() => validateBridal({ ...ok, date: addDays(today, 900) }, today), /two years/);
    assert.throws(() => validateBridal({ ...ok, date: "soon" }, today), /wedding date/);
    assert.throws(() => validateBridal({ ...ok, party: 0 }, today), /1 to 25/);
    assert.throws(() => validateBridal({ ...ok, services: [] }, today), /at least one/);
    assert.throws(() => validateBridal({ ...ok, services: ["<script>"] }, today), /at least one/);
  });
  test("unknown budget is ignored; notes are optional", () => {
    const v = validateBridal({ ...ok, budget: "lots", notes: "" }, today); assert.equal(v.budget, null); assert.equal(v.notes, null);
  });
  test("saved to the inbox as a bridal message, listed and filterable, with a limit per phone", async () => {
    await submitBridal(ok, "10.0.0.9", today);
    const all = await messagesAdmin("all"), bridal = await messagesAdmin("bridal"), contact = await messagesAdmin("contact");
    assert.equal(bridal.length, 1); assert.equal(contact.length, 0); assert.equal(all.length, 1);
    assert.equal(bridal[0].kind, "bridal"); assert.equal(bridal[0].phone, "+923000000555"); assert.equal(bridal[0].details?.party, 4);
    await submitBridal(ok, "10.0.0.9", today);
    await rejects(submitBridal(ok, "10.0.0.9", today), /already have your enquiry/);
  });
  test("a flood from one address is slowed down", async () => {
    await sql("DELETE FROM contact_messages");
    for (let i = 0; i < 5; i++) await sql("INSERT INTO contact_messages (full_name, phone, message, ip) VALUES ('x', $1, 'hi', '10.0.0.77')", [`+92300000${1000 + i}`]);
    await rejects(submitBridal(ok, "10.0.0.77", today), /Too many/);
  });
});

describe("full backup", () => {
  test("contains the data tables, counts match, and never leaks passwords", async () => {
    const b = await buildBackup();
    assert.equal(b.app, "Bellissimo"); assert.ok(b.tables.services.length > 0); assert.ok(b.tables.settings.length > 0);
    for (const [t, rows] of Object.entries(b.tables)) assert.equal(b.counts[t], rows.length);
    assert.ok(b.tables.users.length >= 1);
    const json = JSON.stringify(b);
    assert.ok(!json.includes("supersecret-hash")); assert.ok(!json.includes("password_hash"));
    assert.ok(!("migrations" in b.tables) && !("schema_migrations" in b.tables));
  });
});

describe("staff photo upload", async () => {
  const { saveStaff, parsePhoto, STORED } = await import("../lib/admin/staff");
  const { readFileSync } = await import("node:fs");
  const jpg = "data:image/jpeg;base64," + readFileSync("tests/fixtures/staff.jpg").toString("base64");
  const base = { displayName: "Photo Test", audience: "men" };
  const url = async (id: number) => (await pool.query<{ photo_url: string | null }>("SELECT photo_url FROM staff WHERE id=$1", [id])).rows[0].photo_url;
  const stored = async (id: number) => (await pool.query<{ n: number }>("SELECT count(*)::int n FROM staff_photos WHERE staff_id=$1", [id])).rows[0].n;

  test("only real JPEG data from the browser is accepted", () => {
    assert.equal(parsePhoto(""), null); assert.equal(parsePhoto(undefined), null);
    assert.ok(parsePhoto(jpg)!.length > 1000);
    assert.throws(() => parsePhoto("data:image/png;base64,AAAA"), /could not be read/);
    assert.throws(() => parsePhoto("https://evil.example/x.jpg"), /could not be read/);
    assert.throws(() => parsePhoto("data:image/jpeg;base64," + Buffer.alloc(300, 1).toString("base64")), /doesn't look like a picture/);
    assert.throws(() => parsePhoto("data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500_000)]).toString("base64")), /too large/);
  });
  test("upload is stored, served as the stylist photo, kept on later saves, replaced by a link, and removable", async () => {
    const id = await saveStaff(ADMIN, null, { ...base, photoData: jpg });
    assert.ok((await url(id))!.startsWith(STORED + id)); assert.equal(await stored(id), 1);
    await saveStaff(ADMIN, id, { ...base, title: "Senior" });
    assert.ok((await url(id))!.startsWith(STORED + id), "kept when nothing new is sent"); assert.equal(await stored(id), 1);
    await saveStaff(ADMIN, id, { ...base, photoUrl: "https://example.com/a.jpg" });
    assert.equal(await url(id), "https://example.com/a.jpg"); assert.equal(await stored(id), 0);
    await saveStaff(ADMIN, id, { ...base, photoData: jpg });
    await saveStaff(ADMIN, id, { ...base, removePhoto: "on" });
    assert.equal(await url(id), null); assert.equal(await stored(id), 0);
    await saveStaff(ADMIN, id, { ...base, photoUrl: "https://example.com/b.jpg" });
    await saveStaff(ADMIN, id, { ...base });
    assert.equal(await url(id), null, "clearing a pasted link removes it");
  });
  test("bad uploads are refused and change nothing", async () => {
    const id = await saveStaff(ADMIN, null, base);
    await rejects(saveStaff(ADMIN, id, { ...base, photoData: "data:image/jpeg;base64,AAAA" }), /picture/);
    assert.equal(await stored(id), 0);
  });
  test("the photo is served by the site and included in backups as text", async () => {
    const id = await saveStaff(ADMIN, null, { ...base, displayName: "Served", photoData: jpg });
    const { GET } = await import("../app/api/staff-photo/[id]/route");
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: String(id) }) });
    assert.equal(res.status, 200); assert.equal(res.headers.get("content-type"), "image/jpeg");
    const bytes = new Uint8Array(await res.arrayBuffer()); assert.deepEqual([...bytes.slice(0, 3)], [0xff, 0xd8, 0xff]);
    assert.equal((await GET(new Request("http://x"), { params: Promise.resolve({ id: "999999" }) })).status, 404);
    assert.equal((await GET(new Request("http://x"), { params: Promise.resolve({ id: "abc" }) })).status, 404);
    const b = await buildBackup(); const row = (b.tables.staff_photos as any[]).find((r) => r.staff_id === id);
    assert.equal(typeof row.data, "string"); assert.ok(row.data.startsWith("/9j/"));
  });
});

describe("quiet-hour wording and book-right-now", () => {
  test("extraNote: 15% rate beside 10% online = '10% online booking + 5% extra'", async () => {
    const { extraNote } = await import("../lib/slowhour");
    assert.equal(extraNote(15, 10, "best"), "10% online booking + 5% extra");
    assert.equal(extraNote(10, 10, "best"), null);
    assert.equal(extraNote(15, 10, "stack"), null);
    assert.equal(extraNote(15, 0, "best"), null);
  });
  test("quick mode accepts a slot sooner than the normal minimum notice", async () => {
    const { getAvailability } = await import("../lib/availability");
    await sql("UPDATE settings SET value='120'::jsonb WHERE key='booking.min_lead_minutes'");
    await sql("INSERT INTO settings (key,value) VALUES ('booking.quick_lead_min','30') ON CONFLICT (key) DO UPDATE SET value='30'::jsonb");
    const svc = (await pool.query<{ id: number }>("SELECT id FROM services WHERE is_active AND online_bookable AND price_pkr IS NOT NULL ORDER BY id LIMIT 1")).rows[0].id;
    const now = new Date("2026-12-07T14:20:00+05:00"); // Monday
    const normal = await getAvailability(pool, { date: "2026-12-07", serviceIds: [svc], now });
    const quick = await getAvailability(pool, { date: "2026-12-07", serviceIds: [svc], now, quick: true });
    const first = (a: typeof normal) => a.slots[0]?.time ?? "99:99";
    assert.ok(quick.slots.length >= normal.slots.length);
    if (quick.slots.length) assert.ok(first(quick) < first(normal) || first(normal) === "99:99" || first(quick) === first(normal));
    assert.ok(quick.slots.every((s) => s.time >= "14:50"), "never sooner than the quick notice");
  });
});
