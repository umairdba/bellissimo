import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getAvailability } from "@/lib/availability";
import { BookingError } from "@/lib/errors";
import { limited } from "@/lib/ratelimit";
import { expireHolds } from "@/lib/booking";
import { loadSlowRules } from "@/lib/offers";
import { slowHourBadge } from "@/lib/slowhour";
import { localDate, minutesOf, TZ, weekdayOf } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (limited(`slots:${ip}`, 120, 60_000)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const u = new URL(req.url);
  const serviceIds = (u.searchParams.get("services") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2_147_483_647).slice(0, 20);
  const staff = Number(u.searchParams.get("staff"));
  try {
    await expireHolds();
    const win = Number(u.searchParams.get("quick"));
    const quick = [30, 60, 120].includes(win) ? win : 0;
    const av = await getAvailability(pool, {
      quick: quick > 0, date: quick ? localDate(new Date()) : (u.searchParams.get("date") ?? ""), serviceIds, staffId: Number.isInteger(staff) && staff > 0 && staff < 2_147_483_647 ? staff : null,
    });
    const rules = await loadSlowRules(pool); const wd = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get("date") ?? "") ? weekdayOf(u.searchParams.get("date")!) : 0;
    const svc = av.services.map((s) => ({ id: s.id, price: s.price_pkr }));
    const nowMin = (() => { const n = new Date(); return minutesOf(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(n)); })();
    const inWin = quick ? av.slots.filter((s) => minutesOf(s.time) <= nowMin + quick) : av.slots;
    const later = quick ? av.slots.find((s) => minutesOf(s.time) > nowMin + quick)?.time ?? null : null;
    const slots = inWin.map((s) => ({ ...s, offerPct: rules.length ? slowHourBadge(rules, wd, minutesOf(s.time), svc) : 0 }));
    return NextResponse.json({ later, today: quick ? localDate(new Date()) : undefined, slots, durationMin: av.durationMin, staff: av.staff, total: av.services.reduce((n, s) => n + s.price_pkr, 0) });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
