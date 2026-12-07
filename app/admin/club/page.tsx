import { requireAdmin } from "@/lib/auth";
import { getPerkSettings, listMembers, listPlans, upcomingBirthdays, type PlanRow } from "@/lib/admin/perks";
import { savePerkSettingsAction, savePlanAction, sellMembershipAction, setBirthdayAction } from "@/lib/actions/manage";
import { Check, Flash, L, box, field } from "@/components/admin/ui";
import { getSalon } from "@/lib/settings";
import { pkr } from "@/lib/format";

export const metadata = { title: "Membership & birthdays" };

function PlanForm({ p }: { p?: PlanRow }) {
  const k = p ? `p${p.id}` : "newp";
  return (
    <form action={savePlanAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6 items-end">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="lg:col-span-2"><L htmlFor={`${k}-n`}>Plan name</L><input id={`${k}-n`} name="name" defaultValue={p?.name} required maxLength={60} className={field} /></div>
      <div><L htmlFor={`${k}-d`}>Discount (%)</L><input id={`${k}-d`} name="percent" inputMode="numeric" defaultValue={p?.percent ?? 15} className={field} /></div>
      <div><L htmlFor={`${k}-pr`}>Price (Rs.)</L><input id={`${k}-pr`} name="price" inputMode="numeric" defaultValue={p?.price ?? 3000} className={field} /></div>
      <div><L htmlFor={`${k}-m`}>Months</L><input id={`${k}-m`} name="months" inputMode="numeric" defaultValue={p?.months ?? 3} className={field} /></div>
      <div className="lg:col-span-5"><L htmlFor={`${k}-ds`}>Short description (shown to customers)</L><input id={`${k}-ds`} name="description" defaultValue={p?.description ?? ""} maxLength={240} className={field} /></div>
      <div><Check name="active" label="Active" defaultChecked={p ? p.active : true} /></div>
      <div className="lg:col-span-6"><button className="btn btn-solid">{p ? "Save plan" : "Add plan"}</button></div>
    </form>
  );
}

export default async function Club({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("manager");
  const sp = await searchParams;
  const [s, plans, members, bdays, salon] = await Promise.all([getPerkSettings(), listPlans(), listMembers(), upcomingBirthdays(30), getSalon()]);
  const sold = members.reduce((n, m) => n + m.paid_pkr, 0);
  return (
    <div className="space-y-10">
      <div><h1 className="text-3xl">Membership &amp; birthdays</h1><p className="mt-2 text-sm text-stone max-w-2xl">Members get a percentage off every booking while their plan lasts, which brings regulars back. Birthday gifts and the waiting list are switched here too.</p></div>
      <Flash error={sp.error} done={sp.done} />

      <form action={savePerkSettingsAction} className={`${box} grid gap-5 md:grid-cols-2`}>
        <div><Check name="membership" label="Memberships" defaultChecked={s.membership} hint="Members' discount applies automatically at booking." /></div>
        <div><Check name="waitlist" label="Waiting list" defaultChecked={s.waitlist} hint="Customers can ask to be told when a time opens." /></div>
        <div className="md:col-span-2"><Check name="birthday" label="Birthday gift" defaultChecked={s.birthday} hint="One discount per customer around their birthday. You enter birthdays below." /></div>
        <div><L htmlFor="bp">Birthday discount (%)</L><input id="bp" name="birthdayPercent" inputMode="numeric" defaultValue={s.birthdayPercent} className={field} /></div>
        <div><L htmlFor="bw">Valid for this many days either side of the birthday</L><input id="bw" name="birthdayWindow" inputMode="numeric" defaultValue={s.birthdayWindow} className={field} /></div>
        <div className="md:col-span-2"><button className="btn btn-solid">Save settings</button></div>
      </form>

      <section aria-labelledby="pl-h"><h2 id="pl-h" className="text-2xl">Plans</h2>
        <div className="mt-4 space-y-4">{plans.map((p) => <details key={p.id} className={box}><summary className="cursor-pointer"><b>{p.name}</b>{p.demo && <span className="text-xs text-stone"> (demo)</span>} · {p.percent}% off · {pkr(p.price)} for {p.months} month{p.months > 1 ? "s" : ""} · {p.members} active member{p.members === 1 ? "" : "s"}{!p.active && " · inactive"}</summary><div className="mt-4"><PlanForm p={p} /></div></details>)}
          <details className={box}><summary className="cursor-pointer">+ New plan</summary><div className="mt-4"><PlanForm /></div></details></div>
      </section>

      <section aria-labelledby="sell-h"><h2 id="sell-h" className="text-2xl">Sign up a member</h2>
        <form action={sellMembershipAction} className={`${box} mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end`}>
          <div><L htmlFor="sm-ph">Customer phone</L><input id="sm-ph" name="phone" inputMode="tel" required className={field} placeholder="03001234567" /></div>
          <div><L htmlFor="sm-pl">Plan</L><select id="sm-pl" name="planId" className={field}>{plans.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name} · {pkr(p.price)}</option>)}</select></div>
          <div><L htmlFor="sm-pd">Amount paid (Rs., blank = plan price)</L><input id="sm-pd" name="paid" inputMode="numeric" className={field} /></div>
          <button className="btn btn-solid">Add membership</button>
        </form>
        <p className="mt-2 text-xs text-stone">The customer must already have a booking or walk-in record. The money is taken at the salon. Renewing adds time to the end of their current plan.</p>
      </section>

      <section aria-labelledby="mb-h"><h2 id="mb-h" className="text-2xl">Members</h2>
        <p className="mt-1 text-sm text-stone">Sold so far: <b>{pkr(sold)}</b> across {members.length} membership{members.length === 1 ? "" : "s"}.</p>
        {members.length === 0 ? <p className="mt-3 text-sm text-stone">No memberships yet.</p> : (
          <div className="mt-3 overflow-x-auto"><table className="w-full text-sm min-w-[600px]"><caption className="sr-only">Memberships</caption>
            <thead><tr className="text-left eyebrow border-b border-champagne"><th className="py-2 pr-4 font-normal">Customer</th><th className="pr-4 font-normal">Plan</th><th className="pr-4 font-normal">Valid</th><th className="pr-4 font-normal text-right">Paid</th><th className="font-normal">Status</th></tr></thead>
            <tbody>{members.slice(0, 60).map((m) => <tr key={m.id} className="border-b border-champagne/60"><td className="py-2 pr-4">{m.full_name}{m.is_demo && <span className="text-xs text-stone"> (demo)</span>}<br /><span className="text-xs text-stone">{m.phone}</span></td><td className="pr-4">{m.plan} ({m.percent}%)</td><td className="pr-4 whitespace-nowrap">{m.starts_on} to {m.ends_on}</td><td className="pr-4 text-right">{pkr(m.paid_pkr)}</td><td>{m.active ? "Active" : "Expired"}</td></tr>)}</tbody></table></div>)}
      </section>

      <section aria-labelledby="bd-h"><h2 id="bd-h" className="text-2xl">Birthdays</h2>
        <form action={setBirthdayAction} className={`${box} mt-4 grid gap-4 sm:grid-cols-3 items-end`}>
          <div><L htmlFor="bd-ph">Customer phone</L><input id="bd-ph" name="phone" inputMode="tel" required className={field} /></div>
          <div><L htmlFor="bd-d">Birthday (leave empty to clear)</L><input id="bd-d" type="date" name="birthday" className={field} /></div>
          <button className="btn btn-line">Save birthday</button>
        </form>
        <h3 className="mt-6 text-lg">Next 30 days</h3>
        {bdays.length === 0 ? <p className="mt-2 text-sm text-stone">No birthdays recorded for the next 30 days.</p> : (
          <ul className="mt-2 space-y-2 text-sm">{bdays.map((b) => <li key={b.id} className="flex flex-wrap items-center gap-x-4"><span>{b.full_name} · {b.bd.slice(5)} · {b.in_days === 0 ? "today" : `in ${b.in_days} day${b.in_days === 1 ? "" : "s"}`}</span>
            <a className="underline underline-offset-4 py-2" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${b.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Happy birthday ${b.full_name.split(" ")[0]}! From all of us at ${salon.name}: enjoy ${s.birthdayPercent}% off your next visit this week.`)}`}>Send wishes on WhatsApp</a></li>)}</ul>)}
      </section>
    </div>
  );
}
