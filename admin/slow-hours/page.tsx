import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getFeatures, listSlowRules, type SlowRuleRow } from "@/lib/admin/features";
import { deleteSlowRuleAction, saveSlowRuleAction } from "@/lib/actions/manage";
import { Check, Flash, L, box, field } from "@/components/admin/ui";

export const metadata = { title: "Slow-hour discounts" };
const DAYS = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]] as const;
const dayText = (d: number[]) => DAYS.filter(([n]) => d.includes(Number(n))).map(([, l]) => l).join(", ");
type Svc = { id: number; name: string; audience: string };

function RuleForm({ r, services }: { r?: SlowRuleRow; services: Svc[] }) {
  const k = r ? `r${r.id}` : "new";
  return (
    <form action={saveSlowRuleAction} className="grid gap-x-8 gap-y-4 md:grid-cols-2">
      {r && <input type="hidden" name="id" value={r.id} />}
      <div><L htmlFor={`${k}-l`}>Name shown to customers</L><input id={`${k}-l`} name="label" defaultValue={r?.label ?? "Quiet-hour offer"} maxLength={60} className={field} /></div>
      <div><L htmlFor={`${k}-p`}>Discount (%)</L><input id={`${k}-p`} name="percent" inputMode="numeric" defaultValue={r?.percent ?? 15} className={field} /></div>
      <fieldset className="md:col-span-2"><legend className="eyebrow mb-1">Days</legend>
        <div className="flex flex-wrap gap-x-5">{DAYS.map(([n, l]) => <Check key={n} name="days" value={n} label={l} defaultChecked={r ? r.days.includes(Number(n)) : ["1", "2", "3", "4"].includes(n)} />)}</div></fieldset>
      <div><L htmlFor={`${k}-f`}>From (24-hour, e.g. 11:00)</L><input id={`${k}-f`} name="from" defaultValue={r?.from ?? "11:00"} className={field} /></div>
      <div><L htmlFor={`${k}-t`}>Until (appointment must start before this)</L><input id={`${k}-t`} name="to" defaultValue={r?.to ?? "14:00"} className={field} /></div>
      <div><L htmlFor={`${k}-m`}>Minimum booking (Rs., optional)</L><input id={`${k}-m`} name="minSpend" inputMode="numeric" defaultValue={r?.minSpend || ""} className={field} /></div>
      <div><Check name="active" label="Rule is active" defaultChecked={r ? r.active : true} /></div>
      <fieldset className="md:col-span-2"><legend className="eyebrow mb-1">Services</legend>
        <Check name="allServices" label="All services" defaultChecked={r ? r.serviceIds === null : true} />
        <details className="mt-1" open={!!r?.serviceIds}><summary className="cursor-pointer text-sm underline underline-offset-4">Or choose specific services</summary>
          <div className="mt-2 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">{services.map((s) => <Check key={s.id} name="serviceIds" value={s.id} label={`${s.name}`} hint={s.audience} defaultChecked={!!r?.serviceIds?.includes(s.id)} />)}</div></details>
      </fieldset>
      <div className="md:col-span-2 flex gap-3"><button className="btn btn-solid">{r ? "Save rule" : "Add rule"}</button></div>
    </form>
  );
}

export default async function SlowHours({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams;
  const [rules, f, svc] = await Promise.all([listSlowRules(), getFeatures(),
    pool.query<Svc>("SELECT s.id, s.name, c.audience::text AS audience FROM services s JOIN service_categories c ON c.id = s.category_id WHERE s.is_active AND s.online_bookable AND s.price_pkr IS NOT NULL ORDER BY c.audience, s.sort_order, s.name")]);
  return (
    <div className="space-y-10">
      <div><h1 className="text-3xl">Slow-hour discounts</h1>
        <p className="mt-2 text-sm text-stone max-w-2xl">Fill quiet times with automatic discounts. A booking gets the discount only if it <strong>starts</strong> inside a rule&rsquo;s days and hours. If several rules match, the best saving is used, and it competes with your other offers the same way (see Offers → “When several offers apply”).</p></div>
      <Flash error={sp.error} done={sp.done} />
      <p className={`${box} text-sm`}>The percentage is the <strong>total</strong> discount for that time. With the default setting (best offer wins, see <Link href="/admin/offers" className="underline underline-offset-4">Offers</Link>), a 15% quiet-hour rate beside the 10% online-booking offer shows to customers as &ldquo;10% online + 5% extra&rdquo;. Change the % per rule below, and the online % on the Offers page.</p>
      <p className={`${box} text-sm`}>Slow-hour discounts are currently <strong>{f.slowHour ? "ON" : "OFF"}</strong>. <Link href="/admin/features" className="underline underline-offset-4">Change on the Features page</Link>.</p>
      <section aria-labelledby="sh-list"><h2 id="sh-list" className="text-2xl mb-4">Your rules</h2>
        {rules.length === 0 && <p className="text-sm text-stone">No rules yet. Add one below.</p>}
        <ul className="space-y-4">
          {rules.map((r) => (
            <li key={r.id} className={box}>
              <p className="font-medium">{r.label} · {r.percent}% off {!r.active && <span className="text-stone text-sm">(paused)</span>} {r.demo && <span className="text-xs border border-bronze px-1.5 text-bronze-dark">SAMPLE</span>}</p>
              <p className="text-sm text-stone">{dayText(r.days)} · starts {r.from}–{r.to} · {r.serviceIds ? `${r.serviceIds.length} chosen service${r.serviceIds.length === 1 ? "" : "s"}` : "all services"}{r.minSpend ? ` · min Rs. ${r.minSpend.toLocaleString("en-PK")}` : ""}</p>
              <details className="mt-3"><summary className="cursor-pointer text-sm underline underline-offset-4">Edit</summary><div className="mt-4"><RuleForm r={r} services={svc.rows} /></div>
                <form action={deleteSlowRuleAction} className="mt-3"><input type="hidden" name="id" value={r.id} /><button className="btn btn-line !min-h-10">Delete rule</button></form></details>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="sh-new"><h2 id="sh-new" className="text-2xl mb-4">Add a rule</h2><div className={box}><RuleForm services={svc.rows} /></div>
        <p className="mt-3 text-xs text-stone">Example: Mon–Thu 11:00–14:00 at 15%, and a second rule Mon–Thu 14:00–16:00 at 10%.</p></section>
    </div>
  );
}
