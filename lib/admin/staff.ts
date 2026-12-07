import { pool } from "../db";
import { BookingError } from "../errors";
import { atLocal, minutesOf } from "../time";
import { audit, bool, friendly, hhmm, isDate, text } from "./common";

export const STORED = "/api/staff-photo/";

/** A photo from the browser: a JPEG data URL, already shrunk. Anything else is refused. */
export function parsePhoto(v: unknown): Buffer | null {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(s);
  if (!m) throw new BookingError("That photo could not be read. Please choose a JPG or PNG picture.");
  const b = Buffer.from(m[1], "base64");
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw new BookingError("That file doesn't look like a picture. Please choose a JPG or PNG.");
  if (b.length > 400_000) throw new BookingError("That photo is too large. Please choose a smaller one.");
  return b;
}

export async function saveStaff(adminId: string, id: number | null, f: { displayName: unknown; title?: unknown; bio?: unknown; audience: unknown; active?: unknown; isDemo?: unknown; serviceIds?: unknown[]; years?: unknown; specialties?: unknown; photoData?: unknown; removePhoto?: unknown; photoUrl?: unknown }): Promise<number> {
  const name = text(f.displayName, 80);
  if (name.length < 2) throw new BookingError("Please enter the stylist's name.");
  const audience = String(f.audience);
  if (!["men", "women", "unisex"].includes(audience)) throw new BookingError("Please choose who this stylist serves.");
  const active = f.active === undefined ? true : bool(f.active);
  const yearsRaw = String(f.years ?? "").trim();
  if (yearsRaw && !/^\d{1,2}$/.test(yearsRaw)) throw new BookingError("Years of experience must be a number from 0 to 60.");
  const years = yearsRaw ? Number(yearsRaw) : null;
  if (years !== null && years > 60) throw new BookingError("Years of experience must be a number from 0 to 60.");
  const specialties = text(f.specialties, 200) || null;
  const photo = text(f.photoUrl, 300) || null;
  if (photo && !/^https:\/\/\S+$/.test(photo)) throw new BookingError("The photo link must be a full https:// address.");
  const photoBytes = parsePhoto(f.photoData);
  const removePhoto = bool(f.removePhoto);
  const serviceIds = [...new Set((f.serviceIds ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  try {
    return await pool.tx(async (q) => {
      let sid = id; let cur: string | null = null;
      if (id === null) {
        sid = (await q.query<{ id: number }>(
          `INSERT INTO staff (branch_id, display_name, title, bio, audience, is_active, is_demo, years_experience, specialties, photo_url)
           VALUES ((SELECT min(id) FROM branches WHERE is_active), $1, $2, $3, $4::audience, $5, $6, $7, $8, $9) RETURNING id`,
          [name, text(f.title, 80) || null, text(f.bio, 500) || null, audience, active, bool(f.isDemo), years, specialties, photo])).rows[0].id;
        // a new stylist works the salon's standard week until edited (Mon–Sun, salon hours)
        const hrs = (await q.query<{ value: any }>("SELECT value FROM settings WHERE key = 'salon.hours'")).rows[0]?.value?.days ?? {};
        for (const [d, [a, b]] of Object.entries(hrs) as [string, [string, string]][])
          await q.query("INSERT INTO staff_schedules (staff_id, weekday, start_time, end_time) VALUES ($1,$2,$3,$4)", [sid, Number(d), a, b]);
      } else {
        const ex = (await q.query<{ photo_url: string | null }>("SELECT photo_url FROM staff WHERE id = $1", [id])).rows[0];
        if (!ex) throw new BookingError("Stylist not found.");
        cur = ex.photo_url;
        await q.query("UPDATE staff SET display_name=$1, title=$2, bio=$3, audience=$4::audience, is_active=$5, is_demo=$6, years_experience=$8, specialties=$9, photo_url=$10 WHERE id=$7",
          [name, text(f.title, 80) || null, text(f.bio, 500) || null, audience, active, bool(f.isDemo), id, years, specialties, photo]);
      }
      const ours = !!cur && cur.startsWith(STORED);
      let url: string | null = photo;
      if (photoBytes) {
        await q.query("INSERT INTO staff_photos (staff_id, mime, data) VALUES ($1, 'image/jpeg', $2) ON CONFLICT (staff_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()", [sid, photoBytes]);
        url = `${STORED}${sid}?v=${Date.now()}`;
      } else if (id !== null && ours && !removePhoto && !photo) {
        url = cur; // keep the uploaded photo
      } else {
        await q.query("DELETE FROM staff_photos WHERE staff_id = $1", [sid]);
      }
      await q.query("UPDATE staff SET photo_url = $1 WHERE id = $2", [url, sid]);
      if (f.serviceIds !== undefined) {
        await q.query("DELETE FROM staff_services WHERE staff_id = $1", [sid]);
        for (const s of serviceIds) await q.query("INSERT INTO staff_services (staff_id, service_id) SELECT $1, id FROM services WHERE id = $2 ON CONFLICT DO NOTHING", [sid, s]);
      }
      await audit(q, adminId, id === null ? "staff.create" : "staff.update", "staff", sid!, { name, audience, active, services: f.serviceIds === undefined ? undefined : serviceIds.length });
      return sid!;
    });
  } catch (e) { friendly(e); }
}

/** Weekly pattern: for each weekday one working range and an optional break. Fields: work_d, from_d, to_d, break_d, bfrom_d, bto_d. */
export async function saveSchedule(adminId: string, staffId: number, f: Record<string, unknown>) {
  const rows: { d: number; a: string; b: string; ba?: string; bb?: string }[] = [];
  for (let d = 0; d < 7; d++) {
    if (!bool(f[`work_${d}`])) continue;
    const a = hhmm(f[`from_${d}`], "Start time"), b = hhmm(f[`to_${d}`], "End time");
    if (minutesOf(b) <= minutesOf(a)) throw new BookingError("End time must be after start time.");
    const r: (typeof rows)[number] = { d, a, b };
    if (bool(f[`break_${d}`])) {
      r.ba = hhmm(f[`bfrom_${d}`], "Break start"); r.bb = hhmm(f[`bto_${d}`], "Break end");
      if (minutesOf(r.bb) <= minutesOf(r.ba) || minutesOf(r.ba) < minutesOf(a) || minutesOf(r.bb) > minutesOf(b)) throw new BookingError("The break must sit inside working hours, with its end after its start.");
    }
    rows.push(r);
  }
  await pool.tx(async (q) => {
    if (!(await q.query("SELECT 1 FROM staff WHERE id = $1", [staffId])).rows[0]) throw new BookingError("Stylist not found.");
    await q.query("DELETE FROM staff_schedules WHERE staff_id = $1", [staffId]);
    await q.query("DELETE FROM staff_breaks WHERE staff_id = $1", [staffId]);
    for (const r of rows) {
      await q.query("INSERT INTO staff_schedules (staff_id, weekday, start_time, end_time) VALUES ($1,$2,$3,$4)", [staffId, r.d, r.a, r.b]);
      if (r.ba) await q.query("INSERT INTO staff_breaks (staff_id, weekday, start_time, end_time) VALUES ($1,$2,$3,$4)", [staffId, r.d, r.ba, r.bb]);
    }
    await audit(q, adminId, "staff.schedule", "staff", staffId, { days: rows.map((r) => r.d) });
  });
}

/** Days off / closures. staffId null = whole salon (holiday). Dates are inclusive local dates; times optional (default whole day). */
export async function addTimeOff(adminId: string, f: { staffId: number | null; from: string; to: string; startTime?: string; endTime?: string; reason?: string }): Promise<{ id: number; conflicts: number }> {
  if (!isDate(f.from) || !isDate(f.to)) throw new BookingError("Please choose valid dates.");
  if (f.to < f.from) throw new BookingError("The end date can't be before the start date.");
  const st = f.startTime ? hhmm(f.startTime, "Start time") : "00:00", en = f.endTime ? hhmm(f.endTime, "End time") : "";
  const start = atLocal(f.from, st);
  const end = en ? atLocal(f.to, en) : new Date(atLocal(f.to, "00:00").getTime() + 86_400_000);
  if (end <= start) throw new BookingError("The end must be after the start.");
  try {
    return await pool.tx(async (q) => {
      if (f.staffId !== null && !(await q.query("SELECT 1 FROM staff WHERE id = $1", [f.staffId])).rows[0]) throw new BookingError("Stylist not found.");
      const id = (await q.query<{ id: number }>(
        "INSERT INTO time_blocks (branch_id, staff_id, period, reason) VALUES ((SELECT min(id) FROM branches WHERE is_active), $1, tstzrange($2::timestamptz, $3::timestamptz), $4) RETURNING id",
        [f.staffId, start.toISOString(), end.toISOString(), text(f.reason, 120) || null])).rows[0].id;
      const conflicts = (await q.query<{ n: number }>(
        `SELECT count(*)::int n FROM appointments WHERE status IN ('held','payment_submitted','confirmed') AND ($1::int IS NULL OR staff_id = $1)
          AND tstzrange(starts_at, ends_at) && tstzrange($2::timestamptz, $3::timestamptz)`, [f.staffId, start.toISOString(), end.toISOString()])).rows[0].n;
      await audit(q, adminId, "timeoff.add", "time_block", id, { staffId: f.staffId, from: f.from, to: f.to, reason: f.reason, conflicts });
      return { id, conflicts };
    });
  } catch (e) { friendly(e); }
}

export async function removeTimeOff(adminId: string, id: number) {
  await pool.tx(async (q) => { await q.query("DELETE FROM time_blocks WHERE id = $1", [id]); await audit(q, adminId, "timeoff.remove", "time_block", id); });
}
