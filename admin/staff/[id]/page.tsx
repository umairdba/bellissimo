import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { saveScheduleAction, saveStaffAction, addTimeOffAction } from "@/lib/actions/manage";
import { PhotoPicker } from "@/components/admin/PhotoPicker";
import { Check, Crumb, Flash, L, box, field } from "@/components/admin/ui";
import { TimeOffList } from "@/components/admin/TimeOff";

export const metadata = { title: "Stylist" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default async function StaffEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const { id: raw } = await params; const sp = await searchParams;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) notFound();
  const st = (await pool.query<any>("SELECT * FROM staff WHERE id = $1", [id])).rows[0];
  if (!st) notFound();
  const [svc, mine, sched, brk] = await Promise.all([
    pool.query<any>(`SELECT s.id, s.name, c.name AS cat, c.audience FROM services s JOIN service_categories c ON c.id = s.category_id WHERE s.is_active ORDER BY c.audience, c.sort_order, s.sort_order, s.id`),
    pool.query<{ service_id: number }>("SELECT service_id FROM staff_services WHERE staff_id = $1", [id]),
    pool.query<any>("SELECT weekday, start_time::text AS s, end_time::text AS e FROM staff_schedules WHERE staff_id = $1", [id]),
    pool.query<any>("SELECT weekday, start_time::text AS s, end_time::text AS e FROM staff_breaks WHERE staff_id = $1", [id]),
  ]);
  const have = new Set(mine.rows.map((r) => r.service_id));
  const groups: Record<string, any[]> = {};
  for (const s of svc.rows) (groups[`${s.audience === "women" ? "Women" : s.audience === "men" ? "Men" : "Unisex"} · ${s.cat}`] ??= []).push(s);
  const back = `/admin/staff/${id}`;
  return (
    <div>
      <Crumb href="/admin/staff">Staff</Crumb>
      <h1 className="mt-3 text-3xl">{st.display_name}</h1>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>

      <form action={saveStaffAction} className={`${box} grid gap-x-8 gap-y-5 md:grid-cols-2`}>
        <input type="hidden" name="id" value={id} />
        <div><L htmlFor="st-n">Name</L><input id="st-n" name="displayName" defaultValue={st.display_name} required maxLength={80} className={field} /></div>
        <div><L htmlFor="st-t">Title</L><input id="st-t" name="title" defaultValue={st.title ?? ""} maxLength={80} className={field} /></div>
        <div><L htmlFor="st-a">Serves</L><select id="st-a" name="audience" defaultValue={st.audience} className={field}><option value="men">Men</option><option value="women">Women</option><option value="unisex">Men &amp; women</option></select></div>
        <div><Check name="active" label="Accepting bookings" defaultChecked={st.is_active} /><Check name="isDemo" label="Sample / demo stylist" defaultChecked={st.is_demo} hint="Shows a “demo” tag in the admin. Untick for real staff." /></div>
        <div className="md:col-span-2"><L htmlFor="st-b">Short bio (shown on the stylist page)</L><textarea id="st-b" name="bio" rows={3} defaultValue={st.bio ?? ""} maxLength={500} className={field} /></div>
        <div><L htmlFor="st-y">Years of experience</L><input id="st-y" name="years" inputMode="numeric" defaultValue={st.years_experience ?? ""} maxLength={2} className={field} /></div>
        <div><L htmlFor="st-sp">Specialties</L><input id="st-sp" name="specialties" defaultValue={st.specialties ?? ""} maxLength={200} placeholder="Fades, beard design, colour" className={field} /></div>
        <div className="md:col-span-2"><p className="eyebrow mb-2">Photo</p><PhotoPicker name="photoData" currentUrl={st.photo_url} /><p className="mt-2 text-xs text-stone">Choose a picture from your phone or computer. It is made smaller automatically. A square or head-and-shoulders photo looks best.</p></div>
        <div className="md:col-span-2"><L htmlFor="st-ph">Or use a photo that is already online (optional)</L><input id="st-ph" name="photoUrl" defaultValue={st.photo_url && st.photo_url.startsWith("https://") ? st.photo_url : ""} maxLength={300} placeholder="https://" className={field} /><p className="mt-1 text-xs text-stone">The web address of a picture that is already on the internet, for example from Bellissimo&rsquo;s website. Most people just use “Choose a picture” above.</p></div>
        <fieldset className="md:col-span-2"><legend className="eyebrow mb-2">Services they perform</legend>
          {Object.entries(groups).map(([g, list]) => (
            <div key={g} className="mb-4"><p className="text-sm font-medium">{g}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6">{list.map((s) => <label key={s.id} className="flex items-center gap-3 py-1 text-sm"><input type="checkbox" name="serviceIds" value={s.id} defaultChecked={have.has(s.id)} className="size-5 accent-[#7a5c33]" />{s.name}</label>)}</div></div>
          ))}</fieldset>
        <div className="md:col-span-2"><button className="btn btn-solid">Save stylist</button></div>
      </form>

      <section id="schedule" aria-labelledby="sch" className="mt-12">
        <h2 id="sch" className="text-2xl">Weekly schedule</h2>
        <p className="mt-1 text-sm text-stone max-w-2xl">When this stylist works each week. Online bookings also respect the salon&rsquo;s overall opening hours in Settings.</p>
        <form action={saveScheduleAction} className="mt-5"><input type="hidden" name="id" value={id} />
          <ul className="divide-y divide-champagne border-y border-champagne">
            {ORDER.map((d) => {
              const s = sched.rows.find((r: any) => r.weekday === d), b = brk.rows.find((r: any) => r.weekday === d);
              return (
                <li key={d} className="py-3 grid gap-x-6 gap-y-2 md:grid-cols-[9rem_1fr_1fr] items-center">
                  <Check name={`work_${d}`} label={DAYS[d]} defaultChecked={!!s} />
                  <div className="flex flex-wrap items-center gap-2 text-sm"><label className="sr-only" htmlFor={`f${d}`}>{DAYS[d]} start</label><input id={`f${d}`} type="time" name={`from_${d}`} defaultValue={s?.s.slice(0, 5) ?? "10:00"} className={`${field} w-28`} /> to <label className="sr-only" htmlFor={`t${d}`}>{DAYS[d]} end</label><input id={`t${d}`} type="time" name={`to_${d}`} defaultValue={s?.e.slice(0, 5) ?? "22:00"} className={`${field} w-28`} /></div>
                  <div className="flex flex-wrap items-center gap-2 text-sm"><Check name={`break_${d}`} label="Break" defaultChecked={!!b} /><label className="sr-only" htmlFor={`bf${d}`}>{DAYS[d]} break start</label><input id={`bf${d}`} type="time" name={`bfrom_${d}`} defaultValue={b?.s.slice(0, 5) ?? "14:00"} className={`${field} w-28`} /> to <label className="sr-only" htmlFor={`bt${d}`}>{DAYS[d]} break end</label><input id={`bt${d}`} type="time" name={`bto_${d}`} defaultValue={b?.e.slice(0, 5) ?? "15:00"} className={`${field} w-28`} /></div>
                </li>
              );
            })}
          </ul>
          <button className="btn btn-solid mt-5">Save schedule</button></form>
      </section>

      <section aria-labelledby="off" className="mt-14">
        <h2 id="off" className="text-2xl">Days off &amp; leave</h2>
        <TimeOffList staffId={id} back={back} />
        <form action={addTimeOffAction} className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <input type="hidden" name="back" value={back} /><input type="hidden" name="staffId" value={id} />
          <div><L htmlFor="o-f">From</L><input id="o-f" type="date" name="from" required className={field} /></div>
          <div><L htmlFor="o-t">To (same day if blank)</L><input id="o-t" type="date" name="to" className={field} /></div>
          <div><L htmlFor="o-s">From time (optional)</L><input id="o-s" type="time" name="startTime" className={field} /></div>
          <div><L htmlFor="o-e">Until (optional)</L><input id="o-e" type="time" name="endTime" className={field} /></div>
          <div><L htmlFor="o-r">Reason</L><input id="o-r" name="reason" maxLength={120} className={field} /></div>
          <p className="sm:col-span-2 lg:col-span-5 text-xs text-stone">Leave the times empty for a full day off. If bookings already exist in that period you&rsquo;ll be warned so you can move them.</p>
          <button className="btn btn-line justify-self-start">Add time off</button></form>
      </section>
    </div>
  );
}
