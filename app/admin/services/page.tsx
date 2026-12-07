import { requireAdmin } from "@/lib/auth";
import { listServicesAdmin } from "@/lib/admin/catalog";
import { saveCategoryAction, saveServiceAction } from "@/lib/actions/manage";
import { pkr, duration } from "@/lib/format";
import { Check, Flash, L, box, field } from "@/components/admin/ui";
import { SampleBadge } from "@/components/Badge";

export const metadata = { title: "Services" };

function ServiceForm({ s, cats, staff, assigned }: { s?: any; cats: any[]; staff: any[]; assigned: number[] }) {
  const k = s?.id ?? "new";
  return (
    <form action={saveServiceAction} className="grid gap-x-8 gap-y-5 md:grid-cols-2 pt-4">
      {s && <input type="hidden" name="id" value={s.id} />}<input type="hidden" name="staffMarker" value="1" />
      <div><L htmlFor={`n-${k}`}>Service name</L><input id={`n-${k}`} name="name" defaultValue={s?.name} required maxLength={120} className={field} /></div>
      <div><L htmlFor={`c-${k}`}>Category</L>
        <select id={`c-${k}`} name="categoryId" defaultValue={s?.category_id} required className={field}>{cats.map((c) => <option key={c.id} value={c.id}>{c.audience === "women" ? "Women" : c.audience === "men" ? "Men" : "Unisex"} · {c.name}</option>)}</select></div>
      <div><L htmlFor={`p-${k}`}>Price (Rs.)</L><input id={`p-${k}`} name="price" type="number" min={0} max={1000000} defaultValue={s?.price_pkr ?? ""} className={field} placeholder="Leave empty if not confirmed" /></div>
      <div><L htmlFor={`d-${k}`}>Duration (minutes)</L><input id={`d-${k}`} name="duration" type="number" min={5} max={600} defaultValue={s?.duration_min ?? 30} required className={field} /></div>
      <div className="md:col-span-2"><L htmlFor={`x-${k}`}>Description (optional)</L><input id={`x-${k}`} name="description" defaultValue={s?.description ?? ""} maxLength={500} className={field} /></div>
      <div><L htmlFor={`o-${k}`}>Display order</L><input id={`o-${k}`} name="sortOrder" type="number" min={0} defaultValue={s?.sort_order ?? 0} className={field} /></div>
      <div className="md:col-span-1">
        <Check name="active" label="Shown on the website" defaultChecked={s?.is_active ?? true} />
        <Check name="bookable" label="Can be booked online" defaultChecked={s?.online_bookable ?? false} hint="Needs a price. Women's services stay off until the real menu is confirmed." />
        <Check name="priceVerified" label="Price confirmed" defaultChecked={s?.price_verified ?? false} hint="Untick to show “price to be confirmed”." />
        <Check name="durationConfirmed" label="Duration confirmed" defaultChecked={s ? !s.duration_is_placeholder : false} hint="Untick to show it as approximate." />
        <Check name="placeholder" label="Sample / placeholder listing" defaultChecked={s?.is_placeholder ?? false} hint="Shows a “sample” tag on the website." />
      </div>
      <fieldset className="md:col-span-2"><legend className="eyebrow mb-1">Stylists who perform it</legend>
        <div className="flex flex-wrap gap-x-8">{staff.map((st) => <label key={st.id} className="flex items-center gap-3 py-1.5 text-sm"><input type="checkbox" name="staffIds" value={st.id} defaultChecked={assigned.includes(st.id)} className="size-5 accent-[#7a5c33]" />{st.display_name}{!st.is_active && <span className="text-xs text-stone">(inactive)</span>}</label>)}</div>
        <p className="text-xs text-stone mt-1">A service can only be booked if at least one active stylist performs it.</p></fieldset>
      <div className="md:col-span-2"><button className="btn btn-solid">{s ? "Save service" : "Add service"}</button></div>
    </form>
  );
}

export default async function Services({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams;
  const { cats, services, assignments, staff } = await listServicesAdmin();
  const assignedTo = (id: number) => assignments.filter((a) => a.service_id === id).map((a) => a.staff_id);
  return (
    <div>
      <h1 className="text-3xl">Services &amp; prices</h1>
      <p className="mt-2 text-sm text-stone max-w-2xl">Changes appear on the website straight away. Prices on existing bookings never change; they are frozen when the customer books.</p>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>

      <details className={`${box} mt-2`}><summary className="cursor-pointer text-lg">Add a new service</summary><ServiceForm cats={cats} staff={staff} assigned={[]} /></details>

      {cats.map((c) => (
        <section key={c.id} aria-labelledby={`cat-${c.id}`} className="mt-12">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-ink pb-2">
            <h2 id={`cat-${c.id}`} className="text-2xl">{c.audience === "women" ? "Women" : c.audience === "men" ? "Men" : "Unisex"} · {c.name}{!c.is_active && <span className="text-sm text-stone"> (hidden)</span>}</h2>
            <details className="text-sm"><summary className="cursor-pointer text-stone underline underline-offset-4">Edit category</summary>
              <form action={saveCategoryAction} className="mt-3 grid gap-4 sm:grid-cols-2 w-full min-w-[16rem]"><input type="hidden" name="id" value={c.id} />
                <div><L htmlFor={`cn-${c.id}`}>Name</L><input id={`cn-${c.id}`} name="name" defaultValue={c.name} required className={field} /></div>
                <div><L htmlFor={`ca-${c.id}`}>For</L><select id={`ca-${c.id}`} name="audience" defaultValue={c.audience} className={field}><option value="men">Men</option><option value="women">Women</option><option value="unisex">Unisex</option></select></div>
                <div><L htmlFor={`co-${c.id}`}>Display order</L><input id={`co-${c.id}`} name="sortOrder" type="number" min={0} defaultValue={c.sort_order} className={field} /></div>
                <div><Check name="active" label="Shown on the website" defaultChecked={c.is_active} /></div>
                <button className="btn btn-line sm:col-span-2">Save category</button></form></details>
          </div>
          <ul className="divide-y divide-champagne">
            {services.filter((s: any) => s.category_id === c.id).map((s: any) => (
              <li key={s.id} id={`svc-${s.id}`}>
                <details className="py-3"><summary className="cursor-pointer flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <span>{s.name} {s.is_placeholder && <SampleBadge>Sample</SampleBadge>}</span>
                  <span className="text-sm text-stone">{s.price_pkr === null ? "No price" : pkr(s.price_pkr)}{s.price_pkr !== null && !s.price_verified ? " (unconfirmed)" : ""} · {duration(s.duration_min)}{s.duration_is_placeholder ? " (approx.)" : ""} · {s.online_bookable ? "bookable" : "not bookable"}{!s.is_active ? " · hidden" : ""}</span>
                </summary><ServiceForm s={s} cats={cats} staff={staff} assigned={assignedTo(s.id)} /></details>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <details className={`${box} mt-14`}><summary className="cursor-pointer text-lg">Add a category</summary>
        <form action={saveCategoryAction} className="mt-4 grid gap-4 sm:grid-cols-2 max-w-xl">
          <div><L htmlFor="nc-n">Name</L><input id="nc-n" name="name" required className={field} /></div>
          <div><L htmlFor="nc-a">For</L><select id="nc-a" name="audience" className={field}><option value="men">Men</option><option value="women">Women</option><option value="unisex">Unisex</option></select></div>
          <div><L htmlFor="nc-o">Display order</L><input id="nc-o" name="sortOrder" type="number" min={0} defaultValue={50} className={field} /></div>
          <button className="btn btn-solid self-end">Add category</button></form></details>
    </div>
  );
}
