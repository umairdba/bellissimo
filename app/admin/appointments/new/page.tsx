import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { addDays, localDate } from "@/lib/time";
import { Crumb, Flash } from "@/components/admin/ui";
import { ManualBookingForm } from "@/components/admin/ManualBookingForm";

export const metadata = { title: "New booking" };

export default async function NewBooking({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const rows = (await pool.query<any>(
    `SELECT c.id AS cid, c.name AS cname, c.audience, s.id, s.name, s.price_pkr, s.duration_min
       FROM service_categories c JOIN services s ON s.category_id = c.id
      WHERE c.is_active AND s.is_active AND s.online_bookable AND s.price_pkr IS NOT NULL ORDER BY c.audience, c.sort_order, s.sort_order, s.id`)).rows;
  const cats: any[] = [];
  for (const r of rows) {
    let c = cats.find((x) => x.id === r.cid);
    if (!c) cats.push((c = { id: r.cid, name: r.cname, audience: r.audience, services: [] }));
    c.services.push({ id: r.id, name: r.name, price: r.price_pkr, duration: r.duration_min });
  }
  const today = localDate(new Date());
  return (
    <div>
      <Crumb href="/admin/appointments">Bookings</Crumb>
      <h1 className="mt-3 text-3xl">New booking</h1>
      <p className="mt-2 text-sm text-stone max-w-2xl">For customers who walk in or phone. Only services that are priced and bookable appear here.</p>
      <div className="mt-6"><Flash error={sp.error} /></div>
      <ManualBookingForm cats={cats} today={today} maxDate={addDays(today, 90)} />
    </div>
  );
}
