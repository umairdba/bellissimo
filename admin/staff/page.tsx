import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { PhotoPicker } from "@/components/admin/PhotoPicker";
import { saveStaffAction, addTimeOffAction, removeTimeOffAction } from "@/lib/actions/manage";
import { fmtDate } from "@/lib/time";
import { SampleBadge } from "@/components/Badge";
import { Check, Flash, L, box, field } from "@/components/admin/ui";
import { TimeOffList } from "@/components/admin/TimeOff";

export const metadata = { title: "Staff" };

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams;
  const staff = (await pool.query<any>(`SELECT st.id, st.display_name, st.title, st.audience, st.is_active, st.is_demo, (SELECT count(*) FROM staff_services WHERE staff_id = st.id)::int AS services FROM staff st ORDER BY st.is_active DESC, st.id`)).rows;
  return (
    <div>
      <h1 className="text-3xl">Staff</h1>
      <p className="mt-2 text-sm text-stone max-w-2xl">Add your stylists, choose the services each one performs and set their weekly hours. Customers only see times when a stylist is working and free.</p>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>
      <ul className="border-y border-champagne divide-y divide-champagne">
        {staff.map((s: any) => (
          <li key={s.id}><Link href={`/admin/staff/${s.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4 px-1 hover:bg-cream/60">
            <span className="text-lg font-[family-name:var(--font-display)]">{s.display_name} {s.is_demo && <SampleBadge>Demo</SampleBadge>}{!s.is_active && <span className="ml-2 text-sm text-stone">(inactive)</span>}</span>
            <span className="text-sm text-stone">{s.title ?? "Stylist"} · {s.audience === "unisex" ? "men & women" : s.audience} · {s.services} services</span>
          </Link></li>
        ))}
      </ul>

      <details className={`${box} mt-8`}><summary className="cursor-pointer text-lg">Add a stylist</summary>
        <form action={saveStaffAction} className="mt-4 grid gap-5 sm:grid-cols-2 max-w-2xl">
          <div><L htmlFor="ns-n">Name</L><input id="ns-n" name="displayName" required maxLength={80} className={field} /></div>
          <div><L htmlFor="ns-t">Title (optional)</L><input id="ns-t" name="title" maxLength={80} className={field} placeholder="e.g. Senior Stylist" /></div>
          <div><L htmlFor="ns-a">Serves</L><select id="ns-a" name="audience" className={field} defaultValue="men"><option value="men">Men</option><option value="women">Women</option><option value="unisex">Men &amp; women</option></select></div>
          <div className="self-end"><Check name="active" label="Accepting bookings" defaultChecked /></div>
          <div className="sm:col-span-2"><p className="eyebrow mb-2">Photo (optional)</p><PhotoPicker name="photoData" currentUrl={null} /></div>
          <p className="sm:col-span-2 text-xs text-stone">After adding, you&rsquo;ll choose their services and weekly schedule. They start with the salon&rsquo;s standard opening hours.</p>
          <button className="btn btn-solid sm:col-span-2 justify-self-start">Add stylist</button></form></details>

      <section aria-labelledby="holidays" className="mt-14">
        <h2 id="holidays" className="text-2xl">Salon closures &amp; holidays</h2>
        <p className="mt-1 text-sm text-stone max-w-2xl">Closes the whole salon for these dates. Nobody can book them online.</p>
        <TimeOffList staffId={null} back="/admin/staff" />
        <form action={addTimeOffAction} className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4 items-end">
          <input type="hidden" name="back" value="/admin/staff" />
          <div><L htmlFor="h-f">From</L><input id="h-f" type="date" name="from" required className={field} /></div>
          <div><L htmlFor="h-t">To (same day if blank)</L><input id="h-t" type="date" name="to" className={field} /></div>
          <div><L htmlFor="h-r">Reason</L><input id="h-r" name="reason" maxLength={120} className={field} placeholder="e.g. Eid holidays" /></div>
          <button className="btn btn-line">Close the salon</button></form>
      </section>
    </div>
  );
}
