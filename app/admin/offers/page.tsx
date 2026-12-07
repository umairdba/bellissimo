import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getOfferConfig } from "@/lib/offers";
import { listPackagesAdmin, listVouchers } from "@/lib/admin/offers";
import { getTemplate } from "@/lib/admin/reminders";
import { saveOfferSettingsAction, savePackageAction, saveVoucherAction } from "@/lib/actions/manage";
import { Check, Flash, L, box, field } from "@/components/admin/ui";
import { pkr } from "@/lib/format";
import { VoucherFields } from "@/components/admin/VoucherFields";

export const metadata = { title: "Offers & vouchers" };

export default async function Offers({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams;
  const [cfg, tpl, vouchers, packages, svc, google] = await Promise.all([
    getOfferConfig(pool), getTemplate(), listVouchers(), listPackagesAdmin(),
    pool.query<{ id: number; name: string; price_pkr: number | null; cat: string; audience: string }>(`SELECT s.id, s.name, s.price_pkr, c.name AS cat, c.audience FROM services s JOIN service_categories c ON c.id = s.category_id WHERE s.is_active AND s.price_pkr IS NOT NULL ORDER BY c.audience, c.sort_order, s.sort_order, s.id`),
    pool.query<{ value: string | null }>("SELECT value FROM settings WHERE key = 'google.review_url'"),
  ]);
  const cutoff = Number((await pool.query<{ value: number }>("SELECT value FROM settings WHERE key = 'selfservice.cutoff_hours'")).rows[0]?.value ?? 24);
  return (
    <div className="space-y-12">
      <div><h1 className="text-3xl">Offers &amp; vouchers</h1><p className="mt-2 text-sm text-stone max-w-2xl">Everything here applies to online bookings. Walk-in bookings made by staff use the normal prices.</p></div>
      <Flash error={sp.error} done={sp.done} />

      <section aria-labelledby="o-set" id="settings"><h2 id="o-set" className="text-2xl mb-4">Default discount &amp; loyalty</h2>
        <form action={saveOfferSettingsAction} className={`${box} grid gap-x-8 gap-y-5 md:grid-cols-2`}>
          <div><L htmlFor="o-pct">Default discount for everyone who books online (%)</L><input id="o-pct" name="defaultPercent" inputMode="numeric" defaultValue={cfg.defaultPercent} className={field} /><p className="mt-1 text-xs text-stone">0 switches it off.</p></div>
          <div><L htmlFor="o-lab">Label shown to customers</L><input id="o-lab" name="defaultLabel" defaultValue={cfg.defaultLabel} maxLength={60} className={field} /></div>
          <div className="md:col-span-2"><L htmlFor="o-stack">When several offers apply</L>
            <select id="o-stack" name="stacking" defaultValue={cfg.stacking} className={field}><option value="best">Give the single best offer only (recommended)</option><option value="stack">Combine them (package, then % offers, then voucher)</option></select>
            <p className="mt-1 text-xs text-stone">Either way, the advance is always paid so the time slot is secured.</p></div>
          <div><Check name="loyaltyOn" label="Loyalty stamp card" defaultChecked={cfg.loyaltyEnabled} hint="Counts completed visits automatically." /></div>
          <div><L htmlFor="o-ev">Reward on every Nth visit</L><input id="o-ev" name="every" inputMode="numeric" defaultValue={cfg.loyaltyEvery} className={field} /><p className="mt-1 text-xs text-stone">e.g. 10 = the 10th, 20th, 30th visit.</p></div>
          <div><L htmlFor="o-rw">Reward discount (%)</L><input id="o-rw" name="reward" inputMode="numeric" defaultValue={cfg.loyaltyPercent} className={field} /></div>
          <div><L htmlFor="o-co">Customers may request changes up to (hours before)</L><input id="o-co" name="cutoff" inputMode="numeric" defaultValue={cutoff} className={field} /></div>
          <div><L htmlFor="o-win">Reminders: show bookings starting within (minutes)</L><input id="o-win" name="window" inputMode="numeric" defaultValue={tpl.windowMin} className={field} /></div>
          <div className="md:col-span-2"><L htmlFor="o-tpl">WhatsApp reminder message</L><textarea id="o-tpl" name="template" rows={3} maxLength={500} defaultValue={tpl.template} className={field} /><p className="mt-1 text-xs text-stone">You can use {"{name} {time} {services} {reference} {salon}"}.</p></div>
          <div className="md:col-span-2"><L htmlFor="o-g">Google review link (optional)</L><input id="o-g" name="google" defaultValue={google.rows[0]?.value ?? ""} maxLength={300} placeholder="https://g.page/r/…/review" className={field} /><p className="mt-1 text-xs text-stone">Shown to customers after a completed visit. Get it from your Google Business Profile (“Ask for reviews”).</p></div>
          <div className="md:col-span-2"><button className="btn btn-solid">Save</button></div>
        </form>
      </section>

      <section aria-labelledby="o-v" id="vouchers"><h2 id="o-v" className="text-2xl mb-4">Vouchers &amp; gift vouchers</h2>
        <form action={saveVoucherAction} className={`${box} grid gap-x-8 gap-y-5 md:grid-cols-2`}><h3 className="md:col-span-2 text-lg">New voucher</h3><VoucherFields /><div className="md:col-span-2"><button className="btn btn-solid">Create voucher</button></div></form>
        <ul className="mt-6 border-y border-champagne divide-y divide-champagne text-sm">
          {vouchers.map((v) => (
            <li key={v.id}><Link href={`/admin/offers/vouchers/${v.id}`} className="grid gap-1 py-3 px-1 hover:bg-cream/60 md:grid-cols-[10rem_1fr_14rem] md:items-center">
              <b className="font-medium tracking-wider">{v.code}</b>
              <span>{v.kind === "percent" ? `${v.percent_off}% off` : v.kind === "amount" ? `${pkr(v.amount_off!)} off` : `Gift ${pkr(v.amount_off!)} · balance ${pkr(v.balance!)}`}{v.ends_on ? ` · until ${v.ends_on}` : ""}{!v.is_active ? " · inactive" : ""}</span>
              <span className="text-stone">{v.uses} use{v.uses === 1 ? "" : "s"}{v.max_uses ? ` of ${v.max_uses}` : ""}</span>
            </Link></li>
          ))}
          {vouchers.length === 0 && <li className="py-5 text-stone">No vouchers yet.</li>}
        </ul>
      </section>

      <section aria-labelledby="o-p" id="packages"><h2 id="o-p" className="text-2xl mb-2">Packages</h2>
        <p className="text-sm text-stone mb-4 max-w-2xl">A package bundles services at one lower price. When a customer picks two or more of its services online, a pop-up offers the package.</p>
        {[...packages, null].map((p) => (
          <details key={p?.id ?? "new"} className={`${box} mb-4`} open={!p && packages.length === 0}>
            <summary className="cursor-pointer text-lg">{p ? <>{p.name} <span className="text-sm text-stone">· {pkr(p.price_pkr)} (normally {pkr(p.regular)}){!p.is_active ? " · inactive" : ""}</span></> : "+ New package"}</summary>
            <form action={savePackageAction} className="mt-5 grid gap-x-8 gap-y-5 md:grid-cols-2">
              {p && <input type="hidden" name="id" value={p.id} />}
              <div><L htmlFor={`pk-n-${p?.id ?? 0}`}>Name</L><input id={`pk-n-${p?.id ?? 0}`} name="name" defaultValue={p?.name ?? ""} maxLength={80} className={field} /></div>
              <div><L htmlFor={`pk-p-${p?.id ?? 0}`}>Package price (Rs.)</L><input id={`pk-p-${p?.id ?? 0}`} name="price" inputMode="numeric" defaultValue={p?.price_pkr ?? ""} className={field} /></div>
              <div className="md:col-span-2"><L htmlFor={`pk-d-${p?.id ?? 0}`}>Description (optional)</L><input id={`pk-d-${p?.id ?? 0}`} name="description" defaultValue={p?.description ?? ""} maxLength={300} className={field} /></div>
              <fieldset className="md:col-span-2"><legend className="eyebrow mb-2">Services included (choose at least two)</legend>
                <div className="grid sm:grid-cols-2 gap-x-8">{svc.rows.map((s) => <Check key={s.id} name="serviceIds" value={s.id} label={`${s.name} · ${pkr(s.price_pkr!)}`} defaultChecked={!!p?.items.some((i) => i.service_id === s.id)} hint={`${s.audience === "women" ? "Women" : "Men"} · ${s.cat}`} />)}</div>
              </fieldset>
              <div><L htmlFor={`pk-o-${p?.id ?? 0}`}>Order on the page</L><input id={`pk-o-${p?.id ?? 0}`} name="sortOrder" inputMode="numeric" defaultValue={p?.sort_order ?? 0} className={field} /></div>
              {p && <div><Check name="active" label="Active (offered to customers)" defaultChecked={p.is_active} /></div>}
              <div className="md:col-span-2"><button className="btn btn-solid">{p ? "Save package" : "Create package"}</button></div>
            </form>
          </details>
        ))}
      </section>
    </div>
  );
}
