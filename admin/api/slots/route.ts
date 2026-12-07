import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getAvailability } from "@/lib/availability";
import { BookingError } from "@/lib/errors";
import { expireHolds } from "@/lib/booking";

export const dynamic = "force-dynamic";

/** Free times for staff tools: no minimum notice. With ?exclude=<appointment id> the booking's own slot counts as free (rescheduling). */
export async function GET(req: Request) {
  if (!(await getAdmin())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const u = new URL(req.url);
  const staff = Number(u.searchParams.get("staff"));
  try {
    await expireHolds();
    const exclude = u.searchParams.get("exclude");
    let serviceIds = (u.searchParams.get("services") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2_147_483_647).slice(0, 20);
    let fixed: number | undefined;
    if (exclude) {
      if (!/^[0-9a-f-]{36}$/.test(exclude)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
      const a = (await pool.query<{ d: number }>("SELECT (extract(epoch FROM ends_at - starts_at) / 60)::int AS d FROM appointments WHERE id = $1", [exclude])).rows[0];
      if (!a) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
      fixed = a.d;
      serviceIds = (await pool.query<{ service_id: number }>("SELECT service_id FROM appointment_services WHERE appointment_id = $1", [exclude])).rows.map((r) => r.service_id);
    }
    const av = await getAvailability(pool, { date: u.searchParams.get("date") ?? "", serviceIds, staffId: Number.isInteger(staff) && staff > 0 ? staff : null, ignoreLead: true, excludeAppointmentId: exclude ?? undefined, fixedDurationMin: fixed });
    return NextResponse.json({ slots: av.slots, durationMin: av.durationMin, staff: av.staff, total: av.services.reduce((n, s) => n + s.price_pkr, 0) });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
