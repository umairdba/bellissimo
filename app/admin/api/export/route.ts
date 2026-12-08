import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { toCsv } from "@/lib/csv";
import { listCustomers } from "@/lib/admin/customers";
import { listAppointments } from "@/lib/admin/appointments";
import { cutoffFor } from "@/lib/admin/retention";
import { atLocal, fmtDate, fmtTime } from "@/lib/time";
import { BookingError } from "@/lib/errors";

export const dynamic = "force-dynamic";

const file = (name: string, body: string) => new NextResponse(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (admin.role === "viewer") return NextResponse.json({ error: "Read-only logins cannot export data" }, { status: 403 });
  const u = new URL(req.url); const g = (k: string) => u.searchParams.get(k) ?? "";
  try {
    if (g("type") === "customers") {
      if (admin.role !== "admin") return NextResponse.json({ error: "Owner/admin only" }, { status: 403 });
      const rows = await listCustomers({ q: g("q"), minVisits: g("minVisits") as any, maxVisits: g("maxVisits") as any, lapsedDays: g("lapsedDays") as any, sort: (g("sort") as any) || "recent" }, 5000);
      return file("customers.csv", toCsv(["Name", "Phone", "Email", "Completed visits", "Total spent (Rs.)", "First visit", "Last visit", "Upcoming"],
        rows.map((c) => [c.full_name, c.phone, c.email, c.visits, c.spent, c.first_visit ? fmtDate(new Date(c.first_visit)) : "", c.last_visit ? fmtDate(new Date(c.last_visit)) : "", c.upcoming])));
    }
    if (g("type") === "appointments") {
      const rows = await listAppointments({ from: g("from"), to: g("to"), limit: 500 });
      return file("bookings.csv", toCsv(["Reference", "Status", "Date", "Time", "Customer", "Phone", "Stylist", "Services", "Total (Rs.)", "Advance (Rs.)", "Booked via"],
        rows.map((a) => [a.reference, a.status, fmtDate(new Date(a.starts_at)), fmtTime(new Date(a.starts_at)), a.full_name, a.phone, a.staff, a.services, a.total_pkr, a.advance_pkr, a.source])));
    }
    if (g("type") === "archive") { // everything the "delete old data" step would remove, so it can be kept elsewhere
      if (admin.role !== "admin") return NextResponse.json({ error: "Owner/admin only" }, { status: 403 });
      const d = cutoffFor(g("preset"), g("custom"));
      const rows = (await pool.query<any>(
        `SELECT a.reference, a.status, a.starts_at, c.full_name, c.phone, c.email, st.display_name AS staff, a.subtotal_pkr, a.discount_pkr, a.total_pkr, a.advance_pkr,
                (SELECT string_agg(name_snapshot, ', ' ORDER BY sort_order) FROM appointment_services WHERE appointment_id = a.id) AS services
           FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN staff st ON st.id = a.staff_id
          WHERE a.status IN ('completed','cancelled','rejected','expired','no_show') AND a.starts_at < $1 ORDER BY a.starts_at`, [atLocal(d, "00:00").toISOString()])).rows;
      return file(`bookings-before-${d}.csv`, toCsv(["Reference", "Status", "Date", "Time", "Customer", "Phone", "Email", "Stylist", "Services", "Subtotal", "Discount", "Total", "Advance"],
        rows.map((a: any) => [a.reference, a.status, fmtDate(new Date(a.starts_at)), fmtTime(new Date(a.starts_at)), a.full_name, a.phone, a.email, a.staff, a.services, a.subtotal_pkr, a.discount_pkr, a.total_pkr, a.advance_pkr])));
    }
    return NextResponse.json({ error: "Unknown export" }, { status: 400 });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e); return NextResponse.json({ error: "Export failed" }, { status: 500 });
  }
}
